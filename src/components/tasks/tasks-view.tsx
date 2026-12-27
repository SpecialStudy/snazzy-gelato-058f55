'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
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
import { formatRelative } from '@/lib/format';
import {
  DISPLAY_TASK_STATUSES,
  displayStatusAsTaskStatus,
  displayTaskStatus,
  type DisplayTaskStatus,
} from '@/lib/task-status';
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
  /** Approved tasks whose completion date is today in the store's timezone. */
  completedToday: boolean;
}

function FilterChip({
  active,
  onClick,
  children,
  ariaLabel,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={ariaLabel}
      className={cn(
        'native-tap inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors active:scale-[0.97]',
        active
          ? 'border-primary/40 bg-primary-soft text-primary'
          : 'border-border bg-surface text-foreground hover:border-primary/30 hover:bg-surface-2',
      )}
    >
      {children}
    </button>
  );
}

/**
 * Central task workspace: create → assign → monitor → review evidence → approve
 * or return. One component serves employees (own list only) and managers
 * (store scope). All stored statuses stay untouched; display statuses group
 * `accepted` + `in_progress` as "In progress" and derive overlap as "Overdue".
 *
 * Always visible: search, status, overdue toggle, "my tasks" (managers only)
 * and the filters toggle. Collapsible panel: priority, store, assignee (last
 * two only for authorized roles) plus the overdue refresh action.
 */
