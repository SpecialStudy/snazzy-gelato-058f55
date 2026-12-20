import { z } from 'zod';
import { isValidDateString, isValidTimeZone } from '@/lib/domain';

// ---------------------------------------------------------------------------
// Reusable primitives
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_RE = /^\+?[0-9 ()\-]{7,20}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const emailField = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .regex(EMAIL_RE, 'Enter a valid email address');

export const uuidField = z.string().regex(UUID_RE, 'Invalid identifier');

export const optionalPhone = z
  .string()
  .trim()
  .max(20)
  .refine((v) => v === '' || PHONE_RE.test(v), 'Enter a valid phone number')
  .transform((v) => (v === '' ? null : v));

const dateField = z
  .string()
  .refine(isValidDateString, 'Use a valid date (YYYY-MM-DD)');

function isParseableDate(value: string): boolean {
  return !Number.isNaN(Date.parse(value));
}

const timestampField = z
  .string()
  .min(1, 'Date and time are required')
  .refine(isParseableDate, 'Enter a valid date and time')
  .transform((v) => new Date(v).toISOString());

export type FormInput<S extends z.ZodType> = z.input<S>;
export type FormOutput<S extends z.ZodType> = z.output<S>;

// ---------------------------------------------------------------------------
// Auth & profile
// ---------------------------------------------------------------------------
export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required').max(200),
});

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export const passwordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password is too long'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Name is too short').max(120, 'Name is too long'),
  phone: optionalPhone,
});

export const preferencesSchema = z.object({
  preferredLanguage: z.enum(['uz', 'ru', 'en']),
  theme: z.enum(['light', 'dark', 'system']),
});

export const localeOnlySchema = z.object({
  preferredLanguage: z.enum(['uz', 'ru', 'en']),
});

export const themeOnlySchema = z.object({
  theme: z.enum(['light', 'dark', 'system']),
});

// ---------------------------------------------------------------------------
// Stores
// ---------------------------------------------------------------------------
export const storeSchema = z
  .object({
    name: z.string().trim().min(2, 'Store name is too short').max(160, 'Store name is too long'),
    address: z
      .string()
      .trim()
      .max(300)
      .optional()
      .transform((v) => (v ? v : null)),
    phone: optionalPhone,
    timezone: z
      .string()
      .trim()
      .min(1, 'Timezone is required')
      .max(64)
      .refine(isValidTimeZone, 'Enter a valid IANA timezone'),
    latitude: z.number().min(-90, 'Latitude must be between -90 and 90').max(90).nullable(),
    longitude: z.number().min(-180, 'Longitude must be between -180 and 180').max(180).nullable(),
    geofenceRadius: z
      .number()
      .int('Radius must be a whole number')
      .min(25, 'Minimum radius is 25 m')
      .max(5000, 'Maximum radius is 5000 m'),
    workStart: z.string().regex(TIME_RE, 'Use HH:MM'),
    workEnd: z.string().regex(TIME_RE, 'Use HH:MM'),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if ((v.latitude === null) !== (v.longitude === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['latitude'],
        message: 'Provide both latitude and longitude, or neither',
      });
    }
    if (v.workStart === v.workEnd) {
      ctx.addIssue({
        code: 'custom',
        path: ['workEnd'],
        message: 'Work end must differ from work start',
      });
    }
  });

export const storeStatusSchema = z.object({
  storeId: uuidField,
  isActive: z.boolean(),
});

// ---------------------------------------------------------------------------
// Employees
// ---------------------------------------------------------------------------
export const employeeCreateSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Name is too short').max(120, 'Name is too long'),
    email: emailField,
    phone: optionalPhone,
    role: z.enum(['store_admin', 'employee']),
    storeId: uuidField.nullable().optional(),
    mode: z.enum(['invite', 'password']).default('invite'),
  })
  .superRefine((v, ctx) => {
    if (v.role === 'store_admin' && !v.storeId) {
      ctx.addIssue({
        code: 'custom',
        path: ['storeId'],
        message: 'Store administrators must be assigned to a store',
      });
    }
  });

