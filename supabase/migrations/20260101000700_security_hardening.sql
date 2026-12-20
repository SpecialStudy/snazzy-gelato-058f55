-- ============================================================================
-- AndroDex · 0008 · Security hardening
-- ============================================================================
-- Backward-compatible, additive hardening:
--   * Tightens store-admin identity checks and active-user RLS gaps.
--   * Authorizes log_audit() so callers cannot forge arbitrary/store audit rows.
--   * Enforces geofence, coordinate and photo-path validation on check-in and
--     check-out and adds an explicit, audited admin override RPC.
--   * Enforces bonus/penalty proposal workflow, separation of duties and
--     immutable decided records via a dedicated review RPC + triggers.
--   * Fixes performance period boundaries to use each store's IANA timezone
--     and scopes submitted-task counts to the store.
--   * Audits storage uploads/deletions through a validated RPC.
--   * Revokes client EXECUTE from trigger-only functions and re-grants only
--     the intended helpers/RPCs.
--
-- Repeatable: uses IF NOT EXISTS / CREATE OR REPLACE / DROP ... IF EXISTS.
-- No existing data is deleted or rewritten; legacy attendance rows keep NULL
-- geofence-result columns until a new action is recorded.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Schema additions
-- ---------------------------------------------------------------------------
alter table public.attendance
  add column if not exists check_in_geofence_result text,
  add column if not exists check_out_geofence_result text,
  add column if not exists check_out_override_by uuid references public.profiles (id),
  add column if not exists check_out_override_at timestamptz,
  add column if not exists check_out_override_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'attendance_check_in_geofence_result_check'
      and conrelid = 'public.attendance'::regclass
  ) then
    alter table public.attendance
      add constraint attendance_check_in_geofence_result_check
      check (check_in_geofence_result is null
             or check_in_geofence_result in ('inside', 'outside', 'not_configured'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'attendance_check_out_geofence_result_check'
      and conrelid = 'public.attendance'::regclass
  ) then
    alter table public.attendance
      add constraint attendance_check_out_geofence_result_check
      check (check_out_geofence_result is null
             or check_out_geofence_result in ('inside', 'outside', 'not_configured', 'overridden'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'attendance_override_consistency_check'
      and conrelid = 'public.attendance'::regclass
  ) then
    alter table public.attendance
      add constraint attendance_override_consistency_check
      check (
        (check_out_override_by is null
          and check_out_override_at is null
          and check_out_override_reason is null
          and check_out_geofence_result is distinct from 'overridden')
        or
        (check_out_override_by is not null
          and check_out_override_at is not null
          and check_out_override_reason is not null
          and char_length(btrim(check_out_override_reason)) between 5 and 1000
          and check_out_geofence_result = 'overridden')
      );
  end if;
end $$;

alter table public.bonus_penalty_records
  add column if not exists decided_by uuid references public.profiles (id) on delete set null,
  add column if not exists decided_at timestamptz,
  add column if not exists decision_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'bonus_records_decision_reason_len'
      and conrelid = 'public.bonus_penalty_records'::regclass
  ) then
    alter table public.bonus_penalty_records
      add constraint bonus_records_decision_reason_len
      check (decision_reason is null or char_length(decision_reason) <= 2000);
  end if;
end $$;

-- Backfill decision metadata for already-approved legacy records so the audit
-- trail remains readable after adding the columns.
update public.bonus_penalty_records
set decided_by = approved_by,
    decided_at = approved_at
where status = 'approved'
  and decided_by is null
  and decided_at is null;

-- ---------------------------------------------------------------------------
-- 2. Authorization helper hardening
-- ---------------------------------------------------------------------------
create or replace function public.is_store_admin(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_active_user()
    and coalesce(public.current_profile_role() = 'store_admin', false)
    and exists (
      select 1
      from public.store_memberships m
      where m.user_id = auth.uid()
        and m.store_id = p_store_id
        and m.membership_role = 'store_admin'
    );
$$;

create or replace function public.is_store_admin_of_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_active_user()
    and coalesce(public.current_profile_role() = 'store_admin', false)
    and exists (
      select 1
      from public.store_memberships target
      join public.store_memberships admin on admin.store_id = target.store_id
      where target.user_id = p_user_id
        and admin.user_id = auth.uid()
        and admin.membership_role = 'store_admin'
    );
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

create or replace function public.can_manage_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_active_user() and exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and (public.is_super_admin() or public.is_store_admin(t.store_id))
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Row Level Security tightening (idempotent policy replacement)
-- ---------------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or (
      public.is_active_user()
      and (public.is_super_admin() or public.shares_store_with(id))
    )
  );

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid() and public.is_active_user())
  with check (id = auth.uid() and public.is_active_user());

