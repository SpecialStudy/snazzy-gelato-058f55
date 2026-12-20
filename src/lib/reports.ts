import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { TranslationKey, Translator } from '@/i18n';
import {
  OPEN_TASK_STATUSES,
  dateInTimeZone,
  dayRangeToUtc,
  isEarlyLeave,
  isLateCheckIn,
  isTaskOverdue,
  normalizeTimeZone,
} from '@/lib/domain';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent,
  formatTime,
} from '@/lib/format';
import type {
  Attendance,
  BonusPenaltyRecord,
  BonusPenaltyRule,
  Locale,
  Task,
  TaskPriority,
  TaskStatus,
} from '@/lib/types';
import type { ReportType } from '@/lib/validation';

// ---------------------------------------------------------------------------
// Report model (shared by preview UI, Excel export and PDF export)
// ---------------------------------------------------------------------------
export interface ReportModel {
  type: ReportType;
  title: string;
  subtitle: string;
  columns: string[];
  rows: string[][];
  totalRecords: number;
  summaryTitle: string;
  summaryHeaders: { metric: string; value: string };
  summary: Array<{ metric: string; value: string }>;
  emptyText: string;
  generatedAt: string;
  range: { from: string; to: string; storeId: string | null; storeName: string | null };
}

export interface BuildReportInput {
  supabase: SupabaseClient;
  type: ReportType;
  from: string;
  to: string;
  storeId: string | null;
  locale: Locale;
  t: Translator;
}

const TITLE_KEYS: Record<ReportType, TranslationKey> = {
  employee_performance: 'reports.employeePerformance',
  task_completion: 'reports.taskCompletion',
  attendance: 'reports.attendance',
  store_performance: 'reports.storePerformance',
  bonus_penalty: 'reports.bonusPenalty',
};

type ColumnKey =
  | 'employee'
  | 'store'
  | 'period'
  | 'completed'
  | 'overdue'
  | 'submitted'
  | 'attendanceDays'
  | 'lateDays'
  | 'score'
  | 'task'
  | 'priority'
  | 'status'
  | 'startDate'
  | 'deadline'
  | 'completedAt'
  | 'created'
  | 'date'
  | 'checkIn'
  | 'checkOut'
  | 'worked'
  | 'late'
  | 'earlyLeave'
  | 'notes'
  | 'employees'
  | 'tasksCompleted'
  | 'tasksOverdue'
  | 'avgScore'
  | 'rule'
  | 'amount'
  | 'reason'
  | 'type'
  | 'manual'
  | 'yes'
  | 'no';

const COLUMN_KEYS: Record<ColumnKey, TranslationKey> = {
  employee: 'reports.columns.employee',
  store: 'reports.columns.store',
  period: 'reports.columns.period',
  completed: 'reports.columns.completed',
  overdue: 'reports.columns.overdue',
  submitted: 'reports.columns.submitted',
  attendanceDays: 'reports.columns.attendanceDays',
  lateDays: 'reports.columns.lateDays',
  score: 'reports.columns.score',
  task: 'reports.columns.task',
  priority: 'reports.columns.priority',
  status: 'reports.columns.status',
  startDate: 'reports.columns.startDate',
  deadline: 'reports.columns.deadline',
  completedAt: 'reports.columns.completedAt',
  created: 'reports.columns.created',
  date: 'reports.columns.date',
  checkIn: 'reports.columns.checkIn',
  checkOut: 'reports.columns.checkOut',
  worked: 'reports.columns.worked',
  late: 'reports.columns.late',
  earlyLeave: 'reports.columns.earlyLeave',
  notes: 'reports.columns.notes',
  employees: 'reports.columns.employees',
  tasksCompleted: 'reports.columns.tasksCompleted',
  tasksOverdue: 'reports.columns.tasksOverdue',
  avgScore: 'reports.columns.avgScore',
  rule: 'reports.columns.rule',
  amount: 'reports.columns.amount',
  reason: 'reports.columns.reason',
  type: 'reports.columns.type',
  manual: 'reports.columns.manual',
  yes: 'reports.columns.yes',
  no: 'reports.columns.no',
};

