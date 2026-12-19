-- ============================================================================
-- AndroDex · 0002 · Core tables, constraints and indexes
-- ============================================================================

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  phone text check (phone is null or phone ~ '^\+?[0-9 ()\-]{7,20}$'),
  email citext not null unique,
  role public.user_role not null default 'employee',
  preferred_language text not null default 'uz'
    check (preferred_language in ('uz', 'ru', 'en')),
  theme text not null default 'system'
    check (theme in ('light', 'dark', 'system')),
  is_active boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_active_idx on public.profiles (is_active) where is_active;

-- ---------------------------------------------------------------------------
-- stores
-- ---------------------------------------------------------------------------
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  address text,
  phone text check (phone is null or phone ~ '^\+?[0-9 ()\-]{7,20}$'),
  timezone text not null default 'Asia/Tashkent',
  latitude numeric(9, 6) check (latitude is null or latitude between -90 and 90),
  longitude numeric(9, 6) check (longitude is null or longitude between -180 and 180),
  geofence_radius_m integer not null default 150 check (geofence_radius_m between 25 and 5000),
  work_start_time time not null default '09:00',
  work_end_time time not null default '18:00',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stores_geofence_needs_coordinates check (
    latitude is null or longitude is null or (latitude is not null and longitude is not null)
  ),
  constraint stores_work_hours_order check (work_start_time <> work_end_time)
);

create index if not exists stores_active_idx on public.stores (is_active) where is_active;

-- ---------------------------------------------------------------------------
-- store_memberships
-- ---------------------------------------------------------------------------
create table if not exists public.store_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  membership_role public.membership_role not null default 'employee',
  created_at timestamptz not null default now(),
  unique (user_id, store_id)
);

create index if not exists store_memberships_store_idx on public.store_memberships (store_id);
create index if not exists store_memberships_user_idx on public.store_memberships (user_id);
-- A user may administer at most one store. Employees may belong to several.
create unique index if not exists store_memberships_one_admin_per_user
  on public.store_memberships (user_id)
  where membership_role = 'store_admin';

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  description text check (description is null or char_length(description) <= 5000),
  assigned_to uuid not null references public.profiles (id) on delete restrict,
  created_by uuid not null references public.profiles (id) on delete restrict,
  priority public.task_priority not null default 'medium',
  status public.task_status not null default 'new',
  start_date date not null default current_date,
  deadline timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_deadline_after_start check (deadline >= (start_date::timestamp at time zone 'UTC'))
);

create index if not exists tasks_store_status_idx on public.tasks (store_id, status);
create index if not exists tasks_assignee_status_idx on public.tasks (assigned_to, status);
create index if not exists tasks_deadline_open_idx
  on public.tasks (deadline)
  where status in ('new', 'accepted', 'in_progress', 'rejected', 'overdue');
create index if not exists tasks_created_by_idx on public.tasks (created_by);

-- ---------------------------------------------------------------------------
-- task_status_history (immutable workflow log)
-- ---------------------------------------------------------------------------
create table if not exists public.task_status_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  from_status public.task_status,
  to_status public.task_status not null,
  changed_by uuid references public.profiles (id) on delete set null,
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists task_status_history_task_idx
  on public.task_status_history (task_id, created_at desc);

-- ---------------------------------------------------------------------------
-- task_submissions
-- ---------------------------------------------------------------------------
create table if not exists public.task_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  employee_id uuid not null references public.profiles (id) on delete restrict,
  comment text check (comment is null or char_length(comment) <= 4000),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_comment text check (review_comment is null or char_length(review_comment) <= 4000),
  status public.submission_status not null default 'pending',
  created_at timestamptz not null default now(),
  constraint task_submissions_review_complete check (
    (status = 'pending' and reviewed_at is null and reviewed_by is null)
    or (status <> 'pending' and reviewed_at is not null and reviewed_by is not null)
  )
);

create index if not exists task_submissions_task_idx
  on public.task_submissions (task_id, submitted_at desc);
create index if not exists task_submissions_pending_idx
  on public.task_submissions (status) where status = 'pending';
create index if not exists task_submissions_employee_idx
  on public.task_submissions (employee_id);

-- ---------------------------------------------------------------------------
-- task_attachments (Supabase Storage pointers)
-- ---------------------------------------------------------------------------
create table if not exists public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  submission_id uuid references public.task_submissions (id) on delete cascade,
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  storage_path text not null unique,
  file_name text,
  file_type text,
  file_size integer check (file_size is null or file_size between 0 and 10485760),
  created_at timestamptz not null default now()
);

create index if not exists task_attachments_task_idx on public.task_attachments (task_id);
create index if not exists task_attachments_submission_idx
  on public.task_attachments (submission_id);