drop policy if exists memberships_select on public.store_memberships;
create policy memberships_select on public.store_memberships
  for select to authenticated
  using (
    public.is_active_user()
    and (
      public.is_super_admin()
      or user_id = auth.uid()
      or public.is_store_admin(store_id)
    )
  );

drop policy if exists notifications_update_read on public.notifications;
create policy notifications_update_read on public.notifications
  for update to authenticated
  using (user_id = auth.uid() and public.is_active_user())
  with check (user_id = auth.uid() and public.is_active_user());

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete to authenticated
  using (user_id = auth.uid() and public.is_active_user());

drop policy if exists attachments_delete on public.task_attachments;
create policy attachments_delete on public.task_attachments
  for delete to authenticated
  using (
    public.is_active_user()
    and (uploaded_by = auth.uid() or public.can_manage_task(task_id))
  );

-- Direct client edits to submissions are removed: submit_task() and
-- review_task() (SECURITY DEFINER) are the only write paths, so approval
-- cannot be forged or skipped by updating task_submissions directly.
drop policy if exists submissions_update_manager on public.task_submissions;

drop policy if exists performance_write on public.performance_records;
create policy performance_write on public.performance_records
  for insert to authenticated
  with check (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
  );

drop policy if exists performance_update on public.performance_records;
create policy performance_update on public.performance_records
  for update to authenticated
  using (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
  )
  with check (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
  );

drop policy if exists attendance_delete_super_admin on public.attendance;
create policy attendance_delete_super_admin on public.attendance
  for delete to authenticated
  using (public.is_active_user() and public.is_super_admin());

drop policy if exists rules_insert on public.bonus_penalty_rules;
create policy rules_insert on public.bonus_penalty_rules
  for insert to authenticated
  with check (
    public.is_active_user()
    and (public.is_super_admin() or (store_id is not null and public.is_store_admin(store_id)))
  );

drop policy if exists rules_update on public.bonus_penalty_rules;
create policy rules_update on public.bonus_penalty_rules
  for update to authenticated
  using (
    public.is_active_user()
    and (public.is_super_admin() or (store_id is not null and public.is_store_admin(store_id)))
  )
  with check (
    public.is_active_user()
    and (public.is_super_admin() or (store_id is not null and public.is_store_admin(store_id)))
  );

drop policy if exists rules_delete on public.bonus_penalty_rules;
create policy rules_delete on public.bonus_penalty_rules
  for delete to authenticated
  using (
    public.is_active_user()
    and (public.is_super_admin() or (store_id is not null and public.is_store_admin(store_id)))
  );

drop policy if exists bonus_records_insert on public.bonus_penalty_records;
create policy bonus_records_insert on public.bonus_penalty_records
  for insert to authenticated
  with check (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
    and status = 'proposed'
    and created_by = auth.uid()
    and approved_by is null
    and approved_at is null
    and decided_by is null
    and decided_at is null
    and decision_reason is null
  );

-- Direct client updates may only edit still-proposed drafts; any decision must
-- go through review_bonus_record() (SECURITY DEFINER, bypasses RLS).
drop policy if exists bonus_records_update on public.bonus_penalty_records;
create policy bonus_records_update on public.bonus_penalty_records
  for update to authenticated
  using (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
    and status = 'proposed'
  )
  with check (
    public.is_active_user()
    and (public.is_super_admin() or public.is_store_admin(store_id))
    and status = 'proposed'
    and approved_by is null
    and approved_at is null
    and decided_by is null
    and decided_at is null
    and decision_reason is null
  );

drop policy if exists bonus_records_delete on public.bonus_penalty_records;
create policy bonus_records_delete on public.bonus_penalty_records
  for delete to authenticated
  using (public.is_active_user() and public.is_super_admin() and status <> 'approved');