function colHeader(t: Translator, key: ColumnKey): string {
  return t(COLUMN_KEYS[key]);
}

function fmtDay(value: string, locale: Locale): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatDate(`${value}T12:00:00Z`, locale, 'UTC');
  }
  return formatDate(value, locale);
}

/** Normalized IANA timezone for a store, never a hardcoded business zone. */
function storeTimeZone(store?: { timezone?: string | null } | null): string {
  return normalizeTimeZone(store?.timezone);
}

/** Calendar date of a timestamp in the row's own store timezone. */
function dateInStoreRange(
  store: { timezone?: string | null } | undefined,
  timestamp: string | null | undefined,
  from: string,
  to: string,
): boolean {
  if (!store || !timestamp) return false;
  const day = dateInTimeZone(storeTimeZone(store), new Date(timestamp));
  return day >= from && day <= to;
}

/**
 * Earliest UTC start / latest UTC end-exclusive covering [from, to] interpreted
 * as local calendar dates in every store timezone that may be queried.
 */
function reportUtcBounds(
  stores: StoreLite[],
  from: string,
  to: string,
): { start: string; endExclusive: string } {
  if (stores.length === 0) {
    const range = dayRangeToUtc(from, to, 'UTC');
    return { start: range.start, endExclusive: range.endExclusive };
  }
  let start = Number.POSITIVE_INFINITY;
  let endExclusive = Number.NEGATIVE_INFINITY;
  for (const store of stores) {
    const range = dayRangeToUtc(from, to, storeTimeZone(store));
    start = Math.min(start, Date.parse(range.start));
    endExclusive = Math.max(endExclusive, Date.parse(range.endExclusive));
  }
  return {
    start: new Date(start).toISOString(),
    endExclusive: new Date(endExclusive).toISOString(),
  };
}

function scopedStores(ctx: ReportContext): StoreLite[] {
  return ctx.storeId ? ctx.stores.filter((store) => store.id === ctx.storeId) : ctx.stores;
}

function logError(label: string, error: { message: string } | null) {
  if (error) console.error(`[androdex:reports] ${label}:`, error.message);
}

// ---------------------------------------------------------------------------
// Shared data loading
// ---------------------------------------------------------------------------
interface ReportContext {
  from: string;
  to: string;
  storeId: string | null;
  locale: Locale;
  t: Translator;
  stores: StoreLite[];
  storeById: Map<string, StoreLite>;
  profiles: ProfileLite[];
  profileById: Map<string, ProfileLite>;
  graceMinutes: number;
  rangeLabel: string;
  subtitle: string;
  emptyText: string;
  generatedAt: string;
}

interface StoreLite {
  id: string;
  name: string;
  timezone: string;
  work_start_time: string;
  work_end_time: string;
}

interface ProfileLite {
  id: string;
  full_name: string;
  role: string;
}

async function loadContext(input: BuildReportInput): Promise<ReportContext> {
  const { supabase, storeId, locale, t } = input;

  let storesQuery = supabase
    .from('stores')
    .select('id, name, timezone, work_start_time, work_end_time')
    .order('name');
  if (storeId) storesQuery = storesQuery.eq('id', storeId);

  const [storesRes, profilesRes, settingsRes] = await Promise.all([
    storesQuery,
    supabase.from('profiles').select('id, full_name, role'),
    supabase.from('system_settings').select('late_grace_minutes').eq('id', true).maybeSingle(),
  ]);
  logError('stores', storesRes.error);
  logError('profiles', profilesRes.error);
  logError('settings', settingsRes.error);

  const stores = ((storesRes.data ?? []) as StoreLite[]).map((store) => ({
    id: store.id,
    name: store.name,
    timezone: storeTimeZone(store),
    work_start_time: store.work_start_time || '09:00:00',
    work_end_time: store.work_end_time || '18:00:00',
  }));
  const profiles = (profilesRes.data ?? []) as ProfileLite[];
  const storeById = new Map(stores.map((store) => [store.id, store]));
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));

  const graceRaw = (settingsRes.data as { late_grace_minutes?: number } | null)?.late_grace_minutes;
  const graceMinutes = Number.isFinite(Number(graceRaw)) ? Number(graceRaw) : 10;

  const { from, to } = input;
  const now = new Date();
  const rangeLabel = `${fmtDay(from, locale)} – ${fmtDay(to, locale)}`;
  const storeName = storeId ? (storeById.get(storeId)?.name ?? null) : null;
  const reportTz = storeId ? storeTimeZone(storeById.get(storeId)) : 'UTC';
  const subtitle = [
    `${t('reports.period')}: ${rangeLabel}`,
    storeName ? `${t('common.store')}: ${storeName}` : t('reports.allStores'),
    `${t('reports.generatedAt')}: ${formatDateTime(now, locale, reportTz)}`,
  ].join(' · ');

  return {
    from,
    to,
    storeId,
    locale,
    t,
    stores,
    storeById,
    profiles,
    profileById,
    graceMinutes,
    rangeLabel,
    subtitle,
    emptyText: t('reports.noData'),
    generatedAt: now.toISOString(),
  };
}

