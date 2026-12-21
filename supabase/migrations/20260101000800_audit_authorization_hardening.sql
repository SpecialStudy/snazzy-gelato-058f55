-- ============================================================================
-- AndroDex — 0009 — Audit authorization, task evidence and storage hardening
-- ============================================================================
-- Additive and repeatable hardening for the findings left open after 0008:
--
--   * Audit action/entity allow-list catalog (`audit_action_catalog`).
--   * `log_audit()` now rejects uncatalogued actions, mismatched entity types,
--     missing entity ids and out-of-scope store/global attribution. Scope
--     rules mirror `src/lib/audit-policy.ts`.
--   * Audit triggers for direct RLS writes on plans, bonus/penalty rules,
--     store memberships, attendance and profile deletions, plus bonus record
--     deletion. Triggers are skipped when `auth.uid()` is null (seed/migration
--     and service-role administrative scripts) to stay idempotent and avoid
--     duplicate/null-actor rows; app-level flows keep their explicit audit.
--   * `submit_task()` requires at least one attachment, validates every
--     attachment (path shape, MIME/extension consistency, size, safe file
--     name, duplicates) and verifies that the uploaded object really exists
--     in the private `task-evidence` bucket. Direct client inserts into
--     `task_attachments` are removed (RPC only).
--   * `validate_task_write()` no longer lets employees set `submitted`
--     directly; admins can only move to `submitted` when a pending submission
--     exists. `task_submissions` updates go through `review_task()` only.
--   * Storage writes are server-only: client INSERT/UPDATE/DELETE policies on
--     `storage.objects` are dropped for all three buckets (SELECT policies
--     remain for signed URL reads). `log_storage_event()` verifies the object
--     actually exists before recording upload/delete, so fabricated storage
--     audit rows are rejected.
--
-- Repeatable: IF EXISTS / CREATE OR REPLACE / DROP ... IF EXISTS. No existing
-- data is deleted or rewritten.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Audit action / entity allow-list catalog
-- ---------------------------------------------------------------------------
create table if not exists public.audit_action_catalog (
  action text primary key check (action = btrim(action) and char_length(action) between 1 and 100),
  entity_type text not null check (char_length(entity_type) between 1 and 100),
  scope text not null check (scope in (
    'self', 'global', 'store', 'task_employee', 'store_or_global_super', 'system', 'storage'
  )),
  require_entity_id boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.audit_action_catalog enable row level security;

insert into public.audit_action_catalog (action, entity_type, scope, require_entity_id)
values
  ('profile.updated', 'profile', 'self', false),
  ('profile.deleted', 'profile', 'system', false),
  ('password.changed', 'profile', 'self', false),
  ('settings.updated', 'system_settings', 'global', false),
  ('performance.recalculated', 'performance', 'store', false),
  ('task.created', 'task', 'store', true),
  ('task.updated', 'task', 'store', true),
  ('task.cancelled', 'task', 'store', true),
  ('task.approved', 'task', 'store', true),
  ('task.rejected', 'task', 'store', true),
  ('task.accepted', 'task', 'task_employee', true),
  ('task.started', 'task', 'task_employee', true),
  ('task.submitted', 'task', 'task_employee', true),
  ('employee.created', 'profile', 'store_or_global_super', false),
  ('employee.updated', 'profile', 'store_or_global_super', false),
  ('employee.activated', 'profile', 'store_or_global_super', false),
  ('employee.deactivated', 'profile', 'store_or_global_super', false),
  ('employee.password_reset_sent', 'profile', 'store_or_global_super', false),
  ('plan.created', 'plan', 'store', true),
  ('plan.updated', 'plan', 'store', true),
  ('plan.deleted', 'plan', 'store', true),
  ('bonus_rule.created', 'bonus_penalty_rule', 'store', false),
  ('bonus_rule.updated', 'bonus_penalty_rule', 'store', false),
  ('bonus_rule.deleted', 'bonus_penalty_rule', 'store', false),
  ('bonus_record.created', 'bonus_penalty_record', 'store', false),
  ('bonus_record.updated', 'bonus_penalty_record', 'store', false),
  ('bonus_record.status_changed', 'bonus_penalty_record', 'store', false),
  ('bonus_record.approved', 'bonus_penalty_record', 'store', false),
  ('bonus_record.rejected', 'bonus_penalty_record', 'store', false),
  ('bonus_record.deleted', 'bonus_penalty_record', 'store', false),
  ('membership.created', 'store_membership', 'system', true),
  ('membership.updated', 'store_membership', 'system', true),
  ('membership.deleted', 'store_membership', 'system', true),
  ('attendance.checked_in', 'attendance', 'system', true),
  ('attendance.checked_out', 'attendance', 'system', true),
  ('attendance.updated', 'attendance', 'system', true),
  ('attendance.deleted', 'attendance', 'system', true),
  ('attendance.checkout_overridden', 'attendance', 'system', true),
  ('store.created', 'store', 'system', true),
  ('store.updated', 'store', 'system', true),
  ('storage.uploaded', 'storage_object', 'storage', false),
  ('storage.deleted', 'storage_object', 'storage', false)
on conflict (action) do update
set entity_type = excluded.entity_type,
    scope = excluded.scope,
    require_entity_id = excluded.require_entity_id;

-- ---------------------------------------------------------------------------
-- 2. Hardened log_audit(): catalog + scope validation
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
  v_rule public.audit_action_catalog%rowtype;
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

  select c.* into v_rule
  from public.audit_action_catalog c
  where c.action = v_action;

  if v_rule.action is null then
    raise exception 'INVALID_AUDIT_ACTION' using errcode = '42501';
  end if;
  if v_rule.entity_type <> v_entity_type then
    raise exception 'INVALID_AUDIT_ENTITY' using errcode = '42501';
  end if;
  if v_rule.require_entity_id and p_entity_id is null then
    raise exception 'AUDIT_ENTITY_REQUIRED' using errcode = '22023';
  end if;

  if p_store_id is not null then
    if not exists (select 1 from public.stores where id = p_store_id) then
      raise exception 'INVALID_AUDIT_STORE' using errcode = '22023';
    end if;
  end if;

  case v_rule.scope
    when 'self' then
      if p_store_id is not null then
        raise exception 'FORBIDDEN' using errcode = '42501';
      end if;
      if p_entity_id is not null and p_entity_id <> auth.uid() then
        raise exception 'FORBIDDEN' using errcode = '42501';
      end if;

    when 'global' then
      if p_store_id is not null or not public.is_super_admin() then
        raise exception 'FORBIDDEN' using errcode = '42501';
      end if;

    when 'store' then
      if p_store_id is null or not public.can_manage_store(p_store_id) then
        raise exception 'FORBIDDEN' using errcode = '42501';
      end if;

    when 'task_employee' then
      -- Employees log workflow events for tasks assigned to them; managers can
      -- log for tasks in stores they manage.
      if p_store_id is not null then
        if not public.can_manage_store(p_store_id) then
          if not exists (
            select 1 from public.tasks t
            where t.id = p_entity_id
              and t.store_id = p_store_id
              and t.assigned_to = auth.uid()
          ) then
            raise exception 'FORBIDDEN' using errcode = '42501';
          end if;
        end if;
      else
        if not public.is_super_admin() and not exists (
          select 1 from public.tasks t
          where t.id = p_entity_id
            and t.assigned_to = auth.uid()
        ) then
          raise exception 'FORBIDDEN' using errcode = '42501';
        end if;
      end if;

    when 'store_or_global_super' then
      if p_store_id is null then
        if not public.is_super_admin() then
          raise exception 'FORBIDDEN' using errcode = '42501';
        end if;
      else
        if not public.can_manage_store(p_store_id) then
          raise exception 'FORBIDDEN' using errcode = '42501';
        end if;
      end if;

    else
      -- 'system' and 'storage' events are written only by triggers and the
      -- validated storage RPC; clients may never forge them through log_audit.
      raise exception 'FORBIDDEN' using errcode = '42501';
  end case;

  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), p_store_id, v_action, v_entity_type, p_entity_id, v_metadata)
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Audit triggers for direct RLS mutations
--    All new triggers skip when auth.uid() is null so trusted maintenance,
--    seeds and service-role scripts neither duplicate nor fabricate events.
-- ---------------------------------------------------------------------------
create or replace function public.audit_plan_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), new.store_id, 'plan.created', 'plan', new.id,
      jsonb_build_object(
        'period_type', new.period_type,
        'employee_id', new.employee_id
      )
    );
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), new.store_id, 'plan.updated', 'plan', new.id,
      jsonb_build_object(
        'period_type', new.period_type,
        'employee_id', new.employee_id
      )
    );
    return new;
  else
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), old.store_id, 'plan.deleted', 'plan', old.id,
      jsonb_build_object(
        'period_type', old.period_type,
        'employee_id', old.employee_id
      )
    );
    return old;
  end if;
