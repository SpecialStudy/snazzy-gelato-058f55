import 'server-only';

import { createClient } from '@/lib/supabase/server';
import type {
  Attendance,
  AuthContext,
  PeriodType,
  Profile,
  Store,
  Task,
  TaskStatus,
  TaskSubmission,
} from '@/lib/types';
import {
  TASK_STATUSES,
  addDaysToDate,
  dateInTimeZone,
  isLateCheckIn,
  isTaskOpen,
  isTaskOverdue,
  isValidDateString,
  normalizeTimeZone,
  periodRange,
} from '@/lib/domain';

export interface DashboardData {
  period: { type: PeriodType; from: string; to: string };
  today: string;
  counts: {
    stores: number;
    activeStores: number;
    employees: number;
    activeEmployees: number;
    openTasks: number;
    completedTasks: number;
    pendingApprovals: number;
    overdueTasks: number;
    checkedInToday: number;
    lateToday: number;
    activePlans: number;
  };
  periodStats: {
    completedInRange: number;
    overdueInRange: number;
    attendanceDays: number;
    lateDays: number;
    attendanceRate: number | null;
    avgScore: number | null;
  };
  todayShift: {
    checkInTime: string;
    checkOutTime: string | null;
    storeName: string;
    timezone: string;
  } | null;
  statusCounts: Record<TaskStatus, number>;
  taskTrend: Array<{ date: string; completed: number; assigned: number }>;
  attendanceTrend: Array<{ date: string; present: number; late: number }>;
  storeComparison: Array<{ storeId: string; name: string; score: number; completed: number; overdue: number }>;
  ranking: Array<{ id: string; name: string; storeName: string; score: number; completed: number; overdue: number }>;
  upcoming: Array<{ id: string; title: string; deadline: string; priority: Task['priority']; assigneeName: string; storeName: string }>;
  pending: Array<{ submissionId: string; taskId: string; taskTitle: string; employeeName: string; submittedAt: string }>;
}

function reliability(completed: number, overdue: number): number {
  const total = completed + overdue;
  if (total === 0) return 0;
  return Math.round((completed / total) * 100);
}

function logIfError(label: string, error: { message: string } | null) {
  if (error) console.error(`[androdex:data] ${label}:`, error.message);
}

