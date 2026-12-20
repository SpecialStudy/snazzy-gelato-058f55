import { describe, expect, it } from 'vitest';
import {
  GEOFENCE_TOLERANCE_M,
  addDaysToDate,
  canTransition,
  computeAdjustmentAmount,
  computePerformanceScore,
  dateInTimeZone,
  dayRangeToUtc,
  distanceMetres,
  extensionForMime,
  isEarlyLeave,
  isLateCheckIn,
  isTaskOpen,
  isTaskOverdue,
  isValidDateString,
  isValidTimeZone,
  isWithinGeofence,
  localMidnightToUtc,
  minutesInTimeZone,
  normalizeTimeZone,
  parseTimeToMinutes,
  periodRange,
} from '@/lib/domain';

describe('task workflow', () => {
  it('follows the configured transition graph', () => {
    expect(canTransition('new', 'accepted')).toBe(true);
    expect(canTransition('accepted', 'in_progress')).toBe(true);
    expect(canTransition('in_progress', 'submitted')).toBe(true);
    expect(canTransition('submitted', 'approved')).toBe(true);
    expect(canTransition('submitted', 'rejected')).toBe(true);
    expect(canTransition('approved', 'new')).toBe(false);
    expect(canTransition('cancelled', 'in_progress')).toBe(false);
    expect(canTransition('new', 'approved')).toBe(false);
  });

  it('only treats open statuses as open and overdue with a past deadline', () => {
    expect(isTaskOpen('new')).toBe(true);
    expect(isTaskOpen('rejected')).toBe(true);
    expect(isTaskOpen('approved')).toBe(false);
    expect(isTaskOpen('submitted')).toBe(false);

    const now = new Date('2026-05-10T10:00:00Z');
    expect(isTaskOverdue({ status: 'in_progress', deadline: '2026-05-09T10:00:00Z' }, now)).toBe(true);
    expect(isTaskOverdue({ status: 'in_progress', deadline: '2026-05-11T10:00:00Z' }, now)).toBe(false);
    expect(isTaskOverdue({ status: 'approved', deadline: '2026-05-01T10:00:00Z' }, now)).toBe(false);
  });
});

describe('performance score', () => {
  it('matches the documented weighting', () => {
    expect(
      computePerformanceScore({
        completedTasks: 8,
        overdueTasks: 2,
        attendanceDays: 10,
        lateDays: 1,
      }),
    ).toBe(83);

    expect(
      computePerformanceScore({
        completedTasks: 0,
        overdueTasks: 0,
        attendanceDays: 0,
        lateDays: 0,
      }),
    ).toBe(0);

    expect(
      computePerformanceScore({
        completedTasks: 5,
        overdueTasks: 5,
        attendanceDays: 0,
        lateDays: 0,
      }),
    ).toBe(65);
  });
});

describe('geofencing', () => {
  it('computes haversine distance and applies tolerance', () => {
    // Tashkent landmark to a point ~111 km north
    const distance = distanceMetres(41.2995, 69.2401, 42.2995, 69.2401);
    expect(distance).toBeGreaterThan(110_000);
    expect(distance).toBeLessThan(112_500);
    expect(isWithinGeofence(100, 100)).toBe(true);
    expect(isWithinGeofence(GEOFENCE_TOLERANCE_M + 100, 100)).toBe(true);
    expect(isWithinGeofence(GEOFENCE_TOLERANCE_M + 100.1, 100)).toBe(false);
  });
});

describe('uploads', () => {
  it('maps allowed MIME types to safe extensions', () => {
    expect(extensionForMime('image/jpeg')).toBe('jpg');
    expect(extensionForMime('application/pdf')).toBe('pdf');
    expect(extensionForMime('text/html')).toBeNull();
    expect(extensionForMime('image/svg+xml')).toBeNull();
  });
});

