import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  ListChecks,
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
} from '@/components/charts/dashboard-charts';
import { StatCard } from '@/components/ui/stat-card';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  Button,
} from '@/components/ui/primitives';
import { Badge, PRIORITY_TONE } from '@/components/ui/badge';
import { formatDate, formatDateTime, formatPercent, formatRelative } from '@/lib/format';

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

  return (
    <div>
      <PageHeader
        title={t('nav.dashboard')}
        description={subtitle}
        actions={
          isAdmin ? (
            <>
              <Link href="/tasks/new">
                <Button size="sm">
                  <Plus className="size-4" aria-hidden />
                  {t('dashboard.createTask')}
                </Button>
              </Link>
              <Link href="/employees">
                <Button size="sm" variant="outline">
                  <UserPlus className="size-4" aria-hidden />
                  {t('dashboard.addEmployee')}
                </Button>
              </Link>
              <Link href="/reports">
                <Button size="sm" variant="ghost">
                  {t('dashboard.viewReports')}
                </Button>
              </Link>
            </>
          ) : (
            <Link href="/attendance">
              <Button size="sm">
                <Clock className="size-4" aria-hidden />
                {t('dashboard.checkInNow')}
              </Button>
            </Link>
          )
        }
      />

      {/* Period filter */}
      <form
        method="get"
        action="/dashboard"
        className="mb-6 flex flex-wrap items-end gap-2 rounded-2xl border border-border bg-surface p-3"
      >
        <div>
          <label htmlFor="period" className="mb-1 block text-[11px] font-semibold text-muted uppercase">
            {t('reports.period')}
          </label>
          <select
            id="period"
            name="period"
            defaultValue={data.period.type}
            className="h-9 rounded-lg border border-border-strong bg-surface px-2.5 text-sm"
          >
            {PERIOD_TYPES.map((period) => (
              <option key={period} value={period}>
                {t(PERIOD_KEYS[period])}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="from" className="mb-1 block text-[11px] font-semibold text-muted uppercase">
            {t('common.from')}
          </label>
          <input
            id="from"
            name="from"
            type="date"
            defaultValue={data.period.from}
            className="h-9 rounded-lg border border-border-strong bg-surface px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="to" className="mb-1 block text-[11px] font-semibold text-muted uppercase">
            {t('common.to')}
          </label>
          <input
            id="to"
            name="to"
            type="date"
            defaultValue={data.period.to}
            className="h-9 rounded-lg border border-border-strong bg-surface px-2.5 text-sm"
          />
        </div>
        <Button type="submit" size="sm" variant="secondary" className="h-9">
          {t('common.apply')}
        </Button>
        <span className="ml-auto self-center text-xs text-muted">
          {t('dashboard.rangeLabel', {
            from: formatDate(data.period.from, locale),
            to: formatDate(data.period.to, locale),
          })}
        </span>
      </form>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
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
              <ul className="divide-y divide-border">
                {data.upcoming.map((task) => (
                  <li key={task.id}>
                    <Link
                      href={`/tasks/${task.id}`}
                      className="flex items-center gap-3 py-3 transition hover:opacity-80"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{task.title}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {task.assigneeName} · {task.storeName}
                        </p>
                      </div>
                      <Badge tone={PRIORITY_TONE[task.priority]}>
                        {t(`priorities.${task.priority}`)}
                      </Badge>
                      <span className="hidden w-32 text-right text-xs text-muted sm:block">
                        {formatRelative(task.deadline, locale)}
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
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
                      className="block rounded-xl border border-border bg-surface-2 p-3 transition hover:border-primary/40"
                    >
                      <p className="truncate text-sm font-medium">{item.taskTitle}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">{item.employeeName}</p>
                      <p className="mt-1 text-[11px] text-muted">{formatRelative(item.submittedAt, locale)}</p>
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
              <div className="overflow-x-auto">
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
                        <td className="py-2.5 text-right">
                          <Badge tone={row.score >= 80 ? 'success' : row.score >= 50 ? 'warning' : 'danger'}>
                            {row.score}%
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
