// Pure business rules shared by server actions, UI and tests.
// No Supabase or React imports allowed here.

import type { TaskStatus, TaskPriority, PeriodType, Locale } from './types';

// ---------------------------------------------------------------------------
// Task workflow — mirrors public.is_valid_task_transition() in SQL.
// Employees only drive the first half of the lifecycle; only an administrator
// review can produce `approved`.
// ---------------------------------------------------------------------------
export const TASK_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  new: ['accepted', 'cancelled', 'overdue'],
  accepted: ['in_progress', 'cancelled', 'overdue'],
  in_progress: ['submitted', 'cancelled', 'overdue'],
  submitted: ['approved', 'rejected', 'cancelled'],
  rejected: ['in_progress', 'submitted', 'cancelled', 'overdue'],
  overdue: ['in_progress', 'submitted', 'approved', 'rejected', 'cancelled'],
  approved: [],
  cancelled: [],
};

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TASK_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Transitions an employee is allowed to trigger themselves. */
export const EMPLOYEE_ACTIONS: Record<TaskStatus, Array<'accept' | 'start' | 'submit'>> = {
  new: ['accept'],
  accepted: ['start'],
  in_progress: ['submit'],
  rejected: ['start', 'submit'],
  overdue: ['start', 'submit'],
  submitted: [],
  approved: [],
  cancelled: [],
};

export const OPEN_TASK_STATUSES: TaskStatus[] = [
  'new',
  'accepted',
  'in_progress',
  'rejected',
  'overdue',
];

export function isTaskOpen(status: TaskStatus): boolean {
  return OPEN_TASK_STATUSES.includes(status);
}

/** A task is display-overdue when it is still open and past its deadline. */
export function isTaskOverdue(task: { status: TaskStatus; deadline: string }, now = new Date()): boolean {
  if (!isTaskOpen(task.status)) return false;
  return new Date(task.deadline).getTime() < now.getTime();
}

/**
 * Performance score — mirrors public.recalc_employee_performance() in SQL.
 * 70% task reliability (completed / (completed + overdue))
 * 30% punctuality (1 - late_days / attendance_days)
 * When there are no tasks, the task component is treated as perfect.
 * When there is no attendance, the punctuality component is treated as perfect
 * only if tasks were completed; otherwise the score is 0.
 */
export function computePerformanceScore(input: {
  completedTasks: number;
  overdueTasks: number;
  attendanceDays: number;
  lateDays: number;
}): number {
  const { completedTasks, overdueTasks, attendanceDays, lateDays } = input;
  const totalTasks = completedTasks + overdueTasks;

  let score: number;
  if (totalTasks === 0) {
    score = attendanceDays === 0 ? 0 : (1 - lateDays / attendanceDays) * 30 + 70;
  } else {
    const taskPart = (completedTasks / totalTasks) * 70;
    const punctuality = attendanceDays === 0 ? 30 : (1 - lateDays / attendanceDays) * 30;
    score = taskPart + punctuality;
  }
  return Math.round(Math.max(0, Math.min(100, score)) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Geofencing — mirrors public.distance_metres() in SQL (haversine).
// ---------------------------------------------------------------------------
export function distanceMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** 50 m tolerance absorbs consumer GPS jitter — matches the SQL check. */
export const GEOFENCE_TOLERANCE_M = 50;

export function isWithinGeofence(distance: number, radius: number): boolean {
  return distance <= radius + GEOFENCE_TOLERANCE_M;
}

// ---------------------------------------------------------------------------
// Uploads
// ---------------------------------------------------------------------------
export const MAX_EVIDENCE_BYTES = 8 * 1024 * 1024;
export const MAX_SELFIE_BYTES = 5 * 1024 * 1024;

export const EVIDENCE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
] as const;

export const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Extension derived from an allow-listed MIME type (never from client filename). */
export function extensionForMime(mime: string): string | null {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'application/pdf': 'pdf',
  };
  return map[mime] ?? null;
}

// ---------------------------------------------------------------------------
// Date periods
// ---------------------------------------------------------------------------
export const PERIOD_TYPES: PeriodType[] = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'annual',
  'custom',
];

/**
 * Returns inclusive [from, to] YYYY-MM-DD strings for the calendar period in
 * the given IANA timezone. Calendar math is done on local date parts so month,
 * quarter and year boundaries follow the store's configured timezone rather
 * than UTC or a hardcoded platform timezone.
 */
