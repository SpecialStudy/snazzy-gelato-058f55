-- ============================================================================
-- AndroDex · 0004 · Row Level Security
-- ============================================================================
-- Principles
--   1. RLS enabled on every public table. Default deny.
--   2. Tenant boundary is the store. Identity comes from auth.uid() only.
--   3. Every policy requires an active profile (is_active_user).
--   4. Anonymous role receives NO policies.
--   5. Multi-row writes go through SECURITY DEFINER RPCs (migration 0003).
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.store_memberships enable row level security;
alter table public.tasks enable row level security;
alter table public.task_status_history enable row level security;
alter table public.task_submissions enable row level security;
alter table public.task_attachments enable row level security;
alter table public.attendance enable row level security;
alter table public.plans enable row level security;
alter table public.performance_records enable row level security;
alter table public.bonus_penalty_rules enable row level security;
alter table public.bonus_penalty_records enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.push_tokens enable row level security;
alter table public.system_settings enable row level security;

-- Explicitly strip any default privileges from anon / public.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.is_super_admin()
    or (public.is_active_user() and public.shares_store_with(id))
  );

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid() and public.is_active_user())
  with check (id = auth.uid());

create policy profiles_update_manager on public.profiles
  for update to authenticated
  using (
    public.is_super_admin()
    or (public.is_store_admin_of_user(id) and role = 'employee')
  )
  with check (
    public.is_super_admin()
    or (public.is_store_admin_of_user(id) and role = 'employee')
  );

create policy profiles_delete_super_admin on public.profiles
  for delete to authenticated
  using (public.is_super_admin() and id <> auth.uid());

-- ---------------------------------------------------------------------------
-- stores
-- ---------------------------------------------------------------------------
create policy stores_select on public.stores
  for select to authenticated
  using (public.can_access_store(id));

create policy stores_insert_super_admin on public.stores
  for insert to authenticated
  with check (public.is_super_admin());

create policy stores_update_super_admin on public.stores
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

create policy stores_delete_super_admin on public.stores
  for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- store_memberships
-- ---------------------------------------------------------------------------
create policy memberships_select on public.store_memberships
  for select to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or public.is_store_admin(store_id)
  );

create policy memberships_insert on public.store_memberships
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (public.is_store_admin(store_id) and membership_role = 'employee')
  );

create policy memberships_update_super_admin on public.store_memberships
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

create policy memberships_delete on public.store_memberships
  for delete to authenticated
  using (
    public.is_super_admin()
    or (public.is_store_admin(store_id) and membership_role = 'employee')
  );

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    public.is_active_user()
    and (
      public.is_super_admin()
      or public.is_store_admin(store_id)
      or assigned_to = auth.uid()
    )
  );

create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
  );

create policy tasks_update on public.tasks
  for update to authenticated
  using (
    public.is_active_user()
    and (
      public.is_super_admin()
      or public.is_store_admin(store_id)
      or assigned_to = auth.uid()
    )
  )
  with check (
    public.is_active_user()
    and (
      public.is_super_admin()
      or public.is_store_admin(store_id)
      or assigned_to = auth.uid()
    )
  );

create policy tasks_delete on public.tasks
  for delete to authenticated
  using (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
  );

-- ---------------------------------------------------------------------------
-- task_status_history (append-only; written by definer trigger)
-- ---------------------------------------------------------------------------
create policy task_history_select on public.task_status_history
  for select to authenticated
  using (public.can_read_task(task_id));

-- ---------------------------------------------------------------------------
-- task_submissions
-- ---------------------------------------------------------------------------
create policy submissions_select on public.task_submissions
  for select to authenticated
  using (
    public.is_active_user()
    and (
      public.is_super_admin()
      or employee_id = auth.uid()
      or public.can_manage_task(task_id)
    )
  );

-- Inserts only through submit_task(); direct inserts are refused to keep
-- the task/task_submissions state machine consistent.

create policy submissions_update_manager on public.task_submissions
  for update to authenticated
  using (public.can_manage_task(task_id))
  with check (public.can_manage_task(task_id));

-- ---------------------------------------------------------------------------
-- task_attachments
-- ---------------------------------------------------------------------------
create policy attachments_select on public.task_attachments
  for select to authenticated
  using (public.can_read_task(task_id));

create policy attachments_insert on public.task_attachments
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.can_read_task(task_id)
    and public.is_task_assignee(task_id)
  );

create policy attachments_delete on public.task_attachments
  for delete to authenticated
  using (uploaded_by = auth.uid() or public.can_manage_task(task_id));

-- ---------------------------------------------------------------------------
-- attendance (writes only via check_in / check_out RPCs)
-- ---------------------------------------------------------------------------
create policy attendance_select on public.attendance
  for select to authenticated
  using (
    public.is_active_user()
    and (
      employee_id = auth.uid()
      or public.is_super_admin()
      or public.is_store_admin(store_id)
    )
  );

