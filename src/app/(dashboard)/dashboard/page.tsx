import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileBarChart,
  ListChecks,
  LogIn,
  Plus,
  Store,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { getDashboardData } from '@/lib/data/dashboard';
import { isValidDateString } from '@/lib/domain';
import type { PeriodType } from '@/lib/types';
import {
  AttendanceTrendChart,
  StoreComparisonChart,
  TaskStatusDonut,
  TaskTrendChart,
} from '@/components/charts/lazy-charts';
import { DashboardPeriodFilter } from '@/components/dashboard/dashboard-period-filter';
import {
  DashboardExceptionsList,
  DashboardNotificationList,
  DashboardTaskList,
  DashboardWorkingList,
} from '@/components/dashboard/dashboard-widgets';
import { StatStrip } from '@/components/ui/stat-card';
import { ProgressRing } from '@/components/ui/progress-ring';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardLink,
  CardTitle,
  EmptyState,
  Button,
} from '@/components/ui/primitives';
import { Badge } from '@/components/ui/badge';
import {
  formatDate,
  formatDateTime,
  formatPercent,
  formatRelative,
  formatTime,
  initials,
} from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Dashboard' };

const sectionTitleClass = 'text-[17px] font-bold tracking-tight sm:text-lg';
const statGridClass = 'grid grid-cols-1 gap-3 lg:grid-cols-2';
const heroLinkPrimary =
  'native-tap inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#17112b] px-5 text-sm font-semibold text-[#eafaf2] shadow-[0_16px_30px_-16px_rgba(23,17,43,0.8)] transition hover:bg-[#17404f] active:scale-[0.97]';
const heroLinkSecondary =
  'native-tap inline-flex h-11 items-center justify-center gap-2 rounded-full bg-white/70 px-4 text-sm font-semibold text-[#17112b] ring-1 ring-[#17112b]/10 transition hover:bg-white active:scale-[0.97]';
