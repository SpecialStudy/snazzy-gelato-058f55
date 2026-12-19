-- ============================================================================
-- AndroDex · 0001 · Extensions, enums and shared helpers
-- ============================================================================
-- Run order matters. Apply migrations in filename order.
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Enumerated domains
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('super_admin', 'store_admin', 'employee');
  end if;
  if not exists (select 1 from pg_type where typname = 'membership_role') then
    create type public.membership_role as enum ('store_admin', 'employee');
  end if;
  if not exists (select 1 from pg_type where typname = 'task_priority') then
    create type public.task_priority as enum ('low', 'medium', 'high', 'critical');
  end if;
  if not exists (select 1 from pg_type where typname = 'task_status') then
    create type public.task_status as enum
      ('new', 'accepted', 'in_progress', 'submitted', 'approved', 'rejected', 'overdue', 'cancelled');
  end if;
  if not exists (select 1 from pg_type where typname = 'submission_status') then
    create type public.submission_status as enum ('pending', 'approved', 'rejected');
  end if;
  if not exists (select 1 from pg_type where typname = 'period_type') then
    create type public.period_type as enum ('daily', 'weekly', 'monthly', 'quarterly', 'annual', 'custom');
  end if;
  if not exists (select 1 from pg_type where typname = 'rule_type') then
    create type public.rule_type as enum ('bonus', 'penalty');
  end if;
  if not exists (select 1 from pg_type where typname = 'calculation_type') then
    create type public.calculation_type as enum ('fixed', 'percentage', 'per_task', 'per_attendance');
  end if;
  if not exists (select 1 from pg_type where typname = 'adjustment_status') then
    create type public.adjustment_status as enum ('proposed', 'approved', 'rejected', 'void');
  end if;
  if not exists (select 1 from pg_type where typname = 'notification_type') then
    create type public.notification_type as enum
      ('task_assigned', 'task_due_soon', 'task_overdue', 'task_submitted',
       'task_approved', 'task_rejected', 'check_in', 'check_out', 'system');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Immutable-ish helpers (no table dependencies)
-- ---------------------------------------------------------------------------

-- Safe uuid cast used by storage policies (folder names are attacker controlled).
create or replace function public.try_uuid(p_value text)
returns uuid
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  return p_value::uuid;
exception when others then
  return null;
end;
$$;

-- Great-circle distance in metres.
create or replace function public.distance_metres(
  p_lat1 double precision,
  p_lng1 double precision,
  p_lat2 double precision,
  p_lng2 double precision
)
returns double precision
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select 2 * 6371000 * asin(
    sqrt(
      power(sin(radians(p_lat2 - p_lat1) / 2), 2)
      + cos(radians(p_lat1)) * cos(radians(p_lat2))
        * power(sin(radians(p_lng2 - p_lng1) / 2), 2)
    )
  );
$$;

-- Generic updated_at maintenance.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
