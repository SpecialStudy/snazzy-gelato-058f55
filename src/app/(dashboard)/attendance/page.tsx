import type { Metadata } from 'next';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { dateInTimeZone, normalizeTimeZone } from '@/lib/domain';
import { ATTENDANCE_PHOTOS_BUCKET } from '@/lib/storage/paths';
import { createSignedUrlMap } from '@/lib/storage/signed';
import {
  AttendanceView,
  type AttendanceHistoryRow,
  type AttendanceStoreOption,
  type TodayAttendance,
} from '@/components/attendance/attendance-view';
import type { Attendance, AttendanceDaily, Store } from '@/lib/types';

export const metadata: Metadata = { title: 'Attendance' };

type StoreAttendanceFields = Pick<
  Store,
  | 'id'
  | 'name'
  | 'is_active'
  | 'latitude'
  | 'longitude'
  | 'geofence_radius_m'
  | 'timezone'
>;

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const ctx = await requireAuth();
  const { locale } = await getServerI18n();
  const params = await searchParams;
  const requestedFilter =
    params.filter === 'working' || params.filter === 'exceptions' ? params.filter : undefined;
  const initialFilter = ctx.role !== 'employee' ? requestedFilter : undefined;
  const supabase = await createClient();

  const [storesRes, latestRes, historyRes] = await Promise.all([
    supabase
      .from('stores')
      .select('id, name, is_active, latitude, longitude, geofence_radius_m, timezone')
      .order('name'),
    supabase
      .from('attendance')
      .select('*')
      .eq('employee_id', ctx.userId)
      .order('work_date', { ascending: false })
      .order('check_in_time', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('v_attendance_daily')
      .select('*')
      .order('work_date', { ascending: false })
      .order('check_in_time', { ascending: false })
      .limit(200),
  ]);

  for (const [label, res] of [
    ['stores', storesRes],
    ['latest', latestRes],
    ['history', historyRes],
  ] as const) {
    if (res.error) console.error(`[androdex:attendance] ${label}:`, res.error.message);
  }

  const allStores = (storesRes.data ?? []) as StoreAttendanceFields[];
  const storeById = new Map(allStores.map((store) => [store.id, store]));

  const latest = (latestRes.data ?? null) as Attendance | null;
  const latestStore = latest ? storeById.get(latest.store_id) : null;
  const latestToday = latest
    ? dateInTimeZone(normalizeTimeZone(latestStore?.timezone), new Date())
    : null;
  const todayRow = latest && latest.work_date === latestToday ? latest : null;

  // Fetch store names for attendance rows whose store may not be in the list
  // (e.g. deactivated store). RLS-scoped; safe fallback to the map above.
  const historyRows = (historyRes.data ?? []) as AttendanceDaily[];

  const photoPaths = new Set<string>();
  if (todayRow?.check_in_photo_path) photoPaths.add(todayRow.check_in_photo_path);
  if (todayRow?.check_out_photo_path) photoPaths.add(todayRow.check_out_photo_path);
  for (const row of historyRows) {
    if (row.check_in_photo_path) photoPaths.add(row.check_in_photo_path);
    if (row.check_out_photo_path) photoPaths.add(row.check_out_photo_path);
  }
  const signed = await createSignedUrlMap(ATTENDANCE_PHOTOS_BUCKET, [...photoPaths]);

  const stores: AttendanceStoreOption[] = allStores
    .filter((store) => store.is_active)
    .map((store) => ({
      id: store.id,
      name: store.name,
      latitude: store.latitude === null ? null : Number(store.latitude),
      longitude: store.longitude === null ? null : Number(store.longitude),
      geofenceRadius: Number(store.geofence_radius_m),
      timezone: store.timezone,
    }));

  const todayRecord: TodayAttendance | null = todayRow
    ? {
        id: todayRow.id,
        storeId: todayRow.store_id,
        storeName:
          storeById.get(todayRow.store_id)?.name ??
          historyRows.find((row) => row.store_id === todayRow.store_id)?.store_name ??
          '—',
        timezone: normalizeTimeZone(storeById.get(todayRow.store_id)?.timezone),
        checkInTime: todayRow.check_in_time,
        checkOutTime: todayRow.check_out_time,
        checkInPhotoUrl: todayRow.check_in_photo_path
          ? (signed[todayRow.check_in_photo_path] ?? null)
          : null,
        checkOutPhotoUrl: todayRow.check_out_photo_path
          ? (signed[todayRow.check_out_photo_path] ?? null)
          : null,
      }
    : null;

  const history: AttendanceHistoryRow[] = historyRows.map((row) => ({
    id: row.id,
    workDate: row.work_date,
    storeId: row.store_id,
    storeName: row.store_name ?? storeById.get(row.store_id)?.name ?? '—',
    employeeName: row.employee_name ?? '—',
    timezone: normalizeTimeZone(row.timezone),
    checkInTime: row.check_in_time,
    checkOutTime: row.check_out_time,
    workedMinutes:
      row.worked_minutes === null || row.worked_minutes === undefined
        ? null
        : Number(row.worked_minutes),
    isLate: Boolean(row.is_late),
    isEarlyLeave: Boolean(row.is_early_leave),
    notes: row.notes,
    checkInPhotoUrl: row.check_in_photo_path ? (signed[row.check_in_photo_path] ?? null) : null,
    checkOutPhotoUrl: row.check_out_photo_path ? (signed[row.check_out_photo_path] ?? null) : null,
  }));

  return (
    <AttendanceView
      key={initialFilter ?? 'all'}
      stores={stores}
      todayRecord={todayRecord}
      history={history}
      isAdmin={ctx.role !== 'employee'}
      locale={locale}
      initialFilter={initialFilter}
    />
  );
}
