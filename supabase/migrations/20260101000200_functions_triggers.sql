-- ============================================================================
-- AndroDex · 0003 · Authorization helpers, triggers, workflow functions
-- ============================================================================
-- Security model
--   * Every helper is SECURITY DEFINER with a pinned search_path.
--   * Helpers derive identity exclusively from auth.uid() (verified JWT).
--   * Direct table writes by `authenticated` are constrained by triggers.
--   * Multi-row workflows run through SECURITY DEFINER RPCs that perform
--     their own authorization checks before touching data.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Identity / authorization helpers
-- ---------------------------------------------------------------------------
create or replace function public.current_profile_role()
returns public.user_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active;
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.current_profile_role() = 'super_admin', false);
$$;

create or replace function public.is_store_admin(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_active_user() and exists (
    select 1
    from public.store_memberships m
    where m.user_id = auth.uid()
      and m.store_id = p_store_id
      and m.membership_role = 'store_admin'
  );
$$;

create or replace function public.is_store_member(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_active_user() and exists (
    select 1 from public.store_memberships m
    where m.user_id = auth.uid() and m.store_id = p_store_id
  );
$$;

create or replace function public.can_access_store(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_super_admin() or public.is_store_member(p_store_id);
$$;

create or replace function public.can_manage_store(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_super_admin() or public.is_store_admin(p_store_id);
$$;

create or replace function public.shares_store_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_super_admin() or (
    public.is_active_user() and exists (
      select 1
      from public.store_memberships mine
      join public.store_memberships theirs on theirs.store_id = mine.store_id
      where mine.user_id = auth.uid() and theirs.user_id = p_user_id
    )
  );
$$;

create or replace function public.is_task_assignee(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_active_user() and exists (
    select 1 from public.tasks t
    where t.id = p_task_id and t.assigned_to = auth.uid()
  );
$$;

create or replace function public.can_read_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and (
        public.is_super_admin()
        or public.is_store_admin(t.store_id)
        or t.assigned_to = auth.uid()
      )
      and public.is_active_user()
  );
$$;

create or replace function public.can_manage_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and (public.is_super_admin() or public.is_store_admin(t.store_id))
  );
$$;

-- ---------------------------------------------------------------------------
-- Notification helper (internal)
-- ---------------------------------------------------------------------------
create or replace function public.notify_user(
  p_user_id uuid,
  p_title text,
  p_message text,
  p_type public.notification_type,
  p_link text default null
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.notifications (user_id, title, message, type, link)
  select p_user_id, p_title, p_message, p_type, p_link
  where exists (select 1 from public.profiles where id = p_user_id and is_active);
$$;

revoke all on function public.notify_user(uuid, text, text, public.notification_type, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- New auth user -> profile
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role public.user_role := 'employee';
  v_name text;
  v_locale text := 'uz';
begin
  -- raw_app_meta_data is writable only by the service role / admin API.
  if new.raw_app_meta_data ? 'role' then
    begin
      v_role := (new.raw_app_meta_data ->> 'role')::public.user_role;
    exception when others then
      v_role := 'employee';
    end;
  end if;

  if new.raw_user_meta_data ? 'preferred_language' then
    v_locale := new.raw_user_meta_data ->> 'preferred_language';
    if v_locale not in ('uz', 'ru', 'en') then
      v_locale := 'uz';
    end if;
  end if;

  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  insert into public.profiles (id, full_name, email, role, preferred_language)
  values (
    new.id,
    left(v_name, 120),
    coalesce(new.email, new.id::text || '@androdex.local'),
    v_role,
    v_locale
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Profile privilege escalation guard
-- ---------------------------------------------------------------------------
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_manages_target boolean;
begin
  -- Direct client writes only. Definer RPCs run as the owner (postgres).
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;

  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if public.is_super_admin() then
    return new;
  end if;

  -- Email is owned by Supabase Auth (verified change flow) and synced by a
  -- dedicated trigger. Nobody can rewrite it through the profiles table.
  if new.email is distinct from old.email then
    raise exception 'Email changes must go through the authentication flow';
  end if;

  if new.role is distinct from old.role then
    raise exception 'Only a super admin can change roles';
  end if;

  if new.is_active is distinct from old.is_active then
    v_manages_target := public.is_store_admin_of_user(old.id) and old.role = 'employee';
    if not v_manages_target then
      raise exception 'You are not allowed to change activation state';
    end if;
  end if;

  return new;
end;
$$;

-- Keep profiles.email in sync with verified auth changes.
create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of email on auth.users
  for each row execute function public.sync_profile_email();

-- Helper: does the caller administer a store the target user belongs to?
create or replace function public.is_store_admin_of_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_active_user() and exists (
    select 1
    from public.store_memberships target
    join public.store_memberships admin on admin.store_id = target.store_id
    where target.user_id = p_user_id
      and admin.user_id = auth.uid()
      and admin.membership_role = 'store_admin'
  );
$$;

create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Membership integrity
-- ---------------------------------------------------------------------------
create or replace function public.validate_membership()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role public.user_role;
  v_active boolean;
begin
  select role, is_active into v_role, v_active
  from public.profiles where id = new.user_id;

  if v_role is null then
    raise exception 'Profile % does not exist', new.user_id;
  end if;
  if not v_active then
    raise exception 'Cannot assign a deactivated user to a store';
  end if;

  if new.membership_role = 'store_admin' and v_role <> 'store_admin' then
    raise exception 'Membership role store_admin requires a store_admin profile';
  end if;
  if new.membership_role = 'employee' and v_role <> 'employee' then
    raise exception 'Membership role employee requires an employee profile';
  end if;

  return new;
end;
$$;

create trigger store_memberships_validate
  before insert or update on public.store_memberships
  for each row execute function public.validate_membership();

-- ---------------------------------------------------------------------------
-- Task assignment + workflow guards
-- ---------------------------------------------------------------------------
create or replace function public.validate_task_write()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_is_admin boolean;
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not (public.is_super_admin() or public.is_store_admin(new.store_id)) then
      raise exception 'You cannot create tasks for this store';
    end if;
    if new.created_by <> auth.uid() then
      raise exception 'created_by must be the authenticated user';
    end if;
    if not exists (
      select 1 from public.store_memberships m
      where m.user_id = new.assigned_to
        and m.store_id = new.store_id
        and m.membership_role = 'employee'
    ) then
      raise exception 'Assignee must be an employee of the task store';
    end if;
    return new;
  end if;

  v_is_admin := public.is_super_admin() or public.is_store_admin(old.store_id);

  if v_is_admin then
    if new.store_id <> old.store_id then
      raise exception 'Tasks cannot be moved between stores';
    end if;
    if new.status <> old.status
       and not public.is_valid_task_transition(old.status, new.status) then
      raise exception 'Illegal task transition % -> %', old.status, new.status;
    end if;
    -- Approval is reserved to review_task(); direct table writes by admins
    -- (e.g. PostgREST) must not skip the submission review record.
    if new.status = 'approved' and old.status <> 'approved' then
      raise exception 'Tasks can only be approved through review_task';
    end if;
    return new;
  end if;

  -- Employee path: only their own task, only their own progress columns.
  if old.assigned_to <> auth.uid() then
    raise exception 'Not your task';
  end if;
  if new.store_id <> old.store_id
     or new.assigned_to <> old.assigned_to
     or new.created_by <> old.created_by
     or new.priority <> old.priority
     or new.deadline <> old.deadline
     or new.start_date <> old.start_date
     or new.title <> old.title
     or new.description is distinct from old.description then
    raise exception 'Employees may only change task progress';
  end if;
  if new.status <> old.status then
    if new.status not in ('accepted', 'in_progress', 'submitted') then
      raise exception 'Employees cannot set status %', new.status;
    end if;
    if not public.is_valid_task_transition(old.status, new.status) then
      raise exception 'Illegal task transition % -> %', old.status, new.status;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.is_valid_task_transition(
  p_from public.task_status,
  p_to public.task_status
)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case p_from
    when 'new' then p_to in ('accepted', 'cancelled', 'overdue')
    when 'accepted' then p_to in ('in_progress', 'cancelled', 'overdue')
    when 'in_progress' then p_to in ('submitted', 'cancelled', 'overdue')
    when 'submitted' then p_to in ('approved', 'rejected', 'cancelled')
    when 'rejected' then p_to in ('in_progress', 'submitted', 'cancelled', 'overdue')
    when 'overdue' then p_to in ('in_progress', 'submitted', 'approved', 'rejected', 'cancelled')
    else false
  end;
$$;

create trigger tasks_validate
  before insert or update on public.tasks
  for each row execute function public.validate_task_write();

create trigger tasks_touch
  before update on public.tasks
  for each row execute function public.touch_updated_at();

-- Completed timestamp is owned by the database.
create or replace function public.stamp_task_completion()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'approved' and old.status <> 'approved' then
    new.completed_at := now();
  elsif new.status <> 'approved' and old.status = 'approved' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger tasks_stamp_completion
  before update on public.tasks
  for each row execute function public.stamp_task_completion();

-- Status history (append-only)
create or replace function public.log_task_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.task_status_history (task_id, from_status, to_status, changed_by)
    values (new.id, null, new.status, new.created_by);
  elsif new.status <> old.status then
    insert into public.task_status_history (task_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, auth.uid());
  end if;
  return new;
end;
$$;

create trigger tasks_log_status
  after insert or update of status on public.tasks
  for each row execute function public.log_task_status();

-- Notifications emitted by task events
create or replace function public.notify_task_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin record;
begin
  if tg_op = 'INSERT' then
    perform public.notify_user(
      new.assigned_to,
      'New task assigned',
      new.title,
      'task_assigned',
      '/tasks/' || new.id::text
    );
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'submitted' then
    for v_admin in
      select m.user_id
      from public.store_memberships m
      where m.store_id = new.store_id and m.membership_role = 'store_admin'
    loop
      perform public.notify_user(
        v_admin.user_id,
        'Task submitted for review',
        new.title,
        'task_submitted',
        '/tasks/' || new.id::text
      );
    end loop;
  elsif new.status = 'approved' then
    perform public.notify_user(
      new.assigned_to, 'Task approved', new.title, 'task_approved',
      '/tasks/' || new.id::text
    );
  elsif new.status = 'rejected' then
    perform public.notify_user(
      new.assigned_to, 'Task rejected', new.title, 'task_rejected',
      '/tasks/' || new.id::text
    );
  elsif new.status = 'overdue' then
    perform public.notify_user(
      new.assigned_to, 'Task overdue', new.title, 'task_overdue',
      '/tasks/' || new.id::text
    );
  end if;

  return new;
end;
$$;

create trigger tasks_notify
  after insert or update of status on public.tasks
  for each row execute function public.notify_task_event();

-- ---------------------------------------------------------------------------
-- Employee workflow RPCs
-- ---------------------------------------------------------------------------

-- Accept / start a task (employee only, server-verified identity).
create or replace function public.advance_task(p_task_id uuid, p_action text)
returns public.tasks
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_task public.tasks;
  v_next public.task_status;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then
    raise exception 'TASK_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_task.assigned_to <> auth.uid() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_action = 'accept' then
    v_next := 'accepted';
    if v_task.status <> 'new' then
      raise exception 'INVALID_STATE' using errcode = 'P0001';
    end if;
  elsif p_action = 'start' then
    v_next := 'in_progress';
    if v_task.status not in ('accepted', 'rejected', 'overdue') then
      raise exception 'INVALID_STATE' using errcode = 'P0001';
    end if;
  else
    raise exception 'INVALID_ACTION' using errcode = 'P0001';
  end if;

  update public.tasks
  set status = v_next, updated_at = now()
  where id = p_task_id
  returning * into v_task;

  return v_task;
end;
$$;

-- Submit a task for review with optional attachment metadata.
create or replace function public.submit_task(
  p_task_id uuid,
  p_comment text default null,
  p_attachments jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_task public.tasks;
  v_submission_id uuid;
  v_item jsonb;
  v_path text;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then
    raise exception 'TASK_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_task.assigned_to <> auth.uid() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_task.status not in ('accepted', 'in_progress', 'rejected', 'overdue') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.task_submissions
    where task_id = p_task_id and status = 'pending'
  ) then
    raise exception 'ALREADY_SUBMITTED' using errcode = 'P0001';
  end if;

  insert into public.task_submissions (task_id, employee_id, comment)
  values (p_task_id, auth.uid(), nullif(btrim(coalesce(p_comment, '')), ''))
  returning id into v_submission_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_attachments, '[]'::jsonb))
  loop
    v_path := v_item ->> 'storage_path';
    -- Path convention: <store_id>/<user_id>/<file>. Enforced server-side.
    if v_path is null
       or split_part(v_path, '/', 1) <> v_task.store_id::text
       or split_part(v_path, '/', 2) <> auth.uid()::text then
      raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
    end if;
    insert into public.task_attachments
      (task_id, submission_id, uploaded_by, storage_path, file_name, file_type, file_size)
    values (
      p_task_id, v_submission_id, auth.uid(), v_path,
      v_item ->> 'file_name', v_item ->> 'file_type',
      nullif(v_item ->> 'file_size', '')::integer
    );
  end loop;

  update public.tasks
  set status = 'submitted', updated_at = now()
  where id = p_task_id;

  return v_submission_id;
end;
$$;

-- Admin review: the only path to APPROVED.
create or replace function public.review_task(
  p_submission_id uuid,
  p_approve boolean,
  p_comment text default null
)
returns public.tasks
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.task_submissions;
  v_task public.tasks;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_sub from public.task_submissions where id = p_submission_id for update;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_sub.status <> 'pending' then
    raise exception 'ALREADY_REVIEWED' using errcode = 'P0001';
  end if;

  select * into v_task from public.tasks where id = v_sub.task_id for update;
  if not public.can_manage_store(v_task.store_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  update public.task_submissions
  set status = case when p_approve
                    then 'approved'::public.submission_status
                    else 'rejected'::public.submission_status end,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_comment = nullif(btrim(coalesce(p_comment, '')), '')
  where id = p_submission_id;

  update public.tasks
  set status = case when p_approve
                    then 'approved'::public.task_status
                    else 'rejected'::public.task_status end,
      updated_at = now()
  where id = v_task.id
  returning * into v_task;

  return v_task;
end;
$$;

-- ---------------------------------------------------------------------------
-- Attendance RPCs — timestamps always come from the database clock.
-- ---------------------------------------------------------------------------
create or replace function public.check_in(
  p_store_id uuid,
  p_lat numeric default null,
  p_lng numeric default null,
  p_photo_path text default null,
  p_notes text default null
)
returns public.attendance
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_store public.stores;
  v_today date;
  v_distance integer;
  v_row public.attendance;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_store from public.stores where id = p_store_id;
  if not found then
    raise exception 'STORE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if not v_store.is_active then
    raise exception 'STORE_INACTIVE' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.store_memberships
    where user_id = auth.uid() and store_id = p_store_id
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_today := (now() at time zone v_store.timezone)::date;

  if exists (
    select 1 from public.attendance
    where employee_id = auth.uid() and work_date = v_today
  ) then
    raise exception 'ALREADY_CHECKED_IN' using errcode = 'P0001';
  end if;

  if v_store.latitude is not null and v_store.longitude is not null then
    if p_lat is null or p_lng is null then
      raise exception 'LOCATION_REQUIRED' using errcode = '22023';
    end if;
    v_distance := round(public.distance_metres(
      p_lat::double precision, p_lng::double precision,
      v_store.latitude::double precision, v_store.longitude::double precision
    ))::integer;

    -- 50 m tolerance absorbs consumer GPS jitter.
    if v_distance > v_store.geofence_radius_m + 50 then
      raise exception 'OUTSIDE_GEOFENCE' using errcode = 'P0001';
    end if;
  end if;

  insert into public.attendance (
    employee_id, store_id, work_date, check_in_time,
    check_in_latitude, check_in_longitude, check_in_distance_m,
    check_in_photo_path, notes
  ) values (
    auth.uid(), p_store_id, v_today, now(),
    p_lat, p_lng, v_distance,
    nullif(p_photo_path, ''), nullif(btrim(coalesce(p_notes, '')), '')
  )
  returning * into v_row;

  perform public.notify_user(
    m.user_id, 'Employee checked in', v_store.name, 'check_in', '/attendance'
  )
  from public.store_memberships m
  where m.store_id = p_store_id and m.membership_role = 'store_admin';

  return v_row;
end;
$$;

create or replace function public.check_out(
  p_attendance_id uuid,
  p_lat numeric default null,
  p_lng numeric default null,
  p_photo_path text default null
)
returns public.attendance
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.attendance;
  v_store public.stores;
  v_distance integer;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_row from public.attendance
  where id = p_attendance_id for update;

  if not found then
    raise exception 'ATTENDANCE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_row.employee_id <> auth.uid() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.check_out_time is not null then
    raise exception 'ALREADY_CHECKED_OUT' using errcode = 'P0001';
  end if;

  select * into v_store from public.stores where id = v_row.store_id;

  if v_store.latitude is not null and v_store.longitude is not null then
    if p_lat is not null and p_lng is not null then
      v_distance := round(public.distance_metres(
        p_lat::double precision, p_lng::double precision,
        v_store.latitude::double precision, v_store.longitude::double precision
      ))::integer;
    end if;
  end if;

  update public.attendance
  set check_out_time = now(),
      check_out_latitude = p_lat,
      check_out_longitude = p_lng,
      check_out_distance_m = v_distance,
      check_out_photo_path = nullif(p_photo_path, '')
  where id = p_attendance_id
  returning * into v_row;

  perform public.notify_user(
    m.user_id, 'Employee checked out', v_store.name, 'check_out', '/attendance'
  )
  from public.store_memberships m
  where m.store_id = v_row.store_id and m.membership_role = 'store_admin';

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Overdue sweep (callable by admins; schedule with pg_cron in production)
-- ---------------------------------------------------------------------------
create or replace function public.refresh_overdue_tasks()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  -- auth.uid() is null for trusted server-side invocations (pg_cron / service
  -- role). Client calls must be made by an administrator.
  if auth.uid() is not null
     and not (public.is_super_admin() or public.current_profile_role() = 'store_admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  with updated as (
    update public.tasks t
    set status = 'overdue', updated_at = now()
    where t.deadline < now()
      and t.status in ('new', 'accepted', 'in_progress', 'rejected')
      and (
        auth.uid() is null
        or public.is_super_admin()
        or public.is_store_admin(t.store_id)
      )
    returning 1
  )
  select count(*) into v_count from updated;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Due-soon sweep: one notification per task per day (idempotent)
-- ---------------------------------------------------------------------------
create or replace function public.notify_due_soon_tasks()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hours integer;
  v_count integer := 0;
  v_task record;
begin
  if auth.uid() is not null
     and not (public.is_super_admin() or public.current_profile_role() = 'store_admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select coalesce(
    (select ss.task_due_soon_hours from public.system_settings ss where ss.id limit 1),
    24
  ) into v_hours;

  for v_task in
    select t.id, t.assigned_to, t.title
    from public.tasks t
    where t.status in ('new', 'accepted', 'in_progress', 'rejected')
      and t.deadline > now()
      and t.deadline <= now() + make_interval(hours => v_hours)
      and (
        auth.uid() is null
        or public.is_super_admin()
        or public.is_store_admin(t.store_id)
      )
      and not exists (
        select 1
        from public.notifications n
        where n.user_id = t.assigned_to
          and n.type = 'task_due_soon'
          and n.link = '/tasks/' || t.id::text
          and n.created_at > now() - interval '1 day'
      )
  loop
    perform public.notify_user(
      v_task.assigned_to,
      'Task deadline approaching',
      v_task.title,
      'task_due_soon',
      '/tasks/' || v_task.id::text
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Performance calculation
-- ---------------------------------------------------------------------------
create or replace function public.recalc_employee_performance(
  p_employee_id uuid,
  p_store_id uuid,
  p_start date,
  p_end date
)
returns public.performance_records
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_completed integer;
  v_overdue integer;
  v_submitted integer;
  v_days integer;
  v_late integer;
  v_score numeric(5, 2);
  v_row public.performance_records;
  v_start_ts timestamptz;
  v_end_ts timestamptz;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if not (public.can_manage_store(p_store_id) or auth.uid() = p_employee_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.store_memberships m
    where m.user_id = p_employee_id and m.store_id = p_store_id
  ) then
    raise exception 'NOT_A_STORE_MEMBER' using errcode = 'P0001';
  end if;

  v_start_ts := p_start::timestamp at time zone 'UTC';
  v_end_ts := (p_end + 1)::timestamp at time zone 'UTC';

  select count(*) into v_completed
  from public.tasks
  where assigned_to = p_employee_id
    and store_id = p_store_id
    and status = 'approved'
    and completed_at >= v_start_ts and completed_at < v_end_ts;

  select count(*) into v_overdue
  from public.tasks
  where assigned_to = p_employee_id
    and store_id = p_store_id
    and (
      status = 'overdue'
      or (status in ('new', 'accepted', 'in_progress', 'rejected') and deadline < now())
    )
    and deadline >= v_start_ts and deadline < v_end_ts;

  select count(*) into v_submitted
  from public.task_submissions
  where employee_id = p_employee_id
    and submitted_at >= v_start_ts and submitted_at < v_end_ts;

  select count(*) into v_days
  from public.attendance
  where employee_id = p_employee_id
    and store_id = p_store_id
    and work_date between p_start and p_end;

  select count(*) into v_late
  from public.attendance a
  join public.stores s on s.id = a.store_id
  where a.employee_id = p_employee_id
    and a.store_id = p_store_id
    and a.work_date between p_start and p_end
    and (a.check_in_time at time zone s.timezone)::time
        > s.work_start_time + make_interval(mins =>
            coalesce((select ss.late_grace_minutes from public.system_settings ss where ss.id limit 1), 10));

  -- Documented formula: 70% task reliability + 30% punctuality.
  if (v_completed + v_overdue) = 0 then
    v_score := case when v_days = 0 then 0 else
      round((1 - (v_late::numeric / v_days)) * 30 + 70, 2) end;
  else
    v_score := round(
      (v_completed::numeric / (v_completed + v_overdue)) * 70
      + case when v_days = 0 then 30
             else (1 - (v_late::numeric / v_days)) * 30 end,
      2
    );
  end if;

  v_score := greatest(0, least(100, v_score));

  insert into public.performance_records (
    employee_id, store_id, period_start, period_end,
    completed_tasks, overdue_tasks, submitted_tasks,
    attendance_days, late_days, performance_score
  ) values (
    p_employee_id, p_store_id, p_start, p_end,
    v_completed, v_overdue, v_submitted, v_days, v_late, v_score
  )
  on conflict (employee_id, store_id, period_start, period_end) do update
  set completed_tasks = excluded.completed_tasks,
      overdue_tasks = excluded.overdue_tasks,
      submitted_tasks = excluded.submitted_tasks,
      attendance_days = excluded.attendance_days,
      late_days = excluded.late_days,
      performance_score = excluded.performance_score,
      created_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Audit logging
-- ---------------------------------------------------------------------------
create or replace function public.log_audit(
  p_action text,
  p_entity_type text,
  p_entity_id uuid default null,
  p_store_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if auth.uid() is not null and not public.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), p_store_id, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb))
  returning id into v_id;

  return v_id;
end;
$$;

-- Financial records: audit + approval guard.
create or replace function public.guard_bonus_record()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    if new.status = 'approved' and old.status <> 'approved' then
      new.approved_by := coalesce(new.approved_by, auth.uid());
      new.approved_at := coalesce(new.approved_at, now());
    end if;
    return new;
  end if;

  if not public.can_manage_store(old.store_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if old.status = 'approved' and (
    new.amount <> old.amount or new.employee_id <> old.employee_id or new.reason <> old.reason
  ) then
    raise exception 'Approved adjustments are immutable';
  end if;

  if new.status = 'approved' and old.status <> 'approved' then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;

  return new;
end;
$$;

create trigger bonus_records_guard
  before update on public.bonus_penalty_records
  for each row execute function public.guard_bonus_record();

create or replace function public.audit_bonus_record()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(), new.store_id,
    case when tg_op = 'INSERT' then 'bonus_record.created' else 'bonus_record.updated' end,
    'bonus_penalty_record', new.id,
    jsonb_build_object(
      'status', new.status,
      'amount', new.amount,
      'employee_id', new.employee_id,
      'previous_status', case when tg_op = 'UPDATE' then old.status else null end
    )
  );
  return new;
end;
$$;

create trigger bonus_records_audit
  after insert or update on public.bonus_penalty_records
  for each row execute function public.audit_bonus_record();

-- Audit store lifecycle changes at the database boundary.
create or replace function public.audit_store_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(), new.id,
    case when tg_op = 'INSERT' then 'store.created' else 'store.updated' end,
    'store', new.id,
    jsonb_build_object('name', new.name, 'is_active', new.is_active)
  );
  return new;
end;
$$;

create trigger stores_audit
  after insert or update on public.stores
  for each row execute function public.audit_store_change();

create trigger stores_touch
  before update on public.stores
  for each row execute function public.touch_updated_at();

create trigger plans_touch
  before update on public.plans
  for each row execute function public.touch_updated_at();

create trigger bonus_rules_touch
  before update on public.bonus_penalty_rules
  for each row execute function public.touch_updated_at();

create trigger push_tokens_touch
  before update on public.push_tokens
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.is_store_admin(uuid) to authenticated;
grant execute on function public.is_store_member(uuid) to authenticated;
grant execute on function public.can_access_store(uuid) to authenticated;
grant execute on function public.can_manage_store(uuid) to authenticated;
grant execute on function public.shares_store_with(uuid) to authenticated;
grant execute on function public.is_task_assignee(uuid) to authenticated;
grant execute on function public.can_read_task(uuid) to authenticated;
grant execute on function public.can_manage_task(uuid) to authenticated;
grant execute on function public.is_store_admin_of_user(uuid) to authenticated;
grant execute on function public.is_valid_task_transition(public.task_status, public.task_status) to authenticated;
grant execute on function public.advance_task(uuid, text) to authenticated;
grant execute on function public.submit_task(uuid, text, jsonb) to authenticated;
grant execute on function public.review_task(uuid, boolean, text) to authenticated;
grant execute on function public.check_in(uuid, numeric, numeric, text, text) to authenticated;
grant execute on function public.check_out(uuid, numeric, numeric, text) to authenticated;
grant execute on function public.refresh_overdue_tasks() to authenticated;
grant execute on function public.notify_due_soon_tasks() to authenticated;
grant execute on function public.recalc_employee_performance(uuid, uuid, date, date) to authenticated;
grant execute on function public.log_audit(text, text, uuid, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Privilege hardening
-- ---------------------------------------------------------------------------
-- Supabase's default privileges grant function EXECUTE to anon as well as
-- authenticated. Anonymous callers are never legitimate here, so strip
-- PUBLIC/anon execution from every function in this schema. Trigger functions
-- do not need client EXECUTE privileges to fire; explicit grants above cover
-- the helpers and RPCs that signed-in clients are allowed to invoke.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.try_uuid(text) to authenticated;
grant execute on function public.distance_metres(
  double precision, double precision, double precision, double precision
) to authenticated;
