import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  PlayCircle,
} from 'lucide-react';
import type { Translator } from '@/i18n';
import type { DashboardData } from '@/lib/data/dashboard';
import type { Locale } from '@/lib/types';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardLink, CardTitle } from '@/components/ui/primitives';
import { DashboardTaskCardList } from '@/components/dashboard/dashboard-widgets';

/**
 * Employee "Asosiy" home, ordered task-first:
 * 1) date + attendance status, 2) today's tasks (largest block),
 * 3) compact task counters, 4) upcoming deadlines.
 */
export function EmployeeHome({
  fullName,
  todayLabel,
  shift,
  taskList,
  counts,
  upcoming,
  t,
  locale,
}: {
  fullName: string;
  todayLabel: string;
  shift: DashboardData['todayShift'];
  taskList: DashboardData['myActiveTaskList'];
  counts: DashboardData['myTaskCounts'];
  upcoming: DashboardData['upcoming'];
  t: Translator;
  locale: Locale;
}) {
  const firstName = fullName.trim().split(/\s+/)[0] || fullName;

  const countItems = [
    {
      key: 'assigned',
      label: t('dashboard.countAssigned'),
      value: counts.assigned,
      icon: ClipboardList,
      tone: 'bg-primary-soft text-primary',
    },
    {
      key: 'completed',
      label: t('dashboard.countCompleted'),
      value: counts.completed,
      icon: CheckCircle2,
      tone: 'bg-success-soft text-success',
    },
    {
      key: 'inProgress',
      label: t('dashboard.countInProgress'),
      value: counts.inProgress,
      icon: PlayCircle,
      tone: 'bg-info-soft text-info',
    },
    {
      key: 'overdue',
      label: t('dashboard.countOverdue'),
      value: counts.overdue,
      icon: AlertTriangle,
      tone: 'bg-danger-soft text-danger',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Date + greeting */}
      <section className="bg-hero-mint relative overflow-hidden rounded-[28px] p-5 shadow-[0_26px_52px_-30px_rgba(91,61,245,0.6)] sm:p-6">
        <div
          className="pointer-events-none absolute -top-16 -right-12 size-48 rounded-full bg-white/40 blur-2xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/3 size-48 rounded-full bg-[#a855f7]/25 blur-3xl"
          aria-hidden
        />
        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/65 px-3 py-1.5 text-[11px] leading-none font-semibold text-[#17112b] ring-1 ring-[#17112b]/10">
            <CalendarDays className="size-3.5" aria-hidden />
            {todayLabel}
          </span>
          <h1 className="mt-3 text-balance text-[1.7rem] leading-[1.08] font-bold tracking-[-0.035em] text-[#17112b] sm:text-[2.1rem]">
            {t('dashboard.greeting', { name: firstName })}
          </h1>
        </div>
      </section>

      {/* 1b. Attendance status */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          {shift && !shift.checkOutTime ? (
            <>
              <span className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                <span className="size-3 rounded-full bg-success" aria-hidden />
                <span
                  className="absolute size-3 animate-ping rounded-full bg-success opacity-40"
                  aria-hidden
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
                  {t('dashboard.todayShift')}
                </p>
                <p className="mt-0.5 text-sm font-bold">{t('dashboard.onShift')}</p>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {shift.storeName} ·{' '}
                  {t('dashboard.shiftStartedAt', {
                    time: formatTime(shift.checkInTime, locale, shift.timezone),
                  })}
                </p>
              </div>
              <Link
                href="/attendance"
                className="native-tap inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-primary-soft px-4 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground sm:w-auto"
              >
                <Clock className="size-4" aria-hidden />
                {t('dashboard.manageShift')}
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </>
          ) : shift?.checkOutTime ? (
            <>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                <CheckCircle2 className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
                  {t('dashboard.todayShift')}
                </p>
                <p className="mt-0.5 text-sm font-bold">{t('dashboard.shiftEnded')}</p>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {shift.storeName} · {formatTime(shift.checkInTime, locale, shift.timezone)} –{' '}
                  {formatTime(shift.checkOutTime, locale, shift.timezone)}
                </p>
              </div>
              <Link
                href="/attendance"
                className="native-tap inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-primary-soft px-4 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground sm:w-auto"
              >
                <Clock className="size-4" aria-hidden />
                {t('dashboard.manageShift')}
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </>
          ) : (
            <>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Clock className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
                  {t('dashboard.todayShift')}
                </p>
                <p className="mt-0.5 text-sm font-bold">{t('dashboard.notCheckedInYet')}</p>
              </div>
              <Link
                href="/attendance"
                className="native-tap inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-primary-soft px-4 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground sm:w-auto"
              >
                <Clock className="size-4" aria-hidden />
                {t('dashboard.checkInNow')}
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </>
          )}
        </CardContent>
      </Card>

      {/* 2. Today's tasks — the largest, task-first block */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="text-[19px] font-bold tracking-tight sm:text-xl">
              {t('dashboard.todayTasks')}
            </CardTitle>
            <CardDescription>{t('dashboard.todayTasksHint')}</CardDescription>
          </div>
          <CardLink href="/tasks">
            {t('dashboard.viewAllTasks')}
            <ArrowRight className="size-3" aria-hidden />
          </CardLink>
        </CardHeader>
        <CardContent className="pt-3">
          <DashboardTaskCardList
            items={taskList}
            t={t}
            locale={locale}
            empty={t('dashboard.noActiveTasks')}
          />
        </CardContent>
      </Card>

      {/* 3. Compact counters */}
      <section aria-label={t('dashboard.todayOverview')} className="grid grid-cols-2 gap-2.5 min-[430px]:grid-cols-4">
        {countItems.map((item) => (
          <div
            key={item.key}
            className="rounded-[20px] border border-border/80 bg-surface p-3 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_18px_36px_-30px_rgb(var(--shadow-color)/0.35)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[22px] leading-none font-bold tracking-tight tabular-nums">
                {item.value}
              </span>
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full',
                  item.tone,
                )}
              >
                <item.icon className="size-3.5" aria-hidden />
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-tight font-medium text-muted">{item.label}</p>
          </div>
        ))}
      </section>

      {/* 4. Upcoming deadlines */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{t('dashboard.upcomingDeadlines')}</CardTitle>
            <CardDescription>{t('dashboard.upcomingHint')}</CardDescription>
          </div>
          <CardLink href="/tasks">
            {t('dashboard.viewAllTasks')}
            <ArrowRight className="size-3" aria-hidden />
          </CardLink>
        </CardHeader>
        <CardContent className="pt-3">
          <DashboardTaskCardList
            items={upcoming}
            t={t}
            locale={locale}
            empty={t('dashboard.noUpcoming')}
          />
        </CardContent>
      </Card>
    </div>
  );
}
