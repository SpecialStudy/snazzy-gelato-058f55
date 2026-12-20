import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { createSignedUrlMap } from '@/lib/storage/signed';
import { normalizeTimeZone } from '@/lib/domain';
import { TASK_EVIDENCE_BUCKET } from '@/lib/storage/paths';
import { ApprovalsView, type ApprovalItem } from '@/components/approvals/approvals-view';
import type { Profile, Store, Task, TaskAttachment, TaskSubmission } from '@/lib/types';

export const metadata: Metadata = { title: 'Approvals' };

export default async function ApprovalsPage() {
  await requireAdmin();
  const { locale } = await getServerI18n();
  const supabase = await createClient();

  const { data: submissionRows, error } = await supabase
    .from('task_submissions')
    .select('*')
    .eq('status', 'pending')
    .order('submitted_at', { ascending: true });
  if (error) console.error('[androdex:approvals] submissions:', error.message);

  const submissions = (submissionRows ?? []) as TaskSubmission[];
  const taskIds = [...new Set(submissions.map((s) => s.task_id))];

  const [tasksRes, attachmentsRes] = await Promise.all([
    taskIds.length > 0
      ? supabase.from('tasks').select('id, title, store_id').in('id', taskIds)
      : Promise.resolve({ data: [] as Array<Pick<Task, 'id' | 'title' | 'store_id'>>, error: null }),
    taskIds.length > 0
      ? supabase.from('task_attachments').select('*').in('task_id', taskIds)
      : Promise.resolve({ data: [] as TaskAttachment[], error: null }),
  ]);

  for (const [label, res] of [
    ['tasks', tasksRes],
    ['attachments', attachmentsRes],
  ] as const) {
    if (res.error) console.error(`[androdex:approvals] ${label}:`, res.error.message);
  }

  const tasks = (tasksRes.data ?? []) as Array<Pick<Task, 'id' | 'title' | 'store_id'>>;
  const attachments = (attachmentsRes.data ?? []) as TaskAttachment[];

  const storeIds = [...new Set(tasks.map((task) => task.store_id))];
  const employeeIds = [...new Set(submissions.map((s) => s.employee_id))];

  const [storesRes, profilesRes, urlMap] = await Promise.all([
    storeIds.length > 0
      ? supabase.from('stores').select('id, name, timezone').in('id', storeIds)
      : Promise.resolve({ data: [] as Array<Pick<Store, 'id' | 'name' | 'timezone'>>, error: null }),
    employeeIds.length > 0
      ? supabase.from('profiles').select('id, full_name').in('id', employeeIds)
      : Promise.resolve({ data: [] as Array<Pick<Profile, 'id' | 'full_name'>>, error: null }),
    createSignedUrlMap(
      TASK_EVIDENCE_BUCKET,
      attachments.map((a) => a.storage_path),
    ),
  ]);

  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const storeById = new Map(
    ((storesRes.data ?? []) as Array<Pick<Store, 'id' | 'name' | 'timezone'>>).map((s) => [s.id, s]),
  );
  const nameById = new Map(
    ((profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name'>>).map((p) => [p.id, p.full_name]),
  );

  const items: ApprovalItem[] = submissions
    .map((submission) => {
      const task = taskById.get(submission.task_id);
      if (!task) return null;
      const store = storeById.get(task.store_id);
      return {
        submissionId: submission.id,
        taskId: task.id,
        taskTitle: task.title,
        storeName: store?.name ?? '—',
        timezone: normalizeTimeZone(store?.timezone),
        employeeName: nameById.get(submission.employee_id) ?? '—',
        submittedAt: submission.submitted_at,
        comment: submission.comment,
        attachments: attachments
          .filter((a) => a.submission_id === submission.id)
          .map((a) => ({
            id: a.id,
            fileName: a.file_name ?? 'File',
            fileType: a.file_type,
            url: urlMap[a.storage_path] ?? null,
          })),
      } satisfies ApprovalItem;
    })
    .filter((item): item is ApprovalItem => item !== null);

  return <ApprovalsView items={items} locale={locale} />;
}