drop policy if exists push_tokens_select on public.push_tokens;
create policy push_tokens_select on public.push_tokens
  for select to authenticated
  using (user_id = auth.uid() and public.is_active_user());

drop policy if exists push_tokens_insert on public.push_tokens;
create policy push_tokens_insert on public.push_tokens
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_user());

drop policy if exists push_tokens_update on public.push_tokens;
create policy push_tokens_update on public.push_tokens
  for update to authenticated
  using (user_id = auth.uid() and public.is_active_user())
  with check (user_id = auth.uid() and public.is_active_user());

drop policy if exists push_tokens_delete on public.push_tokens;
create policy push_tokens_delete on public.push_tokens
  for delete to authenticated
  using (user_id = auth.uid() and public.is_active_user());

-- ---------------------------------------------------------------------------
-- 4. Audit logging authorization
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
  v_action text := btrim(coalesce(p_action, ''));
  v_entity_type text := btrim(coalesce(p_entity_type, ''));
  v_metadata jsonb := coalesce(p_metadata, '{}'::jsonb);
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if not public.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_action = '' or char_length(v_action) > 100 then
    raise exception 'INVALID_AUDIT_ACTION' using errcode = '22023';
  end if;
  if v_entity_type = '' or char_length(v_entity_type) > 100 then
    raise exception 'INVALID_AUDIT_ENTITY' using errcode = '22023';
  end if;
  if jsonb_typeof(v_metadata) <> 'object' then
    raise exception 'INVALID_AUDIT_METADATA' using errcode = '22023';
  end if;
  if octet_length(v_metadata::text) > 8000 then
    raise exception 'INVALID_AUDIT_METADATA' using errcode = '22023';
  end if;

  if p_store_id is not null then
    if not exists (select 1 from public.stores where id = p_store_id) then
      raise exception 'INVALID_AUDIT_STORE' using errcode = '22023';
    end if;

    if public.can_manage_store(p_store_id) then
      -- Store/super admins may log events for stores they manage.
      null;
    elsif v_action in ('task.accepted', 'task.started', 'task.submitted')
      and v_entity_type = 'task'
      and p_entity_id is not null
      and exists (
        select 1 from public.tasks t
        where t.id = p_entity_id
          and t.store_id = p_store_id
          and t.assigned_to = auth.uid()
      )
    then
      -- Employees may log workflow events for tasks assigned to them.
      null;
    else
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  else
    if public.is_super_admin() then
      null;
    elsif v_action in ('profile.updated', 'password.changed')
      and v_entity_type = 'profile'
      and (p_entity_id is null or p_entity_id = auth.uid())
    then
      -- Self-service profile/password events are global and self-attributed.
      null;
    elsif v_action in ('task.accepted', 'task.started')
      and v_entity_type = 'task'
      and p_entity_id is not null
      and exists (
        select 1 from public.tasks t
        where t.id = p_entity_id
          and t.assigned_to = auth.uid()
      )
    then
      -- Employee task workflow events are logged globally by the app.
      null;
    else
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;

  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), p_store_id, v_action, v_entity_type, p_entity_id, v_metadata)
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Attendance: check-in / check-out validation + explicit override
-- ---------------------------------------------------------------------------
create or replace function public.is_valid_attendance_photo_path(
  p_path text,
  p_store_id uuid,
  p_employee_id uuid
)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select p_path ~* (
    '^' || p_store_id::text || '/' || p_employee_id::text ||
    '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
  );
