import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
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
  UserPlus,
  Users,
} from 'lucide-react';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { getDashboardData } from '@/lib/data/dashboard';
import { PERIOD_TYPES, isValidDateString } from '@/lib/domain';
import type { PeriodType } from '@/lib/types';
import {
  AttendanceTrendChart,
  StoreComparisonChart,
  TaskStatusDonut,
  TaskTrendChart,
} from '@/components/charts/lazy-charts';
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
import { Badge, PRIORITY_TONE } from '@/components/ui/badge';
import {
  formatDate,
  formatDateTime,
  formatPercent,
  formatRelative,
  formatTime,
} from '@/lib/format';

export const metadata: Metadata = { title: 'Dashboard' };

const PERIOD_KEYS: Record<PeriodType, 'periods.daily' | 'periods.weekly' | 'periods.monthly' | 'periods.quarterly' | 'periods.annual' | 'periods.custom'> = {
  daily: 'periods.daily',
  weekly: 'periods.weekly',
  monthly: 'periods.monthly',
  quarterly: 'periods.quarterly',
  annual: 'periods.annual',
  custom: 'periods.custom',
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const ctx = await requireAuth();
  const { t, locale } = await getServerI18n();
  const params = await searchParams;

  const requested = PERIOD_TYPES.includes(params.period as PeriodType)
    ? (params.period as PeriodType)
    : 'monthly';
  const from = params.from && isValidDateString(params.from) ? params.from : undefined;
  const to = params.to && isValidDateString(params.to) ? params.to : undefined;

  const data = await getDashboardData(ctx, requested, from, to);
  const isAdmin = ctx.role !== 'employee';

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
  const priorityIconTone: Record<string, string> = {
    low: 'bg-surface-3 text-muted',
    medium: 'bg-info/12 text-info',
    high: 'bg-warning/14 text-warning',
    critical: 'bg-danger/14 text-danger',
  };

  return (
    <div>
      {/* Greeting header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4 sm:mb-6">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 text-xs font-semibold text-primary">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            {formatDate(new Date(), locale)}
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

      {/* Period filter */}
      <form
        method="get"
        action="/dashboard"
        className="mb-4 flex flex-wrap items-end gap-2.5 rounded-2xl border border-border/90 bg-surface p-3 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)] sm:mb-5 sm:p-4"
      >
        <div>
          <label htmlFor="period" className="mb-1 block text-[10px] font-semibold tracking-wider text-muted uppercase">
            {t('reports.period')}
          </label>
          <select
            id="period"
            name="period"
            defaultValue={data.period.type}
            className="h-10 rounded-xl border border-border bg-surface px-3 text-sm font-medium focus:border-primary focus:ring-4 focus:ring-primary/15 focus:outline-none"
          >
            {PERIOD_TYPES.map((period) => (
              <option key={period} value={period}>
                {t(PERIOD_KEYS[period])}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="from" className="mb-1 block text-[10px] font-semibold tracking-wider text-muted uppercase">
            {t('common.from')}
          </label>
          <input
            id="from"
            name="from"
            type="date"
            defaultValue={data.period.from}
            className="h-10 rounded-xl border border-border bg-surface px-3 text-sm focus:border-primary focus:ring-4 focus:ring-primary/15 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="to" className="mb-1 block text-[10px] font-semibold tracking-wider text-muted uppercase">
            {t('common.to')}
          </label>
          <input
            id="to"
            name="to"
            type="date"
            defaultValue={data.period.to}
            className="h-10 rounded-xl border border-border bg-surface px-3 text-sm focus:border-primary focus:ring-4 focus:ring-primary/15 focus:outline-none"
          />
        </div>
        <Button type="submit" size="sm" variant="secondary" className="h-10 rounded-xl">
          {t('common.apply')}
        </Button>
        <span className="self-center text-xs text-muted sm:ml-auto">
          {t('dashboard.rangeLabel', {
            from: formatDate(data.period.from, locale),
            to: formatDate(data.period.to, locale),
          })}
        </span>
      </form>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
        {isAdmin ? (
          <>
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
              label={t('dashboard.activeTasks')}
              value={data.counts.openTasks}
              hint={`${data.periodStats.completedInRange} ${t('dashboard.completedInRange').toLowerCase()}`}
              icon={ListChecks}
              tone="primary"
            />
            <StatCard
              label={t('dashboard.pendingApprovals')}
              value={data.counts.pendingApprovals}
              hint={t('dashboard.recentSubmissions')}
              icon={BadgeCheck}
              tone="warning"
            />
            <StatCard
              label={t('dashboard.overdueTasks')}
              value={data.counts.overdueTasks}
              hint={`${data.periodStats.overdueInRange} ${t('performance.overdue').toLowerCase()}`}
              icon={CalendarClock}
              tone="danger"
            />
            <StatCard
              label={t('dashboard.attendanceToday')}
              value={data.counts.checkedInToday}
              hint={`${data.counts.lateToday} ${t('dashboard.late').toLowerCase()}`}
              icon={Clock}
              tone="success"
            />
          </>
        ) : (
          <>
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
              label={t('dashboard.score')}
              value={myScore === null ? '—' : `${myScore}%`}
              hint={t('performance.performanceScore')}
              icon={TrendingUp}
              tone="info"
            />
            <StatCard
              label={t('dashboard.myPlans')}
              value={data.counts.activePlans}
              icon={ClipboardList}
              tone="warning"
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
              value={data.periodStats.attendanceRate === null ? '—' : `${data.periodStats.attendanceRate}%`}
              icon={BadgeCheck}
              tone="neutral"
            />
          </>
        )}
      </div>

      {/* Charts */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{t('dashboard.taskStatusOverview')}</CardTitle>
              <CardDescription>{t('dashboard.last14Days')}</CardDescription>
            </div>
            <Badge tone="neutral">{data.counts.openTasks} {t('dashboard.activeTasks').toLowerCase()}</Badge>
          </CardHeader>
          <CardContent>
            <TaskStatusDonut
              counts={data.statusCounts}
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

      {/* Lists */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>{t('dashboard.upcomingDeadlines')}</CardTitle>
              <CardDescription>{t('dashboard.myActiveTasks')}</CardDescription>
            </div>
            <Link href="/tasks" className="text-xs font-semibold text-primary hover:underline">
              {t('nav.tasks')}
            </Link>
          </CardHeader>
          <CardContent className="pt-2">
            {data.upcoming.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">{t('dashboard.noUpcoming')}</p>
            ) : (
              <ul className="-my-1">
                {data.upcoming.map((task) => (
                  <li key={task.id}>
                    <Link
                      href={`/tasks/${task.id}`}
                      className="native-tap group flex items-center gap-3 rounded-2xl px-1.5 py-3 transition-colors hover:bg-surface-2"
                    >
                      <span
                        className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${priorityIconTone[task.priority] ?? 'bg-surface-3 text-muted'}`}
                      >
                        <ListChecks className="size-[18px]" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{task.title}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {task.assigneeName} · {task.storeName}
                        </p>
                      </div>
                      <Badge tone={PRIORITY_TONE[task.priority]} className="hidden sm:inline-flex">
                        {t(`priorities.${task.priority}`)}
                      </Badge>
                      <span className="hidden w-32 text-right text-xs text-muted lg:block">
                        {formatRelative(task.deadline, locale)}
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

        <Card>
          <CardHeader>
            <div>
              <CardTitle>{t('dashboard.recentSubmissions')}</CardTitle>
              <CardDescription>{t('tasks.pendingReview')}</CardDescription>
            </div>
            {isAdmin && (
              <Link href="/approvals" className="text-xs font-semibold text-primary hover:underline">
                {t('nav.approvals')}
              </Link>
            )}
          </CardHeader>
          <CardContent className="pt-2">
            {data.pending.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">{t('dashboard.noSubmissions')}</p>
            ) : (
              <ul className="space-y-3">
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
                        <span className="block truncate text-sm font-semibold">{item.taskTitle}</span>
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
      </div>

      {isAdmin && (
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
                      <Badge tone={row.score >= 80 ? 'success' : row.score >= 50 ? 'warning' : 'danger'}>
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
                        <th className="py-2 pr-3 text-right font-medium">{t('performance.completed')}</th>
                        <th className="py-2 pr-3 text-right font-medium">{t('performance.overdue')}</th>
                        <th className="py-2 text-right font-medium">{t('performance.score')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.ranking.map((row, index) => (
                        <tr key={row.id} className="border-b border-border/60 last:border-0">
                          <td className="py-2.5 pr-3 text-xs font-semibold text-muted">{index + 1}</td>
                          <td className="py-2.5 pr-3 font-medium">
                            {row.id === ctx.userId ? `${row.name} (${t('common.profile').toLowerCase()})` : row.name}
                          </td>
                          <td className="py-2.5 pr-3 text-muted">{row.storeName}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{row.completed}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{row.overdue}</td>
                          <td className="py-2 text-right">
                            <Badge tone={row.score >= 80 ? 'success' : row.score >= 50 ? 'warning' : 'danger'}>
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
      )}

      {!isAdmin && (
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
                <p className="mt-1 text-2xl font-semibold">{myScore === null ? '—' : `${myScore}%`}</p>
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
      )}
    </div>
  );
}