export async function getDashboardData(
  ctx: AuthContext,
  periodType: PeriodType,
  fromInput?: string,
  toInput?: string,
): Promise<DashboardData> {
  const supabase = await createClient();
  const now = new Date();

  let type: PeriodType = periodType;
  let customRange: { from: string; to: string } | null = null;
  if (
    type === 'custom' &&
    fromInput &&
    toInput &&
    isValidDateString(fromInput) &&
    isValidDateString(toInput) &&
    fromInput <= toInput
  ) {
    customRange = { from: fromInput, to: toInput };
  } else if (type === 'custom') {
    type = 'monthly';
  }
  const calendarType: PeriodType = type === 'custom' ? 'monthly' : type;

  const [storesRes, profilesRes, plansRes, settingsRes] = await Promise.all([
    supabase.from('stores').select('*'),
    supabase.from('profiles').select('id, full_name, role, is_active'),
    supabase.from('plans').select('id, store_id, start_date, end_date'),
    supabase.from('system_settings').select('late_grace_minutes').eq('id', true).maybeSingle(),
  ]);

  for (const [label, res] of [
    ['stores', storesRes],
    ['profiles', profilesRes],
    ['plans', plansRes],
  ] as const) {
    logIfError(label, res.error);
  }

  const stores = (storesRes.data ?? []) as Store[];
  const profiles = (profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name' | 'role' | 'is_active'>>;
  const plans = (plansRes.data ?? []) as Array<{
    id: string;
    store_id: string;
    start_date: string;
    end_date: string;
  }>;
  const storeById = new Map(stores.map((s) => [s.id, s]));
  const profileById = new Map(profiles.map((p) => [p.id, p]));

  // Every time-based KPI uses the configured IANA timezone of the row's own
  // store (never a global/platform timezone). The dashboard's date axis and
  // custom-range display anchor to the caller's first accessible store.
  const timezoneOf = (storeId: string): string =>
    normalizeTimeZone(storeById.get(storeId)?.timezone);
  const todayForStore = (storeId: string): string => dateInTimeZone(timezoneOf(storeId), now);
  const rangeCache = new Map<string, { from: string; to: string }>();
  const rangeForStore = (storeId: string): { from: string; to: string } => {
    const cached = rangeCache.get(storeId);
    if (cached) return cached;
    const range = customRange ?? periodRange(calendarType, now, timezoneOf(storeId));
    rangeCache.set(storeId, range);
    return range;
  };

  const primaryStoreId =
    ctx.accessibleStoreIds.find((id) => storeById.has(id)) ?? stores[0]?.id ?? null;
  const primaryTz = primaryStoreId ? timezoneOf(primaryStoreId) : 'UTC';
  const primaryRange = customRange ?? periodRange(calendarType, now, primaryTz);
  const today = dateInTimeZone(primaryTz, now);
  const trendStart = addDaysToDate(today, -13);

  let attendanceStart = trendStart;
  for (const store of stores) {
    const candidate = [trendStart, rangeForStore(store.id).from, today].sort()[0] ?? today;
    if (candidate < attendanceStart) attendanceStart = candidate;
  }

  const [tasksRes, attendanceRes, submissionsRes] = await Promise.all([
    supabase.from('tasks').select('*'),
    supabase.from('attendance').select('*').gte('work_date', attendanceStart),
    supabase.from('task_submissions').select('*').eq('status', 'pending'),
  ]);
  for (const [label, res] of [
    ['tasks', tasksRes],
    ['attendance', attendanceRes],
    ['submissions', submissionsRes],
  ] as const) {
    logIfError(label, res.error);
  }

  const tasks = (tasksRes.data ?? []) as Task[];
  const attendance = (attendanceRes.data ?? []) as Attendance[];
  const submissions = (submissionsRes.data ?? []) as TaskSubmission[];
  const dateForTimestamp = (storeId: string, value: string): string =>
    dateInTimeZone(timezoneOf(storeId), new Date(value));

  // ---- Derived task status (display-overdue when open & past deadline) ----
  const nowMs = now.getTime();
  const statusCounts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
  const derivedStatus = new Map<string, TaskStatus>();
  for (const task of tasks) {
    const status: TaskStatus = isTaskOverdue(task, now) ? 'overdue' : task.status;
    derivedStatus.set(task.id, status);
    statusCounts[status] += 1;
  }

  const openTasks = tasks.filter((task) => isTaskOpen(derivedStatus.get(task.id)!)).length;
  const completedTasks = statusCounts.approved;
  const overdueTasks = statusCounts.overdue;

  const completedInRange = tasks.filter((task) => {
    if (task.status !== 'approved' || !task.completed_at) return false;
    const range = rangeForStore(task.store_id);
    const d = dateForTimestamp(task.store_id, task.completed_at);
    return d >= range.from && d <= range.to;
  }).length;

  const overdueInRange = tasks.filter((task) => {
    const range = rangeForStore(task.store_id);
    const d = dateForTimestamp(task.store_id, task.deadline);
    const status = derivedStatus.get(task.id)!;
    return status === 'overdue' && d >= range.from && d <= range.to;
  }).length;

  // ---- Attendance ----
  const storeWorkStart = (storeId: string) => storeById.get(storeId)?.work_start_time ?? '09:00:00';
  // Punctuality grace comes from the global system setting (same rule the DB uses).
  const graceMinutes = (settingsRes.data as { late_grace_minutes?: number } | null)?.late_grace_minutes ?? 10;
  const attendanceLate = (row: Attendance) =>
    isLateCheckIn(
      row.check_in_time,
      storeWorkStart(row.store_id),
      graceMinutes,
      timezoneOf(row.store_id),
    );
  const isTodayForStore = (row: Attendance) => row.work_date === todayForStore(row.store_id);
  const isInStoreRange = (row: Attendance) => {
    const range = rangeForStore(row.store_id);
    return row.work_date >= range.from && row.work_date <= range.to;
  };

  const myTodayRow =
    attendance.find((row) => row.employee_id === ctx.userId && isTodayForStore(row)) ?? null;
  const myStore = myTodayRow ? storeById.get(myTodayRow.store_id) : undefined;
  const todayShift = myTodayRow
    ? {
        checkInTime: myTodayRow.check_in_time,
        checkOutTime: myTodayRow.check_out_time,
        storeName: myStore?.name ?? '—',
        timezone: timezoneOf(myTodayRow.store_id),
      }
    : null;

  const todayRows = attendance.filter(isTodayForStore);
  const checkedInToday = todayRows.length;
  const lateToday = todayRows.filter(attendanceLate).length;

  const rangeRows = attendance.filter(isInStoreRange);
  const lateDays = rangeRows.filter(attendanceLate).length;
  const attendanceRate =
    rangeRows.length > 0 ? Math.round(((rangeRows.length - lateDays) / rangeRows.length) * 100) : null;

  // ---- 14-day trends ----
  const taskTrend: DashboardData['taskTrend'] = [];
  const attendanceTrend: DashboardData['attendanceTrend'] = [];
  const attendanceByDate = new Map<string, Attendance[]>();
  for (const row of attendance) {
    const list = attendanceByDate.get(row.work_date) ?? [];
    list.push(row);
    attendanceByDate.set(row.work_date, list);
  }
  for (let i = 13; i >= 0; i -= 1) {
    const date = addDaysToDate(today, -i);
    const assigned = tasks.filter(
      (task) => dateForTimestamp(task.store_id, task.created_at) === date,
    ).length;
    const completed = tasks.filter(
      (task) =>
        task.status === 'approved' &&
        task.completed_at &&
        dateForTimestamp(task.store_id, task.completed_at) === date,
    ).length;
    taskTrend.push({ date, completed, assigned });

    const dayRows = attendanceByDate.get(date) ?? [];
    attendanceTrend.push({ date, present: dayRows.length, late: dayRows.filter(attendanceLate).length });
  }

  // ---- Reliability per employee ----
  const perEmployee = new Map<string, { completed: number; overdue: number; completedRange: number; overdueRange: number }>();
  for (const task of tasks) {
    const entry = perEmployee.get(task.assigned_to) ?? {
      completed: 0,
      overdue: 0,
      completedRange: 0,
      overdueRange: 0,
    };
    const range = rangeForStore(task.store_id);
    if (task.status === 'approved') {
      entry.completed += 1;
      if (task.completed_at) {
        const d = dateForTimestamp(task.store_id, task.completed_at);
        if (d >= range.from && d <= range.to) entry.completedRange += 1;
      }
    } else if (derivedStatus.get(task.id) === 'overdue') {
      entry.overdue += 1;
      const d = dateForTimestamp(task.store_id, task.deadline);
      if (d >= range.from && d <= range.to) entry.overdueRange += 1;
    }
    perEmployee.set(task.assigned_to, entry);
  }

  const employeeProfiles = profiles.filter((p) => p.role === 'employee');
  const ranking = employeeProfiles
    .map((profile) => {
      const entry = perEmployee.get(profile.id) ?? { completed: 0, overdue: 0, completedRange: 0, overdueRange: 0 };
      const membershipStoreIds = new Set(tasks.filter((t) => t.assigned_to === profile.id).map((t) => t.store_id));
      const storeId = [...membershipStoreIds][0];
      return {
        id: profile.id,
        name: profile.full_name,
        storeName: storeId ? (storeById.get(storeId)?.name ?? '—') : '—',
        completed: entry.completedRange,
        overdue: entry.overdueRange,
        score: reliability(entry.completedRange, entry.overdueRange),
      };
    })
    .filter((row) => ctx.role !== 'employee' || row.id === ctx.userId)
    .sort((a, b) => b.score - a.score || b.completed - a.completed || a.name.localeCompare(b.name))
    .slice(0, 8);

  const scored = ranking.filter((r) => r.completed + r.overdue > 0);
  const avgScore =
    scored.length > 0 ? Math.round(scored.reduce((sum, r) => sum + r.score, 0) / scored.length) : null;

  // ---- Store comparison ----
  const perStore = new Map<string, { completed: number; overdue: number }>();
  for (const task of tasks) {
    const entry = perStore.get(task.store_id) ?? { completed: 0, overdue: 0 };
    if (task.status === 'approved') entry.completed += 1;
    else if (derivedStatus.get(task.id) === 'overdue') entry.overdue += 1;
    perStore.set(task.store_id, entry);
  }
  const storeComparison = stores
    .map((store) => {
      const entry = perStore.get(store.id) ?? { completed: 0, overdue: 0 };
      return {
        storeId: store.id,
        name: store.name,
        completed: entry.completed,
        overdue: entry.overdue,
        score: reliability(entry.completed, entry.overdue),
      };
    })
    .filter((row) => ctx.role === 'super_admin' || ctx.accessibleStoreIds.includes(row.storeId))
    .sort((a, b) => b.score - a.score);

  // ---- Lists ----
  const upcoming = tasks
    .filter((task) => {
      const status = derivedStatus.get(task.id)!;
      return isTaskOpen(status) && status !== 'overdue' && new Date(task.deadline).getTime() >= nowMs;
    })
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime())
    .slice(0, 6)
    .map((task) => ({
      id: task.id,
      title: task.title,
      deadline: task.deadline,
      priority: task.priority,
      assigneeName: profileById.get(task.assigned_to)?.full_name ?? '—',
      storeName: storeById.get(task.store_id)?.name ?? '—',
    }));

  const pending = submissions
    .slice()
    .sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime())
    .slice(0, 5)
    .map((submission) => {
      const task = tasks.find((t) => t.id === submission.task_id);
      return {
        submissionId: submission.id,
        taskId: submission.task_id,
        taskTitle: task?.title ?? '—',
        employeeName: profileById.get(submission.employee_id)?.full_name ?? '—',
        submittedAt: submission.submitted_at,
      };
    });

  const activePlans = plans.filter((plan) => {
    const day = todayForStore(plan.store_id);
    return plan.start_date <= day && plan.end_date >= day;
  }).length;

  return {
    period: { type, from: primaryRange.from, to: primaryRange.to },
    today,
    counts: {
      stores: stores.length,
      activeStores: stores.filter((s) => s.is_active).length,
      employees: employeeProfiles.length,
      activeEmployees: employeeProfiles.filter((p) => p.is_active).length,
      openTasks,
      completedTasks,
      pendingApprovals: submissions.length,
      overdueTasks,
      checkedInToday,
      lateToday,
      activePlans,
    },
    periodStats: {
      completedInRange,
      overdueInRange,
      attendanceDays: rangeRows.length,
      lateDays,
      attendanceRate,
      avgScore,
    },
    todayShift,
    statusCounts,
    taskTrend,
    attendanceTrend,
    storeComparison,
    ranking,
    upcoming,
    pending,
  };
}