const heroLinkGhost =
  'native-tap inline-flex h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-[#17112b]/80 transition hover:bg-white/50 hover:text-[#17112b] active:scale-[0.97]';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const ctx = await requireAuth();
  const { t, locale } = await getServerI18n();
  const params = await searchParams;

  const requested: PeriodType =
    params.period === 'daily' ||
    params.period === 'weekly' ||
    params.period === 'monthly' ||
    params.period === 'quarterly' ||
    params.period === 'annual' ||
    params.period === 'custom'
      ? params.period
      : 'monthly';
  const from = params.from && isValidDateString(params.from) ? params.from : undefined;
  const to = params.to && isValidDateString(params.to) ? params.to : undefined;

  const data = await getDashboardData(ctx, requested, from, to);
  const isAdmin = ctx.role !== 'employee';
  const todayLabel = formatDate(new Date(), locale);

  const subtitle =
    ctx.role === 'super_admin'
      ? t('dashboard.superAdminSubtitle')
      : ctx.role === 'store_admin'
        ? t('dashboard.storeAdminSubtitle')
        : t('dashboard.employeeSubtitle');

  const statusLabels = {
    new: t('statuses.new'),
    accepted: t('statuses.accepted'),
    in_progress: t('statuses.in_progress'),
    submitted: t('statuses.submitted'),
    approved: t('statuses.approved'),
    rejected: t('statuses.rejected'),
    overdue: t('statuses.overdue'),
    cancelled: t('statuses.cancelled'),
  };

  const myScore = data.ranking.find((row) => row.id === ctx.userId)?.score ?? null;
  const firstName = ctx.profile.full_name.trim().split(/\s+/)[0] || ctx.profile.full_name;
  const myInitials = initials(ctx.profile.full_name) || 'AD';
  const rangeLabel = t('dashboard.rangeLabel', {
    from: formatDate(data.period.from, locale),
    to: formatDate(data.period.to, locale),
  });

  const periodFilter = (
    <DashboardPeriodFilter
      key={`${data.period.type}:${data.period.from}:${data.period.to}`}
      period={data.period.type}
      from={data.period.from}
      to={data.period.to}
      rangeLabel={rangeLabel}
    />
  );

  const charts = (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{t('dashboard.taskStatusOverview')}</CardTitle>
            <CardDescription>{t('dashboard.taskStatusPeriod')}</CardDescription>
          </div>
          <span className="hidden rounded-full border border-border bg-surface-2 px-3 py-1.5 text-[11px] leading-none font-semibold text-muted sm:inline-flex">
            {rangeLabel}
          </span>
        </CardHeader>
        <CardContent>
          <TaskStatusDonut
            counts={data.periodStatusCounts}
            labels={statusLabels}
            emptyLabel={t('dashboard.noTasksYet')}
            totalLabel={t('common.total')}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>{t('dashboard.tasksTrend')}</CardTitle>
            <CardDescription>{t('dashboard.last14Days')}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <TaskTrendChart
            data={data.taskTrend}
            labels={{
              completed: t('dashboard.tasksCompleted'),
              assigned: t('dashboard.tasksCreated'),
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>{t('dashboard.attendanceTrend')}</CardTitle>
            <CardDescription>{t('dashboard.last14Days')}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <AttendanceTrendChart
            data={data.attendanceTrend}
            labels={{ present: t('dashboard.present'), late: t('dashboard.late') }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>{t('dashboard.storeComparison')}</CardTitle>
            <CardDescription>{t('performance.storeComparisonHint')}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <StoreComparisonChart
            data={data.storeComparison}
            labels={{
              score: t('performance.score'),
              completed: t('performance.completed'),
              overdue: t('performance.overdue'),
            }}
          />
        </CardContent>
      </Card>
    </div>
  );

  return (
    <div>
      {/* Mint hero header */}
      <section className="bg-hero-mint relative mb-4 overflow-hidden rounded-[28px] p-5 shadow-[0_26px_52px_-30px_rgba(91,61,245,0.6)] sm:mb-5 sm:p-7">
        <div className="pointer-events-none absolute -top-16 -right-12 size-56 rounded-full bg-white/40 blur-2xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 size-56 rounded-full bg-[#a855f7]/25 blur-3xl" aria-hidden />
        <div className="relative">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/60 px-3 py-1.5 text-[11px] leading-none font-semibold text-[#17112b] ring-1 ring-[#17112b]/10">
              <span className="size-1.5 rounded-full bg-[#17112b]" aria-hidden />
              {todayLabel}
            </span>
            <Link
              href="/notifications"
              aria-label={t('nav.notifications')}
              className="native-tap inline-flex size-10 items-center justify-center rounded-full bg-white/60 text-[#17112b] ring-1 ring-[#17112b]/10 transition hover:bg-white"
            >
              <Bell className="size-[18px]" aria-hidden />
            </Link>
          </div>

          <div className="mt-4 flex items-start gap-3 sm:items-center sm:gap-4">
            <span
              aria-hidden
              className="hidden size-14 shrink-0 items-center justify-center rounded-full bg-[#17112b] text-base font-bold text-[#c4b5fd] shadow-[0_14px_28px_-16px_rgba(23,17,43,0.7)] ring-2 ring-white/60 sm:flex"
            >
              {myInitials}
            </span>
            <div className="min-w-0">
              <h1 className="text-balance text-[1.8rem] leading-[1.05] font-bold tracking-[-0.04em] text-[#17112b] sm:text-[2.5rem]">
                {t('dashboard.greeting', { name: firstName })}
              </h1>
              <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-[#17112b]/75 sm:text-sm">
                {subtitle}
              </p>
            </div>
          </div>

          {isAdmin && (
            <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Link href="/tasks/new" className={cn(heroLinkPrimary, 'col-span-2 sm:col-span-1')}>
                <Plus className="size-4" aria-hidden />
                {t('dashboard.createTask')}
              </Link>
              <Link href="/employees" className={heroLinkSecondary}>
                <UserPlus className="size-4" aria-hidden />
                {t('dashboard.addEmployee')}
              </Link>
              <Link href="/reports" className={cn(heroLinkGhost, 'col-span-2 sm:col-span-1')}>
                <FileBarChart className="size-4" aria-hidden />
                {t('dashboard.viewReports')}
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Employee today's shift hero */}
      {!isAdmin && (
        <div className="mb-4">
          {data.todayShift && !data.todayShift.checkOutTime ? (
            <div className="tile-deep relative overflow-hidden rounded-[24px] p-4 shadow-[0_22px_48px_-28px_rgba(30,16,70,0.65)] sm:p-5">
              <div className="relative flex flex-wrap items-center gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#c4b5fd]/15 ring-1 ring-[#c4b5fd]/25">
                  <span className="relative flex size-3">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#c4b5fd] opacity-60" />
                    <span className="relative inline-flex size-3 rounded-full bg-[#c4b5fd]" />
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold tracking-[0.16em] text-[#c4b5fd]/80 uppercase">
                    {t('dashboard.todayShift')}
                  </p>
                  <p className="mt-0.5 text-[17px] leading-tight font-bold">{t('dashboard.onShift')}</p>
                  <p className="mt-1 truncate text-xs text-white/70">
                    {data.todayShift.storeName} ·{' '}
                    {t('dashboard.shiftStartedAt', {
                      time: formatTime(data.todayShift.checkInTime, locale, data.todayShift.timezone),
                    })}
                  </p>
                </div>
                <Link
                  href="/attendance"
                  className="native-tap inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#c4b5fd] px-5 text-sm font-semibold text-[#17112b] transition hover:bg-[#bdf8d0] active:scale-[0.97] sm:w-auto"
                >
                  <Clock className="size-4" aria-hidden />
                  {t('dashboard.manageShift')}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </div>
          ) : data.todayShift?.checkOutTime ? (
            <Card className="border-success/25 bg-success-soft/50">
              <CardContent className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                  <CheckCircle2 className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
                    {t('dashboard.todayShift')}
                  </p>
                  <p className="font-bold">{t('dashboard.shiftEnded')}</p>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {data.todayShift.storeName} ·{' '}
                    {formatTime(data.todayShift.checkInTime, locale, data.todayShift.timezone)} –{' '}
                    {formatTime(data.todayShift.checkOutTime, locale, data.todayShift.timezone)}
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Clock className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
                    {t('dashboard.todayShift')}
                  </p>
                  <p className="mt-0.5 font-bold">{t('dashboard.notCheckedInYet')}</p>
                </div>
                <Link href="/attendance" className="native-tap w-full sm:w-auto">
                  <Button className="w-full sm:w-auto">
                    <LogIn className="size-4" aria-hidden />
                    {t('dashboard.checkInNow')}
                  </Button>
                </Link>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ============================== EMPLOYEE HOME ============================== */}
      {!isAdmin && (
        <>
          <section aria-labelledby="today-overview" className="mb-4">
            <div className="mb-3 flex items-end justify-between gap-3">
              <h2 id="today-overview" className={sectionTitleClass}>
                {t('dashboard.todayOverview')}
              </h2>
              <span className="text-[11px] font-medium text-muted">{todayLabel}</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2">
              {/* Completion progress */}
              <Card className="lg:col-span-2">
                <CardContent className="flex flex-col gap-5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                  <div className="flex min-w-0 items-center gap-4">
                    <ProgressRing
                      value={data.progress.percent}
                      size={104}
                      stroke={10}
                      label={`${t('dashboard.progressTitle')}: ${data.progress.percent === null ? '—' : `${data.progress.percent}%`}`}
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
                        {t('dashboard.progressTitle')}
                      </p>
                      <p className="mt-1 text-lg leading-tight font-bold tracking-tight sm:text-xl">
                        {t('dashboard.progressCount', {
                          done: data.progress.completed,
                          total: data.progress.completed + data.progress.open,
                        })}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-muted">
                        {t('dashboard.progressHint')}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 rounded-[20px] bg-surface-2 p-4 sm:flex-col sm:items-start sm:gap-2 sm:px-5">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                      <CheckCircle2 className="size-5" aria-hidden />
                    </span>
                    <div>
                      <p className="text-[10px] font-semibold tracking-wider text-muted uppercase">
                        {t('dashboard.completedToday')}
                      </p>
                      <p className="mt-0.5 text-2xl leading-none font-bold text-success tabular-nums">
                        {data.completedToday}
                      </p>
                      <p className="mt-1 text-[10px] text-muted">
                        {t('dashboard.completedTodayHint')}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Today's tasks */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.todayTasks')}</CardTitle>
                    <CardDescription>{t('dashboard.todayTasksHint')}</CardDescription>
                  </div>
                  <CardLink href="/tasks">{t('nav.myTasks')}</CardLink>
                </CardHeader>
                <CardContent className="pt-3">
                  <DashboardTaskList
                    items={data.todayTasks}
                    t={t}
                    locale={locale}
                    empty={t('dashboard.noTodayTasks')}
                    showAssignee={false}
                  />
                </CardContent>
              </Card>

              {/* Overdue tasks */}
              <Card className={data.overdueList.length > 0 ? 'border-danger/30' : undefined}>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.overdueTasks')}</CardTitle>
                    <CardDescription>{t('dashboard.overdueTasksHint')}</CardDescription>
                  </div>
                  {data.overdueList.length > 0 ? (
                    <Badge tone="danger">{data.overdueList.length}</Badge>
                  ) : (
                    <CardLink href="/tasks">{t('nav.myTasks')}</CardLink>
                  )}
                </CardHeader>
                <CardContent className="pt-3">
                  <DashboardTaskList
                    items={data.overdueList}
                    t={t}
                    locale={locale}
                    empty={t('dashboard.noOverdue')}
                    showAssignee={false}
                    badge="status"
                  />
                </CardContent>
              </Card>

              {/* Upcoming deadlines */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.upcomingDeadlines')}</CardTitle>
                    <CardDescription>{t('dashboard.upcomingHint')}</CardDescription>
                  </div>
                  <CardLink href="/tasks">{t('nav.myTasks')}</CardLink>
                </CardHeader>
                <CardContent className="pt-3">
                  <DashboardTaskList
                    items={data.upcoming}
                    t={t}
                    locale={locale}
                    empty={t('dashboard.noUpcoming')}
                    showAssignee={false}
                  />
                </CardContent>
              </Card>

              {/* Important notifications */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.importantNotifications')}</CardTitle>
                  </div>
                  <CardLink href="/notifications">
                    <Bell className="size-3.5" aria-hidden />
                    {t('nav.notifications')}
                  </CardLink>
                </CardHeader>
                <CardContent className="pt-3">
                  <DashboardNotificationList
                    items={data.notifications}
                    locale={locale}
                    empty={t('dashboard.noUnreadNotifications')}
                  />
                </CardContent>
              </Card>
            </div>
          </section>

          {periodFilter}

          <section aria-labelledby="period-analysis">
            <div className="mb-3">
              <h2 id="period-analysis" className={sectionTitleClass}>
                {t('dashboard.periodAnalysis')}
              </h2>
              <p className="mt-0.5 text-xs text-muted">{rangeLabel}</p>
            </div>

            <div className={statGridClass}>
              <StatStrip
                label={t('dashboard.periodAnalysis')}
                items={[
                  {
                    label: t('dashboard.openTasks'),
                    value: data.counts.openTasks,
                    icon: ListChecks,
                    tone: 'primary',
                  },
                  {
                    label: t('dashboard.completedTasks'),
                    value: data.counts.completedTasks,
                    icon: CheckCircle2,
                    tone: 'success',
                  },
                  {
                    label: t('dashboard.score'),
                    value: myScore === null ? '—' : `${myScore}%`,
                    hint: t('performance.performanceScore'),
                    icon: TrendingUp,
                    tone: 'info',
                  },
                ]}
              />
              <StatStrip
                label={t('dashboard.periodAnalysis')}
                items={[
                  {
                    label: t('attendance.presentDays'),
                    value: data.periodStats.attendanceDays,
                    hint: `${data.periodStats.lateDays} ${t('dashboard.late').toLowerCase()}`,
                    icon: Clock,
                    tone: 'success',
                  },
                  {
                    label: t('attendance.attendanceRate'),
                    value:
                      data.periodStats.attendanceRate === null
                        ? '—'
                        : `${data.periodStats.attendanceRate}%`,
                    icon: BadgeCheck,
                    tone: 'primary',
                  },
                  {
                    label: t('dashboard.myPlans'),
                    value: data.counts.activePlans,
                    icon: ClipboardList,
                    tone: 'warning',
                  },
                ]}
              />
            </div>

            <Card className="mt-4">
              <CardHeader>
                <div>
                  <CardTitle>{t('dashboard.myPerformance')}</CardTitle>
                  <CardDescription>{t('performance.formulaNote')}</CardDescription>
                </div>
                <CardLink href="/performance">{t('nav.performance')}</CardLink>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-[20px] bg-surface-2 p-4">
                    <p className="text-xs text-muted">{t('performance.score')}</p>
                    <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
                      {myScore === null ? '—' : `${myScore}%`}
                    </p>
                  </div>
                  <div className="rounded-[20px] bg-surface-2 p-4">
                    <p className="text-xs text-muted">{t('performance.completedTasks')}</p>
                    <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
                      {data.counts.completedTasks}
                    </p>
                  </div>
                  <div className="rounded-[20px] bg-surface-2 p-4">
                    <p className="text-xs text-muted">{t('attendance.attendanceRate')}</p>
                    <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
                      {data.periodStats.attendanceRate === null
                        ? '—'
                        : formatPercent(data.periodStats.attendanceRate, locale)}
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs text-muted">
                  {formatDateTime(new Date(), locale)} · {t('dashboard.myAttendanceThisMonth')}
                </p>
              </CardContent>
            </Card>

            {charts}
          </section>
        </>
      )}

      {/* ============================== MANAGER HOME ============================== */}
      {isAdmin && (
        <>
          <section aria-labelledby="today-overview" className="mb-4">
            <div className="mb-3 flex items-end justify-between gap-3">
              <h2 id="today-overview" className={sectionTitleClass}>
                {t('dashboard.todayOverview')}
              </h2>
              <span className="text-[11px] font-medium text-muted">{todayLabel}</span>
            </div>
            <div className={statGridClass}>
              <StatStrip
                label={t('dashboard.todayOverview')}
                items={[
                  {
                    label: t('dashboard.pendingApprovals'),
                    value: data.counts.pendingApprovals,
                    hint: t('dashboard.pendingApprovalsHint'),
                    icon: BadgeCheck,
                    tone: 'warning',
                  },
                  {
                    label: t('dashboard.overdueTasks'),
                    value: data.counts.overdueTasks,
                    hint: t('dashboard.overdueTasksHint'),
                    icon: CalendarClock,
                    tone: 'danger',
                  },
                  {
                    label: t('dashboard.completedToday'),
                    value: data.completedToday,
                    hint: t('dashboard.completedTodayHint'),
                    icon: CheckCircle2,
                    tone: 'success',
                  },
                ]}
              />
              <StatStrip
                label={t('dashboard.todayOverview')}
                items={[
                  {
                    label: t('dashboard.attendanceToday'),
                    value: data.counts.checkedInToday,
                    hint: `${data.counts.lateToday} ${t('dashboard.late').toLowerCase()}`,
                    icon: Clock,
                    tone: 'primary',
                  },
                  {
                    label: t('dashboard.workingNow'),
                    value: data.workingNow.length,
                    hint: t('dashboard.workingNowHint'),
                    icon: UserCheck,
                    tone: 'info',
                  },
                  {
                    label: t('dashboard.activeTasks'),
                    value: data.counts.openTasks,
                    hint: t('dashboard.openTasksHint'),
                    icon: ListChecks,
                    tone: 'primary',
                  },
                ]}
              />
            </div>
          </section>

          <section aria-labelledby="today-lists" className="mb-4">
            <h2 id="today-lists" className="sr-only">
              {t('dashboard.todayOverview')}
            </h2>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Pending approvals */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.recentSubmissions')}</CardTitle>
                    <CardDescription>{t('tasks.pendingReview')}</CardDescription>
                  </div>
                  <CardLink href="/approvals">{t('nav.approvals')}</CardLink>
                </CardHeader>
                <CardContent className="pt-3">
                  {data.pending.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                      <span className="flex size-10 items-center justify-center rounded-full bg-warning-soft text-warning">
                        <BadgeCheck className="size-[18px]" aria-hidden />
                      </span>
                      <p className="text-sm text-muted">{t('dashboard.noSubmissions')}</p>
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {data.pending.map((item) => (
                        <li key={item.submissionId}>
                          <Link
                            href={`/tasks/${item.taskId}`}
                            className="native-tap group flex items-center gap-3 rounded-[20px] border border-border/70 bg-surface-2/70 p-3 transition hover:border-primary/40 hover:bg-surface-2"
                          >
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
                              <BadgeCheck className="size-[18px]" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-semibold sm:text-sm">
                                {item.taskTitle}
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-muted">
                                {item.employeeName} · {formatRelative(item.submittedAt, locale)}
                              </span>
                            </span>
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                              <ArrowRight className="size-4" aria-hidden />
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              {/* Overdue tasks */}
              <Card className={data.overdueList.length > 0 ? 'border-danger/30' : undefined}>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.overdueTasks')}</CardTitle>
                    <CardDescription>{t('dashboard.overdueTasksHint')}</CardDescription>
                  </div>
                  <CardLink href="/tasks">{t('nav.tasks')}</CardLink>
                </CardHeader>
                <CardContent className="pt-3">
                  <DashboardTaskList
                    items={data.overdueList}
                    t={t}
                    locale={locale}
                    empty={t('dashboard.noOverdue')}
                    badge="status"
                  />
                </CardContent>
              </Card>

              {/* Working now */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.workingNow')}</CardTitle>
                    <CardDescription>{t('dashboard.workingNowHint')}</CardDescription>
                  </div>
                  <CardLink href="/attendance">{t('nav.attendance')}</CardLink>
                </CardHeader>
                <CardContent className="pt-3">
                  <DashboardWorkingList
                    items={data.workingNow}
                    t={t}
                    locale={locale}
                    empty={t('dashboard.noWorkingNow')}
                  />
                </CardContent>
              </Card>

              {/* Attendance exceptions */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.attendanceExceptions')}</CardTitle>
                    <CardDescription>{t('dashboard.attendanceExceptionsHint')}</CardDescription>
                  </div>
                  <CardLink href="/attendance">{t('nav.attendance')}</CardLink>
                </CardHeader>
                <CardContent className="pt-3">
                  <DashboardExceptionsList
                    items={data.attendanceExceptions}
                    t={t}
                    locale={locale}
                    empty={t('dashboard.noAttendanceExceptions')}
                  />
                </CardContent>
              </Card>

              {/* Upcoming deadlines */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.upcomingDeadlines')}</CardTitle>
                    <CardDescription>{t('dashboard.upcomingHint')}</CardDescription>
                  </div>
                  <CardLink href="/tasks">{t('nav.tasks')}</CardLink>
                </CardHeader>
                <CardContent className="pt-3">
                  <DashboardTaskList
                    items={data.upcoming}
                    t={t}
                    locale={locale}
                    empty={t('dashboard.noUpcoming')}
                  />
                </CardContent>
              </Card>
            </div>
          </section>

          {periodFilter}

          <section aria-labelledby="period-analysis">
            <div className="mb-3">
              <h2 id="period-analysis" className={sectionTitleClass}>
                {t('dashboard.periodAnalysis')}
              </h2>
              <p className="mt-0.5 text-xs text-muted">{rangeLabel}</p>
            </div>

            <div className={statGridClass}>
              <StatStrip
                label={t('dashboard.periodAnalysis')}
                items={[
                  {
                    label: t('dashboard.totalStores'),
                    value: data.counts.stores,
                    hint: t('dashboard.storesActive', { count: data.counts.activeStores }),
                    icon: Store,
                    tone: 'primary',
                  },
                  {
                    label: t('dashboard.totalEmployees'),
                    value: data.counts.employees,
                    hint: `${data.counts.activeEmployees} ${t('common.active').toLowerCase()}`,
                    icon: Users,
                    tone: 'info',
                  },
                  {
                    label: t('dashboard.completedInRange'),
                    value: data.periodStats.completedInRange,
                    icon: CheckCircle2,
                    tone: 'success',
                  },
                ]}
              />
              <StatStrip
                label={t('dashboard.periodAnalysis')}
                items={[
                  {
                    label: t('attendance.presentDays'),
                    value: data.periodStats.attendanceDays,
                    hint: `${data.periodStats.lateDays} ${t('dashboard.late').toLowerCase()}`,
                    icon: Clock,
                    tone: 'primary',
                  },
                  {
                    label: t('dashboard.attendanceRate'),
                    value:
                      data.periodStats.attendanceRate === null
                        ? '—'
                        : `${data.periodStats.attendanceRate}%`,
                    icon: BadgeCheck,
                    tone: 'neutral',
                  },
                  {
                    label: t('dashboard.avgScore'),
                    value:
                      data.periodStats.avgScore === null ? '—' : `${data.periodStats.avgScore}%`,
                    icon: TrendingUp,
                    tone: 'info',
                  },
                ]}
              />
            </div>

            <Card className="mt-4">
              <CardHeader>
                <div>
                  <CardTitle>{t('dashboard.performanceRanking')}</CardTitle>
                  <CardDescription>{t('performance.rankingHint')}</CardDescription>
                </div>
                <CardLink href="/performance">{t('nav.performance')}</CardLink>
              </CardHeader>
              <CardContent className="pt-3">
                {data.ranking.length === 0 ? (
                  <EmptyState
                    icon={<TrendingUp className="size-5" aria-hidden />}
                    title={t('performance.noRecords')}
                    description={t('performance.emptyHint')}
                    className="border-0 bg-transparent py-8"
                  />
                ) : (
                  <>
                    <ul className="space-y-2 sm:hidden">
                      {data.ranking.map((row, index) => (
                        <li
                          key={row.id}
                          className="flex items-center gap-3 rounded-[20px] border border-border/70 bg-surface-2/70 p-3"
                        >
                          <span
                            className={cn(
                              'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                              index < 3
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-surface-3 text-muted',
                            )}
                          >
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{row.name}</p>
                            <p className="mt-0.5 truncate text-[11px] text-muted">
                              {row.storeName} · {row.completed} · {row.overdue}
                            </p>
                          </div>
                          <Badge
                            tone={row.score >= 80 ? 'success' : row.score >= 50 ? 'warning' : 'danger'}
                          >
                            {row.score}%
                          </Badge>
                        </li>
                      ))}
                    </ul>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-border text-left text-xs text-muted">
                            <th className="py-2 pr-3 font-medium">#</th>
                            <th className="py-2 pr-3 font-medium">{t('common.employee')}</th>
                            <th className="py-2 pr-3 font-medium">{t('common.store')}</th>
                            <th className="py-2 pr-3 text-right font-medium">
                              {t('performance.completed')}
                            </th>
                            <th className="py-2 pr-3 text-right font-medium">
                              {t('performance.overdue')}
                            </th>
                            <th className="py-2 text-right font-medium">{t('performance.score')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.ranking.map((row, index) => (
                            <tr key={row.id} className="border-b border-border/60 last:border-0">
                              <td className="py-2.5 pr-3 text-xs font-semibold text-muted">
                                {index + 1}
                              </td>
                              <td className="py-2.5 pr-3 font-medium">
                                {row.id === ctx.userId
                                  ? `${row.name} (${t('common.profile').toLowerCase()})`
                                  : row.name}
                              </td>
                              <td className="py-2.5 pr-3 text-muted">{row.storeName}</td>
                              <td className="py-2.5 pr-3 text-right tabular-nums">{row.completed}</td>
                              <td className="py-2.5 pr-3 text-right tabular-nums">{row.overdue}</td>
                              <td className="py-2 text-right">
                                <Badge
                                  tone={
                                    row.score >= 80 ? 'success' : row.score >= 50 ? 'warning' : 'danger'
                                  }
                                >
                                  {row.score}%
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {charts}
          </section>
        </>
      )}
    </div>
  );
}
