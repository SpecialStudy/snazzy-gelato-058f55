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
import { StatCard } from '@/components/ui/stat-card';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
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
} from '@/lib/format';

export const metadata: Metadata = { title: 'Dashboard' };

const sectionTitleClass = 'text-base font-bold tracking-tight sm:text-lg';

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
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{t('dashboard.taskStatusOverview')}</CardTitle>
            <CardDescription>{t('dashboard.taskStatusPeriod')}</CardDescription>
          </div>
          <Badge tone="neutral" className="hidden sm:inline-flex">
            {rangeLabel}
          </Badge>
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
      {/* Greeting header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4 sm:mb-6">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 text-xs font-semibold text-primary">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            {todayLabel}
          </p>
          <h1 className="mt-1.5 text-[1.8rem] leading-[1.08] font-bold tracking-[-0.035em] sm:text-[2.25rem]">
            {t('dashboard.greeting', { name: firstName })}
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">{subtitle}</p>
        </div>
        {isAdmin && (
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <Link href="/tasks/new" className="native-tap col-span-2 sm:col-span-1">
              <Button className="w-full">
                <Plus className="size-4" aria-hidden />
                {t('dashboard.createTask')}
              </Button>
            </Link>
            <Link href="/employees" className="native-tap">
              <Button variant="outline" className="w-full">
                <UserPlus className="size-4" aria-hidden />
                {t('dashboard.addEmployee')}
              </Button>
            </Link>
            <Link href="/reports" className="native-tap">
              <Button variant="ghost" className="w-full">
                <FileBarChart className="size-4" aria-hidden />
                {t('dashboard.viewReports')}
              </Button>
            </Link>
          </div>
        )}
      </div>

      {/* Employee today's shift hero */}
      {!isAdmin && (
        <div className="mb-4">
          {data.todayShift && !data.todayShift.checkOutTime ? (
            <div className="glow-primary relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0b1220] via-[#14204a] to-[#3146c8] p-4 text-white sm:p-5">
              <div
                className="pointer-events-none absolute -top-12 right-8 size-36 rounded-full bg-[var(--accent-lime)]/20 blur-3xl"
                aria-hidden
              />
              <div className="relative flex flex-wrap items-center gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
                  <span className="relative flex size-3">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--accent-lime)] opacity-60" />
                    <span className="relative inline-flex size-3 rounded-full bg-[var(--accent-lime)]" />
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-white/55 uppercase">
                    {t('dashboard.todayShift')}
                  </p>
                  <p className="mt-0.5 text-[17px] leading-tight font-bold">{t('dashboard.onShift')}</p>
                  <p className="mt-1 truncate text-xs text-white/65">
                    {data.todayShift.storeName} ·{' '}
                    {t('dashboard.shiftStartedAt', {
                      time: formatTime(data.todayShift.checkInTime, locale, data.todayShift.timezone),
                    })}
                  </p>
                </div>
                <Link href="/attendance" className="native-tap w-full sm:w-auto">
                  <Button className="h-11 w-full rounded-xl bg-[var(--accent-lime)] text-slate-950 shadow-none hover:bg-[#d9fb79] sm:w-auto">
                    <Clock className="size-4" aria-hidden />
                    {t('dashboard.manageShift')}
                    <ArrowRight className="size-4" aria-hidden />
                  </Button>
                </Link>
              </div>
            </div>
          ) : data.todayShift?.checkOutTime ? (
            <Card className="border-success/25 bg-success-soft/60">
              <CardContent className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-success/15 text-success">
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
            <Card className="border-primary/20">
              <CardContent className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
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
              <span className="text-[11px] text-muted">{todayLabel}</span>
            </div>

            <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
              {/* Completion progress */}
              <Card className="lg:col-span-2">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-col gap-3 min-[360px]:flex-row min-[360px]:items-start min-[360px]:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold tracking-wider text-muted uppercase">
                        {t('dashboard.progressTitle')}
                      </p>
                      <p className="mt-1 text-3xl leading-none font-bold tracking-tight tabular-nums">
                        {data.progress.percent === null ? '—' : `${data.progress.percent}%`}
                      </p>
                      <p className="mt-2 text-xs text-muted">
                        {t('dashboard.progressCount', {
                          done: data.progress.completed,
                          total: data.progress.completed + data.progress.open,
                        })}{' '}
                        · {t('dashboard.progressHint')}
                      </p>
                    </div>
                    <div className="w-full shrink-0 rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-left min-[360px]:w-auto min-[360px]:text-right">
                      <p className="text-[10px] font-semibold tracking-wider text-muted uppercase">
                        {t('dashboard.completedToday')}
                      </p>
                      <p className="mt-1 text-2xl leading-none font-bold text-success tabular-nums">
                        {data.completedToday}
                      </p>
                      <p className="mt-1 text-[10px] text-muted">
                        {t('dashboard.completedTodayHint')}
                      </p>
                    </div>
                  </div>
                  <div
                    className="mt-4 h-2 w-full overflow-hidden rounded-full bg-surface-3"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={data.progress.percent ?? 0}
                    aria-label={t('dashboard.progressTitle')}
                  >
                    <div
                      className="h-full rounded-full bg-success transition-[width] duration-500"
                      style={{ width: `${data.progress.percent ?? 0}%` }}
                    />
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
                  <Link href="/tasks" className="text-xs font-semibold text-primary hover:underline">
                    {t('nav.myTasks')}
                  </Link>
                </CardHeader>
                <CardContent className="pt-2">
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
              <Card className={data.overdueList.length > 0 ? 'border-danger/25' : undefined}>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.overdueTasks')}</CardTitle>
                    <CardDescription>{t('dashboard.overdueTasksHint')}</CardDescription>
                  </div>
                  {data.overdueList.length > 0 && (
                    <Badge tone="danger">{data.overdueList.length}</Badge>
                  )}
                </CardHeader>
                <CardContent className="pt-2">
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
                </CardHeader>
                <CardContent className="pt-2">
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
                  <Link
                    href="/notifications"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    <Bell className="size-3.5" aria-hidden />
                    {t('nav.notifications')}
                  </Link>
                </CardHeader>
                <CardContent className="pt-2">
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

            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
              <StatCard
                label={t('dashboard.openTasks')}
                value={data.counts.openTasks}
                icon={ListChecks}
                tone="primary"
              />
              <StatCard
                label={t('dashboard.completedTasks')}
                value={data.counts.completedTasks}
                icon={CheckCircle2}
                tone="success"
              />
              <StatCard
                label={t('attendance.presentDays')}
                value={data.periodStats.attendanceDays}
                hint={`${data.periodStats.lateDays} ${t('dashboard.late').toLowerCase()}`}
                icon={Clock}
                tone="success"
              />
              <StatCard
                label={t('attendance.attendanceRate')}
                value={
                  data.periodStats.attendanceRate === null ? '—' : `${data.periodStats.attendanceRate}%`
                }
                icon={BadgeCheck}
                tone="neutral"
              />
              <StatCard
                label={t('dashboard.myPlans')}
                value={data.counts.activePlans}
                icon={ClipboardList}
                tone="warning"
              />
              <StatCard
                label={t('dashboard.score')}
                value={myScore === null ? '—' : `${myScore}%`}
                hint={t('performance.performanceScore')}
                icon={TrendingUp}
                tone="info"
              />
            </div>

            <Card className="mt-4">
              <CardHeader>
                <div>
                  <CardTitle>{t('dashboard.myPerformance')}</CardTitle>
                  <CardDescription>{t('performance.formulaNote')}</CardDescription>
                </div>
                <Link href="/performance" className="text-xs font-semibold text-primary hover:underline">
                  {t('nav.performance')}
                </Link>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-surface-2 p-4">
                    <p className="text-xs text-muted">{t('performance.score')}</p>
                    <p className="mt-1 text-2xl font-semibold">
                      {myScore === null ? '—' : `${myScore}%`}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface-2 p-4">
                    <p className="text-xs text-muted">{t('performance.completedTasks')}</p>
                    <p className="mt-1 text-2xl font-semibold">{data.counts.completedTasks}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface-2 p-4">
                    <p className="text-xs text-muted">{t('attendance.attendanceRate')}</p>
                    <p className="mt-1 text-2xl font-semibold">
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
              <span className="text-[11px] text-muted">{todayLabel}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
              <StatCard
                label={t('dashboard.pendingApprovals')}
                value={data.counts.pendingApprovals}
                hint={t('dashboard.pendingApprovalsHint')}
                icon={BadgeCheck}
                tone="warning"
              />
              <StatCard
                label={t('dashboard.overdueTasks')}
                value={data.counts.overdueTasks}
                hint={t('dashboard.overdueTasksHint')}
                icon={CalendarClock}
                tone="danger"
              />
              <StatCard
                label={t('dashboard.completedToday')}
                value={data.completedToday}
                hint={t('dashboard.completedTodayHint')}
                icon={CheckCircle2}
                tone="success"
              />
              <StatCard
                label={t('dashboard.attendanceToday')}
                value={data.counts.checkedInToday}
                hint={`${data.counts.lateToday} ${t('dashboard.late').toLowerCase()}`}
                icon={Clock}
                tone="primary"
              />
              <StatCard
                label={t('dashboard.workingNow')}
                value={data.workingNow.length}
                hint={t('dashboard.workingNowHint')}
                icon={UserCheck}
                tone="info"
              />
              <StatCard
                label={t('dashboard.activeTasks')}
                value={data.counts.openTasks}
                hint={t('dashboard.openTasksHint')}
                icon={ListChecks}
                tone="primary"
              />
            </div>
          </section>

          <section aria-labelledby="today-lists" className="mb-4">
            <h2 id="today-lists" className="sr-only">
              {t('dashboard.todayOverview')}
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Pending approvals */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.recentSubmissions')}</CardTitle>
                    <CardDescription>{t('tasks.pendingReview')}</CardDescription>
                  </div>
                  <Link
                    href="/approvals"
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    {t('nav.approvals')}
                  </Link>
                </CardHeader>
                <CardContent className="pt-2">
                  {data.pending.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted">
                      {t('dashboard.noSubmissions')}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {data.pending.map((item) => (
                        <li key={item.submissionId}>
                          <Link
                            href={`/tasks/${item.taskId}`}
                            className="native-tap flex items-center gap-3 rounded-2xl border border-border bg-surface-2 p-3 transition hover:border-primary/40"
                          >
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/14 text-warning">
                              <BadgeCheck className="size-[18px]" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">
                                {item.taskTitle}
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-muted">
                                {item.employeeName} · {formatRelative(item.submittedAt, locale)}
                              </span>
                            </span>
                            <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              {/* Overdue tasks */}
              <Card className={data.overdueList.length > 0 ? 'border-danger/25' : undefined}>
                <CardHeader>
                  <div>
                    <CardTitle>{t('dashboard.overdueTasks')}</CardTitle>
                    <CardDescription>{t('dashboard.overdueTasksHint')}</CardDescription>
                  </div>
                  <Link href="/tasks" className="text-xs font-semibold text-primary hover:underline">
                    {t('nav.tasks')}
                  </Link>
                </CardHeader>
                <CardContent className="pt-2">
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
                  <Link
                    href="/attendance"
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    {t('nav.attendance')}
                  </Link>
                </CardHeader>
                <CardContent className="pt-2">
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
                </CardHeader>
                <CardContent className="pt-2">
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
                  <Link href="/tasks" className="text-xs font-semibold text-primary hover:underline">
                    {t('nav.tasks')}
                  </Link>
                </CardHeader>
                <CardContent className="pt-2">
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

            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
              <StatCard
                label={t('dashboard.totalStores')}
                value={data.counts.stores}
                hint={t('dashboard.storesActive', { count: data.counts.activeStores })}
                icon={Store}
                tone="primary"
              />
              <StatCard
                label={t('dashboard.totalEmployees')}
                value={data.counts.employees}
                hint={`${data.counts.activeEmployees} ${t('common.active').toLowerCase()}`}
                icon={Users}
                tone="info"
              />
              <StatCard
                label={t('dashboard.completedInRange')}
                value={data.periodStats.completedInRange}
                icon={CheckCircle2}
                tone="success"
              />
              <StatCard
                label={t('attendance.presentDays')}
                value={data.periodStats.attendanceDays}
                hint={`${data.periodStats.lateDays} ${t('dashboard.late').toLowerCase()}`}
                icon={Clock}
                tone="primary"
              />
              <StatCard
                label={t('dashboard.attendanceRate')}
                value={
                  data.periodStats.attendanceRate === null ? '—' : `${data.periodStats.attendanceRate}%`
                }
                icon={BadgeCheck}
                tone="neutral"
              />
              <StatCard
                label={t('dashboard.avgScore')}
                value={data.periodStats.avgScore === null ? '—' : `${data.periodStats.avgScore}%`}
                icon={TrendingUp}
                tone="info"
              />
            </div>

            <Card className="mt-4">
              <CardHeader>
                <div>
                  <CardTitle>{t('dashboard.performanceRanking')}</CardTitle>
                  <CardDescription>{t('performance.rankingHint')}</CardDescription>
                </div>
                <Link href="/performance" className="text-xs font-semibold text-primary hover:underline">
                  {t('nav.performance')}
                </Link>
              </CardHeader>
              <CardContent className="pt-2">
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
                          className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2 p-3"
                        >
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">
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
