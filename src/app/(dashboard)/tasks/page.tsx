import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { TasksView, type TaskListItem } from '@/components/tasks/tasks-view';
import { Button } from '@/components/ui/primitives';
import { isValidUuid } from '@/lib/data/validators';
import type { Profile, Store, Task } from '@/lib/types';

export const metadata: Metadata = { title: 'Tasks' };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ assignee?: string }>;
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

  const [tasksRes, profilesRes, storesRes] = await Promise.all([
    supabase.from('tasks').select('*').order('deadline', { ascending: true }),
    supabase.from('profiles').select('id, full_name'),
    supabase.from('stores').select('id, name'),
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
  const storeNames = new Map(
    ((storesRes.data ?? []) as Array<Pick<Store, 'id' | 'name'>>).map((s) => [s.id, s.name]),
  );

  const tasks: TaskListItem[] = ((tasksRes.data ?? []) as Task[]).map((task) => ({
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    deadline: task.deadline,
    storeId: task.store_id,
    storeName: storeNames.get(task.store_id) ?? '—',
    assigneeName: profileNames.get(task.assigned_to) ?? '—',
    assignedTo: task.assigned_to,
  }));

  const stores = [...storeNames.entries()].map(([id, name]) => ({ id, name }));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.7rem]">
            {isAdmin ? t('tasks.title') : t('tasks.myTasksTitle')}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isAdmin ? t('tasks.subtitle') : t('tasks.myTasksSubtitle')}
          </p>
        </div>
        {isAdmin && (
          <Link href="/tasks/new" className="native-tap">
            <Button size="sm">
              <Plus className="size-4" aria-hidden />
              {t('tasks.newTask')}
            </Button>
          </Link>
        )}
      </div>

      <TasksView
        key={initialAssigneeId ?? 'all'}
        tasks={tasks}
        stores={stores}
        isAdmin={isAdmin}
        currentUserId={ctx.userId}
        initialAssigneeId={initialAssigneeId}
        initialAssigneeName={
          initialAssigneeId ? profileNames.get(initialAssigneeId) ?? undefined : undefined
        }
      />
    </div>
  );
}