export const employeeUpdateSchema = z.object({
  userId: uuidField,
  fullName: z.string().trim().min(2, 'Name is too short').max(120, 'Name is too long'),
  phone: optionalPhone,
  isActive: z.boolean(),
  /** Only honoured for super admins. */
  storeId: uuidField.nullable().optional(),
  /** Only honoured for super admins (store_admin <-> employee). */
  role: z.enum(['store_admin', 'employee']).optional(),
});

export const membershipSchema = z.object({
  userId: uuidField,
  storeId: uuidField,
  membershipRole: z.enum(['store_admin', 'employee']),
});

export const membershipRemoveSchema = z.object({
  membershipId: uuidField,
});

export const setUserStatusSchema = z.object({
  userId: uuidField,
  isActive: z.boolean(),
});

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------
export const taskSchema = z
  .object({
    id: uuidField.optional(),
    storeId: uuidField,
    title: z.string().trim().min(2, 'Title is too short').max(200, 'Title is too long'),
    description: z
      .string()
      .trim()
      .max(5000, 'Description is too long')
      .optional()
      .transform((v) => (v ? v : null)),
    assignedTo: uuidField,
    priority: z.enum(['low', 'medium', 'high', 'critical']),
    startDate: dateField,
    deadline: timestampField,
  })
  .superRefine((v, ctx) => {
    if (new Date(v.deadline).getTime() < new Date(`${v.startDate}T00:00:00.000Z`).getTime()) {
      ctx.addIssue({
        code: 'custom',
        path: ['deadline'],
        message: 'Deadline must be after the start date',
      });
    }
  });

export const taskIdSchema = z.object({ taskId: uuidField });

export const taskActionSchema = z.object({
  taskId: uuidField,
  action: z.enum(['accept', 'start']),
});

export const reviewSchema = z
  .object({
    submissionId: uuidField,
    decision: z.enum(['approve', 'reject']),
    comment: z.string().trim().max(4000, 'Comment is too long').optional().default(''),
  })
  .superRefine((v, ctx) => {
    if (v.decision === 'reject' && v.comment.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['comment'],
        message: 'Please explain what needs to be fixed',
      });
    }
  });

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------
const coordinate = (min: number, max: number) =>
  z.number().min(min, 'Invalid coordinate').max(max, 'Invalid coordinate').nullable();

export const checkInSchema = z
  .object({
    storeId: uuidField,
    latitude: coordinate(-90, 90),
    longitude: coordinate(-180, 180),
    notes: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .superRefine((value, ctx) => {
    if ((value.latitude === null) !== (value.longitude === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['latitude'],
        message: 'Provide both latitude and longitude, or neither',
      });
    }
  });

export const checkOutSchema = z
  .object({
    attendanceId: uuidField,
    latitude: coordinate(-90, 90),
    longitude: coordinate(-180, 180),
  })
  .superRefine((value, ctx) => {
    if ((value.latitude === null) !== (value.longitude === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['latitude'],
        message: 'Provide both latitude and longitude, or neither',
      });
    }
  });

export const overrideCheckOutSchema = z
  .object({
    attendanceId: uuidField,
    reason: z
      .string()
      .trim()
      .min(5, 'Explain why the attendance exception is required')
      .max(1000, 'Reason is too long'),
    latitude: coordinate(-90, 90).optional().default(null),
    longitude: coordinate(-180, 180).optional().default(null),
  })
  .superRefine((value, ctx) => {
    if ((value.latitude === null) !== (value.longitude === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['latitude'],
        message: 'Provide both latitude and longitude, or neither',
      });
    }
  });

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------
export const planSchema = z
  .object({
    id: uuidField.optional(),
    storeId: uuidField,
    employeeId: uuidField.nullable().optional(),
    title: z.string().trim().min(2, 'Title is too short').max(200, 'Title is too long'),
    description: z
      .string()
      .trim()
      .max(5000)
      .optional()
      .transform((v) => (v ? v : null)),
    periodType: z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'annual', 'custom']),
    targetValue: z.number().min(0, 'Target cannot be negative').max(1_000_000_000_000),
    actualValue: z.number().min(0, 'Actual cannot be negative').max(1_000_000_000_000),
    startDate: dateField,
    endDate: dateField,
  })
  .superRefine((v, ctx) => {
    if (v.endDate < v.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'End date must be on or after the start date',
      });
    }
  });