export function periodRange(
  period: PeriodType,
  reference = new Date(),
  timeZone = 'UTC',
): { from: string; to: string } {
  const today = dateInTimeZone(normalizeTimeZone(timeZone), reference);
  const [yStr = '1970', mStr = '1', dStr = '1'] = today.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = Number(dStr);
  const fmt = (date: Date) => date.toISOString().slice(0, 10);
  const weekday = new Date(Date.UTC(y, m, d)).getUTCDay(); // 0=Sun

  switch (period) {
    case 'daily':
      return { from: today, to: today };
    case 'weekly': {
      const diffToMonday = (weekday + 6) % 7;
      const start = new Date(Date.UTC(y, m, d - diffToMonday));
      const end = new Date(start.getTime() + 6 * 86400000);
      return { from: fmt(start), to: fmt(end) };
    }
    case 'monthly': {
      const start = new Date(Date.UTC(y, m, 1));
      const end = new Date(Date.UTC(y, m + 1, 0));
      return { from: fmt(start), to: fmt(end) };
    }
    case 'quarterly': {
      const q = Math.floor(m / 3);
      const start = new Date(Date.UTC(y, q * 3, 1));
      const end = new Date(Date.UTC(y, q * 3 + 3, 0));
      return { from: fmt(start), to: fmt(end) };
    }
    case 'annual': {
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    }
    case 'custom':
    default:
      return { from: `${y}-${String(m + 1).padStart(2, '0')}-01`, to: today };
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// ---------------------------------------------------------------------------
// Bonus / penalty amount calculation (proposal generation, never payroll)
// ---------------------------------------------------------------------------
export function computeAdjustmentAmount(input: {
  calculationType: 'fixed' | 'percentage' | 'per_task' | 'per_attendance';
  amount: number;
  count?: number;
  base?: number;
}): number {
  const { calculationType, amount, count = 1, base = 0 } = input;
  let raw: number;
  switch (calculationType) {
    case 'fixed':
      raw = amount;
      break;
    case 'percentage':
      raw = (base * amount) / 100;
      break;
    case 'per_task':
    case 'per_attendance':
      raw = amount * count;
      break;
    default:
      raw = 0;
  }
  return Math.round(Math.max(0, raw) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Locale / label helpers
// ---------------------------------------------------------------------------
export const LOCALES: Locale[] = ['uz', 'ru', 'en'];

export const TASK_PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'critical'];

export const TASK_STATUSES: TaskStatus[] = [
  'new',
  'accepted',
  'in_progress',
  'submitted',
  'approved',
  'rejected',
  'overdue',
  'cancelled',
];

export const TASK_TITLE_MAX = 200;
export const TASK_DESCRIPTION_MAX = 5000;
export const COMMENT_MAX = 4000;

// ---------------------------------------------------------------------------
// Time-zone helpers (all business dates use each store's configured timezone)

/** True when the value is a valid IANA timezone supported by the runtime. */
export function isValidTimeZone(timeZone: string | null | undefined): boolean {
  const tz = (timeZone ?? '').trim();
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

/** Valid IANA timezone, falling back to UTC for missing/invalid legacy values. */
export function normalizeTimeZone(timeZone: string | null | undefined): string {
  const tz = (timeZone ?? '').trim();
  return tz && isValidTimeZone(tz) ? tz : 'UTC';
}

/** Calendar date (YYYY-MM-DD) of `date` in the given IANA timezone. */
export function dateInTimeZone(timeZone: string, date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: normalizeTimeZone(timeZone),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Add days to a YYYY-MM-DD calendar date. */
export function addDaysToDate(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: normalizeTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Convert a local calendar date (00:00 in `timeZone`) to the exact UTC instant.
 * Iterates the timezone offset so DST transitions resolve correctly.
 */
export function localMidnightToUtc(dateStr: string, timeZone: string): Date {
  const [yStr = '1970', mStr = '1', dStr = '1'] = dateStr.split('-');
  const targetWallClockUtc = Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr), 0, 0, 0);
  let guess = targetWallClockUtc;
  for (let i = 0; i < 4; i += 1) {
    const offset = timeZoneOffsetMs(new Date(guess), timeZone);
    const next = targetWallClockUtc - offset;
    if (next === guess) break;
    guess = next;
  }
  return new Date(guess);
}

/**
 * Inclusive local calendar date range [from, to] in `timeZone` expressed as
 * UTC ISO instants: [start, endExclusive). Handles 23h/25h DST days.
 */
export function dayRangeToUtc(
  from: string,
  to: string,
  timeZone: string,
): { start: string; endExclusive: string } {
  const start = localMidnightToUtc(from, timeZone);
  const endExclusive = localMidnightToUtc(addDaysToDate(to, 1), timeZone);
  return { start: start.toISOString(), endExclusive: endExclusive.toISOString() };
}

/** Minutes since midnight for a timestamp in a timezone (e.g. 09:15 -> 555). */
export function minutesInTimeZone(value: string | Date, timeZone: string): number {
  const d = typeof value === 'string' ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: normalizeTimeZone(timeZone),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/** Parse "HH:MM" or "HH:MM:SS" into minutes since midnight. */
export function parseTimeToMinutes(value: string): number {
  const [h = '0', m = '0'] = value.split(':');
  return Number(h) * 60 + Number(m);
}

/** A check-in is late when it is after work start + grace period. */
export function isLateCheckIn(
  checkInTime: string,
  workStart: string,
  graceMinutes: number,
  timeZone: string,
): boolean {
  return minutesInTimeZone(checkInTime, timeZone) > parseTimeToMinutes(workStart) + graceMinutes;
}

/** An employee leaves early when check-out is before work end. */
export function isEarlyLeave(
  checkOutTime: string | null,
  workEnd: string,
  timeZone: string,
): boolean {
  if (!checkOutTime) return false;
  return minutesInTimeZone(checkOutTime, timeZone) < parseTimeToMinutes(workEnd);
}