end;
$$;

drop trigger if exists plans_audit on public.plans;
create trigger plans_audit
  after insert or update or delete on public.plans
  for each row execute function public.audit_plan_change();

create or replace function public.audit_bonus_rule_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), new.store_id, 'bonus_rule.created', 'bonus_penalty_rule', new.id,
      jsonb_build_object(
        'name', new.name,
        'rule_type', new.rule_type,
        'calculation_type', new.calculation_type,
        'amount', new.amount,
        'is_active', new.is_active
      )
    );
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), new.store_id, 'bonus_rule.updated', 'bonus_penalty_rule', new.id,
      jsonb_build_object(
        'name', new.name,
        'rule_type', new.rule_type,
        'calculation_type', new.calculation_type,
        'amount', new.amount,
        'is_active', new.is_active
      )
    );
    return new;
  else
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), old.store_id, 'bonus_rule.deleted', 'bonus_penalty_rule', old.id,
      jsonb_build_object(
        'name', old.name,
        'rule_type', old.rule_type,
        'amount', old.amount
      )
    );
    return old;
  end if;
end;
$$;

drop trigger if exists bonus_rules_audit on public.bonus_penalty_rules;
create trigger bonus_rules_audit
  after insert or update or delete on public.bonus_penalty_rules
  for each row execute function public.audit_bonus_rule_change();

