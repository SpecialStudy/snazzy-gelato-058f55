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

insert into public.stores (id, name, timezone, work_start_time, work_end_time, latitude, longitude, geofence_radius_m)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Store A', 'Asia/Tashkent', '09:00', '18:00', null, null, 150),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Store B', 'Asia/Tashkent', '09:00', '18:00', 41.311081, 69.240562, 150);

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

-- Private storage objects that exist before the workflow tests submit
-- evidence or audit an upload. 0009 verifies object existence in
-- storage.objects, so the fixtures must be real rows (seeded as postgres,
-- which bypasses RLS).
insert into storage.objects (bucket_id, name, owner)
values
  (
    'task-evidence',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/99999999-9999-4999-8999-999999999999.jpg',
    '44444444-4444-4444-8444-444444444444'
  ),
  (
    'attendance-photos',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/11111111-1111-4111-8111-111111111111.jpg',
    '44444444-4444-4444-8444-444444444444'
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
  -- Count only the fixtures owned by this suite so the tests also pass on a
  -- database that already contains demo/seed data.
  select count(*) into n from public.stores
  where id in (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  );
  assert n = 2, format('super admin: expected 2 test stores, saw %s', n);

  select count(*) into n from public.profiles;
  assert n >= 7, format('super admin: expected at least 7 profiles, saw %s', n);

  select count(*) into n from public.store_memberships
  where store_id in (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  );
  assert n = 6, format('super admin: expected 6 test memberships, saw %s', n);

  select count(*) into n from public.tasks
  where store_id in (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  );
  assert n = 3, format('super admin: expected 3 test tasks, saw %s', n);

  select count(*) into n from public.bonus_penalty_records
  where store_id in (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  );
  assert n = 1, format('super admin: expected 1 test bonus record, saw %s', n);

  -- Trigger-generated audit rows: store.created (A), store.created (B),
  -- bonus_record.created (A).
  select count(*) into n from public.audit_logs
  where store_id in (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  );
  assert n = 3, format('super admin: expected 3 test audit rows, saw %s', n);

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

  -- Store admin B cannot decide store A's bonus proposal.
  v_failed := false;
  begin
    perform public.review_bonus_record(
      'e0000000-0000-4000-8000-000000000001', 'approve', 'Cross-store review attempt'
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'admin B: must not review store A bonus proposals';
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

  v_failed := false;
  begin
    perform public.review_bonus_record(
      'e0000000-0000-4000-8000-000000000001', 'approve', 'Employee self-approval attempt'
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not execute bonus review RPC';

  v_failed := false;
  begin
    insert into public.bonus_penalty_records (
      employee_id, store_id, amount, reason, status, created_by
    ) values (
      auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 50000, 'Forged proposal', 'proposed', auth.uid()
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not create bonus records directly';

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

  v_sub := public.submit_task(
    'c0000000-0000-4000-8000-000000000001',
    'Finished the job',
    jsonb_build_array(
      jsonb_build_object(
        'storage_path',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/99999999-9999-4999-8999-999999999999.jpg',
        'file_name', 'work.jpg',
        'file_type', 'image/jpeg',
        'file_size', 1234
      )
    )
  );
  assert v_sub is not null, 'emp A1: submit_task must return a submission id';
  perform set_config('androdex.test_submission_id', v_sub::text, true);

  assert exists (
    select 1 from public.task_attachments
    where submission_id = v_sub
      and uploaded_by = auth.uid()
      and storage_path = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/99999999-9999-4999-8999-999999999999.jpg'
  ), 'emp A1: submit_task must record an attachment with a valid store/user path';

  -- Malicious attachment metadata cannot be inserted directly.
  v_failed := false;
  begin
    insert into public.task_attachments (task_id, uploaded_by, storage_path, file_name, file_type, file_size)
    values (
      'c0000000-0000-4000-8000-000000000001', auth.uid(),
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/88888888-8888-4888-8888-888888888888.exe',
      'payload.exe', 'application/octet-stream', 10
    );
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: attachment path with executable extension must be rejected';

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
-- 4b. Push tokens: registration RPC only, no arbitrary row edits
-- ===========================================================================
do $$
declare
  n integer;
  v_failed boolean := false;
begin
  perform public.register_push_token('rls-push-token-shared', 'android', 'RLS phone');

  select count(*) into n from public.push_tokens
  where token = 'rls-push-token-shared' and user_id = auth.uid() and platform = 'android';
  assert n = 1, 'emp A1: register_push_token must store the caller''s token';

  -- Direct insert is disabled (registration must go through the RPC).
  v_failed := false;
  begin
    insert into public.push_tokens (user_id, platform, token)
    values (
      '44444444-4444-4444-8444-444444444444', 'android', 'rls-push-token-direct'
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: direct push token insert must fail';

  -- Direct update cannot move the token to another user or change its token.
  update public.push_tokens
  set user_id = '55555555-5555-4555-8555-555555555555'
  where token = 'rls-push-token-shared';
  get diagnostics n = row_count;
  assert n = 0, format('emp A1: direct push token update must touch 0 rows, touched %s', n);

  -- Only Android tokens and non-empty/plausible tokens are accepted.
  v_failed := false;
  begin
    perform public.register_push_token('rls-push-token-web', 'web', null);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: non-Android push platform must be rejected';

  v_failed := false;
  begin
    perform public.register_push_token('short', 'android', null);
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: too-short push token must be rejected';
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

  -- Shared device: registering A1's old token as A2 moves it to A2.
  perform public.register_push_token('rls-push-token-shared', 'android', 'Shared phone');
  select count(*) into n from public.push_tokens
  where token = 'rls-push-token-shared' and user_id = auth.uid();
  assert n = 1, 'emp A2: shared-device token must be reassigned to the current user';
  assert not exists (
    select 1 from public.push_tokens
    where user_id = '44444444-4444-4444-8444-444444444444'
  ), 'emp A2: must not see or retain A1''s push token';

  -- Logout removes only the caller's token.
  perform public.unregister_push_token('rls-push-token-shared');
  select count(*) into n from public.push_tokens where token = 'rls-push-token-shared';
  assert n = 0, 'emp A2: unregister_push_token must remove the token';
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

  -- Direct bonus decisions are blocked; only review_bonus_record() may decide.
  v_failed := false;
  begin
    update public.bonus_penalty_records set status = 'approved'
    where id = 'e0000000-0000-4000-8000-000000000001';
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin A: direct bonus approval must go through review_bonus_record()';
  assert (
    select status::text from public.bonus_penalty_records
    where id = 'e0000000-0000-4000-8000-000000000001'
  ) = 'proposed', 'admin A: blocked direct update must leave record proposed';

  -- Separation of duties: the admin who created the proposal cannot approve it.
  v_failed := false;
  begin
    perform public.review_bonus_record(
      'e0000000-0000-4000-8000-000000000001', 'approve', 'Self approval attempt'
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'admin A: creator must not approve their own proposal';
  assert (
    select status::text from public.bonus_penalty_records
    where id = 'e0000000-0000-4000-8000-000000000001'
  ) = 'proposed', 'admin A: refused self-approval must leave record proposed';

  -- Direct insert with a pre-decided status is refused even for a store admin.
  v_failed := false;
  begin
    insert into public.bonus_penalty_records (
      employee_id, store_id, amount, reason, status, created_by
    ) values (
      '44444444-4444-4444-8444-444444444444', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      1000, 'Pre-approved insert attempt', 'approved', auth.uid()
    );
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin A: direct insert with approved status must fail';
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

  v_failed := false;
  begin
    perform public.log_audit('profile.updated', 'profile', auth.uid(), null, '{}'::jsonb);
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'inactive: log_audit must be refused';

  v_failed := false;
  begin
    perform public.log_storage_event(
      'attendance-photos',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/77777777-7777-4777-8777-777777777777/11111111-1111-4111-8111-111111111111.jpg',
      'storage.uploaded'
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'inactive: log_storage_event must be refused';

  v_failed := false;
  begin
    perform public.override_check_out(
      '00000000-0000-4000-8000-000000000000', 'Inactive override attempt', null, null
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'inactive: override_check_out must be refused';

  v_failed := false;
  begin
    perform public.review_bonus_record(
      'e0000000-0000-4000-8000-000000000001', 'approve', 'Inactive review attempt'
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'inactive: review_bonus_record must be refused';

  v_failed := false;
  begin
    perform public.recalc_employee_performance(
      auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_date, current_date
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'inactive: recalc_employee_performance must be refused';
end $$;

-- ===========================================================================
-- 9. Audit log authorization: no forged, cross-store or impersonated entries
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
  v_id uuid;
begin
  -- Employees may log workflow events for their own tasks (store-scoped and global).
  v_id := public.log_audit(
    p_action => 'task.accepted', p_entity_type => 'task',
    p_entity_id => 'c0000000-0000-4000-8000-000000000001',
    p_store_id => null, p_metadata => '{}'::jsonb
  );
  assert v_id is not null, 'emp A1: global task event for own task must be allowed';

  v_id := public.log_audit(
    p_action => 'task.started', p_entity_type => 'task',
    p_entity_id => 'c0000000-0000-4000-8000-000000000001',
    p_store_id => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    p_metadata => jsonb_build_object('source', 'rls-test')
  );
  assert v_id is not null, 'emp A1: store-scoped task event for own task must be allowed';

  -- Self-service profile events are allowed and attributed to the caller.
  v_id := public.log_audit(
    p_action => 'profile.updated', p_entity_type => 'profile',
    p_entity_id => auth.uid(), p_store_id => null, p_metadata => '{}'::jsonb
  );
  assert v_id is not null, 'emp A1: own profile audit event must be allowed';

  -- Arbitrary actions on a store the employee belongs to are refused.
  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'attendance.forged', p_entity_type => 'attendance',
      p_entity_id => null, p_store_id => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      p_metadata => '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not forge arbitrary store audit events';

  -- Cannot log an event attributed to another employee or another user''s task.
  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'employee.deactivated', p_entity_type => 'profile',
      p_entity_id => '22222222-2222-4222-8222-222222222222',
      p_store_id => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', p_metadata => '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not log admin profile events';

  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'task.accepted', p_entity_type => 'task',
      p_entity_id => 'c0000000-0000-4000-8000-000000000003',
      p_store_id => null, p_metadata => '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not log events for another employee''s task';

  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'profile.updated', p_entity_type => 'profile',
      p_entity_id => '22222222-2222-4222-8222-222222222222',
      p_store_id => null, p_metadata => '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: must not attribute profile events to another user';

  -- Non-object or oversized metadata is rejected.
  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'profile.updated', p_entity_type => 'profile',
      p_entity_id => auth.uid(), p_store_id => null, p_metadata => '[]'::jsonb
    );
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: audit metadata must be a JSON object';

  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'profile.updated', p_entity_type => 'profile',
      p_entity_id => auth.uid(), p_store_id => null,
      p_metadata => jsonb_build_object('pad', repeat('x', 9000))
    );
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'emp A1: oversized audit metadata must be rejected';
end $$;

select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean := false;
begin
  -- Store admin A can log events for store A.
  perform public.log_audit(
    p_action => 'bonus_rule.updated', p_entity_type => 'bonus_penalty_rule',
    p_entity_id => null, p_store_id => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    p_metadata => '{}'::jsonb
  );

  -- ... but not for store B.
  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'bonus_rule.updated', p_entity_type => 'bonus_penalty_rule',
      p_entity_id => null, p_store_id => 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      p_metadata => '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'admin A: must not write audit logs for another store';

  -- ... and cannot write global (null-store) system events reserved for super admins.
  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'settings.updated', p_entity_type => 'system_settings',
      p_entity_id => null, p_store_id => null, p_metadata => '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'admin A: must not write global system audit events';
end $$;

select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

do $$
declare
  v_failed boolean := false;
  v_actor uuid;
  v_store uuid;
begin
  perform public.log_audit(
    p_action => 'settings.updated', p_entity_type => 'system_settings',
    p_entity_id => null, p_store_id => null, p_metadata => '{"rls_test":true}'::jsonb
  );

  -- Audit rows always record the real caller, never a client-supplied actor.
  select actor_id, store_id into v_actor, v_store
  from public.audit_logs
  where action = 'task.accepted'
    and entity_id = 'c0000000-0000-4000-8000-000000000001'
    and store_id is null
  order by created_at desc
  limit 1;
  assert v_actor = '44444444-4444-4444-8444-444444444444',
    'audit: actor must be the authenticated employee';
  assert v_store is null, 'audit: employee task event remains global';

  -- The refused forged events must not exist.
  assert not exists (
    select 1 from public.audit_logs
    where action in ('attendance.forged', 'employee.deactivated')
  ), 'audit: refused events must not be persisted';

  -- Unknown stores and blank action names are rejected even for super admins.
  v_failed := false;
  begin
    perform public.log_audit(
      p_action => 'settings.updated', p_entity_type => 'system_settings',
      p_entity_id => null, p_store_id => '99999999-9999-4999-8999-999999999999',
      p_metadata => '{}'::jsonb
    );
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'audit: unknown store id must be rejected';

  v_failed := false;
  begin
    perform public.log_audit(
      p_action => '   ', p_entity_type => 'system_settings',
      p_entity_id => null, p_store_id => null, p_metadata => '{}'::jsonb
    );
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'audit: blank action must be rejected';
end $$;

-- ===========================================================================
-- 10. Bonus / penalty approval workflow: proposed only, reason, no self-approval
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
  v_rec2 uuid;
begin
  -- A store admin may create a new proposal for an active employee in their store.
  insert into public.bonus_penalty_records (
    employee_id, store_id, amount, reason, status, created_by
  ) values (
    '55555555-5555-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    25000, 'Weekend inventory support', 'proposed', auth.uid()
  )
  returning id into v_rec2;
  perform set_config('androdex.test_rec2', v_rec2::text, true);

  assert (select status::text from public.bonus_penalty_records where id = v_rec2) = 'proposed',
    'admin A: new adjustment must start proposed';
  assert (select created_by from public.bonus_penalty_records where id = v_rec2) = auth.uid(),
    'admin A: created_by must be the caller';

  -- Inserts claiming another creator or a decided status are refused.
  v_failed := false;
  begin
    insert into public.bonus_penalty_records (
      employee_id, store_id, amount, reason, status, created_by
    ) values (
      '55555555-5555-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      25000, 'Impersonated creator', 'proposed', '33333333-3333-4333-8333-333333333333'
    );
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin A: created_by must equal auth.uid()';

  v_failed := false;
  begin
    insert into public.bonus_penalty_records (
      employee_id, store_id, amount, reason, status, created_by
    ) values (
      '55555555-5555-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      25000, 'Rejected on insert', 'rejected', auth.uid()
    );
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin A: rejected adjustments cannot be inserted directly';

  -- The target employee must be an active employee in the same store.
  v_failed := false;
  begin
    insert into public.bonus_penalty_records (
      employee_id, store_id, amount, reason, status, created_by
    ) values (
      '44444444-4444-4444-8444-444444444444', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      25000, 'Wrong store employee', 'proposed', auth.uid()
    );
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'admin A: must not create adjustments for another store';

  -- Direct status changes on a proposed record are still blocked.
  v_failed := false;
  begin
    update public.bonus_penalty_records set status = 'approved' where id = v_rec2;
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'admin A: proposed adjustments may only be decided via review_bonus_record()';

  -- Creator cannot approve or reject their own proposal via the RPC either.
  v_failed := false;
  begin
    perform public.review_bonus_record(v_rec2, 'reject', 'Creator rejecting own proposal');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'admin A: creator must not decide their own proposal';
  assert (select status::text from public.bonus_penalty_records where id = v_rec2) = 'proposed',
    'admin A: refused self-decision must leave record proposed';
end $$;

select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
  v_rec2 uuid := current_setting('androdex.test_rec2')::uuid;
  v_row public.bonus_penalty_records;
  v_super uuid := auth.uid();
begin
  -- A decision without a meaningful reason is refused.
  v_failed := false;
  begin
    perform public.review_bonus_record(v_rec2, 'reject', null);
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'super admin: decision reason is required';
  v_failed := false;
  begin
    perform public.review_bonus_record(v_rec2, 'reject', 'no');
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'super admin: too-short decision reason must be rejected';

  -- Invalid decisions are refused.
  v_failed := false;
  begin
    perform public.review_bonus_record(v_rec2, 'maybe', 'Perhaps approved');
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'super admin: invalid decision must be rejected';
  assert (select status::text from public.bonus_penalty_records where id = v_rec2) = 'proposed',
    'super admin: failed validations must leave the record proposed';

  -- Valid rejection records reviewer, timestamp and reason.
  select * into v_row from public.review_bonus_record(
    v_rec2, 'reject', 'Evidence did not match the shift report'
  );
  assert v_row.status = 'rejected', 'super admin: expected rejected status';
  assert v_row.approved_by is null and v_row.approved_at is null,
    'rejected adjustment must not record approval metadata';
  assert v_row.decided_by = v_super, 'rejected adjustment must record decided_by';
  assert v_row.decided_at is not null, 'rejected adjustment must record decided_at';
  assert v_row.decision_reason = 'Evidence did not match the shift report',
    'rejected adjustment must store the decision reason';

  -- Decided records cannot be reviewed again.
  v_failed := false;
  begin
    perform public.review_bonus_record(v_rec2, 'approve', 'Second decision attempt');
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'super admin: rejected adjustment cannot be decided twice';

  -- Approve the seeded proposal (created by store admin A, for employee A1).
  select * into v_row from public.review_bonus_record(
    'e0000000-0000-4000-8000-000000000001', 'approve', 'Verified against monthly sales report'
  );
  assert v_row.status = 'approved', 'super admin: expected approved status';
  assert v_row.approved_by = v_super, 'approved adjustment must record approver';
  assert v_row.approved_at is not null, 'approved adjustment must record approval time';
  assert v_row.decided_by = v_super, 'approved adjustment must record decided_by';
  assert v_row.decided_at is not null, 'approved adjustment must record decided_at';
  assert v_row.decision_reason = 'Verified against monthly sales report',
    'approved adjustment must store the decision reason';

  -- Every decision is audited with its actor, status and reason.
  assert exists (
    select 1 from public.audit_logs
    where action = 'bonus_record.approved'
      and entity_id = 'e0000000-0000-4000-8000-000000000001'
      and actor_id = v_super
      and store_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and metadata ->> 'decision_reason' = 'Verified against monthly sales report'
  ), 'audit: bonus approval must be logged with actor, store and reason';
  assert exists (
    select 1 from public.audit_logs
    where action = 'bonus_record.rejected'
      and entity_id = v_rec2
      and actor_id = v_super
      and metadata ->> 'decision_reason' = 'Evidence did not match the shift report'
  ), 'audit: bonus rejection must be logged with actor and reason';

  -- Even a trusted admin cannot overwrite the amount of an approved record.
  -- Decided rows are hidden by the UPDATE policy, so the statement affects 0 rows.
  update public.bonus_penalty_records set amount = 1
  where id = 'e0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, format('super admin: approved adjustment update should touch 0 rows, touched %s', n);
  assert (
    select amount from public.bonus_penalty_records
    where id = 'e0000000-0000-4000-8000-000000000001'
  ) = 100000, 'approved adjustment amount must remain unchanged';
end $$;

select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
  v_uid uuid;
  v_at timestamptz;
begin
  select approved_by, approved_at into v_uid, v_at
  from public.bonus_penalty_records
  where id = 'e0000000-0000-4000-8000-000000000001';
  assert v_uid = '11111111-1111-4111-8111-111111111111',
    'admin A: approval must be attributed to the super admin reviewer';
  assert v_at is not null, 'admin A: approval timestamp must be preserved';

  -- Decided records are fully immutable for store admins too (0 rows updated).
  update public.bonus_penalty_records set amount = 1
  where id = 'e0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, format('admin A: approved bonus amount update should touch 0 rows, touched %s', n);

  update public.bonus_penalty_records set status = 'rejected'
  where id = 'e0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, format('admin A: approved bonus status update should touch 0 rows, touched %s', n);

  assert (
    select status::text = 'approved' and amount = 100000
    from public.bonus_penalty_records
    where id = 'e0000000-0000-4000-8000-000000000001'
  ), 'admin A: approved bonus must remain approved with the original amount';

  -- Approved records cannot be deleted through the client.
  delete from public.bonus_penalty_records
  where id = 'e0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, format('admin A: approved bonus delete should touch 0 rows, touched %s', n);
  assert exists (
    select 1 from public.bonus_penalty_records
    where id = 'e0000000-0000-4000-8000-000000000001'
  ), 'admin A: approved bonus row must still exist';
end $$;

-- ===========================================================================
-- 11. Attendance geofence on check-in/check-out + audited admin override
-- ===========================================================================
-- Store B is configured with coordinates (41.311081, 69.240562) and a 150 m radius.
select set_config('request.jwt.claims', '{"sub":"66666666-6666-4666-8666-666666666666","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
  v_att public.attendance;
  v_store_b constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
begin
  -- Missing GPS coordinates are refused when the store has a geofence.
  v_failed := false;
  begin
    perform public.check_in(v_store_b, null::numeric, null::numeric, null::text, null::text);
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: check-in without coordinates must be refused';
  assert (select count(*) from public.attendance) = 0,
    'emp B1: refused check-in must not create a row';

  -- Half a coordinate pair is invalid.
  v_failed := false;
  begin
    perform public.check_in(v_store_b, 41.311081, null::numeric, null::text, null::text);
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: incomplete coordinate pair must be refused';

  -- Coordinates outside the geofence are refused.
  v_failed := false;
  begin
    perform public.check_in(v_store_b, 41.400000, 69.300000, null::text, null::text);
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: check-in outside geofence must be refused';
  assert (select count(*) from public.attendance) = 0,
    'emp B1: outside-geofence check-in must not create a row';

  -- Coordinates on site succeed and record the geofence result.
  select * into v_att from public.check_in(
    v_store_b, 41.311081, 69.240562, null::text, 'On site'
  );
  assert v_att.check_in_geofence_result = 'inside',
    'emp B1: check-in must record inside geofence result';
  assert v_att.check_in_distance_m is not null and v_att.check_in_distance_m <= 1,
    'emp B1: check-in must record computed distance';
  perform set_config('androdex.test_att_b1', v_att.id::text, true);

  -- Duplicate check-in on the same day is refused.
  v_failed := false;
  begin
    perform public.check_in(v_store_b, 41.311081, 69.240562, null::text, null::text);
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: duplicate check-in must be refused';

  -- Check-out enforces the same geofence as check-in.
  v_failed := false;
  begin
    perform public.check_out(v_att.id, null::numeric, null::numeric, null::text);
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: check-out without coordinates must be refused';

  v_failed := false;
  begin
    perform public.check_out(v_att.id, 41.400000, 69.300000, null::text);
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: check-out outside geofence must be refused';
  assert (select check_out_time from public.attendance where id = v_att.id) is null,
    'emp B1: refused check-outs must not close the shift';

  v_failed := false;
  begin
    perform public.check_out(v_att.id, 41.311081, 69.240562, 'bad/path.exe');
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: check-out with unsafe photo path must be refused';

  -- Employees cannot use the admin override.
  v_failed := false;
  begin
    perform public.override_check_out(v_att.id, 'Employee override attempt', null, null);
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: must not override own check-out without geofence';
end $$;

-- Store admin A cannot override another store's attendance either.
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
declare
  v_failed boolean := false;
begin
  v_failed := false;
  begin
    perform public.override_check_out(
      current_setting('androdex.test_att_b1')::uuid, 'Cross-store override attempt', null, null
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'admin A: must not override another store''s check-out';
  assert (
    select check_out_time from public.attendance
    where id = current_setting('androdex.test_att_b1')::uuid
  ) is null, 'admin A: cross-store override must not modify the row';
end $$;

-- Store admin B can override with a documented reason; self-override is forbidden.
select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);

do $$
declare
  v_failed boolean;
  v_att public.attendance;
  v_att_b1 uuid := current_setting('androdex.test_att_b1')::uuid;
  v_store_b constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_emp_b1 constant uuid := '66666666-6666-4666-8666-666666666666';
begin
  -- Reason is mandatory.
  v_failed := false;
  begin
    perform public.override_check_out(v_att_b1, 'no', null, null);
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'admin B: override without a sufficient reason must fail';

  -- Valid override closes the shift and records the exception.
  select * into v_att from public.override_check_out(
    v_att_b1, 'Employee device battery died on site; verified with supervisor', null, null
  );
  assert v_att.check_out_time is not null, 'admin B: override must close the shift';
  assert v_att.check_out_geofence_result = 'overridden',
    'admin B: override must record overridden result';
  assert v_att.check_out_override_by = auth.uid(),
    'admin B: override must record the overriding admin';
  assert v_att.check_out_override_at is not null, 'admin B: override must record time';
  assert v_att.check_out_override_reason = 'Employee device battery died on site; verified with supervisor',
    'admin B: override must store the reason';
  assert v_att.employee_id = v_emp_b1, 'admin B: override must keep the employee owner';
  assert v_att.check_out_latitude is null and v_att.check_out_longitude is null,
    'admin B: override without coordinates must not invent coordinates';
  assert v_att.check_out_distance_m is null,
    'admin B: override without coordinates must not invent distance';

  -- A second override/check-out cannot close the shift again.
  v_failed := false;
  begin
    perform public.override_check_out(v_att_b1, 'Second override attempt', null, null);
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'admin B: override must reject an already checked-out row';

  -- Admin B checks in on site, then cannot override their own attendance.
  select * into v_att from public.check_in(v_store_b, 41.311081, 69.240562, null::text, null::text);
  perform set_config('androdex.test_att_admin_b', v_att.id::text, true);
  v_failed := false;
  begin
    perform public.override_check_out(v_att.id, 'Self override attempt', null, null);
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'admin B: must not override own attendance';
  assert (select check_out_time from public.attendance where id = v_att.id) is null,
    'admin B: refused self-override must leave shift open';

  -- The admin can still complete their own normal geofenced check-out.
  select * into v_att from public.check_out(v_att.id, 41.311081, 69.240562, null::text);
  assert v_att.check_out_time is not null, 'admin B: normal on-site check-out must succeed';
  assert v_att.check_out_geofence_result = 'inside',
    'admin B: normal check-out must record inside result';

  -- Override audit entry records actor, store, employee and reason.
  assert exists (
    select 1 from public.audit_logs
    where action = 'attendance.checkout_overridden'
      and entity_type = 'attendance'
      and entity_id = v_att_b1
      and actor_id = auth.uid()
      and store_id = v_store_b
      and metadata ->> 'employee_id' = v_emp_b1::text
      and metadata ->> 'reason' = 'Employee device battery died on site; verified with supervisor'
  ), 'audit: override must be logged with actor, employee and reason';
end $$;

-- The overridden employee cannot check out again after the override.
select set_config('request.jwt.claims', '{"sub":"66666666-6666-4666-8666-666666666666","role":"authenticated"}', true);

do $$
declare
  v_failed boolean := false;
begin
  v_failed := false;
  begin
    perform public.check_out(
      current_setting('androdex.test_att_b1')::uuid, 41.311081, 69.240562, null::text
    );
  exception when sqlstate 'P0001' then
    v_failed := true;
  end;
  assert v_failed, 'emp B1: check-out after admin override must fail';
end $$;

-- ===========================================================================
-- 12. Storage path rules, upload/delete audit events
-- ===========================================================================
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_failed boolean;
  v_id uuid;
  v_store_a constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_store_b constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_valid_photo_path text := v_store_a::text || '/' || auth.uid()::text ||
    '/11111111-1111-4111-8111-111111111111.jpg';
begin
  -- Strict path shape per bucket.
  assert public.is_valid_storage_path('attendance-photos', v_valid_photo_path),
    'storage: valid attendance path must be accepted';
  assert not public.is_valid_storage_path(
    'attendance-photos',
    v_store_a::text || '/' || auth.uid()::text || '/11111111-1111-4111-8111-111111111111.exe'
  ), 'storage: executable extension must be rejected';
  assert not public.is_valid_storage_path(
    'attendance-photos',
    v_store_a::text || '/' || auth.uid()::text || '/../11111111-1111-4111-8111-111111111111.jpg'
  ), 'storage: traversal paths must be rejected';
  assert not public.is_valid_storage_path('avatars', v_valid_photo_path),
    'storage: bucket-specific path shape must be enforced';
  assert public.is_valid_storage_path(
    'avatars', auth.uid()::text || '/11111111-1111-4111-8111-111111111111.webp'
  ), 'storage: valid avatar path must be accepted';
  assert not public.is_valid_storage_path(
    'attendance-photos',
    v_store_a::text || '/' || auth.uid()::text || '/11111111-1111-4111-8111-111111111111.php.jpg'
  ), 'storage: double extensions must be rejected';

  -- Attachment pointer validation binds task assignee, store and uploader prefix.
  assert public.is_valid_task_attachment_path(
    'c0000000-0000-4000-8000-000000000001', v_valid_photo_path
  ), 'storage: task attachment path must match task store and assignee';
  assert not public.is_valid_task_attachment_path(
    'c0000000-0000-4000-8000-000000000001',
    v_store_a::text || '/' || auth.uid()::text || '/11111111-1111-4111-8111-111111111111.exe'
  ), 'storage: task attachment with unsafe extension must be rejected';
  assert not public.is_valid_task_attachment_path(
    'c0000000-0000-4000-8000-000000000001',
    v_store_b::text || '/' || auth.uid()::text || '/11111111-1111-4111-8111-111111111111.jpg'
  ), 'storage: task attachment path must belong to the task store';

  -- Upload audit event succeeds for the owner's valid path.
  v_id := public.log_storage_event('attendance-photos', v_valid_photo_path, 'storage.uploaded');
  assert v_id is not null, 'storage: upload audit event must return an id';

  -- Owner mismatch, unsafe extension and cross-store paths are rejected.
  v_failed := false;
  begin
    perform public.log_storage_event(
      'attendance-photos',
      v_store_a::text || '/' || '55555555-5555-4555-8555-555555555555'::text ||
        '/11111111-1111-4111-8111-111111111111.jpg',
      'storage.uploaded'
    );
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'storage: audit event for another user''s upload path must be rejected';

  v_failed := false;
  begin
    perform public.log_storage_event(
      'attendance-photos',
      v_store_a::text || '/' || auth.uid()::text || '/11111111-1111-4111-8111-111111111111.exe',
      'storage.uploaded'
    );
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'storage: audit event for unsafe extension must be rejected';

  v_failed := false;
  begin
    perform public.log_storage_event(
      'attendance-photos',
      v_store_b::text || '/' || auth.uid()::text || '/11111111-1111-4111-8111-111111111111.jpg',
      'storage.uploaded'
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'storage: audit event for another store must be rejected';

  v_failed := false;
  begin
    perform public.log_storage_event('unknown-bucket', v_valid_photo_path, 'storage.uploaded');
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'storage: unknown bucket must be rejected';
end $$;

select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);

do $$
declare
  v_failed boolean := false;
begin
  -- Admin B cannot record storage events for store A.
  v_failed := false;
  begin
    perform public.log_storage_event(
      'attendance-photos',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/11111111-1111-4111-8111-111111111111.jpg',
      'storage.uploaded'
    );
  exception when sqlstate '22023' then
    v_failed := true;
  end;
  assert v_failed, 'admin B: must not record uploads against another user/store';
end $$;

-- Super admin can read the storage upload audit event.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

do $$
begin
  assert exists (
    select 1 from public.audit_logs
    where action = 'storage.uploaded'
      and entity_type = 'storage_object'
      and store_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and actor_id = '44444444-4444-4444-8444-444444444444'
      and metadata ->> 'bucket' = 'attendance-photos'
  ), 'audit: storage upload event must record bucket, store and actor';
end $$;

-- ===========================================================================
-- 13. Anonymous role has no table or function privileges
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

-- ===========================================================================
-- 14. 0009: audit catalog drift, forged events and storage anti-forgery
-- ===========================================================================
do $$
declare
  n integer;
begin
  select count(*) into n from public.audit_action_catalog;
  assert n = 42, format('audit catalog: expected 42 actions, saw %s', n);

  assert exists (
    select 1 from public.audit_action_catalog
    where action = 'task.submitted' and entity_type = 'task'
      and scope = 'task_employee' and require_entity_id
  ), 'audit catalog: task.submitted must be a task_employee event with an entity id';
  assert exists (
    select 1 from public.audit_action_catalog
    where action = 'attendance.checked_in' and entity_type = 'attendance' and scope = 'system'
  ), 'audit catalog: attendance events must be trigger-only';
  assert exists (
    select 1 from public.audit_action_catalog
    where action = 'storage.uploaded' and entity_type = 'storage_object' and scope = 'storage'
  ), 'audit catalog: storage events must be RPC-only';

  -- The catalog and trigger functions are not client-reachable.
  assert not has_table_privilege('authenticated', 'public.audit_action_catalog', 'select'),
    'authenticated must not read the audit catalog';
  assert not has_function_privilege('authenticated', 'public.audit_plan_change()', 'execute'),
    'authenticated must not execute trigger functions directly';
  assert not has_function_privilege('authenticated', 'public.audit_bonus_record()', 'execute'),
    'authenticated must not execute bonus audit trigger directly';
end $$;

select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  v_failed boolean;
  n integer;
begin
  -- Catalogued but trigger-only events cannot be forged by an employee.
  v_failed := false;
  begin
    perform public.log_audit(
      'attendance.checked_in', 'attendance',
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'audit: employees must not forge trigger-only attendance events';

  v_failed := false;
  begin
    perform public.log_audit(
      'plan.created', 'plan', '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'audit: employees must not write store-managed plan events';

  v_failed := false;
  begin
    perform public.log_audit(
      'task.approved', 'task', 'c0000000-0000-4000-8000-000000000001',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'audit: employees must not log task approvals';

  v_failed := false;
  begin
    perform public.log_audit(
      'task.accepted', 'profile', 'c0000000-0000-4000-8000-000000000001',
      null, '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'audit: entity type must match the catalog';

  v_failed := false;
  begin
    perform public.log_audit('task.accepted', 'task', null, null, '{}'::jsonb);
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'AUDIT_ENTITY_REQUIRED';
  end;
  assert v_failed, 'audit: catalogued actions may require an entity id';

  -- Anti-forgery: storage audit requires a real object row. The path is
  -- syntactically valid but no such object was uploaded.
  v_failed := false;
  begin
    perform public.log_storage_event(
      'attendance-photos',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/44444444-4444-4444-8444-444444444444.jpg',
      'storage.uploaded'
    );
  exception when sqlstate 'P0002' then
    v_failed := sqlerrm = 'STORAGE_OBJECT_NOT_FOUND';
  end;
  assert v_failed, 'storage: fabricated upload paths must be rejected';

  -- Direct client storage writes are denied by RLS (no INSERT policy).
  v_failed := false;
  begin
    insert into storage.objects (bucket_id, name, owner)
    values (
      'task-evidence',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/77777777-7777-4777-8777-777777777777.jpg',
      auth.uid()
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'storage: authenticated clients must not insert objects directly';

  -- UPDATE / DELETE have no policy either: they silently affect zero rows.
  update storage.objects
  set name = name
  where bucket_id = 'attendance-photos'
    and name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/11111111-1111-4111-8111-111111111111.jpg';
  get diagnostics n = row_count;
  assert n = 0, format('storage: direct UPDATE must affect 0 rows, touched %s', n);

  delete from storage.objects
  where bucket_id = 'attendance-photos'
    and name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/11111111-1111-4111-8111-111111111111.jpg';
  get diagnostics n = row_count;
  assert n = 0, format('storage: direct DELETE must affect 0 rows, touched %s', n);
  assert exists (
    select 1 from storage.objects
    where bucket_id = 'attendance-photos'
      and name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/11111111-1111-4111-8111-111111111111.jpg'
  ), 'storage: object must survive blocked client delete';

  -- SELECT stays available for signed-URL reads.
  assert exists (
    select 1 from storage.objects
    where bucket_id = 'attendance-photos'
      and name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/11111111-1111-4111-8111-111111111111.jpg'
  ), 'storage: owners must still read their objects';
end $$;

-- Store admins can log their own store's events but not trigger-only/global ones.
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
declare
  v_failed boolean;
  v_id uuid;
begin
  v_id := public.log_audit(
    'plan.created', 'plan', '11111111-1111-4111-8111-111111111111',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{}'::jsonb
  );
  assert v_id is not null, 'audit: store admin may log plan events for their store';

  v_failed := false;
  begin
    perform public.log_audit(
      'plan.created', 'plan', '11111111-1111-4111-8111-111111111111',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'audit: store admin must not log another store''s plan events';

  v_failed := false;
  begin
    perform public.log_audit(
      'membership.created', 'store_membership',
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{}'::jsonb
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'audit: membership events are trigger-only';
end $$;

-- ===========================================================================
-- 15. 0009: task evidence is mandatory, validated and object-backed
-- ===========================================================================
reset role;

insert into public.tasks (
  id, store_id, title, assigned_to, created_by, priority, status, start_date, deadline
)
values
  (
    'c0000000-0000-4000-8000-000000000010', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'Evidence task', '55555555-5555-4555-8555-555555555555',
    '22222222-2222-4222-8222-222222222222', 'medium', 'accepted', current_date,
    now() + interval '2 days'
  ),
  (
    'c0000000-0000-4000-8000-000000000011', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'No-submission task', '55555555-5555-4555-8555-555555555555',
    '22222222-2222-4222-8222-222222222222', 'medium', 'accepted', current_date,
    now() + interval '2 days'
  );

insert into storage.objects (bucket_id, name, owner)
values (
  'task-evidence',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/55555555-5555-4555-8555-555555555555/22222222-2222-4222-8222-222222222222.jpg',
  '55555555-5555-4555-8555-555555555555'
);

select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  v_failed boolean;
  v_sub uuid;
  v_evidence jsonb := jsonb_build_object(
    'storage_path',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/55555555-5555-4555-8555-555555555555/22222222-2222-4222-8222-222222222222.jpg',
    'file_name', 'evidence.jpg',
    'file_type', 'image/jpeg',
    'file_size', 1234
  );
begin
  -- Evidence is mandatory: null / empty / non-array payloads are refused.
  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'no evidence', '[]'::jsonb
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'EVIDENCE_REQUIRED';
  end;
  assert v_failed, 'evidence: empty attachment list must be rejected';

  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'null evidence', null
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'EVIDENCE_REQUIRED';
  end;
  assert v_failed, 'evidence: null attachment list must be rejected';

  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'too many',
      (select jsonb_agg(v_evidence) from generate_series(1, 5))
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'TOO_MANY_ATTACHMENTS';
  end;
  assert v_failed, 'evidence: more than 4 attachments must be rejected';

  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'wrong store',
      jsonb_build_array(jsonb_set(v_evidence, '{storage_path}', to_jsonb(
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/55555555-5555-4555-8555-555555555555/22222222-2222-4222-8222-222222222222.jpg'::text
      )))
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'INVALID_ATTACHMENT_PATH';
  end;
  assert v_failed, 'evidence: path must match task store and uploader';

  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'bad type',
      jsonb_build_array(jsonb_set(v_evidence, '{file_type}', '"image/png"'::jsonb))
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'INVALID_ATTACHMENT_TYPE';
  end;
  assert v_failed, 'evidence: MIME type must match the stored extension';

  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'zero size',
      jsonb_build_array(jsonb_set(v_evidence, '{file_size}', '0'::jsonb))
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'INVALID_ATTACHMENT_SIZE';
  end;
  assert v_failed, 'evidence: zero-byte files must be rejected';

  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'oversize',
      jsonb_build_array(jsonb_set(v_evidence, '{file_size}', '8388609'::jsonb))
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'INVALID_ATTACHMENT_SIZE';
  end;
  assert v_failed, 'evidence: files above 8 MiB must be rejected';

  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'bad name',
      jsonb_build_array(jsonb_set(v_evidence, '{file_name}', '"payload.exe"'::jsonb))
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'INVALID_ATTACHMENT_NAME';
  end;
  assert v_failed, 'evidence: executable file names must be rejected';

  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'duplicate',
      jsonb_build_array(v_evidence, v_evidence)
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'DUPLICATE_ATTACHMENT';
  end;
  assert v_failed, 'evidence: duplicate attachment paths must be rejected';

  -- Valid shape but no uploaded object behind it.
  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'missing object',
      jsonb_build_array(jsonb_set(v_evidence, '{storage_path}', to_jsonb(
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/55555555-5555-4555-8555-555555555555/99999999-9999-4999-8999-999999999999.jpg'::text
      )))
    );
  exception when sqlstate '22023' then
    v_failed := sqlerrm = 'ATTACHMENT_NOT_FOUND';
  end;
  assert v_failed, 'evidence: attachments must reference an existing storage object';

  -- Only the assignee may submit.
  perform set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}', true);
  v_failed := false;
  begin
    perform public.submit_task(
      'c0000000-0000-4000-8000-000000000010', 'not mine',
      jsonb_build_array(v_evidence)
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;
  assert v_failed, 'evidence: non-assignees must not submit';

  -- Employees cannot jump straight to submitted.
  perform set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
  v_failed := false;
  begin
    update public.tasks set status = 'submitted'
    where id = 'c0000000-0000-4000-8000-000000000010';
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'tasks: employees must not set submitted directly';

  -- Back as the assignee: the legitimate submission succeeds.
  perform set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
  v_sub := public.submit_task(
    'c0000000-0000-4000-8000-000000000010', 'Finished with evidence',
    jsonb_build_array(v_evidence)
  );
  assert v_sub is not null, 'evidence: valid submission must return an id';
  assert (
    select status::text from public.tasks where id = 'c0000000-0000-4000-8000-000000000010'
  ) = 'submitted', 'evidence: task must become submitted';
  assert exists (
    select 1 from public.task_attachments
    where submission_id = v_sub
      and storage_path = v_evidence ->> 'storage_path'
      and file_type = 'image/jpeg'
      and file_size = 1234
  ), 'evidence: attachment metadata must be persisted';

  perform set_config('androdex.test_evidence_sub', v_sub::text, true);
end $$;

-- Admin cannot bypass the submission record, and clients cannot edit it.
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
declare
  v_failed boolean;
  n integer;
  v_sub uuid := current_setting('androdex.test_evidence_sub')::uuid;
begin
  v_failed := false;
  begin
    update public.tasks set status = 'submitted'
    where id = 'c0000000-0000-4000-8000-000000000011';
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'tasks: admins cannot set submitted without a pending submission';

  update public.task_submissions set status = 'approved' where id = v_sub;
  get diagnostics n = row_count;
  assert n = 0, format('evidence: direct submission approval must affect 0 rows, touched %s', n);
  assert (
    select status::text from public.task_submissions where id = v_sub
  ) = 'pending', 'evidence: submission must remain pending after blocked direct update';

  -- review_task() remains the only approval path.
  perform public.review_task(v_sub, true, 'Evidence verified');
  assert (
    select status::text from public.task_submissions where id = v_sub
  ) = 'approved', 'evidence: review_task must approve the submission';
end $$;

-- ===========================================================================
-- 16. 0009: direct RLS mutations are audited by database triggers
-- ===========================================================================
reset role;

-- A fresh profile for the delete-audit test (seeded as postgres: no trigger).
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000', '88888888-8888-4888-8888-888888888888',
  'authenticated', 'authenticated', 'rls-delete-me@example.invalid', '',
  now(), '{"role":"employee"}', '{"full_name":"Delete Me"}', now(), now()
);

-- Attendance rows are written only through RPCs; seed one as postgres so the
-- super-admin delete policy can exercise the attendance delete trigger.
insert into public.attendance (
  id, employee_id, store_id, work_date, check_in_time, notes
) values (
  '99999999-0000-4000-8000-000000000099',
  '55555555-5555-4555-8555-555555555555',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  current_date - 2, now() - interval '2 days', 'delete trigger audit'
);

select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  v_plan uuid;
  v_rule uuid;
  v_record uuid;
begin
  -- Plans: INSERT / UPDATE / DELETE all audit through the trigger.
  insert into public.plans (
    store_id, title, period_type, target_value, start_date, end_date, created_by
  ) values (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Trigger plan', 'monthly', 10,
    current_date, current_date + 30, auth.uid()
  ) returning id into v_plan;

  update public.plans set target_value = 20 where id = v_plan;
  delete from public.plans where id = v_plan;

  assert (
    select count(*) from public.audit_logs
    where action = 'plan.created' and entity_id = v_plan and actor_id = auth.uid()
  ) = 1, 'audit trigger: plan.created must be recorded once';
  assert (
    select count(*) from public.audit_logs
    where action = 'plan.updated' and entity_id = v_plan and actor_id = auth.uid()
  ) = 1, 'audit trigger: plan.updated must be recorded once';
  assert (
    select count(*) from public.audit_logs
    where action = 'plan.deleted' and entity_id = v_plan and actor_id = auth.uid()
  ) = 1, 'audit trigger: plan.deleted must be recorded once';

  -- Bonus rules: same trigger coverage.
  insert into public.bonus_penalty_rules (
    store_id, name, rule_type, calculation_type, amount, created_by
  ) values (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Trigger rule', 'bonus', 'fixed', 1000, auth.uid()
  ) returning id into v_rule;

  update public.bonus_penalty_rules set amount = 2000 where id = v_rule;
  delete from public.bonus_penalty_rules where id = v_rule;

  assert (
    select count(*) from public.audit_logs
    where action = 'bonus_rule.created' and entity_id = v_rule and actor_id = auth.uid()
  ) = 1, 'audit trigger: bonus_rule.created must be recorded once';
  assert (
    select count(*) from public.audit_logs
    where action = 'bonus_rule.updated' and entity_id = v_rule and actor_id = auth.uid()
  ) = 1, 'audit trigger: bonus_rule.updated must be recorded once';
  assert (
    select count(*) from public.audit_logs
    where action = 'bonus_rule.deleted' and entity_id = v_rule and actor_id = auth.uid()
  ) = 1, 'audit trigger: bonus_rule.deleted must be recorded once';

  -- Bonus record insert/update audits through the (replaced) trigger.
  insert into public.bonus_penalty_records (
    employee_id, store_id, amount, reason, status, created_by
  ) values (
    '44444444-4444-4444-8444-444444444444', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    5000, 'Trigger proposal', 'proposed', auth.uid()
  ) returning id into v_record;

  assert (
    select count(*) from public.audit_logs
    where action = 'bonus_record.created' and entity_id = v_record and actor_id = auth.uid()
  ) = 1, 'audit trigger: bonus_record.created must be recorded once';
end $$;

-- Super admin triggers: membership, attendance, profile deletion.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

do $$
declare
  n integer;
  v_membership uuid;
begin
  select id into v_membership from public.store_memberships
  where user_id = '44444444-4444-4444-8444-444444444444'
    and store_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  update public.store_memberships
  set membership_role = 'employee'
  where id = v_membership;
  assert (
    select count(*) from public.audit_logs
    where action = 'membership.updated' and entity_id = v_membership and actor_id = auth.uid()
  ) = 1, 'audit trigger: membership.updated must be recorded once';

  -- Attendance RPCs audit through the trigger; the explicit override row must
  -- not be duplicated by the trigger.
  select count(*) into n from public.audit_logs where action = 'attendance.checked_in';
  assert n >= 1, 'audit trigger: check_in RPCs must create attendance.checked_in rows';
  select count(*) into n from public.audit_logs where action = 'attendance.checked_out';
  assert n >= 1, 'audit trigger: check_out RPCs must create attendance.checked_out rows';
  select count(*) into n from public.audit_logs where action = 'attendance.checkout_overridden';
  assert n = 1, format('audit trigger: override must be audited exactly once, saw %s', n);

  delete from public.attendance where id = '99999999-0000-4000-8000-000000000099';
  assert (
    select count(*) from public.audit_logs
    where action = 'attendance.deleted'
      and entity_id = '99999999-0000-4000-8000-000000000099'
      and actor_id = auth.uid()
  ) = 1, 'audit trigger: attendance.deleted must be recorded once';

  -- Profile deletion audits with a null store (global system event).
  delete from public.profiles where id = '88888888-8888-4888-8888-888888888888';
  assert (
    select count(*) from public.audit_logs
    where action = 'profile.deleted'
      and entity_id = '88888888-8888-4888-8888-888888888888'
      and actor_id = auth.uid()
      and store_id is null
  ) = 1, 'audit trigger: profile.deleted must be recorded once';

  -- Membership delete trigger (run last: it removes store A access).
  delete from public.store_memberships where id = v_membership;
  assert (
    select count(*) from public.audit_logs
    where action = 'membership.deleted' and entity_id = v_membership and actor_id = auth.uid()
  ) = 1, 'audit trigger: membership.deleted must be recorded once';
end $$;

rollback;
