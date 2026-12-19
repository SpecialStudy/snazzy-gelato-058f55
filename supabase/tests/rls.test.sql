-- ============================================================================
-- AndroDex — RLS & authorization test suite (run against a DISPOSABLE database)
-- ============================================================================
-- Everything runs inside a single transaction that is ROLLED BACK at the end,
-- so no test data is persisted. Requires the Supabase schema (auth.users,
-- auth.uid(), roles anon/authenticated/service_role) and all migrations applied.
--
-- Run with:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
-- or, with the Supabase CLI:
--   supabase db reset && psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
--
-- Any failed assertion raises an exception and psql exits non-zero.
-- ============================================================================

begin;
set local plpgsql.check_asserts = on;

-- ---------------------------------------------------------------------------
-- Fixed identifiers used throughout the suite
-- ---------------------------------------------------------------------------
-- users:
--   super   11111111-…   super_admin profile (no store membership)
--   adminA  22222222-…   store_admin of storeA
--   adminB  33333333-…   store_admin of storeB
--   empA1   44444444-…   employee of storeA
--   empA2   55555555-…   employee of storeA
--   empB1   66666666-…   employee of storeB
--   inact   77777777-…   deactivated employee of storeA
-- stores:
--   storeA  aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
--   storeB  bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb
-- tasks:
--   taskA1  c0000000-0000-4000-8000-000000000001  (storeA, assigned empA1)
--   taskA2  c0000000-0000-4000-8000-000000000002  (storeA, assigned empA2)
--   taskB1  c0000000-0000-4000-8000-000000000003  (storeB, assigned empB1)
-- bonus:
--   rule1   d0000000-0000-4000-8000-000000000001  (storeA)
--   rec1    e0000000-0000-4000-8000-000000000001  (storeA, empA1, proposed)

-- ---------------------------------------------------------------------------
-- Seed (executed as the migration owner / postgres, bypasses RLS)
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-111111111111',
   'authenticated', 'authenticated', 'rls-super@example.invalid', '',
   now(), '{"role":"super_admin"}', '{"full_name":"RLS Super"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-4222-8222-222222222222',
   'authenticated', 'authenticated', 'rls-admin-a@example.invalid', '',
   now(), '{"role":"store_admin"}', '{"full_name":"RLS Admin A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '33333333-3333-4333-8333-333333333333',
   'authenticated', 'authenticated', 'rls-admin-b@example.invalid', '',
   now(), '{"role":"store_admin"}', '{"full_name":"RLS Admin B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '44444444-4444-4444-8444-444444444444',
   'authenticated', 'authenticated', 'rls-emp-a1@example.invalid', '',
   now(), '{"role":"employee"}', '{"full_name":"RLS Employee A1"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '55555555-5555-4555-8555-555555555555',
   'authenticated', 'authenticated', 'rls-emp-a2@example.invalid', '',
   now(), '{"role":"employee"}', '{"full_name":"RLS Employee A2"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '66666666-6666-4666-8666-666666666666',
   'authenticated', 'authenticated', 'rls-emp-b1@example.invalid', '',
   now(), '{"role":"employee"}', '{"full_name":"RLS Employee B1"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777777',
   'authenticated', 'authenticated', 'rls-inactive@example.invalid', '',
   now(), '{"role":"employee"}', '{"full_name":"RLS Inactive"}', now(), now());

insert into public.stores (id, name, timezone, work_start_time, work_end_time)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Store A', 'Asia/Tashkent', '09:00', '18:00'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Store B', 'Asia/Tashkent', '09:00', '18:00');

