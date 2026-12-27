'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Award, RefreshCw, TrendingUp, Users } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/ui/stat-card';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  Select,
  Input,
} from '@/components/ui/primitives';
import { StoreComparisonChart } from '@/components/charts/dashboard-charts';
import { recalculatePerformanceAction } from '@/actions/performance';
import { formatDate, formatNumber, formatPercent } from '@/lib/format';
import type { Locale } from '@/lib/types';

export interface PerformanceRankRow {
  id: string;
  employeeId: string;
  employeeName: string;
  storeId: string;
  storeName: string;
  score: number;
  completedTasks: number;
  overdueTasks: number;
  submittedTasks: number;
  attendanceDays: number;
  lateDays: number;
}

export interface PerformanceTrendPoint {
  period: string;
  score: number;
}

export interface PerformanceStoreOption {
  id: string;
  name: string;
}

const TOOLTIP_STYLE = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 10,
  fontSize: 12,
  color: 'var(--foreground)',
} as const;

function scoreTone(score: number): 'success' | 'warning' | 'danger' {
  if (score >= 80) return 'success';
  if (score >= 50) return 'warning';
  return 'danger';
}

function shortPeriod(date: string): string {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}`;
}

export function PerformanceView({
  rows,
  trend,
  stores,
  from,
  to,
  storeId,
  canManage,
  locale,
}: {
  rows: PerformanceRankRow[];
  trend: PerformanceTrendPoint[];
  stores: PerformanceStoreOption[];
  from: string;
  to: string;
  storeId: string | null;
  canManage: boolean;
  locale: Locale;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [recalcError, setRecalcError] = useState<string | null>(null);

  const stats = useMemo(() => {
    if (rows.length === 0) {
      return { average: null as number | null, overdue: 0, completed: 0, top: null as PerformanceRankRow | null };
    }
    const average = rows.reduce((sum, row) => sum + row.score, 0) / rows.length;
    const overdue = rows.reduce((sum, row) => sum + row.overdueTasks, 0);
    const completed = rows.reduce((sum, row) => sum + row.completedTasks, 0);
    const top = [...rows].sort((a, b) => b.score - a.score)[0] ?? null;
    return { average, overdue, completed, top };
  }, [rows]);

  const storeComparison = useMemo(() => {
    const byStore = new Map<string, { name: string; total: number; count: number; completed: number; overdue: number }>();
    for (const row of rows) {
      const entry = byStore.get(row.storeId) ?? {
        name: row.storeName,
        total: 0,
        count: 0,
        completed: 0,
        overdue: 0,
      };
      entry.total += row.score;
      entry.count += 1;
      entry.completed += row.completedTasks;
      entry.overdue += row.overdueTasks;
      byStore.set(row.storeId, entry);
    }
    return [...byStore.values()]
      .map((entry) => ({
        name: entry.name,
        score: Math.round((entry.total / entry.count) * 10) / 10,
        completed: entry.completed,
        overdue: entry.overdue,
      }))
      .sort((a, b) => b.score - a.score);
  }, [rows]);

  const recalculate = () => {
    setRecalcError(null);
    startTransition(async () => {
      const result = await recalculatePerformanceAction({
        from,
        to,
        storeId: storeId ?? undefined,
      });
      if (!result.ok) {
        const message = resolveActionError(t, result);
        setRecalcError(message);
        toast.push(message, 'error');
        return;
      }
      toast.push(
        t('performance.recalculated', { count: result.data.employees }),
        'success',
      );
      router.refresh();
    });
  };

  const recalcButton = canManage ? (
    <Button size="sm" variant="outline" onClick={recalculate} loading={pending} disabled={pending}>
      {!pending && <RefreshCw className="size-3.5" aria-hidden />}
      {pending ? t('performance.recalculating') : t('performance.recalculate')}
    </Button>
  ) : null;

  return (
    <div>
      <PageHeader
        title={t('performance.title')}
        description={t('performance.subtitle')}
        actions={recalcButton}
      />

      <form
        method="get"
        action="/performance"
        className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-3.5"
      >
        <div>
          <label htmlFor="perf-from" className="mb-1 block text-[11px] font-semibold text-muted uppercase">
            {t('performance.range')} — {t('common.from')}
          </label>
          <Input
            id="perf-from"
            name="from"
            type="date"
            defaultValue={from}
            className="h-11 w-auto"
          />
        </div>
        <div>
          <label htmlFor="perf-to" className="mb-1 block text-[11px] font-semibold text-muted uppercase">
            {t('common.to')}
          </label>
          <Input id="perf-to" name="to" type="date" defaultValue={to} className="h-11 w-auto" />
        </div>
        {canManage && stores.length > 0 && (
          <div className="min-w-0 w-full sm:w-auto">
            <label htmlFor="perf-store" className="mb-1 block text-[11px] font-semibold text-muted uppercase">
              {t('common.store')}
            </label>
            <Select
              id="perf-store"
              name="store"
              defaultValue={storeId ?? ''}
              className="h-11 w-full min-w-0 sm:w-auto sm:min-w-40"
            >
              <option value="">{t('dashboard.allStores')}</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <Button type="submit" size="sm" variant="secondary">
          {t('common.apply')}
        </Button>
        <span className="ml-auto self-center text-xs text-muted">
          {formatDate(`${from}T12:00:00Z`, locale)} – {formatDate(`${to}T12:00:00Z`, locale)}
        </span>
      </form>

      {recalcError && rows.length === 0 && (
        <p className="mb-4 text-sm font-medium text-danger" role="alert">
          {recalcError}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t('common.employees')}
          value={rows.length}
          hint={t('performance.rankingHint')}
          icon={Users}
          tone="primary"
        />
        <StatCard
          label={t('performance.averageScore')}
          value={stats.average === null ? '—' : formatPercent(stats.average, locale, 1)}
          icon={TrendingUp}
          tone="info"
        />
        <StatCard
          label={t('performance.topPerformer')}
          value={stats.top ? stats.top.employeeName : '—'}
          hint={
            stats.top
              ? `${formatPercent(stats.top.score, locale, 1)} · ${stats.top.storeName}`
              : undefined
          }
          icon={Award}
          tone="success"
        />
        <StatCard
          label={t('performance.overdueTasks')}
          value={formatNumber(stats.overdue, locale)}
          hint={`${formatNumber(stats.completed, locale)} ${t('performance.completedTasks').toLowerCase()}`}
          icon={AlertTriangle}
          tone={stats.overdue > 0 ? 'danger' : 'neutral'}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{t('performance.ranking')}</CardTitle>
              <CardDescription>{t('performance.rankingHint')}</CardDescription>
            </div>
            <Badge tone="primary">{t('performance.performanceScore')}</Badge>
          </CardHeader>
          <CardContent className="pt-2">
            {rows.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="size-5" aria-hidden />}
                title={t('performance.noRecords')}
                description={canManage ? t('performance.emptyHint') : t('performance.noEmployees')}
                action={recalcButton}
                className="border-0 bg-transparent py-10"
              />
            ) : (
              <>
                {/* Mobile: stacked ranking cards (no horizontal table scroll) */}
                <ul className="divide-y divide-border md:hidden">
                  {rows.map((row, index) => (
                    <li key={row.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold break-words">
                            <span className="mr-1 text-muted">{index + 1}.</span>
                            {row.employeeName}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">{row.storeName}</p>
                        </div>
                        <Badge tone={scoreTone(row.score)}>
                          {formatPercent(row.score, locale, 1)}
                        </Badge>
                      </div>
                      <dl className="mt-2.5 grid grid-cols-4 gap-1.5 rounded-2xl border border-border bg-surface-2 px-2 py-2 text-center">
                        <div>
                          <dt className="text-[10px] leading-tight text-muted">
                            {t('performance.completed')}
                          </dt>
                          <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                            {row.completedTasks}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] leading-tight text-muted">
                            {t('performance.overdue')}
                          </dt>
                          <dd
                            className={
                              row.overdueTasks > 0
                                ? 'mt-0.5 text-sm font-semibold text-danger tabular-nums'
                                : 'mt-0.5 text-sm font-semibold tabular-nums'
                            }
                          >
                            {row.overdueTasks}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] leading-tight text-muted">
                            {t('performance.attendanceDays')}
                          </dt>
                          <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                            {row.attendanceDays}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] leading-tight text-muted">
                            {t('performance.lateDays')}
                          </dt>
                          <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                            {row.lateDays}
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted">
                        <th className="py-2 pr-2 font-medium">#</th>
                        <th className="py-2 pr-3 font-medium">{t('common.employee')}</th>
                        <th className="py-2 pr-3 font-medium">{t('common.store')}</th>
                        <th className="py-2 pr-3 text-right font-medium">{t('performance.completed')}</th>
                        <th className="py-2 pr-3 text-right font-medium">{t('performance.overdue')}</th>
                        <th className="py-2 pr-3 text-right font-medium">{t('performance.attendanceDays')}</th>
                        <th className="py-2 pr-3 text-right font-medium">{t('performance.lateDays')}</th>
                        <th className="py-2 text-right font-medium">{t('performance.score')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, index) => (
                        <tr key={row.id} className="border-b border-border/60 last:border-0">
                          <td className="py-2.5 pr-2 text-xs font-semibold text-muted">{index + 1}</td>
                          <td className="py-2.5 pr-3 font-medium">
                            <span className="block max-w-40 truncate sm:max-w-52">{row.employeeName}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-xs text-muted">
                            <span className="block max-w-32 truncate">{row.storeName}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{row.completedTasks}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{row.overdueTasks}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{row.attendanceDays}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{row.lateDays}</td>
                          <td className="py-2.5 text-right">
                            <Badge tone={scoreTone(row.score)}>
                              {formatPercent(row.score, locale, 1)}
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

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('performance.trend')}</CardTitle>
                <CardDescription>{t('performance.averageScore')}</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {trend.length < 2 ? (
                <div className="flex h-56 items-center justify-center text-sm text-muted">
                  {t('performance.noTrend')}
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="perfTrendFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="period"
                        tickFormatter={shortPeriod}
                        tick={{ fill: 'var(--muted)', fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fill: 'var(--muted)', fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        width={36}
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        labelFormatter={(value) => shortPeriod(String(value))}
                      />
                      <Area
                        type="monotone"
                        dataKey="score"
                        name={t('performance.score')}
                        stroke="var(--chart-1)"
                        strokeWidth={2}
                        fill="url(#perfTrendFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('performance.storeComparison')}</CardTitle>
                <CardDescription>{t('performance.storeComparisonHint')}</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <StoreComparisonChart
                data={storeComparison}
                labels={{
                  score: t('performance.score'),
                  completed: t('performance.completed'),
                  overdue: t('performance.overdue'),
                }}
              />
            </CardContent>
          </Card>
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-muted">{t('performance.formulaNote')}</p>
    </div>
  );
}