create or replace function public.audit_membership_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), new.store_id, 'membership.created', 'store_membership', new.id,
      jsonb_build_object(
        'user_id', new.user_id,
        'membership_role', new.membership_role
      )
    );
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), new.store_id, 'membership.updated', 'store_membership', new.id,
      jsonb_build_object(
        'user_id', new.user_id,
        'membership_role', new.membership_role,
        'previous_role', old.membership_role
      )
    );
    return new;
  else
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), old.store_id, 'membership.deleted', 'store_membership', old.id,
      jsonb_build_object(
        'user_id', old.user_id,
        'membership_role', old.membership_role
      )
    );
    return old;
  end if;
end;
$$;

drop trigger if exists memberships_audit on public.store_memberships;
create trigger memberships_audit
  after insert or update or delete on public.store_memberships
  for each row execute function public.audit_membership_change();

-- Bonus/penalty records: keep the existing insert/update trigger semantics
-- and add DELETE auditing (decisions already emit approved/rejected rows).
create or replace function public.audit_bonus_record()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_action text;
  v_previous public.adjustment_status;
  v_status public.adjustment_status;
  v_amount numeric;
  v_employee_id uuid;
  v_approved_by uuid;
  v_decided_by uuid;
  v_decision_reason text;
begin
  if tg_op = 'DELETE' then
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), old.store_id, 'bonus_record.deleted', 'bonus_penalty_record', old.id,
      jsonb_build_object(
        'status', old.status,
        'amount', old.amount,
        'employee_id', old.employee_id,
        'previous_status', old.status,
        'approved_by', old.approved_by,
        'decided_by', old.decided_by,
        'decision_reason', old.decision_reason
      )
    );
    return old;
  end if;

  v_status := new.status;
  v_amount := new.amount;
  v_employee_id := new.employee_id;
  v_approved_by := new.approved_by;
  v_decided_by := new.decided_by;
  v_decision_reason := new.decision_reason;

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
      'status', v_status,
      'amount', v_amount,
      'employee_id', v_employee_id,
      'previous_status', v_previous,
      'approved_by', v_approved_by,
      'decided_by', v_decided_by,
      'decision_reason', v_decision_reason
    )
  );
  return new;
end;
$$;

drop trigger if exists bonus_records_audit on public.bonus_penalty_records;
create trigger bonus_records_audit
  after insert or update or delete on public.bonus_penalty_records
  for each row execute function public.audit_bonus_record();