$$;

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
  v_geofence text;
  v_tz text;
  v_photo text := nullif(btrim(coalesce(p_photo_path, '')), '');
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
  v_tz := coalesce(nullif(btrim(v_store.timezone), ''), 'UTC');
  if not exists (select 1 from pg_timezone_names where name = v_tz) then
    raise exception 'INVALID_TIMEZONE' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.store_memberships
    where user_id = auth.uid() and store_id = p_store_id
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if (p_lat is null) <> (p_lng is null) then
    raise exception 'INVALID_COORDINATES' using errcode = '22023';
  end if;
  if p_lat is not null and (
    p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180
  ) then
    raise exception 'INVALID_COORDINATES' using errcode = '22023';
  end if;

  if v_photo is not null
     and not public.is_valid_attendance_photo_path(v_photo, p_store_id, auth.uid()) then
    raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
  end if;

  v_today := (now() at time zone v_tz)::date;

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
    v_geofence := 'inside';
  else
    v_geofence := 'not_configured';
  end if;

  insert into public.attendance (
    employee_id, store_id, work_date, check_in_time,
    check_in_latitude, check_in_longitude, check_in_distance_m,
    check_in_photo_path, check_in_geofence_result, notes
  ) values (
    auth.uid(), p_store_id, v_today, now(),
    p_lat, p_lng, v_distance,
    v_photo, v_geofence, nullif(btrim(coalesce(p_notes, '')), '')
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
  v_geofence text;
  v_photo text := nullif(btrim(coalesce(p_photo_path, '')), '');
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
  if not found then
    raise exception 'STORE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if not v_store.is_active then
    raise exception 'STORE_INACTIVE' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.store_memberships
    where user_id = auth.uid() and store_id = v_row.store_id
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if (p_lat is null) <> (p_lng is null) then
    raise exception 'INVALID_COORDINATES' using errcode = '22023';
  end if;
  if p_lat is not null and (
    p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180
  ) then
    raise exception 'INVALID_COORDINATES' using errcode = '22023';
  end if;

  if v_photo is not null
     and not public.is_valid_attendance_photo_path(v_photo, v_row.store_id, auth.uid()) then
    raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
  end if;

  if v_store.latitude is not null and v_store.longitude is not null then
    if p_lat is null or p_lng is null then
      raise exception 'LOCATION_REQUIRED' using errcode = '22023';
    end if;
    v_distance := round(public.distance_metres(
      p_lat::double precision, p_lng::double precision,
      v_store.latitude::double precision, v_store.longitude::double precision
    ))::integer;
    if v_distance > v_store.geofence_radius_m + 50 then
      raise exception 'OUTSIDE_GEOFENCE' using errcode = 'P0001';
    end if;
    v_geofence := 'inside';
  else
    v_geofence := 'not_configured';
  end if;

  update public.attendance
  set check_out_time = now(),
      check_out_latitude = p_lat,
      check_out_longitude = p_lng,
      check_out_distance_m = v_distance,
      check_out_photo_path = v_photo,
      check_out_geofence_result = v_geofence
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

create or replace function public.override_check_out(
  p_attendance_id uuid,
  p_reason text,
  p_lat numeric default null,
  p_lng numeric default null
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
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_row from public.attendance
  where id = p_attendance_id for update;
  if not found then
    raise exception 'ATTENDANCE_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_store from public.stores where id = v_row.store_id;
  if not found then
    raise exception 'STORE_NOT_FOUND' using errcode = 'P0002';
  end if;

  if not public.can_manage_store(v_row.store_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.employee_id = auth.uid() then
    raise exception 'SELF_OVERRIDE_FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.check_out_time is not null then
    raise exception 'ALREADY_CHECKED_OUT' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 1000 then
    raise exception 'OVERRIDE_REASON_REQUIRED' using errcode = '22023';
  end if;

  if (p_lat is null) <> (p_lng is null) then
    raise exception 'INVALID_COORDINATES' using errcode = '22023';
  end if;
  if p_lat is not null and (
    p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180
  ) then
    raise exception 'INVALID_COORDINATES' using errcode = '22023';
  end if;
  if p_lat is not null and p_lng is not null
     and v_store.latitude is not null and v_store.longitude is not null then
    v_distance := round(public.distance_metres(
      p_lat::double precision, p_lng::double precision,
      v_store.latitude::double precision, v_store.longitude::double precision
    ))::integer;
  end if;

  update public.attendance
  set check_out_time = now(),
      check_out_latitude = p_lat,
      check_out_longitude = p_lng,
      check_out_distance_m = v_distance,
      check_out_geofence_result = 'overridden',
      check_out_override_by = auth.uid(),
      check_out_override_at = now(),
      check_out_override_reason = v_reason
  where id = p_attendance_id
  returning * into v_row;

  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    v_row.store_id,
    'attendance.checkout_overridden',
    'attendance',
    v_row.id,
    jsonb_build_object(
      'employee_id', v_row.employee_id,
      'reason', v_reason,
      'latitude', p_lat,
      'longitude', p_lng,
      'distance_m', v_distance
    )
  );

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Bonus / penalty workflow
-- ---------------------------------------------------------------------------
create or replace function public.guard_bonus_record()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  -- Trusted server-side code (SECURITY DEFINER RPCs run as owner, service
  -- role) may insert seed/system rows, but decided records remain immutable.
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    if tg_op = 'UPDATE' and old.status <> 'proposed' then
      raise exception 'ADJUSTMENT_IMMUTABLE' using errcode = '22023';
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.can_manage_store(new.store_id) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    if new.status <> 'proposed'
       or new.approved_by is not null
       or new.approved_at is not null
       or new.decided_by is not null
       or new.decided_at is not null
       or new.decision_reason is not null then
      raise exception 'ADJUSTMENTS_MUST_START_PROPOSED' using errcode = '22023';
    end if;
    if new.created_by is distinct from auth.uid() then
      raise exception 'INVALID_CREATED_BY' using errcode = '22023';
    end if;
    if not exists (
      select 1
      from public.profiles p
      join public.store_memberships m on m.user_id = p.id
      where p.id = new.employee_id
        and p.is_active
        and p.role = 'employee'
        and m.store_id = new.store_id
        and m.membership_role = 'employee'
    ) then
      raise exception 'EMPLOYEE_NOT_IN_STORE' using errcode = '22023';
    end if;
    if new.rule_id is not null and not exists (
      select 1 from public.bonus_penalty_rules r
      where r.id = new.rule_id
        and (r.store_id is null or r.store_id = new.store_id)
    ) then
      raise exception 'RULE_STORE_MISMATCH' using errcode = '22023';
    end if;
    return new;
  end if;

  -- UPDATE by a client: only still-proposed drafts may be edited in place.
  if not public.can_manage_store(old.store_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if new.store_id <> old.store_id
     or new.employee_id <> old.employee_id
     or new.rule_id is distinct from old.rule_id
     or new.created_by is distinct from old.created_by
     or new.created_at <> old.created_at then
    raise exception 'ADJUSTMENT_IMMUTABLE' using errcode = '22023';
  end if;

  if old.status <> 'proposed' then
    raise exception 'ADJUSTMENT_IMMUTABLE' using errcode = '22023';
  end if;

  if new.status <> old.status then
    raise exception 'ADJUSTMENTS_REQUIRE_REVIEW_RPC' using errcode = '22023';
  end if;
  if new.approved_by is distinct from old.approved_by
     or new.approved_at is distinct from old.approved_at
     or new.decided_by is distinct from old.decided_by
     or new.decided_at is distinct from old.decided_at
     or new.decision_reason is distinct from old.decision_reason then
    raise exception 'ADJUSTMENTS_REQUIRE_REVIEW_RPC' using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists bonus_records_guard on public.bonus_penalty_records;
create trigger bonus_records_guard
  before insert or update on public.bonus_penalty_records
  for each row execute function public.guard_bonus_record();

create or replace function public.review_bonus_record(
  p_record_id uuid,
  p_decision text,
  p_reason text default null
)
returns public.bonus_penalty_records
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.bonus_penalty_records;
  v_decision text := lower(btrim(coalesce(p_decision, '')));
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_now timestamptz := now();
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if v_decision in ('approve') then
    v_decision := 'approved';
  elsif v_decision in ('reject') then
    v_decision := 'rejected';
  end if;
  if v_decision not in ('approved', 'rejected') then
    raise exception 'INVALID_DECISION' using errcode = '22023';
  end if;

  select * into v_row from public.bonus_penalty_records
  where id = p_record_id for update;

  if not found then
    raise exception 'ADJUSTMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.can_manage_store(v_row.store_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.status <> 'proposed' then
    raise exception 'ADJUSTMENT_ALREADY_DECIDED' using errcode = 'P0001';
  end if;
  if v_row.employee_id = auth.uid() or v_row.created_by = auth.uid() then
    raise exception 'SELF_APPROVAL_FORBIDDEN' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 2000 then
    raise exception 'DECISION_REASON_REQUIRED' using errcode = '22023';
  end if;

  update public.bonus_penalty_records
  set status = v_decision::public.adjustment_status,
      approved_by = case when v_decision = 'approved' then auth.uid() else null end,
      approved_at = case when v_decision = 'approved' then v_now else null end,
      decided_by = auth.uid(),
      decided_at = v_now,
      decision_reason = v_reason
  where id = p_record_id
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.audit_bonus_record()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_action text;
  v_previous public.adjustment_status;
begin
  if tg_op = 'INSERT' then
    v_action := 'bonus_record.created';
    v_previous := null;
  else
    v_previous := old.status;
    if old.status is distinct from new.status and new.status = 'approved' then
      v_action := 'bonus_record.approved';
    elsif old.status is distinct from new.status and new.status = 'rejected' then
      v_action := 'bonus_record.rejected';
    elsif old.status is distinct from new.status then
      v_action := 'bonus_record.status_changed';
    else
      v_action := 'bonus_record.updated';
    end if;
  end if;

  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    new.store_id,
    v_action,
    'bonus_penalty_record',
    new.id,
    jsonb_build_object(
      'status', new.status,
      'amount', new.amount,
      'employee_id', new.employee_id,
      'previous_status', v_previous,
      'approved_by', new.approved_by,
      'decided_by', new.decided_by,
      'decision_reason', new.decision_reason
    )
  );
  return new;
end;
$$;

drop trigger if exists bonus_records_audit on public.bonus_penalty_records;
create trigger bonus_records_audit
  after insert or update on public.bonus_penalty_records
  for each row execute function public.audit_bonus_record();

-- ---------------------------------------------------------------------------
-- 7. Performance calculation — store timezone boundaries + store-scoped data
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
  v_store public.stores;
  v_tz text;
  v_start_ts timestamptz;
  v_end_ts timestamptz;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if not (
    public.can_manage_store(p_store_id)
    or (p_employee_id = auth.uid() and public.is_store_member(p_store_id))
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_start > p_end then
    raise exception 'INVALID_PERIOD' using errcode = '22023';
  end if;

  select * into v_store from public.stores s where s.id = p_store_id;
  if not found then
    raise exception 'STORE_NOT_FOUND' using errcode = 'P0002';
  end if;
  v_tz := coalesce(nullif(btrim(v_store.timezone), ''), 'UTC');
  if not exists (select 1 from pg_timezone_names where name = v_tz) then
    raise exception 'INVALID_TIMEZONE' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.store_memberships m
    where m.user_id = p_employee_id and m.store_id = p_store_id
  ) then
    raise exception 'NOT_A_STORE_MEMBER' using errcode = 'P0001';
  end if;

  -- Convert local store calendar boundaries to exact UTC instants; this
  -- handles DST-short/long days and month/year boundaries correctly.
  v_start_ts := (p_start::timestamp at time zone v_tz);
  v_end_ts := ((p_end + 1)::timestamp at time zone v_tz);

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
  from public.task_submissions ts
  join public.tasks t on t.id = ts.task_id
  where ts.employee_id = p_employee_id
    and t.store_id = p_store_id
    and ts.submitted_at >= v_start_ts and ts.submitted_at < v_end_ts;

  select count(*) into v_days
  from public.attendance
  where employee_id = p_employee_id
    and store_id = p_store_id
    and work_date between p_start and p_end;

  select count(*) into v_late
  from public.attendance a
  where a.employee_id = p_employee_id
    and a.store_id = p_store_id
    and a.work_date between p_start and p_end
    and (a.check_in_time at time zone v_tz)::time
        > v_store.work_start_time + make_interval(mins =>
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
-- 8. Storage audit helper + storage policy fix
-- ---------------------------------------------------------------------------
create or replace function public.log_storage_event(
  p_bucket text,
  p_path text,
  p_action text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_parts text[];
  v_store_id uuid;
  v_owner_id uuid;
  v_file text;
  v_ext text;
  v_allowed_ext text[];
  v_id uuid;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if p_action not in ('storage.uploaded', 'storage.deleted') then
    raise exception 'INVALID_STORAGE_ACTION' using errcode = '22023';
  end if;
  if p_bucket not in ('task-evidence', 'attendance-photos', 'avatars') then
    raise exception 'INVALID_STORAGE_BUCKET' using errcode = '22023';
  end if;
  if p_path is null or p_path = '' or p_path like '%..%' then
    raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
  end if;

  v_parts := string_to_array(p_path, '/');

  if p_bucket in ('task-evidence', 'attendance-photos') then
    if array_length(v_parts, 1) <> 3 then
      raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
    end if;
    v_store_id := public.try_uuid(v_parts[1]);
    v_owner_id := public.try_uuid(v_parts[2]);
    if v_store_id is null or v_owner_id is null or v_owner_id <> auth.uid() then
      -- Admins may delete/audit another member's evidence; uploads must be own.
      if not (p_action = 'storage.deleted' and v_store_id is not null
              and (public.is_store_admin(v_store_id) or public.is_super_admin())) then
        raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
      end if;
    end if;
    if not (public.is_super_admin() or public.is_store_admin(v_store_id)
            or public.is_store_member(v_store_id)) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    v_allowed_ext := case when p_bucket = 'attendance-photos'
      then array['jpg', 'jpeg', 'png', 'webp']
      else array['jpg', 'jpeg', 'png', 'webp', 'heic', 'pdf'] end;
    v_file := v_parts[3];
  elsif p_bucket = 'avatars' then
    if array_length(v_parts, 1) <> 2 then
      raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
    end if;
    v_owner_id := public.try_uuid(v_parts[1]);
    if v_owner_id is null then
      raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
    end if;
    if v_owner_id <> auth.uid()
       and not (p_action = 'storage.deleted' and public.is_super_admin()) then
      raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
    end if;
    v_allowed_ext := array['jpg', 'jpeg', 'png', 'webp'];
    v_file := v_parts[2];
  end if;

  v_ext := lower(split_part(v_file, '.', 2));
  if split_part(v_file, '.', 1) = ''
     or public.try_uuid(split_part(v_file, '.', 1)) is null
     or split_part(v_file, '.', 3) <> ''
     or not (v_ext = any (v_allowed_ext)) then
    raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
  end if;

  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    v_store_id,
    p_action,
    'storage_object',
    public.try_uuid(split_part(v_file, '.', 1)),
    jsonb_build_object('bucket', p_bucket, 'path', p_path, 'owner_id', v_owner_id)
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Strict bucket path shape (also rejects traversal, double extensions and
-- unsupported extensions). Called from storage.objects RLS.
create or replace function public.is_valid_storage_path(p_bucket text, p_name text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(
    case p_bucket
      when 'task-evidence' then p_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic|pdf)$'
      when 'attendance-photos' then p_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
      when 'avatars' then p_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
      else false
    end,
    false
  );
$$;

-- Task attachment pointer must match the task's store and the uploader's
-- prefix, with a safe extension.
create or replace function public.is_valid_task_attachment_path(p_task_id uuid, p_path text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and t.assigned_to = auth.uid()
      and p_path ~* (
        '^' || t.store_id::text || '/' || auth.uid()::text ||
        '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic|pdf)$'
      )
  );
$$;

create or replace function public.validate_task_attachment_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.uploaded_by is null or not exists (
    select 1
    from public.tasks t
    where t.id = new.task_id
      and new.storage_path ~* (
        '^' || t.store_id::text || '/' || new.uploaded_by::text ||
        '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic|pdf)$'
      )
  ) then
    raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists task_attachments_validate_path on public.task_attachments;
create trigger task_attachments_validate_path
  before insert or update of storage_path, task_id, uploaded_by on public.task_attachments
  for each row execute function public.validate_task_attachment_write();

-- Attachment metadata pointers inserted directly by a client must be valid.
drop policy if exists attachments_insert on public.task_attachments;
create policy attachments_insert on public.task_attachments
  for insert to authenticated
  with check (
    public.is_active_user()
    and uploaded_by = auth.uid()
    and public.can_read_task(task_id)
    and public.is_task_assignee(task_id)
    and public.is_valid_task_attachment_path(task_id, storage_path)
  );

-- ---------------------------------------------------------------------------
-- Storage bucket policies: strict path shape + active membership/role
-- ---------------------------------------------------------------------------
drop policy if exists "task_evidence_select" on storage.objects;
create policy "task_evidence_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-evidence'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and (
      public.is_super_admin()
      or public.is_store_admin(public.storage_path_store_id(name))
      or (
        public.storage_path_segment(name, 2) = auth.uid()::text
        and public.is_store_member(public.storage_path_store_id(name))
      )
    )
  );

drop policy if exists "task_evidence_insert" on storage.objects;
create policy "task_evidence_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-evidence'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and public.storage_path_segment(name, 2) = auth.uid()::text
    and (
      public.is_super_admin()
      or public.is_store_member(public.storage_path_store_id(name))
    )
  );

drop policy if exists "task_evidence_delete" on storage.objects;
create policy "task_evidence_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'task-evidence'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and (
      public.is_super_admin()
      or public.is_store_admin(public.storage_path_store_id(name))
      or (
        public.storage_path_segment(name, 2) = auth.uid()::text
        and public.is_store_member(public.storage_path_store_id(name))
      )
    )
  );

