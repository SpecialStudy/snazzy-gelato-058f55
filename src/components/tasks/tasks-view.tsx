'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CalendarClock,
  ListChecks,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Store as StoreIcon,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Badge, PRIORITY_TONE, TASK_STATUS_TONE } from '@/components/ui/badge';
import { DateBlock } from '@/components/ui/date-block';
import { Button, Card, CardContent, EmptyState, Input, Select } from '@/components/ui/primitives';
import { refreshOverdueTasksAction } from '@/actions/tasks';
import { isTaskOverdue, isTaskOpen } from '@/lib/domain';
import { formatRelative } from '@/lib/format';
import type { TaskPriority, TaskStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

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
  initialAssigneeId,
  initialAssigneeName,
}: {
  tasks: TaskListItem[];
  stores: Array<{ id: string; name: string }>;
  isAdmin: boolean;
  currentUserId: string;
  initialAssigneeId?: string;
  initialAssigneeName?: string;
}) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | TaskStatus>('all');
  const [priority, setPriority] = useState<'all' | TaskPriority>('all');
  const [storeId, setStoreId] = useState<string>('all');
  const [assignee, setAssignee] = useState<string>(initialAssigneeId ?? 'all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Employees never get an assignee filter — they only see their own tasks.
  const activeAssignee = isAdmin ? assignee : 'all';

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of tasks) {
      if (task.assignedTo && !map.has(task.assignedTo)) map.set(task.assignedTo, task.assigneeName);
    }
    if (initialAssigneeId && initialAssigneeName && !map.has(initialAssigneeId)) {
      map.set(initialAssigneeId, initialAssigneeName);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [tasks, initialAssigneeId, initialAssigneeName]);

  const assigneeLabel = assigneeOptions.find((option) => option.id === activeAssignee)?.name;

  const activeFilterCount =
    (status !== 'all' ? 1 : 0) +
    (priority !== 'all' ? 1 : 0) +
    (storeId !== 'all' ? 1 : 0) +
    (overdueOnly ? 1 : 0) +
    (scope === 'mine' ? 1 : 0) +
    (activeAssignee !== 'all' ? 1 : 0);

  const clearFilters = () => {
    setStatus('all');
    setPriority('all');
    setStoreId('all');
    setAssignee('all');
    setOverdueOnly(false);
    setScope('all');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      const effective = effectiveTaskStatus(task);
      if (scope === 'mine' && task.assignedTo !== currentUserId) return false;
      if (activeAssignee !== 'all' && task.assignedTo !== activeAssignee) return false;
      if (status !== 'all' && effective !== status) return false;
      if (priority !== 'all' && task.priority !== priority) return false;
      if (storeId !== 'all' && task.storeId !== storeId) return false;
      if (overdueOnly && effective !== 'overdue') return false;
      if (q && !`${task.title} ${task.assigneeName} ${task.storeName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tasks, search, status, priority, storeId, overdueOnly, scope, activeAssignee, currentUserId]);

  const runRefresh = async () => {
    setRefreshing(true);
    const result = await refreshOverdueTasksAction();
    setRefreshing(false);
    if (result.ok) {
      toast.push(t('tasks.refreshedOverdue', { count: result.data.count }), 'success');
      router.refresh();
    } else {
      toast.push(result.message || t('common.error'), 'error');
    }
  };

  return (
    <div>
      {/* Search is always visible; secondary filters collapse on mobile. */}
      <div className="mb-3 flex items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('tasks.searchPlaceholder')}
            aria-label={t('common.search')}
            className="h-12 bg-surface pl-10 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_18px_36px_-28px_rgb(var(--shadow-color)/0.35)]"
          />
        </div>
        <button
          type="button"
          onClick={() => setFiltersOpen((open) => !open)}
          aria-expanded={filtersOpen}
          aria-controls="task-filters"
          className={cn(
            'native-tap inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold shadow-[0_18px_36px_-28px_rgb(var(--shadow-color)/0.35)] transition-colors sm:hidden',
            activeFilterCount > 0 || filtersOpen
              ? 'border-primary/40 bg-primary-soft text-primary'
              : 'border-border bg-surface text-foreground',
          )}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          {filtersOpen ? t('tasks.hideFilters') : t('tasks.filters')}
          {activeFilterCount > 0 && (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      <div
        id="task-filters"
        className={cn(
          'mb-3 rounded-[24px] border border-border/80 bg-surface p-3 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_22px_48px_-34px_rgb(var(--shadow-color)/0.35)] sm:mb-3 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none',
          filtersOpen ? 'block' : 'hidden sm:block',
        )}
      >
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value as 'all' | TaskStatus)}
            aria-label={t('common.status')}
            className="col-span-2 w-full min-w-0 sm:col-span-1 sm:w-auto sm:min-w-36"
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
            className="col-span-2 w-full min-w-0 sm:col-span-1 sm:w-auto sm:min-w-36"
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
              className="col-span-2 w-full min-w-0 sm:col-span-1 sm:w-auto sm:min-w-36"
            >
              <option value="all">{t('dashboard.allStores')}</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </Select>
          )}
          {isAdmin && assigneeOptions.length > 1 && (
            <Select
              value={assignee}
              onChange={(event) => setAssignee(event.target.value)}
              aria-label={t('tasks.assignee')}
              className="col-span-2 w-full min-w-0 sm:col-span-1 sm:w-auto sm:min-w-40"
            >
              <option value="all">{t('tasks.allAssignees')}</option>
              {assigneeOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          )}
          <label className="col-span-1 inline-flex min-h-10 items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(event) => setOverdueOnly(event.target.checked)}
              className="size-4 accent-primary"
            />
            {t('tasks.overdueOnly')}
          </label>
          <label className="col-span-1 inline-flex min-h-10 items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={scope === 'mine'}
              onChange={(event) => setScope(event.target.checked ? 'mine' : 'all')}
              className="size-4 accent-primary"
            />
            {t('dashboard.myActiveTasks')}
          </label>
          {activeFilterCount > 0 && (
            <Button
              size="sm"
              variant="ghost"
              type="button"
              onClick={clearFilters}
              className="col-span-2 sm:col-span-1"
            >
              <X className="size-3.5" aria-hidden />
              {t('tasks.clearFilters')}
            </Button>
          )}
          {isAdmin && (
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => void runRefresh()}
              loading={refreshing}
              title={t('tasks.refreshOverdueHint')}
              className="col-span-2 sm:col-span-1 sm:ml-auto"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              {t('tasks.refreshOverdue')}
            </Button>
          )}
        </div>
        {isAdmin && (
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            {t('tasks.refreshOverdueHint')}
          </p>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted">{t('common.showing', { count: filtered.length })}</p>
        {activeAssignee !== 'all' && isAdmin && (
          <button
            type="button"
            onClick={() => setAssignee('all')}
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
            aria-label={t('tasks.clearFilters')}
          >
            {t('tasks.assigneeFilter', { name: assigneeLabel ?? t('common.employee') })}
            <X className="size-3" aria-hidden />
          </button>
        )}
      </div>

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
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-2 block w-full text-xs font-semibold text-primary hover:underline"
              >
                {t('tasks.clearFilters')}
              </button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((task) => {
            const effective = effectiveTaskStatus(task);
            const open = isTaskOpen(effective);
            const dateTone =
              effective === 'overdue'
                ? 'danger'
                : effective === 'approved'
                  ? 'success'
                  : effective === 'cancelled' || effective === 'rejected'
                    ? 'muted'
                    : 'primary';
            return (
              <Card key={task.id} className="transition-colors hover:border-primary/30">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <DateBlock value={task.deadline} locale={locale} tone={dateTone} className="size-[56px]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={TASK_STATUS_TONE[effective]}>
                          {t(`statuses.${effective}`)}
                        </Badge>
                        <Badge tone={PRIORITY_TONE[task.priority]}>
                          {t(`priorities.${task.priority}`)}
                        </Badge>
                      </div>
                      <Link
                        href={`/tasks/${task.id}`}
                        className="mt-2 block text-[15px] leading-snug font-bold break-words hover:text-primary sm:text-base"
                      >
                        {task.title}
                      </Link>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-muted">
                          <StoreIcon className="size-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{task.storeName}</span>
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-muted">
                          <UserIcon className="size-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{task.assigneeName}</span>
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 whitespace-nowrap',
                            effective === 'overdue' ? 'font-semibold text-danger' : 'text-muted',
                          )}
                        >
                          <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                          {formatRelative(task.deadline, locale)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end border-t border-border/70 pt-3">
                    <Link
                      href={`/tasks/${task.id}`}
                      className="native-tap inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-4 text-xs font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
                    >
                      {open ? t('tasks.viewTask') : t('common.details')}
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
