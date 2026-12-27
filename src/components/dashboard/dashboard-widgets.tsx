import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  ChevronRight,
  Store as StoreIcon,
  UserCheck,
} from 'lucide-react';
import type { Translator } from '@/i18n';
import type {
  DashboardExceptionItem,
  DashboardNotificationItem,
  DashboardWorkingItem,
} from '@/lib/data/dashboard';
import type { Locale, TaskPriority, TaskStatus } from '@/lib/types';
import { formatRelative, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Badge, PRIORITY_TONE, TASK_STATUS_TONE } from '@/components/ui/badge';
import { DateBlock } from '@/components/ui/date-block';

const PRIORITY_ICON_TONE: Record<TaskPriority, string> = {
  low: 'bg-surface-3 text-muted',
  medium: 'bg-info-soft text-info',
  high: 'bg-warning-soft text-warning',
  critical: 'bg-danger-soft text-danger',
};

export interface DashboardTaskRow {
  id: string;
  title: string;
  priority: TaskPriority;
  deadline: string;
  storeName: string;
  assigneeName: string;
  status?: TaskStatus;
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-surface-3 text-muted">
        <CalendarClock className="size-[18px]" aria-hidden />
      </span>
      <p className="text-sm text-muted">{children}</p>
    </div>
  );
}