-- Attendance: check_in/check_out RPCs, override (explicit RPC audit row is not
-- duplicated) and any direct RLS mutation (e.g. super-admin delete).
create or replace function public.audit_attendance_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), new.store_id, 'attendance.checked_in', 'attendance', new.id,
      jsonb_build_object(
        'employee_id', new.employee_id,
        'work_date', new.work_date,
        'geofence_result', new.check_in_geofence_result,
        'has_photo', new.check_in_photo_path is not null
      )
    );
    return new;
  elsif tg_op = 'UPDATE' then
    -- override_check_out() writes its own attendance.checkout_overridden row.
    if old.check_out_time is null
       and new.check_out_time is not null
       and new.check_out_geofence_result = 'overridden' then
      return new;
    end if;

    if old.check_out_time is null and new.check_out_time is not null then
      insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
      values (
        auth.uid(), new.store_id, 'attendance.checked_out', 'attendance', new.id,
        jsonb_build_object(
          'employee_id', new.employee_id,
          'work_date', new.work_date,
          'geofence_result', new.check_out_geofence_result,
          'has_photo', new.check_out_photo_path is not null
        )
      );
    elsif new is distinct from old then
      insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
      values (
        auth.uid(), new.store_id, 'attendance.updated', 'attendance', new.id,
        jsonb_build_object(
          'employee_id', new.employee_id,
          'work_date', new.work_date,
          'previous_check_out_time', old.check_out_time,
          'check_out_time', new.check_out_time
        )
      );
    end if;
    return new;
  else
    insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
    values (
      auth.uid(), old.store_id, 'attendance.deleted', 'attendance', old.id,
      jsonb_build_object(
        'employee_id', old.employee_id,
        'work_date', old.work_date
      )
    );
    return old;
  end if;
end;
$$;

drop trigger if exists attendance_audit on public.attendance;
create trigger attendance_audit
  after insert or update or delete on public.attendance
  for each row execute function public.audit_attendance_change();

create or replace function public.audit_profile_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return old;
  end if;

  insert into public.audit_logs (actor_id, store_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(), null, 'profile.deleted', 'profile', old.id,
    jsonb_build_object(
      'role', old.role,
      'is_active', old.is_active,
      'full_name', old.full_name
    )
  );
  return old;
end;
$$;

drop trigger if exists profiles_delete_audit on public.profiles;
create trigger profiles_delete_audit
  after delete on public.profiles
  for each row execute function public.audit_profile_delete();

-- ---------------------------------------------------------------------------
-- 4. Storage audit: verify the object exists before recording the event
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

  -- Anti-forgery: an upload/delete audit event is only valid for an object
  -- that actually exists in the private bucket. Fabricated paths fail closed.
  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = p_bucket
      and o.name = p_path
  ) then
    raise exception 'STORAGE_OBJECT_NOT_FOUND' using errcode = 'P0002';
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

-- ---------------------------------------------------------------------------
-- 5. Task evidence / submission hardening
-- ---------------------------------------------------------------------------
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
  v_file_type text;
  v_file_name text;
  v_size_text text;
  v_size integer;
  v_ext text;
  v_expected_type text;
  v_seen text[] := array[]::text[];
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

  -- Evidence is mandatory for every submission.
  if p_attachments is null or jsonb_typeof(p_attachments) <> 'array' then
    raise exception 'EVIDENCE_REQUIRED' using errcode = '22023';
  end if;
  if jsonb_array_length(p_attachments) = 0 then
    raise exception 'EVIDENCE_REQUIRED' using errcode = '22023';
  end if;
  if jsonb_array_length(p_attachments) > 4 then
    raise exception 'TOO_MANY_ATTACHMENTS' using errcode = '22023';
  end if;

  insert into public.task_submissions (task_id, employee_id, comment)
  values (p_task_id, auth.uid(), nullif(btrim(coalesce(p_comment, '')), ''))
  returning id into v_submission_id;

  for v_item in select * from jsonb_array_elements(p_attachments)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
    end if;

    v_path := v_item ->> 'storage_path';
    v_file_type := v_item ->> 'file_type';
    v_file_name := v_item ->> 'file_name';
    v_size_text := v_item ->> 'file_size';

    -- Path convention: <store_id>/<user_id>/<uuid>.<ext>.
    if v_path is null or v_path !~* (
      '^' || v_task.store_id::text || '/' || auth.uid()::text ||
      '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic|pdf)$'
    ) then
      raise exception 'INVALID_ATTACHMENT_PATH' using errcode = '22023';
    end if;
    if v_path = any (v_seen) then
      raise exception 'DUPLICATE_ATTACHMENT' using errcode = '22023';
    end if;
    v_seen := array_append(v_seen, v_path);

    v_ext := lower(split_part(v_path, '.', 2));
    v_expected_type := case v_ext
      when 'jpg' then 'image/jpeg'
      when 'jpeg' then 'image/jpeg'
      when 'png' then 'image/png'
      when 'webp' then 'image/webp'
      when 'heic' then 'image/heic'
      when 'pdf' then 'application/pdf'
      else null
    end;
    if v_expected_type is null or v_file_type is distinct from v_expected_type then
      raise exception 'INVALID_ATTACHMENT_TYPE' using errcode = '22023';
    end if;

    if v_size_text is null or v_size_text !~ '^[0-9]{1,8}$' then
      raise exception 'INVALID_ATTACHMENT_SIZE' using errcode = '22023';
    end if;
    v_size := v_size_text::integer;
    if v_size <= 0 or v_size > 8388608 then
      raise exception 'INVALID_ATTACHMENT_SIZE' using errcode = '22023';
    end if;

    if v_file_name is null
       or char_length(v_file_name) = 0
       or char_length(v_file_name) > 200
       or v_file_name ~ '[[:cntrl:]]'
       or v_file_name ~ '[/\\]'
       or v_file_name ~* '\.(exe|dll|bat|cmd|ps1|js|mjs|html?|svg|php|jsp|sh|py|rb|pl|jar|apk|msi|scr|com|vbs|wsf)$' then
      raise exception 'INVALID_ATTACHMENT_NAME' using errcode = '22023';
    end if;

    -- Evidence must be a real object in the private task-evidence bucket.
    if not exists (
      select 1
      from storage.objects o
      where o.bucket_id = 'task-evidence'
        and o.name = v_path
    ) then
      raise exception 'ATTACHMENT_NOT_FOUND' using errcode = '22023';
    end if;

    insert into public.task_attachments
      (task_id, submission_id, uploaded_by, storage_path, file_name, file_type, file_size)
    values
      (p_task_id, v_submission_id, auth.uid(), v_path, v_file_name, v_file_type, v_size);
  end loop;

  update public.tasks
  set status = 'submitted', updated_at = now()
  where id = p_task_id;

  return v_submission_id;
