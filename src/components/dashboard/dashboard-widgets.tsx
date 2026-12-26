import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  ListChecks,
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

const PRIORITY_ICON_TONE: Record<TaskPriority, string> = {
  low: 'bg-surface-3 text-muted',
  medium: 'bg-info/12 text-info',
  high: 'bg-warning/14 text-warning',
  critical: 'bg-danger/14 text-danger',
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
    return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  }

  return (
    <ul className="-my-1">
      {items.map((task) => (
        <li key={task.id}>
          <Link
            href={`/tasks/${task.id}`}
            className="native-tap group flex items-center gap-3 rounded-2xl px-1.5 py-2.5 transition-colors hover:bg-surface-2"
          >
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-xl',
                PRIORITY_ICON_TONE[task.priority],
              )}
            >
              <ListChecks className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{task.title}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
                {showAssignee && (
                  <>
                    <span className="max-w-32 truncate">{task.assigneeName}</span>
                    <span aria-hidden>·</span>
                  </>
                )}
                <span className="max-w-32 truncate">{task.storeName}</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <CalendarClock className="size-3.5" aria-hidden />
                  {formatRelative(task.deadline, locale)}
                </span>
              </p>
            </div>
            {badge === 'status' && task.status ? (
              <Badge tone={TASK_STATUS_TONE[task.status]}>{t(`statuses.${task.status}`)}</Badge>
            ) : (
              <Badge tone={PRIORITY_TONE[task.priority]} className="hidden sm:inline-flex">
                {t(`priorities.${task.priority}`)}
              </Badge>
            )}
            <span className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted transition-colors group-hover:bg-primary group-hover:text-primary-foreground sm:flex">
              <ArrowRight className="size-4" aria-hidden />
            </span>
          </Link>
        </li>
      ))}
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
    return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const href = item.link && item.link.startsWith('/') ? item.link : '/notifications';
        return (
          <li key={item.id}>
            <Link
              href={href}
              className="native-tap flex items-start gap-3 rounded-2xl border border-border bg-surface-2 p-3 transition hover:border-primary/40"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Bell className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{item.title}</span>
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
    return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.attendanceId}
          className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2 p-3"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
            <UserCheck className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{item.employeeName}</p>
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
    return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.attendanceId}
          className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 p-3"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
            <AlertTriangle className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{item.employeeName}</p>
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