function summarize(
  ctx: ReportContext,
  type: ReportType,
  columns: string[],
  rows: string[][],
  summary: Array<{ metric: string; value: string }>,
): ReportModel {
  return {
    type,
    title: ctx.t(TITLE_KEYS[type]),
    subtitle: ctx.subtitle,
    columns,
    rows,
    totalRecords: rows.length,
    summaryTitle: ctx.t('reports.summary'),
    summaryHeaders: { metric: ctx.t('reports.metric'), value: ctx.t('reports.value') },
    summary,
    emptyText: ctx.emptyText,
    generatedAt: ctx.generatedAt,
    range: {
      from: ctx.from,
      to: ctx.to,
      storeId: ctx.storeId,
      storeName: ctx.storeId ? (ctx.storeById.get(ctx.storeId)?.name ?? null) : null,
    },
  };
}

// ---------------------------------------------------------------------------
// Performance computation (mirrors recalc_employee_performance)
// ---------------------------------------------------------------------------
interface PerformanceRow {
  employeeId: string;
  employeeName: string;
  storeId: string;
  storeName: string;
  completed: number;
  overdue: number;
  submitted: number;
  attendanceDays: number;
  lateDays: number;
  score: number;
}

function bump<T>(map: Map<string, T>, key: string, create: () => T): T {
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const created = create();
  map.set(key, created);
  return created;
}

