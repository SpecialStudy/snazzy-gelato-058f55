-- ============================================================================
-- AndroDex · 0007 · Fix enum typing in review_task()
-- ============================================================================
-- PostgreSQL resolves a CASE expression over string literals to `text`, which
-- cannot be assigned directly to an enum column. review_task() updates both
-- task_submissions.status (submission_status) and tasks.status (task_status),
-- so each branch must be cast explicitly. Replaces the function body only.
-- ============================================================================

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

grant execute on function public.review_task(uuid, boolean, text) to authenticated;
revoke execute on function public.review_task(uuid, boolean, text) from public, anon;
