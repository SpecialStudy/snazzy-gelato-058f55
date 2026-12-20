import { describe, expect, it } from 'vitest';
import {
  adjustmentProposalSchema,
  adjustmentReviewSchema,
  checkInSchema,
  checkOutSchema,
  employeeCreateSchema,
  employeeUpdateSchema,
  loginSchema,
  overrideCheckOutSchema,
  passwordSchema,
  planSchema,
  preferencesSchema,
  profileSchema,
  reportQuerySchema,
  reviewSchema,
  ruleSchema,
  settingsSchema,
  storeSchema,
  taskSchema,
} from '@/lib/validation';

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;

describe('validation schemas', () => {
  it('validates auth and profile input', () => {
    expect(loginSchema.safeParse({ email: ' Admin@Example.com ', password: 'secret' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'not-an-email', password: 'secret' }).success).toBe(false);
    expect(passwordSchema.safeParse({ password: 'password123', confirmPassword: 'password123' }).success).toBe(true);
    expect(passwordSchema.safeParse({ password: 'password123', confirmPassword: 'different' }).success).toBe(false);
    expect(passwordSchema.safeParse({ password: 'short', confirmPassword: 'short' }).success).toBe(false);

    const profile = profileSchema.parse({ fullName: '  Ali Valiyev  ', phone: '' });
    expect(profile).toEqual({ fullName: 'Ali Valiyev', phone: null });
    expect(profileSchema.safeParse({ fullName: 'Ali', phone: '+998 90 123 45 67' }).success).toBe(true);
    expect(profileSchema.safeParse({ fullName: 'Ali', phone: 'abc' }).success).toBe(false);

    expect(preferencesSchema.safeParse({ preferredLanguage: 'uz', theme: 'system' }).success).toBe(true);
    expect(preferencesSchema.safeParse({ preferredLanguage: 'fr', theme: 'light' }).success).toBe(false);
  });

  it('validates stores including coordinate pairing and working hours', () => {
    const base = {
      name: 'Main Store',
      address: '',
      phone: '',
      timezone: 'Asia/Tashkent',
      latitude: 41.3,
      longitude: 69.2,
      geofenceRadius: 150,
      workStart: '09:00',
      workEnd: '18:00',
      isActive: true,
    };
    expect(storeSchema.safeParse(base).success).toBe(true);
    expect(storeSchema.safeParse({ ...base, latitude: null }).success).toBe(false);
    expect(storeSchema.safeParse({ ...base, latitude: null, longitude: null }).success).toBe(true);
    expect(storeSchema.safeParse({ ...base, workEnd: '09:00' }).success).toBe(false);
    expect(storeSchema.safeParse({ ...base, geofenceRadius: 10 }).success).toBe(false);
    expect(storeSchema.safeParse({ ...base, workStart: '9:00' }).success).toBe(false);
    expect(storeSchema.safeParse({ ...base, timezone: 'Mars/Olympus' }).success).toBe(false);
    expect(storeSchema.safeParse({ ...base, timezone: '   ' }).success).toBe(false);
    expect(storeSchema.safeParse({ ...base, timezone: 'Europe/Berlin' }).success).toBe(true);
  });

  it('requires store admins to have a store', () => {
    const base = {
      fullName: 'Store Admin',
      email: 'admin@example.com',
      phone: '',
      role: 'store_admin' as const,
      mode: 'password' as const,
    };
    expect(employeeCreateSchema.safeParse({ ...base, storeId: uuid(1) }).success).toBe(true);
    expect(employeeCreateSchema.safeParse({ ...base, storeId: null }).success).toBe(false);
    expect(employeeCreateSchema.safeParse({ ...base, role: 'employee', storeId: null }).success).toBe(true);
    expect(employeeUpdateSchema.safeParse({ userId: uuid(2), fullName: 'Ab', phone: '', isActive: true }).success).toBe(true);
    expect(employeeUpdateSchema.safeParse({ userId: 'nope', fullName: 'Ab', phone: '', isActive: true }).success).toBe(false);
  });

  it('validates tasks and review decisions', () => {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const deadline = new Date(start.getTime() + 2 * 86400000).toISOString();
    const task = {
      storeId: uuid(1),
      title: 'Restock shelves',
      description: '',
      assignedTo: uuid(2),
      priority: 'high',
      startDate: start.toISOString().slice(0, 10),
      deadline,
    };
    expect(taskSchema.safeParse(task).success).toBe(true);
    expect(taskSchema.safeParse({ ...task, deadline: new Date(start.getTime() - 86400000).toISOString() }).success).toBe(false);
    expect(taskSchema.safeParse({ ...task, priority: 'urgent' }).success).toBe(false);

    expect(reviewSchema.safeParse({ submissionId: uuid(1), decision: 'approve' }).success).toBe(true);
    expect(reviewSchema.safeParse({ submissionId: uuid(1), decision: 'reject', comment: '' }).success).toBe(false);
    expect(reviewSchema.safeParse({ submissionId: uuid(1), decision: 'reject', comment: 'Add photos' }).success).toBe(true);
  });

  it('validates attendance coordinates and enforces coordinate pairing', () => {
    expect(checkInSchema.safeParse({ storeId: uuid(1), latitude: 41.3, longitude: 69.2 }).success).toBe(true);
    expect(checkInSchema.safeParse({ storeId: uuid(1), latitude: null, longitude: null }).success).toBe(true);
    expect(checkInSchema.safeParse({ storeId: uuid(1), latitude: null, longitude: 69.2 }).success).toBe(false);
    expect(checkInSchema.safeParse({ storeId: uuid(1), latitude: 41.3, longitude: null }).success).toBe(false);
    expect(checkInSchema.safeParse({ storeId: uuid(1), latitude: 95, longitude: 69.2 }).success).toBe(false);
    expect(checkInSchema.safeParse({ storeId: uuid(1), latitude: 41.3, longitude: 181 }).success).toBe(false);

    expect(checkOutSchema.safeParse({ attendanceId: uuid(2), latitude: null, longitude: null }).success).toBe(true);
    expect(checkOutSchema.safeParse({ attendanceId: uuid(2), latitude: 41.3, longitude: 69.2 }).success).toBe(true);
    expect(checkOutSchema.safeParse({ attendanceId: uuid(2), latitude: null, longitude: 69.2 }).success).toBe(false);
    expect(checkOutSchema.safeParse({ attendanceId: uuid(2), latitude: 41.3, longitude: null }).success).toBe(false);
    expect(checkOutSchema.safeParse({ attendanceId: uuid(2), latitude: -90, longitude: 180 }).success).toBe(true);
    expect(checkOutSchema.safeParse({ attendanceId: uuid(2), latitude: -90.1, longitude: 0 }).success).toBe(false);
  });

  it('requires documented reasons for overrides and adjustment decisions', () => {
    expect(
      overrideCheckOutSchema.safeParse({ attendanceId: uuid(1), reason: 'Device GPS failed on site' })
        .success,
    ).toBe(true);
    expect(
      overrideCheckOutSchema.safeParse({
        attendanceId: uuid(1),
        reason: 'Device GPS failed on site',
        latitude: 41.3,
        longitude: null,
      }).success,
    ).toBe(false);
    expect(
      overrideCheckOutSchema.safeParse({ attendanceId: uuid(1), reason: 'nope' }).success,
    ).toBe(false);
    expect(
      overrideCheckOutSchema.safeParse({ attendanceId: uuid(1), reason: 'x'.repeat(1001) }).success,
    ).toBe(false);

    expect(
      adjustmentReviewSchema.safeParse({
        recordId: uuid(1),
        decision: 'approve',
        reason: 'Verified with shift supervisor',
      }).success,
    ).toBe(true);
    expect(
      adjustmentReviewSchema.safeParse({ recordId: uuid(1), decision: 'reject', reason: '' })
        .success,
    ).toBe(false);
    expect(
      adjustmentReviewSchema.safeParse({ recordId: uuid(1), decision: 'reject', reason: 'no' })
        .success,
    ).toBe(false);
    expect(
      adjustmentReviewSchema.safeParse({ recordId: uuid(1), decision: 'approve' }).success,
    ).toBe(false);
    expect(
      adjustmentReviewSchema.safeParse({
        recordId: uuid(1),
        decision: 'approve',
        reason: 'x'.repeat(2001),
      }).success,
    ).toBe(false);
  });

  it('validates plans and bonus rules', () => {
    const plan = {
      storeId: uuid(1),
      title: 'May sales',
      description: '',
      periodType: 'monthly',
      targetValue: 100000000,
      actualValue: 0,
      startDate: '2026-05-01',
      endDate: '2026-05-31',
    };
    expect(planSchema.safeParse(plan).success).toBe(true);
    expect(planSchema.safeParse({ ...plan, endDate: '2026-04-30' }).success).toBe(false);

    const rule = {
      storeId: null,
      name: 'Top seller',
      ruleType: 'bonus',
      calculationType: 'fixed',
      amount: 100000,
      metric: '',
      threshold: null,
      isActive: true,
    };
    const parsedRule = ruleSchema.parse(rule);
    expect(parsedRule.metric).toBeNull();
    expect(parsedRule.threshold).toBeNull();
    expect(ruleSchema.safeParse({ ...rule, amount: -1 }).success).toBe(false);

    const proposal = adjustmentProposalSchema.parse({
      storeId: uuid(1),
      employeeId: uuid(2),
      ruleId: null,
      reason: 'Excellent service',
      amount: 50000,
    });
    expect(proposal.baseAmount).toBe(0);
    expect(proposal.count).toBe(1);
  });

  it('validates system settings and reports', () => {
    const settings = {
      platformName: 'AndroDex',
      supportEmail: '',
      defaultLocale: 'uz',
      lateGraceMinutes: 10,
      taskDueSoonHours: 24,
      maxUploadMb: 10,
      bonusModuleEnabled: true,
    };
    expect(settingsSchema.parse(settings).supportEmail).toBeNull();
    expect(settingsSchema.safeParse({ ...settings, supportEmail: 'bad' }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...settings, lateGraceMinutes: 5.5 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...settings, maxUploadMb: 100 }).success).toBe(false);

    const report = { type: 'attendance', format: 'pdf', from: '2026-05-01', to: '2026-05-31' };
    expect(reportQuerySchema.parse(report).format).toBe('pdf');
    expect(reportQuerySchema.safeParse({ ...report, from: '2026-06-01' }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ ...report, type: 'payroll' }).success).toBe(false);
  });
});