end;
$$;

-- Employees can only move their own task to accepted / in_progress directly;
-- the submitted state is reachable only through submit_task(). Admins may not
-- bypass a pending submission when setting submitted either.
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
    if new.status = 'submitted' and old.status <> 'submitted' then
      if not exists (
        select 1 from public.task_submissions s
        where s.task_id = old.id and s.status = 'pending'
      ) then
        raise exception 'Tasks can only be submitted through submit_task';
      end if;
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
    if new.status not in ('accepted', 'in_progress') then
      raise exception 'Employees cannot set status %', new.status;
    end if;
    if not public.is_valid_task_transition(old.status, new.status) then
      raise exception 'Illegal task transition % -> %', old.status, new.status;
    end if;
  end if;
  return new;
end;
$$;

-- Direct table writes cannot register attachments or decide submissions.
drop policy if exists attachments_insert on public.task_attachments;
drop policy if exists submissions_update_manager on public.task_submissions;

-- ---------------------------------------------------------------------------
-- 6. Storage bucket writes are server-only (service-role through server actions)
--    Reads stay available to authenticated sessions under the existing SELECT
--    policies so short-lived signed URLs continue to work.
-- ---------------------------------------------------------------------------
drop policy if exists "task_evidence_insert" on storage.objects;
drop policy if exists "task_evidence_delete" on storage.objects;
drop policy if exists "attendance_photos_insert" on storage.objects;
drop policy if exists "attendance_photos_delete" on storage.objects;
drop policy if exists "avatars_insert" on storage.objects;
drop policy if exists "avatars_update" on storage.objects;
drop policy if exists "avatars_delete" on storage.objects;

-- ---------------------------------------------------------------------------
-- 7. Privilege hygiene for new objects / functions
-- ---------------------------------------------------------------------------
revoke all on table public.audit_action_catalog from public, anon, authenticated;
revoke execute on function public.audit_plan_change() from public, anon, authenticated;
revoke execute on function public.audit_bonus_rule_change() from public, anon, authenticated;
revoke execute on function public.audit_membership_change() from public, anon, authenticated;
revoke execute on function public.audit_bonus_record() from public, anon, authenticated;
revoke execute on function public.audit_attendance_change() from public, anon, authenticated;
revoke execute on function public.audit_profile_delete() from public, anon, authenticated;

grant execute on function public.log_audit(text, text, uuid, uuid, jsonb) to authenticated;
grant execute on function public.log_storage_event(text, text, text) to authenticated;
grant execute on function public.submit_task(uuid, text, jsonb) to authenticated;
