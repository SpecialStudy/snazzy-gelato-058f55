'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarClock, ListChecks, RefreshCw, Search } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Badge, PRIORITY_TONE, TASK_STATUS_TONE } from '@/components/ui/badge';
import { Button, Card, CardContent, EmptyState, Input, Select } from '@/components/ui/primitives';
import { refreshOverdueTasksAction } from '@/actions/tasks';
import { isTaskOverdue, isTaskOpen } from '@/lib/domain';
import { formatRelative } from '@/lib/format';
import type { TaskPriority, TaskStatus } from '@/lib/types';

export interface TaskListItem {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  deadline: string;
  storeId: string;
  storeName: string;
  assigneeName: string;
  assignedTo: string;
}

const ALL_STATUSES: TaskStatus[] = [
  'new',
  'accepted',
  'in_progress',
  'submitted',
  'approved',
  'rejected',
  'overdue',
  'cancelled',
];

export function effectiveTaskStatus(task: { status: TaskStatus; deadline: string }): TaskStatus {
  if (isTaskOverdue(task)) return 'overdue';
  return task.status;
}

export function TasksView({
  tasks,
  stores,
  isAdmin,
  currentUserId,
}: {
  tasks: TaskListItem[];
  stores: Array<{ id: string; name: string }>;
  isAdmin: boolean;
  currentUserId: string;
}) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | TaskStatus>('all');
  const [priority, setPriority] = useState<'all' | TaskPriority>('all');
  const [storeId, setStoreId] = useState<string>('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      const effective = effectiveTaskStatus(task);
      if (scope === 'mine' && task.assignedTo !== currentUserId) return false;
      if (status !== 'all' && effective !== status) return false;
      if (priority !== 'all' && task.priority !== priority) return false;
      if (storeId !== 'all' && task.storeId !== storeId) return false;
      if (overdueOnly && effective !== 'overdue') return false;
      if (q && !`${task.title} ${task.assigneeName} ${task.storeName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tasks, search, status, priority, storeId, overdueOnly, scope, currentUserId]);

  const runRefresh = async () => {
    setRefreshing(true);
    const result = await refreshOverdueTasksAction();
    setRefreshing(false);
    if (result.ok) {
      toast.push(t('performance.recalculated', { count: result.data.count }), 'success');
    } else {
      toast.push(result.message || t('common.error'), 'error');
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('tasks.searchPlaceholder')}
            aria-label={t('common.search')}
            className="pl-9"
          />
        </div>
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value as 'all' | TaskStatus)}
          aria-label={t('common.status')}
          className="w-auto min-w-36"
        >
          <option value="all">{t('tasks.allStatuses')}</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`statuses.${s}`)}
            </option>
          ))}
        </Select>
        <Select
          value={priority}
          onChange={(event) => setPriority(event.target.value as 'all' | TaskPriority)}
          aria-label={t('tasks.priority')}
          className="w-auto min-w-36"
        >
          <option value="all">{t('tasks.allPriorities')}</option>
          <option value="low">{t('priorities.low')}</option>
          <option value="medium">{t('priorities.medium')}</option>
          <option value="high">{t('priorities.high')}</option>
          <option value="critical">{t('priorities.critical')}</option>
        </Select>
        {stores.length > 1 && (
          <Select
            value={storeId}
            onChange={(event) => setStoreId(event.target.value)}
            aria-label={t('common.store')}
            className="w-auto min-w-36"
          >
            <option value="all">{t('dashboard.allStores')}</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </Select>
        )}
        <label className="inline-flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(event) => setOverdueOnly(event.target.checked)}
            className="size-4 accent-primary"
          />
          {t('tasks.overdueOnly')}
        </label>
        <label className="inline-flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={scope === 'mine'}
            onChange={(event) => setScope(event.target.checked ? 'mine' : 'all')}
            className="size-4 accent-primary"
          />
          {t('dashboard.myActiveTasks')}
        </label>
        {isAdmin && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => void runRefresh()}
            loading={refreshing}
            className="ml-auto"
          >
            <RefreshCw className="size-3.5" aria-hidden />
            {t('performance.recalculate')}
          </Button>
        )}
      </div>

      <p className="mb-3 text-xs text-muted">
        {t('common.showing', { count: filtered.length })}
      </p>

      {tasks.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="size-5" aria-hidden />}
          title={t('tasks.noTasks')}
          description={isAdmin ? t('tasks.emptyHint') : t('tasks.emptyEmployeeHint')}
        />
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            {t('tasks.noTasks')}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filtered.map((task) => {
            const effective = effectiveTaskStatus(task);
            const open = isTaskOpen(effective);
            return (
              <Card key={task.id}>
                <CardContent className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/tasks/${task.id}`}
                        className="truncate text-sm font-semibold hover:text-primary sm:text-base"
                      >
                        {task.title}
                      </Link>
                      <Badge tone={TASK_STATUS_TONE[effective]}>{t(`statuses.${effective}`)}</Badge>
                      <Badge tone={PRIORITY_TONE[task.priority]}>
                        {t(`priorities.${task.priority}`)}
                      </Badge>
                    </div>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                      <span>{task.storeName}</span>
                      <span aria-hidden>·</span>
                      <span>{task.assigneeName}</span>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="size-3.5" aria-hidden />
                        {formatRelative(task.deadline, locale)}
                      </span>
                    </p>
                  </div>
                  <Link
                    href={`/tasks/${task.id}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-primary transition hover:bg-primary-soft"
                  >
                    {open ? t('tasks.viewTask') : t('common.details')}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
