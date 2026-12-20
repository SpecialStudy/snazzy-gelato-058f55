import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { isValidDateString, normalizeTimeZone, periodRange } from '@/lib/domain';
import { REPORT_TYPES, type ReportType } from '@/lib/validation';
import { buildReport } from '@/lib/reports';
import { ReportsView, type ReportStoreOption } from '@/components/reports/reports-view';

export const metadata: Metadata = { title: 'Reports' };

const PREVIEW_LIMIT = 50;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; from?: string; to?: string; store?: string }>;
}) {
  await requireAdmin();
  const { locale, t } = await getServerI18n();
  const params = await searchParams;
  const supabase = await createClient();

  const type: ReportType = REPORT_TYPES.includes(params.type as ReportType)
    ? (params.type as ReportType)
    : 'employee_performance';

  // RLS scopes this list to the stores the signed-in admin may access.
  const { data: storeRows, error: storesError } = await supabase
    .from('stores')
    .select('id, name, timezone')
    .order('name');
  if (storesError) console.error('[androdex:reports] stores:', storesError.message);

  const allStores = (storeRows ?? []) as Array<{ id: string; name: string; timezone: string }>;
  const selectedStore = params.store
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

  const stores: ReportStoreOption[] = allStores.map((store) => ({
    id: store.id,
    name: store.name,
  }));
  const storeId = selectedStore ? selectedStore.id : null;

  const report = await buildReport({
    supabase,
    type,
    from,
    to,
    storeId,
    locale,
    t,
  });

  return (
    <ReportsView
      type={type}
      from={from}
      to={to}
      storeId={storeId}
      stores={stores}
      title={report.title}
      columns={report.columns}
      rows={report.rows.slice(0, PREVIEW_LIMIT)}
      totalRecords={report.totalRecords}
      summary={report.summary}
    />
  );
}
