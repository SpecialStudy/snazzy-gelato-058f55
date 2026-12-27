import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { TasksView, type TaskListItem } from '@/components/tasks/tasks-view';
import { isValidUuid } from '@/lib/data/validators';
import { dateInTimeZone, normalizeTimeZone } from '@/lib/domain';
import { DISPLAY_TASK_STATUSES, type DisplayTaskStatus } from '@/lib/task-status';
import type { Profile, Store, Task } from '@/lib/types';

export const metadata: Metadata = { title: 'Tasks' };

type TasksSearchParams = {
  assignee?: string;
  status?: string;
  store?: string;
  overdue?: string;
  upcoming?: string;
  completed?: string;
};

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<TasksSearchParams>;
}) {
  const ctx = await requireAuth();
  const { t } = await getServerI18n();
  const supabase = await createClient();
  const params = await searchParams;
  const isAdmin = ctx.role !== 'employee';

  // Related-tasks links pass `?assignee=<profileId>`. Employees may only
  // filter to themselves; RLS still restricts which tasks are returned.
  const requestedAssignee =
    params.assignee && isValidUuid(params.assignee) ? params.assignee : undefined;
  const initialAssigneeId =
    requestedAssignee && (isAdmin || requestedAssignee === ctx.userId)
      ? requestedAssignee
      : undefined;

  // Dashboard deep links (?overdue=1, ?upcoming=1, ?completed=today) and
  // ?status=<display status>. Only managers get the extra scoped views;
  // employees always land on their own task list.
  const initialStatus: DisplayTaskStatus | undefined =
    params.status && (DISPLAY_TASK_STATUSES as string[]).includes(params.status)
      ? (params.status as DisplayTaskStatus)
      : undefined;
  const initialOverdue = isAdmin && params.overdue === '1';
  const initialUpcoming = isAdmin && params.upcoming === '1';
  const initialCompletedToday = isAdmin && params.completed === 'today';
  const initialStoreId =
    isAdmin && params.store && isValidUuid(params.store) ? params.store : undefined;

  const [tasksRes, profilesRes, storesRes] = await Promise.all([
    supabase.from('tasks').select('*').order('deadline', { ascending: true }),
    supabase.from('profiles').select('id, full_name'),
    supabase.from('stores').select('id, name, timezone'),
  ]);

  for (const [label, res] of [
    ['tasks', tasksRes],
    ['profiles', profilesRes],
    ['stores', storesRes],
  ] as const) {
    if (res.error) console.error(`[androdex:tasks] ${label}:`, res.error.message);
  }

  const profileNames = new Map(
    ((profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name'>>).map((p) => [
      p.id,
      p.full_name,
    ]),
  );
  const storeRows = (storesRes.data ?? []) as Array<Pick<Store, 'id' | 'name' | 'timezone'>>;
  const storeNames = new Map(storeRows.map((s) => [s.id, s.name]));
  const storeTimezones = new Map(storeRows.map((s) => [s.id, normalizeTimeZone(s.timezone)]));

  const now = new Date();
  const tasks: TaskListItem[] = ((tasksRes.data ?? []) as Task[]).map((task) => {
    const timezone = storeTimezones.get(task.store_id) ?? 'UTC';
    const completedToday = Boolean(
      task.status === 'approved' &&
        task.completed_at &&
        dateInTimeZone(timezone, new Date(task.completed_at)) === dateInTimeZone(timezone, now),
    );
    return {
      id: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      deadline: task.deadline,
      storeId: task.store_id,
      storeName: storeNames.get(task.store_id) ?? '—',
      assigneeName: profileNames.get(task.assigned_to) ?? '—',
      assignedTo: task.assigned_to,
      completedToday,
    };
  });

  const stores = storeRows.map(({ id, name }) => ({ id, name }));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-[1.65rem] leading-tight font-bold tracking-[-0.035em] sm:text-[2.05rem]">
            {isAdmin ? t('tasks.title') : t('tasks.myTasksTitle')}
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted sm:text-sm">
            {isAdmin ? t('tasks.subtitle') : t('tasks.myTasksSubtitle')}
          </p>
        </div>
        {isAdmin && (
          <Link
            href="/tasks/new"
            className="native-tap inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_14px_28px_-16px_color-mix(in_oklab,var(--primary)_90%,transparent)] transition hover:bg-primary-hover active:scale-[0.97]"
          >
            <Plus className="size-4" aria-hidden />
            {t('tasks.newTask')}
          </Link>
        )}
      </div>

      <TasksView
        key={`${initialAssigneeId ?? 'all'}|${initialStoreId ?? 'all'}|${initialStatus ?? ''}|${initialOverdue ? 'o' : ''}|${initialUpcoming ? 'u' : ''}|${initialCompletedToday ? 'c' : ''}`}
        tasks={tasks}
        stores={stores}
        isAdmin={isAdmin}
        currentUserId={ctx.userId}
        initialAssigneeId={initialAssigneeId}
        initialAssigneeName={
          initialAssigneeId ? (profileNames.get(initialAssigneeId) ?? undefined) : undefined
        }
        initialStoreId={initialStoreId}
        initialStatus={initialStatus}
        initialOverdue={initialOverdue}
        initialUpcoming={initialUpcoming}
        initialCompletedToday={initialCompletedToday}
      />
    </div>
  );
}