export function DashboardTaskList({
  items,
  t,
  locale,
  empty,
  showAssignee = true,
  badge = 'priority',
}: {
  items: DashboardTaskRow[];
  t: Translator;
  locale: Locale;
  empty: string;
  showAssignee?: boolean;
  badge?: 'priority' | 'status';
}) {
  if (items.length === 0) {
    return <EmptyLine>{empty}</EmptyLine>;
  }

  return (
    <ul className="space-y-2">
      {items.map((task) => {
        const overdue = task.status === 'overdue';
        return (
          <li key={task.id}>
            <Link
              href={`/tasks/${task.id}`}
              className="native-tap group flex items-center gap-3 rounded-[20px] border border-border/70 bg-surface-2/70 p-2.5 transition-colors hover:border-primary/40 hover:bg-surface-2 sm:p-3"
            >
              <DateBlock value={task.deadline} locale={locale} tone={overdue ? 'danger' : 'primary'} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold sm:text-sm">{task.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted">
                  {showAssignee && (
                    <>
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <span className="max-w-24 truncate">{task.assigneeName}</span>
                      </span>
                      <span aria-hidden>·</span>
                    </>
                  )}
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <StoreIcon className="size-3 shrink-0" aria-hidden />
                    <span className="max-w-28 truncate">{task.storeName}</span>
                  </span>
                  <span aria-hidden>·</span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 whitespace-nowrap',
                      overdue && 'font-semibold text-danger',
                    )}
                  >
                    <CalendarClock className="size-3" aria-hidden />
                    {formatRelative(task.deadline, locale)}
                  </span>
                </p>
              </div>
              {badge === 'status' && task.status ? (
                <Badge tone={TASK_STATUS_TONE[task.status]} className="shrink-0">
                  {t(`statuses.${task.status}`)}
                </Badge>
              ) : (
                <Badge tone={PRIORITY_TONE[task.priority]} className="hidden shrink-0 sm:inline-flex">
                  {t(`priorities.${task.priority}`)}
                </Badge>
              )}
              <span className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted transition-colors group-hover:bg-primary group-hover:text-primary-foreground sm:flex">
                <ArrowRight className="size-4" aria-hidden />
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 sm:hidden" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Task-first card list for the employee home: every card shows priority,
 * derived status, deadline and an explicit "Open" action in one tap.
 */
export function DashboardTaskCardList({
  items,
  t,
  locale,
  empty,
}: {
  items: DashboardTaskRow[];
  t: Translator;
  locale: Locale;
  empty: string;
}) {
  if (items.length === 0) {
    return <EmptyLine>{empty}</EmptyLine>;
  }

  return (
    <ul className="space-y-2.5">
      {items.map((task) => {
        const overdue = task.status === 'overdue';
        const status: TaskStatus = task.status ?? 'new';
        return (
          <li key={task.id}>
            <Link
              href={`/tasks/${task.id}`}
              className="native-tap group flex flex-col gap-3 rounded-[22px] border border-border/70 bg-surface-2/70 p-3.5 transition-colors hover:border-primary/40 hover:bg-surface-2 min-[430px]:flex-row min-[430px]:items-center"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <DateBlock
                  value={task.deadline}
                  locale={locale}
                  tone={overdue ? 'danger' : status === 'approved' ? 'success' : 'primary'}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={TASK_STATUS_TONE[status]}>{t(`statuses.${status}`)}</Badge>
                    <Badge tone={PRIORITY_TONE[task.priority]}>
                      {t(`priorities.${task.priority}`)}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-[14px] leading-snug font-bold break-words sm:text-[15px]">
                    {task.title}
                  </p>
                  <p
                    className={cn(
                      'mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs',
                      overdue ? 'font-semibold text-danger' : 'text-muted',
                    )}
                  >
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                      {formatRelative(task.deadline, locale)}
                    </span>
                    {task.storeName && task.storeName !== '—' && (
                      <>
                        <span aria-hidden>·</span>
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <StoreIcon className="size-3 shrink-0" aria-hidden />
                          <span className="max-w-36 truncate">{task.storeName}</span>
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <span className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 self-stretch rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-[0_12px_24px_-14px_rgba(91,61,245,0.8)] transition-colors group-hover:bg-primary/90 min-[430px]:self-auto">
                {t('dashboard.openTask')}
                <ArrowRight className="size-3.5" aria-hidden />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function DashboardNotificationList({
  items,
  locale,
  empty,
}: {
  items: DashboardNotificationItem[];
  locale: Locale;
  empty: string;
}) {
  if (items.length === 0) {
    return <EmptyLine>{empty}</EmptyLine>;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const href = item.link && item.link.startsWith('/') ? item.link : '/notifications';
        return (
          <li key={item.id}>
            <Link
              href={href}
              className="native-tap flex items-start gap-3 rounded-[20px] border border-border/70 bg-surface-2/70 p-3 transition hover:border-primary/40 hover:bg-surface-2"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Bell className="size-[18px]" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold sm:text-sm">{item.title}</span>
                <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">
                  {item.message}
                </span>
                <span className="mt-1 block text-[11px] text-muted">
                  {formatRelative(item.createdAt, locale)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function DashboardWorkingList({
  items,
  t,
  locale,
  empty,
}: {
  items: DashboardWorkingItem[];
  t: Translator;
  locale: Locale;
  empty: string;
}) {
  if (items.length === 0) {
    return <EmptyLine>{empty}</EmptyLine>;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.attendanceId}
          className="flex items-center gap-3 rounded-[20px] border border-border/70 bg-surface-2/70 p-3"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
            <UserCheck className="size-[18px]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold sm:text-sm">{item.employeeName}</p>
            <p className="mt-0.5 truncate text-xs text-muted">
              {item.storeName} ·{' '}
              {t('attendance.checkedInAt', {
                time: formatTime(item.checkInTime, locale, item.timezone),
              })}
            </p>
          </div>
          {item.isLate && <Badge tone="warning">{t('attendance.late')}</Badge>}
          <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden />
        </li>
      ))}
    </ul>
  );
}

export function DashboardExceptionsList({
  items,
  t,
  locale,
  empty,
}: {
  items: DashboardExceptionItem[];
  t: Translator;
  locale: Locale;
  empty: string;
}) {
  if (items.length === 0) {
    return <EmptyLine>{empty}</EmptyLine>;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.attendanceId}
          className="flex items-start gap-3 rounded-[20px] border border-border/70 bg-surface-2/70 p-3"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
            <AlertTriangle className="size-[18px]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold sm:text-sm">{item.employeeName}</p>
            <p className="mt-0.5 truncate text-xs text-muted">
              {item.storeName} ·{' '}
              {formatTime(item.checkInTime, locale, item.timezone)}
              {item.checkOutTime
                ? ` – ${formatTime(item.checkOutTime, locale, item.timezone)}`
                : ` · ${t('attendance.notCheckedOut')}`}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            {item.isLate && <Badge tone="warning">{t('attendance.late')}</Badge>}
            {item.isEarlyLeave && <Badge tone="info">{t('attendance.earlyLeave')}</Badge>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Shared empty-state tone helper kept for priority icon colours in other widgets. */
export const DASHBOARD_PRIORITY_TONE = PRIORITY_ICON_TONE;