describe('periods and dates', () => {
  const ref = new Date('2026-05-17T12:00:00Z'); // Sunday

  it('computes inclusive ranges', () => {
    expect(periodRange('daily', ref)).toEqual({ from: '2026-05-17', to: '2026-05-17' });
    expect(periodRange('weekly', ref)).toEqual({ from: '2026-05-11', to: '2026-05-17' });
    expect(periodRange('monthly', ref)).toEqual({ from: '2026-05-01', to: '2026-05-31' });
    expect(periodRange('quarterly', ref)).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(periodRange('annual', ref)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  it('validates ISO calendar dates', () => {
    expect(isValidDateString('2026-02-28')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('28-02-2026')).toBe(false);
    expect(isValidDateString('')).toBe(false);
  });

  it('adds days across month boundaries', () => {
    expect(addDaysToDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDate('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('converts timestamps into a timezone day and minutes', () => {
    expect(dateInTimeZone('Asia/Tashkent', new Date('2026-05-17T19:30:00Z'))).toBe('2026-05-18');
    expect(minutesInTimeZone('2026-05-17T04:05:00Z', 'Asia/Tashkent')).toBe(9 * 60 + 5);
    expect(parseTimeToMinutes('09:30:00')).toBe(570);
  });

  it('validates store timezones and safely falls back to UTC for invalid values', () => {
    expect(isValidTimeZone('Asia/Tashkent')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('not a timezone')).toBe(false);

    expect(normalizeTimeZone('Europe/Berlin')).toBe('Europe/Berlin');
    expect(normalizeTimeZone('Mars/Olympus')).toBe('UTC');
    expect(normalizeTimeZone(null)).toBe('UTC');
    expect(dateInTimeZone('Mars/Olympus', new Date('2026-05-17T23:30:00Z'))).toBe('2026-05-17');
    expect(minutesInTimeZone('2026-05-17T04:05:00Z', 'Mars/Olympus')).toBe(4 * 60 + 5);
    expect(periodRange('daily', new Date('2026-05-31T19:00:00Z'), 'Mars/Olympus')).toEqual({
      from: '2026-05-31',
      to: '2026-05-31',
    });
  });

  it('uses the store timezone for month-end and year-end period boundaries', () => {
    // 19:00 UTC on May 31 is already 00:00 on June 1 in Asia/Tashkent (UTC+5).
    const monthEnd = new Date('2026-05-31T19:00:00Z');
    expect(periodRange('daily', monthEnd, 'Asia/Tashkent')).toEqual({
      from: '2026-06-01',
      to: '2026-06-01',
    });
    expect(periodRange('monthly', monthEnd, 'Asia/Tashkent')).toEqual({
      from: '2026-06-01',
      to: '2026-06-30',
    });
    expect(periodRange('monthly', monthEnd, 'UTC')).toEqual({
      from: '2026-05-01',
      to: '2026-05-31',
    });

    // 20:00 UTC on Dec 31, 2025 is New Year's Day 2026 in Tashkent.
    const yearEnd = new Date('2025-12-31T20:00:00Z');
    expect(periodRange('annual', yearEnd, 'Asia/Tashkent')).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(periodRange('quarterly', yearEnd, 'Asia/Tashkent')).toEqual({
      from: '2026-01-01',
      to: '2026-03-31',
    });
    expect(periodRange('weekly', yearEnd, 'Asia/Tashkent')).toEqual({
      from: '2025-12-29',
      to: '2026-01-04',
    });
    expect(periodRange('annual', yearEnd, 'UTC')).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    });
  });

  it('converts local calendar bounds to UTC across DST transitions', () => {
    expect(localMidnightToUtc('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z',
    );
    // Spring-forward day is 23 hours long.
    expect(dayRangeToUtc('2026-03-08', '2026-03-08', 'America/New_York')).toEqual({
      start: '2026-03-08T05:00:00.000Z',
      endExclusive: '2026-03-09T04:00:00.000Z',
    });
    // Fall-back day is 25 hours long.
    expect(dayRangeToUtc('2026-11-01', '2026-11-01', 'America/New_York')).toEqual({
      start: '2026-11-01T04:00:00.000Z',
      endExclusive: '2026-11-02T05:00:00.000Z',
    });
    // Non-DST zone stays at a constant offset.
    expect(localMidnightToUtc('2026-06-01', 'Asia/Tashkent').toISOString()).toBe(
      '2026-05-31T19:00:00.000Z',
    );
  });
});

describe('late and early detection', () => {
  it('marks late after work start plus grace', () => {
    expect(isLateCheckIn('2026-05-17T04:10:00Z', '09:00', 10, 'Asia/Tashkent')).toBe(false);
    expect(isLateCheckIn('2026-05-17T04:11:00Z', '09:00', 10, 'Asia/Tashkent')).toBe(true);
    expect(isLateCheckIn('2026-05-17T04:30:00Z', '09:00', 0, 'Asia/Tashkent')).toBe(true);
  });

  it('marks early leave before work end', () => {
    expect(isEarlyLeave('2026-05-17T12:59:00Z', '18:00', 'Asia/Tashkent')).toBe(true);
    expect(isEarlyLeave('2026-05-17T13:00:00Z', '18:00', 'Asia/Tashkent')).toBe(false);
    expect(isEarlyLeave(null, '18:00', 'Asia/Tashkent')).toBe(false);
  });
});

describe('adjustment amount', () => {
  it('supports fixed, percentage, per-task and per-attendance', () => {
    expect(computeAdjustmentAmount({ calculationType: 'fixed', amount: 50000 })).toBe(50000);
    expect(computeAdjustmentAmount({ calculationType: 'percentage', amount: 10, base: 200000 })).toBe(
      20000,
    );
    expect(computeAdjustmentAmount({ calculationType: 'per_task', amount: 5000, count: 3 })).toBe(
      15000,
    );
    expect(
      computeAdjustmentAmount({ calculationType: 'per_attendance', amount: 2500, count: 4 }),
    ).toBe(10000);
    expect(computeAdjustmentAmount({ calculationType: 'fixed', amount: -100 })).toBe(0);
    expect(computeAdjustmentAmount({ calculationType: 'percentage', amount: 33.33, base: 10 })).toBe(
      3.33,
    );
  });
});
