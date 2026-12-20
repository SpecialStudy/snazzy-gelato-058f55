import type { Metadata } from 'next';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { isValidDateString, normalizeTimeZone, periodRange } from '@/lib/domain';
import {
  PerformanceView,
  type PerformanceRankRow,
  type PerformanceStoreOption,
  type PerformanceTrendPoint,
} from '@/components/performance/performance-view';
import type { PerformanceRecord, Profile, Store } from '@/lib/types';

export const metadata: Metadata = { title: 'Performance' };

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; store?: string }>;
}) {
  const ctx = await requireAuth();
  const { locale } = await getServerI18n();
  const params = await searchParams;
  const supabase = await createClient();

  const canManage = ctx.role !== 'employee';

  const { data: storeRows, error: storesError } = await supabase
    .from('stores')
    .select('id, name, is_active, timezone')
    .order('name');
  if (storesError) console.error('[androdex:performance] stores:', storesError.message);

  const allStores = (storeRows ?? []) as Array<Pick<Store, 'id' | 'name' | 'is_active' | 'timezone'>>;
  const selectedStore =
    canManage && params.store
      ? allStores.find((store) => store.id === params.store) ?? null
      : null;
  const defaultTz = normalizeTimeZone(selectedStore?.timezone ?? allStores[0]?.timezone);
  const defaults = periodRange('monthly', new Date(), defaultTz);
  let from = params.from && isValidDateString(params.from) ? params.from : defaults.from;
  let to = params.to && isValidDateString(params.to) ? params.to : defaults.to;
  if (from > to) {
    from = defaults.from;
    to = defaults.to;
  }

  const storeNameById = new Map(allStores.map((store) => [store.id, store.name]));
  const stores: PerformanceStoreOption[] = allStores.map((store) => ({
    id: store.id,
    name: store.name,
  }));
  const storeId = selectedStore ? selectedStore.id : null;

  let recordsQuery = supabase
    .from('performance_records')
    .select('*')
    .eq('period_start', from)
    .eq('period_end', to)
    .order('performance_score', { ascending: false });
  if (storeId) recordsQuery = recordsQuery.eq('store_id', storeId);

  let trendQuery = supabase
    .from('performance_records')
    .select('period_start, period_end, performance_score')
    .order('period_end', { ascending: false })
    .limit(500);
  if (storeId) trendQuery = trendQuery.eq('store_id', storeId);

  const [recordsRes, trendRes] = await Promise.all([recordsQuery, trendQuery]);

  for (const [label, res] of [
    ['records', recordsRes],
    ['trend', trendRes],
  ] as const) {
    if (res.error) console.error(`[androdex:performance] ${label}:`, res.error.message);
  }

  const records = (recordsRes.data ?? []) as PerformanceRecord[];

  const employeeIds = [...new Set(records.map((record) => record.employee_id))];
  const profilesRes =
    employeeIds.length > 0
      ? await supabase.from('profiles').select('id, full_name').in('id', employeeIds)
      : { data: [] as Array<Pick<Profile, 'id' | 'full_name'>>, error: null };
  if (profilesRes.error) {
    console.error('[androdex:performance] profiles:', profilesRes.error.message);
  }
  const nameById = new Map(
    ((profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name'>>).map((profile) => [
      profile.id,
      profile.full_name,
    ]),
  );

  const rows: PerformanceRankRow[] = records.map((record) => ({
    id: record.id,
    employeeId: record.employee_id,
    employeeName: nameById.get(record.employee_id) ?? '—',
    storeId: record.store_id,
    storeName: storeNameById.get(record.store_id) ?? '—',
    score: Number(record.performance_score),
    completedTasks: record.completed_tasks,
    overdueTasks: record.overdue_tasks,
    submittedTasks: record.submitted_tasks,
    attendanceDays: record.attendance_days,
    lateDays: record.late_days,
  }));

  // Average score across the most recent distinct periods (up to 12) for the trend chart.
  const trendBuckets = new Map<string, { total: number; count: number }>();
  for (const row of (trendRes.data ?? []) as Array<
    Pick<PerformanceRecord, 'period_end' | 'performance_score'>
  >) {
    const entry = trendBuckets.get(row.period_end) ?? { total: 0, count: 0 };
    entry.total += Number(row.performance_score);
    entry.count += 1;
    trendBuckets.set(row.period_end, entry);
  }
  const trend: PerformanceTrendPoint[] = [...trendBuckets.entries()]
    .map(([period, entry]) => ({
      period,
      score: Math.round((entry.total / entry.count) * 10) / 10,
    }))
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-12);

  return (
    <PerformanceView
      rows={rows}
      trend={trend}
      stores={stores}
      from={from}
      to={to}
      storeId={storeId}
      canManage={canManage}
      locale={locale}
    />
  );
}