drop policy if exists "attendance_photos_select" on storage.objects;
create policy "attendance_photos_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attendance-photos'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and (
      public.is_super_admin()
      or public.is_store_admin(public.storage_path_store_id(name))
      or (
        public.storage_path_segment(name, 2) = auth.uid()::text
        and public.is_store_member(public.storage_path_store_id(name))
      )
    )
  );

drop policy if exists "attendance_photos_insert" on storage.objects;
create policy "attendance_photos_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attendance-photos'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and public.storage_path_segment(name, 2) = auth.uid()::text
    and (
      public.is_super_admin()
      or public.is_store_member(public.storage_path_store_id(name))
    )
  );

drop policy if exists "attendance_photos_delete" on storage.objects;
create policy "attendance_photos_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'attendance-photos'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and (
      public.is_super_admin()
      or public.is_store_admin(public.storage_path_store_id(name))
      or (
        public.storage_path_segment(name, 2) = auth.uid()::text
        and public.is_store_member(public.storage_path_store_id(name))
      )
    )
  );

drop policy if exists "avatars_select" on storage.objects;
create policy "avatars_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and (
      public.storage_path_segment(name, 1) = auth.uid()::text
      or public.is_super_admin()
    )
  );

drop policy if exists "avatars_insert" on storage.objects;
create policy "avatars_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and public.storage_path_segment(name, 1) = auth.uid()::text
  );