async function loadPerformanceRows(ctx: ReportContext, supabase: SupabaseClient): Promise<PerformanceRow[]> {
  const { from, to, storeId, graceMinutes } = ctx;
  const stores = scopedStores(ctx);
  const bounds = reportUtcBounds(stores, from, to);

  let completedQuery = supabase
    .from('tasks')
    .select('assigned_to, store_id, completed_at')
    .eq('status', 'approved')
    .gte('completed_at', bounds.start)
    .lt('completed_at', bounds.endExclusive);
  let deadlineQuery = supabase
    .from('tasks')
    .select('assigned_to, store_id, status, deadline')
    .gte('deadline', bounds.start)
    .lt('deadline', bounds.endExclusive);
  const submittedQuery = supabase
    .from('task_submissions')
    .select('employee_id, task_id, submitted_at')
    .gte('submitted_at', bounds.start)
    .lt('submitted_at', bounds.endExclusive);
  let attendanceQuery = supabase
    .from('attendance')
    .select('employee_id, store_id, work_date, check_in_time')
    .gte('work_date', from)
    .lte('work_date', to);
  let membershipsQuery = supabase
    .from('store_memberships')
    .select('user_id, store_id')
    .eq('membership_role', 'employee');
  let taskStoreQuery = supabase.from('tasks').select('id, store_id');

  if (storeId) {
    completedQuery = completedQuery.eq('store_id', storeId);
    deadlineQuery = deadlineQuery.eq('store_id', storeId);
    attendanceQuery = attendanceQuery.eq('store_id', storeId);
    membershipsQuery = membershipsQuery.eq('store_id', storeId);
    taskStoreQuery = taskStoreQuery.eq('store_id', storeId);
  }

  const [completedRes, deadlineRes, submittedRes, attendanceRes, membershipsRes, taskStoreRes] =
    await Promise.all([
      completedQuery,
      deadlineQuery,
      submittedQuery,
      attendanceQuery,
      membershipsQuery,
      taskStoreQuery,
    ]);
  logError('performance.completed', completedRes.error);
  logError('performance.deadlines', deadlineRes.error);
  logError('performance.submissions', submittedRes.error);
  logError('performance.attendance', attendanceRes.error);
  logError('performance.memberships', membershipsRes.error);
  logError('performance.taskStores', taskStoreRes.error);

  const taskStoreId = new Map<string, string>();
  for (const row of (taskStoreRes.data ?? []) as Array<{ id: string; store_id: string }>) {
    taskStoreId.set(row.id, row.store_id);
  }
  const scopedStoreIds = new Set(stores.map((store) => store.id));

  const completedByKey = new Map<string, number>();
  for (const row of (completedRes.data ?? []) as Array<
    Pick<Task, 'assigned_to' | 'store_id' | 'completed_at'>
  >) {
    const store = ctx.storeById.get(row.store_id);
    if (!dateInStoreRange(store, row.completed_at, from, to)) continue;
    const key = `${row.assigned_to}:${row.store_id}`;
    completedByKey.set(key, (completedByKey.get(key) ?? 0) + 1);
  }

  const overdueByKey = new Map<string, number>();
  const nowMs = Date.now();
  for (const row of (deadlineRes.data ?? []) as Array<
    Pick<Task, 'assigned_to' | 'store_id' | 'status' | 'deadline'>
  >) {
    const store = ctx.storeById.get(row.store_id);
    if (!dateInStoreRange(store, row.deadline, from, to)) continue;
    const overdue =
      row.status === 'overdue' ||
      (OPEN_TASK_STATUSES.includes(row.status) && new Date(row.deadline).getTime() < nowMs);
    if (!overdue) continue;
    const key = `${row.assigned_to}:${row.store_id}`;
    overdueByKey.set(key, (overdueByKey.get(key) ?? 0) + 1);
  }

  const submittedByKey = new Map<string, number>();
  for (const row of (submittedRes.data ?? []) as Array<{
    employee_id: string;
    task_id: string;
    submitted_at: string;
  }>) {
    const storeIdForTask = taskStoreId.get(row.task_id);
    if (!storeIdForTask || !scopedStoreIds.has(storeIdForTask)) continue;
    const store = ctx.storeById.get(storeIdForTask);
    if (!dateInStoreRange(store, row.submitted_at, from, to)) continue;
    const key = `${row.employee_id}:${storeIdForTask}`;
    submittedByKey.set(key, (submittedByKey.get(key) ?? 0) + 1);
  }

  const attendanceByKey = new Map<string, { days: number; late: number }>();
  for (const row of (attendanceRes.data ?? []) as Array<
    Pick<Attendance, 'employee_id' | 'store_id' | 'check_in_time'>
  >) {
    const store = ctx.storeById.get(row.store_id);
    if (!store) continue;
    const key = `${row.employee_id}:${row.store_id}`;
    const entry = bump(attendanceByKey, key, () => ({ days: 0, late: 0 }));
    entry.days += 1;
    if (isLateCheckIn(row.check_in_time, store.work_start_time, graceMinutes, store.timezone)) {
      entry.late += 1;
    }
  }

  const seen = new Set<string>();
  const rows: PerformanceRow[] = [];
  for (const membership of (membershipsRes.data ?? []) as Array<{ user_id: string; store_id: string }>) {
    const pairKey = `${membership.user_id}:${membership.store_id}`;
    if (seen.has(pairKey)) continue;
    seen.add(pairKey);

    const store = ctx.storeById.get(membership.store_id);
    const profile = ctx.profileById.get(membership.user_id);
    if (!store || !profile || profile.role !== 'employee') continue;

    const completed = completedByKey.get(pairKey) ?? 0;
    const overdue = overdueByKey.get(pairKey) ?? 0;
    const submitted = submittedByKey.get(pairKey) ?? 0;
    const attendance = attendanceByKey.get(pairKey) ?? { days: 0, late: 0 };
    if (completed + overdue + submitted + attendance.days === 0) continue;

    rows.push({
      employeeId: membership.user_id,
      employeeName: profile.full_name,
      storeId: membership.store_id,
      storeName: store.name,
      completed,
      overdue,
      submitted,
      attendanceDays: attendance.days,
      lateDays: attendance.late,
      score: computeScore(completed, overdue, attendance.days, attendance.late),
    });
  }

  rows.sort(
    (a, b) =>
      b.score - a.score ||
      b.completed - a.completed ||
      a.employeeName.localeCompare(b.employeeName),
  );
  return rows;
}