export function TasksView({
  tasks,
  stores,
  isAdmin,
  currentUserId,
  initialAssigneeId,
  initialAssigneeName,
  initialStoreId,
  initialStatus,
  initialOverdue = false,
  initialUpcoming = false,
  initialCompletedToday = false,
}: {
  tasks: TaskListItem[];
  stores: Array<{ id: string; name: string }>;
  isAdmin: boolean;
  currentUserId: string;
  initialAssigneeId?: string;
  initialAssigneeName?: string;
  initialStoreId?: string;
  initialStatus?: DisplayTaskStatus;
  initialOverdue?: boolean;
  initialUpcoming?: boolean;
  initialCompletedToday?: boolean;
}) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | DisplayTaskStatus>(initialStatus ?? 'all');
  const [priority, setPriority] = useState<'all' | TaskPriority>('all');
  const [storeId, setStoreId] = useState<string>(initialStoreId ?? 'all');
  const [assignee, setAssignee] = useState<string>(initialAssigneeId ?? 'all');
  const [overdueOnly, setOverdueOnly] = useState(initialOverdue);
  const [upcomingOnly, setUpcomingOnly] = useState(initialUpcoming);
  const [completedTodayOnly, setCompletedTodayOnly] = useState(initialCompletedToday);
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
  const storeLabel = stores.find((store) => store.id === storeId)?.name;

  const activeFilterCount =
    (status !== 'all' ? 1 : 0) +
    (priority !== 'all' ? 1 : 0) +
    (storeId !== 'all' ? 1 : 0) +
    (overdueOnly ? 1 : 0) +
    (upcomingOnly ? 1 : 0) +
    (completedTodayOnly ? 1 : 0) +
    (scope === 'mine' ? 1 : 0) +
    (activeAssignee !== 'all' ? 1 : 0);

  const clearFilters = () => {
    setStatus('all');
    setPriority('all');
    setStoreId('all');
    setAssignee('all');
    setOverdueOnly(false);
    setUpcomingOnly(false);
    setCompletedTodayOnly(false);
    setScope('all');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      const display = displayTaskStatus(task);
      if (scope === 'mine' && task.assignedTo !== currentUserId) return false;
      if (activeAssignee !== 'all' && task.assignedTo !== activeAssignee) return false;
      if (status !== 'all' && display !== status) return false;
      if (priority !== 'all' && task.priority !== priority) return false;
      if (storeId !== 'all' && task.storeId !== storeId) return false;
      if (overdueOnly && display !== 'overdue') return false;
      if (upcomingOnly && !['new', 'in_progress', 'rejected'].includes(display)) return false;
      if (completedTodayOnly && !task.completedToday) return false;
      if (q && !`${task.title} ${task.assigneeName} ${task.storeName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [
    tasks,
    search,
    status,
    priority,
    storeId,
    overdueOnly,
    upcomingOnly,
    completedTodayOnly,
    scope,
    activeAssignee,
    currentUserId,
  ]);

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

  const resetButton = activeFilterCount > 0 && (
    <button
      type="button"
      onClick={clearFilters}
      className="native-tap inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-primary transition hover:bg-primary-soft active:scale-[0.97]"
    >
      <X className="size-3.5" aria-hidden />
      {t('tasks.clearFilters')}
    </button>
  );

  return (
    <div>
      {/* Always-visible toolbar: search + filters toggle */}
      <div className="mb-2.5 flex items-center gap-2">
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
            'native-tap inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold shadow-[0_18px_36px_-28px_rgb(var(--shadow-color)/0.35)] transition-colors active:scale-[0.97]',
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

      {/* Always-visible quick filters */}
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value as 'all' | DisplayTaskStatus)}
          aria-label={t('common.status')}
          className="h-11 w-full min-w-0 sm:w-auto sm:min-w-44"
        >
          <option value="all">{t('tasks.allStatuses')}</option>
          {DISPLAY_TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`statuses.${s}`)}
            </option>
          ))}
        </Select>
        <FilterChip active={overdueOnly} onClick={() => setOverdueOnly((value) => !value)}>
          <CalendarClock className="size-3.5" aria-hidden />
          {t('tasks.overdueOnly')}
        </FilterChip>
        {isAdmin && (
          <FilterChip active={scope === 'mine'} onClick={() => setScope((value) => (value === 'mine' ? 'all' : 'mine'))}>
            <UserIcon className="size-3.5" aria-hidden />
            {t('tasks.myTasksTitle')}
          </FilterChip>
        )}
        {upcomingOnly && (
          <FilterChip
            active
            onClick={() => setUpcomingOnly(false)}
            ariaLabel={`${t('dashboard.upcomingDeadlines')} — ${t('tasks.clearFilters')}`}
          >
            {t('dashboard.upcomingDeadlines')}
            <X className="size-3.5" aria-hidden />
          </FilterChip>
        )}
        {completedTodayOnly && (
          <FilterChip
            active
            onClick={() => setCompletedTodayOnly(false)}
            ariaLabel={`${t('dashboard.completedToday')} — ${t('tasks.clearFilters')}`}
          >
            <CheckCircle2 className="size-3.5" aria-hidden />
            {t('dashboard.completedToday')}
            <X className="size-3.5" aria-hidden />
          </FilterChip>
        )}
        {resetButton}
      </div>

      {/* Collapsible secondary filters: priority + store/assignee for managers */}
      <div
        id="task-filters"
        className={cn(
          'mb-3 rounded-[24px] border border-border/80 bg-surface p-3 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_22px_48px_-34px_rgb(var(--shadow-color)/0.35)]',
          filtersOpen ? 'block' : 'hidden',
        )}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Select
            value={priority}
            onChange={(event) => setPriority(event.target.value as 'all' | TaskPriority)}
            aria-label={t('tasks.priority')}
            className="w-full min-w-0"
          >
            <option value="all">{t('tasks.allPriorities')}</option>
            <option value="low">{t('priorities.low')}</option>
            <option value="medium">{t('priorities.medium')}</option>
            <option value="high">{t('priorities.high')}</option>
            <option value="critical">{t('priorities.critical')}</option>
          </Select>
          {isAdmin && stores.length > 1 && (
            <Select
              value={storeId}
              onChange={(event) => setStoreId(event.target.value)}
              aria-label={t('common.store')}
              className="w-full min-w-0"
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
              className="w-full min-w-0"
            >
              <option value="all">{t('tasks.allAssignees')}</option>
              {assigneeOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          )}
        </div>
        {isAdmin && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/70 pt-2.5">
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => void runRefresh()}
              loading={refreshing}
              title={t('tasks.refreshOverdueHint')}
            >
              <RefreshCw className="size-3.5" aria-hidden />
              {t('tasks.refreshOverdue')}
            </Button>
            <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-muted">
              {t('tasks.refreshOverdueHint')}
            </p>
          </div>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-xs text-muted">{t('common.showing', { count: filtered.length })}</p>
        {activeFilterCount > 0 && (
          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-bold text-primary">
            {t('tasks.activeFilters', { count: activeFilterCount })}
          </span>
        )}
        {activeAssignee !== 'all' && isAdmin && (
          <button
            type="button"
            onClick={() => setAssignee('all')}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-2.5 text-[11px] font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
            aria-label={t('tasks.clearFilters')}
          >
            {t('tasks.assigneeFilter', { name: assigneeLabel ?? t('common.employee') })}
            <X className="size-3" aria-hidden />
          </button>
        )}
        {storeId !== 'all' && isAdmin && (
          <button
            type="button"
            onClick={() => setStoreId('all')}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-2.5 text-[11px] font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
            aria-label={t('tasks.clearFilters')}
          >
            {storeLabel ?? t('common.store')}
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
        <>
          {/* Mobile: compact task cards (whole card is the open target) */}
          <div className="space-y-2.5 md:hidden">
            {filtered.map((task) => {
              const display = displayTaskStatus(task);
              const tone = TASK_STATUS_TONE[displayStatusAsTaskStatus(display)];
              const overdue = display === 'overdue';
              const dateTone =
                overdue
                  ? 'danger'
                  : display === 'approved'
                    ? 'success'
                    : display === 'cancelled' || display === 'rejected'
                      ? 'muted'
                      : 'primary';
              return (
                <Link
                  key={task.id}
                  href={`/tasks/${task.id}`}
                  className="native-tap group block rounded-[22px] border border-border bg-surface p-3.5 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_18px_36px_-28px_rgb(var(--shadow-color)/0.35)] transition active:scale-[0.99] hover:border-primary/40"
                >
                  <div className="flex items-start gap-3">
                    <DateBlock
                      value={task.deadline}
                      locale={locale}
                      tone={dateTone}
                      className="size-12"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-2 text-sm leading-snug font-bold break-words">
                          {task.title}
                        </p>
                        <ArrowRight
                          className="mt-0.5 size-4 shrink-0 text-muted transition group-hover:text-primary"
                          aria-hidden
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone={tone}>{t(`statuses.${display}`)}</Badge>
                        <Badge tone={PRIORITY_TONE[task.priority]}>
                          {t(`priorities.${task.priority}`)}
                        </Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <StoreIcon className="size-3 shrink-0" aria-hidden />
                          <span className="truncate">{task.storeName}</span>
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <UserIcon className="size-3 shrink-0" aria-hidden />
                          <span className="truncate">{task.assigneeName}</span>
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 whitespace-nowrap',
                            overdue && 'font-semibold text-danger',
                          )}
                        >
                          <CalendarClock className="size-3 shrink-0" aria-hidden />
                          {formatRelative(task.deadline, locale)}
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Desktop: compact table */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-border bg-surface-2/60 text-[11px] tracking-wide text-muted uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{t('tasks.columnTask')}</th>
                    <th className="px-3 py-3 font-semibold">{t('common.store')}</th>
                    <th className="px-3 py-3 font-semibold">{t('common.employee')}</th>
                    <th className="px-3 py-3 font-semibold">{t('common.status')}</th>
                    <th className="px-3 py-3 font-semibold">{t('tasks.priority')}</th>
                    <th className="px-3 py-3 font-semibold">{t('tasks.deadline')}</th>
                    <th className="px-4 py-3 text-right font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((task) => {
                    const display = displayTaskStatus(task);
                    const tone = TASK_STATUS_TONE[displayStatusAsTaskStatus(display)];
                    const overdue = display === 'overdue';
                    return (
                      <tr key={task.id} className="transition-colors hover:bg-surface-2/60">
                        <td className="max-w-xs px-4 py-3 align-middle">
                          <Link
                            href={`/tasks/${task.id}`}
                            className="line-clamp-2 text-[13px] leading-snug font-semibold break-words transition-colors hover:text-primary"
                          >
                            {task.title}
                          </Link>
                        </td>
                        <td className="max-w-40 truncate px-3 py-3 align-middle text-xs text-muted">
                          {task.storeName}
                        </td>
                        <td className="max-w-40 truncate px-3 py-3 align-middle text-xs text-muted">
                          {task.assigneeName}
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <Badge tone={tone}>{t(`statuses.${display}`)}</Badge>
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <Badge tone={PRIORITY_TONE[task.priority]}>
                            {t(`priorities.${task.priority}`)}
                          </Badge>
                        </td>
                        <td
                          className={cn(
                            'px-3 py-3 align-middle text-xs whitespace-nowrap',
                            overdue ? 'font-semibold text-danger' : 'text-muted',
                          )}
                        >
                          {formatRelative(task.deadline, locale)}
                        </td>
                        <td className="px-4 py-3 text-right align-middle">
                          <Link
                            href={`/tasks/${task.id}`}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
                          >
                            {t('dashboard.openTask')}
                            <ArrowRight className="size-3.5" aria-hidden />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