drop policy if exists "avatars_update" on storage.objects;
create policy "avatars_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and public.storage_path_segment(name, 1) = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and public.storage_path_segment(name, 1) = auth.uid()::text
  );

drop policy if exists "avatars_delete" on storage.objects;
create policy "avatars_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and public.is_active_user()
    and public.is_valid_storage_path(bucket_id, name)
    and (
      public.storage_path_segment(name, 1) = auth.uid()::text
      or public.is_super_admin()
    )
  );

-- ---------------------------------------------------------------------------
-- 9. Privilege hygiene: revoke everything from clients, grant exact surface
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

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
grant execute on function public.try_uuid(text) to authenticated;
grant execute on function public.distance_metres(
  double precision, double precision, double precision, double precision
) to authenticated;
grant execute on function public.storage_path_segment(text, integer) to authenticated;
grant execute on function public.storage_path_store_id(text) to authenticated;
grant execute on function public.storage_object_store_id(text) to authenticated;
grant execute on function public.is_valid_storage_path(text, text) to authenticated;
grant execute on function public.is_valid_task_attachment_path(uuid, text) to authenticated;

grant execute on function public.advance_task(uuid, text) to authenticated;
grant execute on function public.submit_task(uuid, text, jsonb) to authenticated;
grant execute on function public.review_task(uuid, boolean, text) to authenticated;
grant execute on function public.check_in(uuid, numeric, numeric, text, text) to authenticated;
grant execute on function public.check_out(uuid, numeric, numeric, text) to authenticated;
grant execute on function public.override_check_out(uuid, text, numeric, numeric) to authenticated;
grant execute on function public.refresh_overdue_tasks() to authenticated;
grant execute on function public.notify_due_soon_tasks() to authenticated;
grant execute on function public.recalc_employee_performance(uuid, uuid, date, date) to authenticated;
grant execute on function public.log_audit(text, text, uuid, uuid, jsonb) to authenticated;
grant execute on function public.log_storage_event(text, text, text) to authenticated;
grant execute on function public.review_bonus_record(uuid, text, text) to authenticated;