export const planIdSchema = z.object({ id: uuidField });

// ---------------------------------------------------------------------------
// Performance
// ---------------------------------------------------------------------------
export const performanceQuerySchema = z
  .object({
    from: dateField,
    to: dateField,
    storeId: uuidField.nullable().optional(),
  })
  .refine((v) => v.from <= v.to, { path: ['from'], message: 'From date must be on or before to date' });

// ---------------------------------------------------------------------------
// Bonus & penalty
// ---------------------------------------------------------------------------
export const ruleSchema = z.object({
  id: uuidField.optional(),
  storeId: uuidField.nullable(),
  name: z.string().trim().min(2, 'Rule name is too short').max(160, 'Rule name is too long'),
  ruleType: z.enum(['bonus', 'penalty']),
  calculationType: z.enum(['fixed', 'percentage', 'per_task', 'per_attendance']),
  amount: z.number().min(0, 'Amount cannot be negative').max(1_000_000_000),
  metric: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v ? v : null)),
  threshold: z.number().min(0).max(1_000_000).nullable().optional().transform((v) => v ?? null),
  isActive: z.boolean(),
});

export const ruleIdSchema = z.object({ id: uuidField });

export const adjustmentProposalSchema = z.object({
  storeId: uuidField,
  employeeId: uuidField,
  ruleId: uuidField.nullable().optional(),
  reason: z.string().trim().min(3, 'Please provide a reason').max(2000, 'Reason is too long'),
  /** Required when no rule is selected. */
  amount: z.number().min(0, 'Amount cannot be negative').max(1_000_000_000).optional(),
  /** Used for percentage-based rules. */
  baseAmount: z.number().min(0).max(1_000_000_000_000).optional().default(0),
  /** Used for per-task / per-attendance rules. */
  count: z.number().int('Count must be a whole number').min(0).max(100000).optional().default(1),
});

export const adjustmentReviewSchema = z.object({
  recordId: uuidField,
  decision: z.enum(['approve', 'reject']),
  reason: z
    .string()
    .trim()
    .min(3, 'Please provide a decision reason')
    .max(2000, 'Reason is too long'),
});

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
export const notificationIdSchema = z.object({ id: uuidField });

// ---------------------------------------------------------------------------
// System settings
// ---------------------------------------------------------------------------
export const settingsSchema = z.object({
  platformName: z.string().trim().min(2, 'Name is too short').max(80),
  supportEmail: z
    .string()
    .trim()
    .max(254)
    .refine((v) => v === '' || EMAIL_RE.test(v), 'Enter a valid email address')
    .transform((v) => (v === '' ? null : v)),
  defaultLocale: z.enum(['uz', 'ru', 'en']),
  lateGraceMinutes: z.number().int().min(0).max(240),
  taskDueSoonHours: z.number().int().min(1).max(168),
  maxUploadMb: z.number().int().min(1).max(25),
  bonusModuleEnabled: z.boolean(),
});

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
export const REPORT_TYPES = [
  'employee_performance',
  'task_completion',
  'attendance',
  'store_performance',
  'bonus_penalty',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

export const reportQuerySchema = z
  .object({
    type: z.enum(REPORT_TYPES),
    format: z.enum(['xlsx', 'pdf']).default('xlsx'),
    from: dateField,
    to: dateField,
    storeId: uuidField.nullable().optional(),
  })
  .refine((v) => v.from <= v.to, { path: ['from'], message: 'From date must be on or before to date' });