insert into public.store_memberships (user_id, store_id, membership_role)
values
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'store_admin'),
  ('33333333-3333-4333-8333-333333333333', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'store_admin'),
  ('44444444-4444-4444-8444-444444444444', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'employee'),
  ('55555555-5555-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'employee'),
  ('66666666-6666-4666-8666-666666666666', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'employee'),
  ('77777777-7777-4777-8777-777777777777', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'employee');

-- Deactivate after memberships exist (membership validation refuses inactive users).
update public.profiles
set is_active = false
where id = '77777777-7777-4777-8777-777777777777';

insert into public.tasks (
  id, store_id, title, assigned_to, created_by, priority, status, start_date, deadline
)
values
  ('c0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Task A1', '44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222',
   'high', 'new', current_date, now() + interval '2 days'),
  ('c0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Task A2', '55555555-5555-4555-8555-555555555555', '22222222-2222-4222-8222-222222222222',
   'medium', 'new', current_date, now() + interval '2 days'),
  ('c0000000-0000-4000-8000-000000000003', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'Task B1', '66666666-6666-4666-8666-666666666666', '33333333-3333-4333-8333-333333333333',
   'low', 'new', current_date, now() + interval '2 days');

insert into public.bonus_penalty_rules (
  id, store_id, name, rule_type, calculation_type, amount, created_by
)
values (
  'd0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'Sales bonus', 'bonus', 'fixed', 100000, '22222222-2222-4222-8222-222222222222'
);

insert into public.bonus_penalty_records (
  id, employee_id, store_id, rule_id, amount, reason, status, created_by
)
values (
  'e0000000-0000-4000-8000-000000000001', '44444444-4444-4444-8444-444444444444',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'd0000000-0000-4000-8000-000000000001',
  100000, 'Great month', 'proposed', '22222222-2222-4222-8222-222222222222'
);

-- ---------------------------------------------------------------------------
-- Switch to the PostgREST-style authenticated role and impersonate users
-- ---------------------------------------------------------------------------
set local role authenticated;

-- ===========================================================================
-- 1. Super admin: global visibility, but notifications stay personal
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

do $$
declare n integer;
begin
  select count(*) into n from public.stores;
  assert n = 2, format('super admin: expected 2 stores, saw %s', n);

  select count(*) into n from public.profiles;
  assert n >= 7, format('super admin: expected at least 7 profiles, saw %s', n);

  select count(*) into n from public.store_memberships;
  assert n = 6, format('super admin: expected 6 memberships, saw %s', n);

  select count(*) into n from public.tasks;
  assert n = 3, format('super admin: expected 3 tasks, saw %s', n);

  select count(*) into n from public.bonus_penalty_records;
  assert n = 1, format('super admin: expected 1 bonus record, saw %s', n);

  -- Trigger-generated audit rows: store.created (A), store.created (B),
  -- bonus_record.created (A).
  select count(*) into n from public.audit_logs;
  assert n = 3, format('super admin: expected 3 audit rows, saw %s', n);

  -- notifications RLS is strictly personal, even for a super admin.
  select count(*) into n from public.notifications;
  assert n = 0, format('super admin: must not read other users'' notifications, saw %s', n);
end $$;

-- ===========================================================================
-- 2. Store admin A: only store A, and only store A's people/logs
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
declare n integer;
begin
  select count(*) into n from public.stores;
  assert n = 1, format('admin A: expected 1 store, saw %s', n);
  assert exists (select 1 from public.stores where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert not exists (select 1 from public.stores where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

  select count(*) into n from public.tasks;
  assert n = 2, format('admin A: expected 2 tasks, saw %s', n);
  assert not exists (select 1 from public.tasks where id = 'c0000000-0000-4000-8000-000000000003');

  select count(*) into n from public.store_memberships;
  assert n = 4, format('admin A: expected 4 memberships, saw %s', n);

  select count(*) into n from public.profiles;
  assert n = 4, format('admin A: expected 4 profiles sharing store A, saw %s', n);

  select count(*) into n from public.bonus_penalty_records;
  assert n = 1, format('admin A: expected own store bonus record, saw %s', n);

  select count(*) into n from public.audit_logs;
  assert n = 2, format('admin A: expected 2 store A audit rows, saw %s', n);
  assert not exists (
    select 1 from public.audit_logs where store_id is distinct from 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  ), 'admin A: must not see audit logs from other stores';
end $$;

-- ===========================================================================
-- 3. Store admin B: only store B; cross-store writes are rejected
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean := false;
begin
  select count(*) into n from public.stores;
  assert n = 1, format('admin B: expected 1 store, saw %s', n);
  assert exists (select 1 from public.stores where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

  select count(*) into n from public.tasks;
  assert n = 1, format('admin B: expected 1 task, saw %s', n);
  assert not exists (select 1 from public.tasks where id = 'c0000000-0000-4000-8000-000000000001');

  select count(*) into n from public.audit_logs;
  assert n = 1, format('admin B: expected 1 store B audit row, saw %s', n);

  select count(*) into n from public.bonus_penalty_records;
  assert n = 0, format('admin B: must not see store A bonus records, saw %s', n);

  -- Creating a task in store A must fail (RLS / trigger).
  v_failed := false;
  begin
    insert into public.tasks (store_id, title, assigned_to, created_by, deadline, start_date)
    values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Cross-store task',
      '44444444-4444-4444-8444-444444444444', '33333333-3333-4333-8333-333333333333',
      now() + interval '3 days', current_date
    );
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin B: must not create tasks in store A';

  -- Updating a store A task affects zero rows.
  update public.tasks set title = 'Tampered by admin B'
  where id = 'c0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, format('admin B: cross-store update should touch 0 rows, touched %s', n);
end $$;

-- ===========================================================================
-- 4. Employee A1: own data, workflow RPCs, attendance, guard triggers
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean := false;
  v_task public.tasks;
  v_status public.task_status;
  v_sub uuid;
  v_att public.attendance;
  v_role text;
begin
  select count(*) into n from public.stores;
  assert n = 1, format('emp A1: expected 1 store, saw %s', n);

  select count(*) into n from public.tasks;
  assert n = 1, format('emp A1: expected own 1 task, saw %s', n);
  assert not exists (select 1 from public.tasks where id = 'c0000000-0000-4000-8000-000000000002');

  select count(*) into n from public.store_memberships;
  assert n = 1, format('emp A1: expected own membership only, saw %s', n);

  -- One notification from the task-assigned trigger, visible only to A1.
  select count(*) into n from public.notifications;
  assert n = 1, format('emp A1: expected 1 own notification, saw %s', n);
  assert not exists (select 1 from public.notifications where user_id <> auth.uid());

  -- Cannot hand own notification to another user.
  v_failed := false;
  begin
    update public.notifications set user_id = '55555555-5555-4555-8555-555555555555'
    where user_id = auth.uid();
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not reassign notifications';

  -- Cannot promote self to super_admin through profiles.
  v_failed := false;
  begin
    update public.profiles set role = 'super_admin' where id = auth.uid();
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not change own role';
  select role::text into v_role from public.profiles where id = auth.uid();
  assert v_role = 'employee', 'emp A1: role must remain employee';

  -- Bonus records: own record is readable, but employees cannot approve it.
  select count(*) into n from public.bonus_penalty_records;
  assert n = 1, format('emp A1: expected own bonus record, saw %s', n);
  update public.bonus_penalty_records set status = 'approved'
  where id = 'e0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, 'emp A1: must not approve a bonus record';

  -- Direct self-approval of a task is blocked by the workflow guard.
  v_failed := false;
  begin
    update public.tasks set status = 'approved'
    where id = 'c0000000-0000-4000-8000-000000000001';
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: direct approval must fail';

  -- Legitimate workflow: accept -> start -> submit.
  select * into v_task from public.advance_task('c0000000-0000-4000-8000-000000000001', 'accept');
  assert v_task.status = 'accepted', format('emp A1: expected accepted, got %s', v_task.status);
  select * into v_task from public.advance_task('c0000000-0000-4000-8000-000000000001', 'start');
  assert v_task.status = 'in_progress', format('emp A1: expected in_progress, got %s', v_task.status);

  v_sub := public.submit_task('c0000000-0000-4000-8000-000000000001', 'Finished the job', '[]'::jsonb);
  assert v_sub is not null, 'emp A1: submit_task must return a submission id';
  perform set_config('androdex.test_submission_id', v_sub::text, true);

  select status into v_status from public.tasks
  where id = 'c0000000-0000-4000-8000-000000000001';
  assert v_status = 'submitted', format('emp A1: expected submitted, got %s', v_status);

  -- Employees can never review their own submission.
  v_failed := false;
  begin
    perform public.review_task(v_sub, true, 'self-approval');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not review submissions';

  -- Direct tamper after submission is still blocked.
  v_failed := false;
  begin
    update public.tasks set status = 'approved'
    where id = 'c0000000-0000-4000-8000-000000000001';
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: direct approval after submission must fail';

  -- Attendance: server-side check-in / check-out via RPC.
  select * into v_att from public.check_in(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null::numeric, null::numeric, null::text, 'RLS test'
  );
  assert v_att.employee_id = auth.uid(), 'emp A1: attendance must belong to caller';
  assert v_att.check_out_time is null, 'emp A1: fresh check-in must have no check-out';
  perform set_config('androdex.test_attendance_id', v_att.id::text, true);

  -- Double check-in is rejected.
  v_failed := false;
  begin
    perform public.check_in(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null::numeric, null::numeric, null::text, null::text
    );
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: duplicate check-in must fail';

  select * into v_att from public.check_out(v_att.id, null::numeric, null::numeric, null::text);
  assert v_att.check_out_time is not null, 'emp A1: check-out must stamp time';

  select count(*) into n from public.attendance;
  assert n = 1, format('emp A1: expected 1 own attendance row, saw %s', n);
  assert not exists (select 1 from public.attendance where employee_id <> auth.uid());

  -- The employee may recalculate only their own performance for their store.
  perform public.recalc_employee_performance(
    auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_date, current_date
  );
  select count(*) into n from public.performance_records;
  assert n = 1, format('emp A1: expected own performance record, saw %s', n);

  -- ... and never for another employee.
  v_failed := false;
  begin
    perform public.recalc_employee_performance(
      '55555555-5555-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      current_date, current_date
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not recalculate another employee''s performance';
end $$;

-- ===========================================================================
-- 5. Employee A2: isolation from A1's tasks, submissions, attendance, bonus
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
begin
  select count(*) into n from public.stores;
  assert n = 1, format('emp A2: expected 1 store, saw %s', n);

  select count(*) into n from public.tasks;
  assert n = 1, format('emp A2: expected own 1 task, saw %s', n);
  assert not exists (select 1 from public.tasks where id = 'c0000000-0000-4000-8000-000000000001');

  select count(*) into n from public.notifications;
  assert n = 1, format('emp A2: expected 1 own notification, saw %s', n);

  select count(*) into n from public.bonus_penalty_records;
  assert n = 0, format('emp A2: must not see A1''s bonus record, saw %s', n);

  select count(*) into n from public.attendance;
  assert n = 0, format('emp A2: must not see A1''s attendance, saw %s', n);

  select count(*) into n from public.performance_records;
  assert n = 0, format('emp A2: must not see A1''s performance, saw %s', n);

  -- Cannot advance A1's task.
  v_failed := false;
  begin
    perform public.advance_task('c0000000-0000-4000-8000-000000000001', 'accept');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A2: must not advance A1''s task';

  -- Cannot submit A1's task.
  v_failed := false;
  begin
    perform public.submit_task('c0000000-0000-4000-8000-000000000001', 'hijack', '[]'::jsonb);
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A2: must not submit A1''s task';

  -- Cannot review A1's submission.
  v_failed := false;
  begin
    perform public.review_task(current_setting('androdex.test_submission_id')::uuid, true, 'hijack');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A2: must not review A1''s submission';

  -- Cannot check out A1's attendance row.
  v_failed := false;
  begin
    perform public.check_out(
      current_setting('androdex.test_attendance_id')::uuid, null::numeric, null::numeric, null::text
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A2: must not close A1''s attendance';
end $$;

-- ===========================================================================
-- 6. Store admin B cannot review store A's pending submission
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean := false;
begin
  select count(*) into n from public.task_submissions;
  assert n = 0, format('admin B: must not see store A submissions, saw %s', n);

  v_failed := false;
  begin
    perform public.review_task(current_setting('androdex.test_submission_id')::uuid, true, 'cross-store');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'admin B: must not review store A submissions';
end $$;

-- ===========================================================================
-- 7. Store admin A: review_task is the only approval path; bonus approval guard
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
  v_task public.tasks;
  v_sub uuid := current_setting('androdex.test_submission_id')::uuid;
  v_uid uuid;
  v_at timestamptz;
begin
  -- Direct approval through table update must fail even for the store admin.
  v_failed := false;
  begin
    update public.tasks set status = 'approved'
    where id = 'c0000000-0000-4000-8000-000000000001';
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin A: approval must go through review_task()';
  assert (
    select status::text from public.tasks where id = 'c0000000-0000-4000-8000-000000000001'
  ) = 'submitted', 'admin A: task must remain submitted after blocked direct update';

  select count(*) into n from public.task_submissions where id = v_sub;
  assert n = 1, format('admin A: expected pending submission visible, saw %s', n);

  select * into v_task from public.review_task(v_sub, true, 'Looks good');
  assert v_task.status = 'approved', format('admin A: expected approved, got %s', v_task.status);
  assert v_task.completed_at is not null, 'admin A: approval must stamp completed_at';
  assert exists (
    select 1 from public.task_submissions
    where id = v_sub and status = 'approved' and reviewed_by = auth.uid()
  ), 'admin A: submission must record reviewer';

  -- Reviewing twice is rejected.
  v_failed := false;
  begin
    perform public.review_task(v_sub, false, 'changed mind');
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin A: already-reviewed submission must not be reviewed again';

  -- Full workflow trail is preserved.
  select count(*) into n from public.task_status_history
  where task_id = 'c0000000-0000-4000-8000-000000000001';
  assert n = 5, format('admin A: expected 5 history entries, saw %s', n);

  -- Direct bonus approval is attributed by the guard trigger.
  update public.bonus_penalty_records set status = 'approved'
  where id = 'e0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  assert n = 1, 'admin A: should approve own store bonus record';
  select approved_by, approved_at into v_uid, v_at
  from public.bonus_penalty_records
  where id = 'e0000000-0000-4000-8000-000000000001';
  assert v_uid = auth.uid(), 'admin A: bonus approval must record approver';
  assert v_at is not null, 'admin A: bonus approval must record timestamp';

  -- Approved financial records are immutable.
  v_failed := false;
  begin
    update public.bonus_penalty_records set amount = 1
    where id = 'e0000000-0000-4000-8000-000000000001';
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin A: approved bonus amount must be immutable';
  assert (
    select amount from public.bonus_penalty_records
    where id = 'e0000000-0000-4000-8000-000000000001'
  ) = 100000, 'admin A: bonus amount must remain unchanged';
end $$;

-- ===========================================================================
-- 8. Deactivated employee: no store/task data, RPCs refuse the session
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"77777777-7777-4777-8777-777777777777","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
begin
  select count(*) into n from public.stores;
  assert n = 0, format('inactive: expected 0 stores, saw %s', n);

  select count(*) into n from public.tasks;
  assert n = 0, format('inactive: expected 0 tasks, saw %s', n);

  select count(*) into n from public.notifications;
  assert n = 0, format('inactive: expected 0 notifications, saw %s', n);

  v_failed := false;
  begin
    perform public.check_in(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null::numeric, null::numeric, null::text, null::text
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'inactive: check_in must be refused';

  v_failed := false;
  begin
    perform public.advance_task('c0000000-0000-4000-8000-000000000001', 'accept');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'inactive: advance_task must be refused';
end $$;

-- ===========================================================================
-- 9. Anonymous role has no table or function privileges
-- ===========================================================================
reset role;

do $$
begin
  assert not has_table_privilege('anon', 'public.stores', 'select'),
    'anon must not be able to select stores';
  assert not has_table_privilege('anon', 'public.tasks', 'select'),
    'anon must not be able to select tasks';
  assert not has_table_privilege('anon', 'public.profiles', 'select'),
    'anon must not be able to select profiles';
  assert not has_function_privilege('anon', 'public.advance_task(uuid, text)', 'execute'),
    'anon must not be able to execute advance_task';
  assert not has_function_privilege('anon', 'public.review_task(uuid, boolean, text)', 'execute'),
    'anon must not be able to execute review_task';
  assert not has_function_privilege('anon', 'public.log_audit(text, text, uuid, uuid, jsonb)', 'execute'),
    'anon must not be able to execute log_audit';
  assert not has_function_privilege('anon', 'public.notify_user(uuid, text, text, public.notification_type, text)', 'execute'),
    'anon must not be able to execute notify_user';

  assert has_function_privilege('authenticated', 'public.advance_task(uuid, text)', 'execute'),
    'authenticated must be able to execute advance_task';
  assert has_function_privilege('authenticated', 'public.log_audit(text, text, uuid, uuid, jsonb)', 'execute'),
    'authenticated must be able to execute log_audit';
end $$;

rollback;