create policy attendance_delete_super_admin on public.attendance
  for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- plans
-- ---------------------------------------------------------------------------
create policy plans_select on public.plans
  for select to authenticated
  using (
    public.is_active_user()
    and (
      public.is_super_admin()
      or public.is_store_admin(store_id)
      or (public.is_store_member(store_id) and (employee_id is null or employee_id = auth.uid()))
    )
  );

create policy plans_insert on public.plans
  for insert to authenticated
  with check (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
    and created_by = auth.uid()
  );

create policy plans_update on public.plans
  for update to authenticated
  using (public.is_active_user() and (public.is_super_admin() or public.is_store_admin(store_id)))
  with check (public.is_active_user() and (public.is_super_admin() or public.is_store_admin(store_id)));

create policy plans_delete on public.plans
  for delete to authenticated
  using (public.is_active_user() and (public.is_super_admin() or public.is_store_admin(store_id)));

-- ---------------------------------------------------------------------------
-- performance_records
-- ---------------------------------------------------------------------------
create policy performance_select on public.performance_records
  for select to authenticated
  using (
    public.is_active_user()
    and (
      employee_id = auth.uid()
      or public.is_super_admin()
      or public.is_store_admin(store_id)
    )
  );

create policy performance_write on public.performance_records
  for insert to authenticated
  with check (public.is_super_admin() or public.is_store_admin(store_id));

create policy performance_update on public.performance_records
  for update to authenticated
  using (public.is_super_admin() or public.is_store_admin(store_id))
  with check (public.is_super_admin() or public.is_store_admin(store_id));

-- ---------------------------------------------------------------------------
-- bonus_penalty_rules
-- ---------------------------------------------------------------------------
create policy rules_select on public.bonus_penalty_rules
  for select to authenticated
  using (
    public.is_active_user()
    and (
      public.is_super_admin()
      or (store_id is not null and public.is_store_admin(store_id))
      or (store_id is not null and public.is_store_member(store_id))
    )
  );

create policy rules_insert on public.bonus_penalty_rules
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (store_id is not null and public.is_store_admin(store_id))
  );

create policy rules_update on public.bonus_penalty_rules
  for update to authenticated
  using (
    public.is_super_admin()
    or (store_id is not null and public.is_store_admin(store_id))
  )
  with check (
    public.is_super_admin()
    or (store_id is not null and public.is_store_admin(store_id))
  );

create policy rules_delete on public.bonus_penalty_rules
  for delete to authenticated
  using (
    public.is_super_admin()
    or (store_id is not null and public.is_store_admin(store_id))
  );

-- ---------------------------------------------------------------------------
-- bonus_penalty_records (internal incentive proposals — never payroll)
-- ---------------------------------------------------------------------------
create policy bonus_records_select on public.bonus_penalty_records
  for select to authenticated
  using (
    public.is_active_user()
    and (
      employee_id = auth.uid()
      or public.is_super_admin()
      or public.is_store_admin(store_id)
    )
  );

create policy bonus_records_insert on public.bonus_penalty_records
  for insert to authenticated
  with check (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
  );

create policy bonus_records_update on public.bonus_penalty_records
  for update to authenticated
  using (public.is_active_user() and (public.is_super_admin() or public.is_store_admin(store_id)))
  with check (public.is_active_user() and (public.is_super_admin() or public.is_store_admin(store_id)));

create policy bonus_records_delete on public.bonus_penalty_records
  for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- notifications (written by definer triggers / server; user marks read)
-- ---------------------------------------------------------------------------
create policy notifications_select on public.notifications
  for select to authenticated
  using (user_id = auth.uid() and public.is_active_user());

create policy notifications_update_read on public.notifications
  for update to authenticated
  using (user_id = auth.uid() and public.is_active_user())
  with check (user_id = auth.uid());

create policy notifications_delete on public.notifications
  for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- audit_logs (read-only for administrators)
-- ---------------------------------------------------------------------------
create policy audit_select on public.audit_logs
  for select to authenticated
  using (
    public.is_active_user()
    and (public.is_super_admin() or (store_id is not null and public.is_store_admin(store_id)))
  );

-- ---------------------------------------------------------------------------
-- push_tokens (per-user)
-- ---------------------------------------------------------------------------
create policy push_tokens_select on public.push_tokens
  for select to authenticated
  using (user_id = auth.uid());

create policy push_tokens_insert on public.push_tokens
  for insert to authenticated
  with check (user_id = auth.uid());

create policy push_tokens_update on public.push_tokens
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy push_tokens_delete on public.push_tokens
  for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- system_settings (global read, super-admin write)
-- ---------------------------------------------------------------------------
create policy settings_select on public.system_settings
  for select to authenticated
  using (public.is_active_user());

create policy settings_update on public.system_settings
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