-- ---------------------------------------------------------------------------
-- attendance
-- ---------------------------------------------------------------------------
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  work_date date not null,
  check_in_time timestamptz not null default now(),
  check_out_time timestamptz,
  check_in_latitude numeric(9, 6),
  check_in_longitude numeric(9, 6),
  check_out_latitude numeric(9, 6),
  check_out_longitude numeric(9, 6),
  check_in_distance_m integer,
  check_out_distance_m integer,
  check_in_photo_path text,
  check_out_photo_path text,
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  unique (employee_id, work_date),
  constraint attendance_checkout_after_checkin check (
    check_out_time is null or check_out_time >= check_in_time
  )
);

create index if not exists attendance_store_date_idx on public.attendance (store_id, work_date desc);
create index if not exists attendance_employee_date_idx
  on public.attendance (employee_id, work_date desc);
create index if not exists attendance_open_idx
  on public.attendance (employee_id) where check_out_time is null;

-- ---------------------------------------------------------------------------
-- plans
-- ---------------------------------------------------------------------------
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  employee_id uuid references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  description text check (description is null or char_length(description) <= 5000),
  period_type public.period_type not null default 'monthly',
  target_value numeric(14, 2) not null default 0 check (target_value >= 0),
  actual_value numeric(14, 2) not null default 0 check (actual_value >= 0),
  start_date date not null,
  end_date date not null,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plans_period_order check (end_date >= start_date)
);

create index if not exists plans_store_idx on public.plans (store_id, start_date desc);
create index if not exists plans_employee_idx on public.plans (employee_id, start_date desc);

-- ---------------------------------------------------------------------------
-- performance_records
-- ---------------------------------------------------------------------------
create table if not exists public.performance_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  completed_tasks integer not null default 0 check (completed_tasks >= 0),
  overdue_tasks integer not null default 0 check (overdue_tasks >= 0),
  submitted_tasks integer not null default 0 check (submitted_tasks >= 0),
  attendance_days integer not null default 0 check (attendance_days >= 0),
  late_days integer not null default 0 check (late_days >= 0),
  performance_score numeric(5, 2) not null default 0
    check (performance_score between 0 and 100),
  created_at timestamptz not null default now(),
  unique (employee_id, store_id, period_start, period_end),
  constraint performance_period_order check (period_end >= period_start)
);

create index if not exists performance_store_period_idx
  on public.performance_records (store_id, period_start desc);
create index if not exists performance_employee_period_idx
  on public.performance_records (employee_id, period_start desc);

-- ---------------------------------------------------------------------------
-- bonus_penalty_rules
-- ---------------------------------------------------------------------------
create table if not exists public.bonus_penalty_rules (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references public.stores (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 160),
  rule_type public.rule_type not null,
  calculation_type public.calculation_type not null,
  amount numeric(14, 2) not null check (amount >= 0),
  metric text check (metric is null or char_length(metric) <= 200),
  threshold numeric(14, 2) check (threshold is null or threshold >= 0),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bonus_rules_store_idx on public.bonus_penalty_rules (store_id)
  where is_active;

-- ---------------------------------------------------------------------------
-- bonus_penalty_records (proposals — never auto-deducted from payroll)
-- ---------------------------------------------------------------------------
create table if not exists public.bonus_penalty_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  rule_id uuid references public.bonus_penalty_rules (id) on delete set null,
  amount numeric(14, 2) not null check (amount >= 0),
  reason text not null check (char_length(btrim(reason)) between 3 and 2000),
  status public.adjustment_status not null default 'proposed',
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint bonus_records_approval_complete check (
    (status = 'approved' and approved_by is not null and approved_at is not null)
    or status <> 'approved'
  )
);

create index if not exists bonus_records_employee_idx
  on public.bonus_penalty_records (employee_id, created_at desc);
create index if not exists bonus_records_store_status_idx
  on public.bonus_penalty_records (store_id, status);

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  message text not null check (char_length(btrim(message)) between 1 and 1000),
  type public.notification_type not null default 'system',
  is_read boolean not null default false,
  link text,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx
  on public.notifications (user_id, is_read, created_at desc);

-- ---------------------------------------------------------------------------
-- audit_logs
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  store_id uuid references public.stores (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_store_idx on public.audit_logs (store_id, created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- push_tokens (architecture for future mobile clients — not yet operational)
-- ---------------------------------------------------------------------------
create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios', 'web')),
  token text not null unique,
  device_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_user_idx on public.push_tokens (user_id);

-- ---------------------------------------------------------------------------
-- global system settings (single row, super-admin managed)
-- ---------------------------------------------------------------------------
create table if not exists public.system_settings (
  id boolean primary key default true check (id),
  platform_name text not null default 'AndroDex',
  support_email text,
  default_locale text not null default 'uz' check (default_locale in ('uz', 'ru', 'en')),
  late_grace_minutes integer not null default 10 check (late_grace_minutes between 0 and 240),
  task_due_soon_hours integer not null default 24 check (task_due_soon_hours between 1 and 168),
  max_upload_mb integer not null default 8 check (max_upload_mb between 1 and 25),
  bonus_module_enabled boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.system_settings (id) values (true) on conflict (id) do nothing;