/** Same formula as public.recalc_employee_performance(). */
function computeScore(
  completed: number,
  overdue: number,
  attendanceDays: number,
  lateDays: number,
): number {
  const totalTasks = completed + overdue;
  let score: number;
  if (totalTasks === 0) {
    score = attendanceDays === 0 ? 0 : (1 - lateDays / attendanceDays) * 30 + 70;
  } else {
    const taskPart = (completed / totalTasks) * 70;
    const punctuality = attendanceDays === 0 ? 30 : (1 - lateDays / attendanceDays) * 30;
    score = taskPart + punctuality;
  }
  return Math.round(Math.max(0, Math.min(100, score)) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Report builders
// ---------------------------------------------------------------------------
async function buildEmployeePerformance(
  ctx: ReportContext,
  supabase: SupabaseClient,
): Promise<ReportModel> {
  const { t, locale } = ctx;
  const rows = await loadPerformanceRows(ctx, supabase);
  const columns = [
    colHeader(t, 'employee'),
    colHeader(t, 'store'),
    colHeader(t, 'period'),
    colHeader(t, 'completed'),
    colHeader(t, 'overdue'),
    colHeader(t, 'submitted'),
    colHeader(t, 'attendanceDays'),
    colHeader(t, 'lateDays'),
    colHeader(t, 'score'),
  ];
  const body = rows.map((row) => [
    row.employeeName,
    row.storeName,
    ctx.rangeLabel,
    formatNumber(row.completed, locale),
    formatNumber(row.overdue, locale),
    formatNumber(row.submitted, locale),
    formatNumber(row.attendanceDays, locale),
    formatNumber(row.lateDays, locale),
    formatPercent(row.score, locale, 1),
  ]);
  const avgScore =
    rows.length > 0 ? rows.reduce((sum, row) => sum + row.score, 0) / rows.length : null;
  const summary = [
    { metric: t('reports.summaryLabels.employees'), value: formatNumber(rows.length, locale) },
    {
      metric: t('reports.summaryLabels.avgScore'),
      value: avgScore === null ? '—' : formatPercent(avgScore, locale, 1),
    },
    {
      metric: t('reports.summaryLabels.completedTasks'),
      value: formatNumber(rows.reduce((sum, row) => sum + row.completed, 0), locale),
    },
    {
      metric: t('reports.summaryLabels.overdueTasks'),
      value: formatNumber(rows.reduce((sum, row) => sum + row.overdue, 0), locale),
    },
  ];
  return summarize(ctx, 'employee_performance', columns, body, summary);
}

async function buildStorePerformance(
  ctx: ReportContext,
  supabase: SupabaseClient,
): Promise<ReportModel> {
  const { t, locale } = ctx;
  const performanceRows = await loadPerformanceRows(ctx, supabase);

  // Scope stores to the selected filter when present.
  const scopedStores = ctx.storeId
    ? ctx.stores.filter((store) => store.id === ctx.storeId)
    : ctx.stores;

  const grouped = new Map<string, PerformanceRow[]>();
  for (const row of performanceRows) {
    const list = grouped.get(row.storeId) ?? [];
    list.push(row);
    grouped.set(row.storeId, list);
  }

  const columns = [
    colHeader(t, 'store'),
    colHeader(t, 'employees'),
    colHeader(t, 'tasksCompleted'),
    colHeader(t, 'tasksOverdue'),
    colHeader(t, 'attendanceDays'),
    colHeader(t, 'lateDays'),
    colHeader(t, 'avgScore'),
  ];

  const storeRows = scopedStores.map((store) => {
    const list = grouped.get(store.id) ?? [];
    const avg =
      list.length > 0 ? list.reduce((sum, row) => sum + row.score, 0) / list.length : null;
    return {
      storeName: store.name,
      employees: list.length,
      completed: list.reduce((sum, row) => sum + row.completed, 0),
      overdue: list.reduce((sum, row) => sum + row.overdue, 0),
      attendanceDays: list.reduce((sum, row) => sum + row.attendanceDays, 0),
      lateDays: list.reduce((sum, row) => sum + row.lateDays, 0),
      avg,
    };
  });

  const body = storeRows.map((row) => [
    row.storeName,
    formatNumber(row.employees, locale),
    formatNumber(row.completed, locale),
    formatNumber(row.overdue, locale),
    formatNumber(row.attendanceDays, locale),
    formatNumber(row.lateDays, locale),
    row.avg === null ? '—' : formatPercent(row.avg, locale, 1),
  ]);

  const withScores = storeRows.filter((row) => row.avg !== null);
  const overallAvg =
    withScores.length > 0
      ? withScores.reduce((sum, row) => sum + (row.avg ?? 0), 0) / withScores.length
      : null;

  const summary = [
    { metric: t('reports.summaryLabels.stores'), value: formatNumber(storeRows.length, locale) },
    {
      metric: t('reports.summaryLabels.avgScore'),
      value: overallAvg === null ? '—' : formatPercent(overallAvg, locale, 1),
    },
    {
      metric: t('reports.summaryLabels.completedTasks'),
      value: formatNumber(storeRows.reduce((sum, row) => sum + row.completed, 0), locale),
    },
    {
      metric: t('reports.summaryLabels.overdueTasks'),
      value: formatNumber(storeRows.reduce((sum, row) => sum + row.overdue, 0), locale),
    },
  ];
  return summarize(ctx, 'store_performance', columns, body, summary);
}

async function buildAttendance(ctx: ReportContext, supabase: SupabaseClient): Promise<ReportModel> {
  const { t, locale, from, to, storeId } = ctx;
  let query = supabase
    .from('attendance')
    .select('*')
    .gte('work_date', from)
    .lte('work_date', to)
    .order('work_date', { ascending: false })
    .order('check_in_time', { ascending: false });
  if (storeId) query = query.eq('store_id', storeId);
  const { data, error } = await query;
  logError('attendance', error);
  const records = (data ?? []) as Attendance[];

  const columns = [
    colHeader(t, 'date'),
    colHeader(t, 'employee'),
    colHeader(t, 'store'),
    colHeader(t, 'checkIn'),
    colHeader(t, 'checkOut'),
    colHeader(t, 'worked'),
    colHeader(t, 'late'),
    colHeader(t, 'earlyLeave'),
    colHeader(t, 'notes'),
  ];

  let lateCount = 0;
  let earlyCount = 0;
  let totalWorked = 0;
  let workedRecords = 0;

  const body = records.map((record) => {
    const store = ctx.storeById.get(record.store_id);
    const tz = storeTimeZone(store);
    const late = store
      ? isLateCheckIn(record.check_in_time, store.work_start_time, ctx.graceMinutes, tz)
      : false;
    const early =
      record.check_out_time && store
        ? isEarlyLeave(record.check_out_time, store.work_end_time, tz)
        : false;
    let workedMinutes: number | null = null;
    if (record.check_out_time) {
      workedMinutes = Math.max(
        0,
        Math.round(
          (new Date(record.check_out_time).getTime() - new Date(record.check_in_time).getTime()) /
            60000,
        ),
      );
      totalWorked += workedMinutes;
      workedRecords += 1;
    }
    if (late) lateCount += 1;
    if (early) earlyCount += 1;

    return [
      fmtDay(record.work_date, locale),
      ctx.profileById.get(record.employee_id)?.full_name ?? '—',
      store?.name ?? '—',
      formatTime(record.check_in_time, locale, tz),
      record.check_out_time ? formatTime(record.check_out_time, locale, tz) : '—',
      workedMinutes === null ? '—' : formatDuration(workedMinutes),
      late ? t('reports.columns.yes') : t('reports.columns.no'),
      record.check_out_time
        ? early
          ? t('reports.columns.yes')
          : t('reports.columns.no')
        : '—',
      record.notes ?? '',
    ];
  });

  const avgWorked = workedRecords > 0 ? totalWorked / workedRecords : null;
  const summary = [
    { metric: t('reports.summaryLabels.records'), value: formatNumber(records.length, locale) },
    { metric: t('reports.summaryLabels.lateCount'), value: formatNumber(lateCount, locale) },
    {
      metric: t('reports.summaryLabels.earlyLeaveCount'),
      value: formatNumber(earlyCount, locale),
    },
    {
      metric: t('reports.summaryLabels.avgWorked'),
      value: avgWorked === null ? '—' : formatDuration(Math.round(avgWorked)),
    },
  ];
  return summarize(ctx, 'attendance', columns, body, summary);
}

async function buildTaskCompletion(
  ctx: ReportContext,
  supabase: SupabaseClient,
): Promise<ReportModel> {
  const { t, locale, from, to, storeId } = ctx;
  const bounds = reportUtcBounds(scopedStores(ctx), from, to);
  const fromIso = bounds.start;
  const toIsoExclusive = bounds.endExclusive;

  let createdQuery = supabase
    .from('tasks')
    .select('*')
    .gte('created_at', fromIso)
    .lt('created_at', toIsoExclusive);
  let deadlineQuery = supabase
    .from('tasks')
    .select('*')
    .gte('deadline', fromIso)
    .lt('deadline', toIsoExclusive);
  let completedQuery = supabase
    .from('tasks')
    .select('*')
    .eq('status', 'approved')
    .gte('completed_at', fromIso)
    .lt('completed_at', toIsoExclusive);
  if (storeId) {
    createdQuery = createdQuery.eq('store_id', storeId);
    deadlineQuery = deadlineQuery.eq('store_id', storeId);
    completedQuery = completedQuery.eq('store_id', storeId);
  }
  const [createdRes, deadlineRes, completedRes] = await Promise.all([
    createdQuery,
    deadlineQuery,
    completedQuery,
  ]);
  logError('tasks.created', createdRes.error);
  logError('tasks.deadlines', deadlineRes.error);
  logError('tasks.completed', completedRes.error);

  const byId = new Map<string, Task>();
  for (const list of [createdRes.data, deadlineRes.data, completedRes.data]) {
    for (const task of (list ?? []) as Task[]) {
      // The broad query window covers multiple timezones; keep only rows whose
      // own store-local calendar date falls inside the requested range.
      const store = ctx.storeById.get(task.store_id);
      if (!store) continue;
      const inRange =
        dateInStoreRange(store, task.created_at, from, to) ||
        dateInStoreRange(store, task.deadline, from, to) ||
        (task.status === 'approved' && dateInStoreRange(store, task.completed_at, from, to));
      if (inRange) byId.set(task.id, task);
    }
  }
  const tasks = [...byId.values()].sort(
    (a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime(),
  );

  const columns = [
    colHeader(t, 'task'),
    colHeader(t, 'employee'),
    colHeader(t, 'store'),
    colHeader(t, 'priority'),
    colHeader(t, 'status'),
    colHeader(t, 'deadline'),
    colHeader(t, 'completedAt'),
    colHeader(t, 'created'),
  ];

  let approvedCount = 0;
  let overdueCount = 0;
  const body = tasks.map((task) => {
    const store = ctx.storeById.get(task.store_id);
    const tz = storeTimeZone(store);
    const derivedStatus: TaskStatus = isTaskOverdue(task) ? 'overdue' : task.status;
    if (task.status === 'approved') approvedCount += 1;
    if (derivedStatus === 'overdue') overdueCount += 1;
    const priority = t(`priorities.${task.priority as TaskPriority}`);
    return [
      task.title,
      ctx.profileById.get(task.assigned_to)?.full_name ?? '—',
      store?.name ?? '—',
      priority,
      t(`statuses.${derivedStatus}`),
      formatDateTime(task.deadline, locale, tz),
      task.completed_at ? formatDateTime(task.completed_at, locale, tz) : '—',
      formatDateTime(task.created_at, locale, tz),
    ];
  });

  const summary = [
    { metric: t('reports.summaryLabels.records'), value: formatNumber(tasks.length, locale) },
    {
      metric: t('reports.summaryLabels.completedTasks'),
      value: formatNumber(approvedCount, locale),
    },
    {
      metric: t('reports.summaryLabels.overdueTasks'),
      value: formatNumber(overdueCount, locale),
    },
  ];
  return summarize(ctx, 'task_completion', columns, body, summary);
}

async function buildBonusPenalty(
  ctx: ReportContext,
  supabase: SupabaseClient,
): Promise<ReportModel> {
  const { t, locale, from, to, storeId } = ctx;
  const bounds = reportUtcBounds(scopedStores(ctx), from, to);

  let recordsQuery = supabase
    .from('bonus_penalty_records')
    .select('*')
    .gte('created_at', bounds.start)
    .lt('created_at', bounds.endExclusive)
    .order('created_at', { ascending: false });
  if (storeId) recordsQuery = recordsQuery.eq('store_id', storeId);
  const [recordsRes, rulesRes] = await Promise.all([
    recordsQuery,
    supabase.from('bonus_penalty_rules').select('id, name, rule_type'),
  ]);
  logError('bonus.records', recordsRes.error);
  logError('bonus.rules', rulesRes.error);

  // Re-filter in each record's own store timezone after the broad UTC window.
  const records = ((recordsRes.data ?? []) as BonusPenaltyRecord[]).filter((record) =>
    dateInStoreRange(ctx.storeById.get(record.store_id), record.created_at, from, to),
  );
  const ruleById = new Map(
    ((rulesRes.data ?? []) as Array<Pick<BonusPenaltyRule, 'id' | 'name' | 'rule_type'>>).map(
      (rule) => [rule.id, rule],
    ),
  );

  const columns = [
    colHeader(t, 'date'),
    colHeader(t, 'employee'),
    colHeader(t, 'store'),
    colHeader(t, 'type'),
    colHeader(t, 'rule'),
    colHeader(t, 'amount'),
    colHeader(t, 'status'),
    colHeader(t, 'reason'),
  ];

  let bonusTotal = 0;
  let penaltyTotal = 0;
  let pending = 0;
  const body = records.map((record) => {
    const rule = record.rule_id ? ruleById.get(record.rule_id) : undefined;
    const amount = Number(record.amount);
    if (record.status === 'proposed') pending += 1;
    if (record.status === 'approved') {
      if (rule?.rule_type === 'bonus') bonusTotal += amount;
      if (rule?.rule_type === 'penalty') penaltyTotal += amount;
    }
    return [
      formatDateTime(record.created_at, locale, storeTimeZone(ctx.storeById.get(record.store_id))),
      ctx.profileById.get(record.employee_id)?.full_name ?? '—',
      ctx.storeById.get(record.store_id)?.name ?? '—',
      rule ? t(`bonuses.${rule.rule_type}`) : t('reports.columns.manual'),
      rule?.name ?? '—',
      formatCurrency(amount, locale),
      t(`bonuses.${record.status}`),
      record.reason,
    ];
  });

  const summary = [
    {
      metric: t('reports.summaryLabels.approvedBonuses'),
      value: formatCurrency(bonusTotal, locale),
    },
    {
      metric: t('reports.summaryLabels.approvedPenalties'),
      value: formatCurrency(penaltyTotal, locale),
    },
    {
      metric: t('reports.summaryLabels.pendingProposals'),
      value: formatNumber(pending, locale),
    },
    { metric: t('reports.summaryLabels.records'), value: formatNumber(records.length, locale) },
  ];
  return summarize(ctx, 'bonus_penalty', columns, body, summary);
}

export async function buildReport(input: BuildReportInput): Promise<ReportModel> {
  const ctx = await loadContext(input);
  switch (input.type) {
    case 'employee_performance':
      return buildEmployeePerformance(ctx, input.supabase);
    case 'store_performance':
      return buildStorePerformance(ctx, input.supabase);
    case 'attendance':
      return buildAttendance(ctx, input.supabase);
    case 'task_completion':
      return buildTaskCompletion(ctx, input.supabase);
    case 'bonus_penalty':
      return buildBonusPenalty(ctx, input.supabase);
    default:
      return buildEmployeePerformance(ctx, input.supabase);
  }
}
