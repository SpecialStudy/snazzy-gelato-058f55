export type AppErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'invalidInput'
  | 'invalidState'
  | 'invalidTransition'
  | 'missingEnv'
  | 'serviceRoleMissing'
  | 'alreadyCheckedIn'
  | 'outsideGeofence'
  | 'locationRequired'
  | 'uploadInvalidType'
  | 'uploadTooLarge'
  | 'uploadFailed'
  | 'taskNotFound'
  | 'forbiddenStore'
  | 'generic';

export class AppError extends Error {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'AppError';
    this.code = code;
  }
}

const DB_ERROR_MAP: Array<[RegExp, AppErrorCode]> = [
  [/ALREADY_CHECKED_IN/i, 'alreadyCheckedIn'],
  [/ALREADY_CHECKED_OUT/i, 'invalidState'],
  [/OUTSIDE_GEOFENCE/i, 'outsideGeofence'],
  [/LOCATION_REQUIRED/i, 'locationRequired'],
  [
    /INVALID_COORDINATES|INVALID_ATTACHMENT_PATH|INVALID_ATTACHMENT_TYPE|INVALID_ATTACHMENT_SIZE|INVALID_ATTACHMENT_NAME|DUPLICATE_ATTACHMENT|TOO_MANY_ATTACHMENTS|EVIDENCE_REQUIRED|ATTACHMENT_NOT_FOUND|INVALID_AUDIT_|INVALID_PERIOD|OVERRIDE_REASON_REQUIRED|DECISION_REASON_REQUIRED|ADJUSTMENTS_MUST_START_PROPOSED|EMPLOYEE_NOT_IN_STORE|RULE_STORE_MISMATCH|INVALID_CREATED_BY|INVALID_STORAGE_|INVALID_TIMEZONE|INVALID_DECISION|INVALID_PUSH_TOKEN|INVALID_PLATFORM|INVALID_DEVICE_NAME|NOT_A_STORE_MEMBER|INVALID_ACTION/i,
    'invalidInput',
  ],
  [/STORAGE_OBJECT_NOT_FOUND/i, 'notFound'],
  [/SELF_APPROVAL_FORBIDDEN|SELF_OVERRIDE_FORBIDDEN|FORBIDDEN/i, 'forbidden'],
  [
    /ADJUSTMENT_IMMUTABLE|ADJUSTMENT_ALREADY_DECIDED|ADJUSTMENTS_REQUIRE_REVIEW_RPC|STORE_INACTIVE|ALREADY_REVIEWED|ALREADY_CHECKED_OUT/i,
    'invalidState',
  ],
  [/ALREADY_SUBMITTED/i, 'invalidState'],
  [/INVALID_STATE/i, 'invalidState'],
  [/INVALID_TRANSITION|Illegal task transition/i, 'invalidTransition'],
  [/AUTH_REQUIRED|JWT|not authenticated|Auth session missing/i, 'unauthorized'],
  [/row-level security|permission denied/i, 'forbidden'],
  [
    /TASK_NOT_FOUND|SUBMISSION_NOT_FOUND|STORE_NOT_FOUND|ATTENDANCE_NOT_FOUND|ADJUSTMENT_NOT_FOUND|PGRST116/i,
    'notFound',
  ],
  [/SERVICE_ROLE_MISSING/i, 'serviceRoleMissing'],
  [/MISSING_ENV/i, 'missingEnv'],
];

/** Translate low-level database / Supabase errors into safe, user-facing codes. */
export function mapDbError(error: unknown): { code: AppErrorCode; message: string } {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error && 'message' in error
        ? String((error as { message: unknown }).message)
        : String(error);

  for (const [pattern, code] of DB_ERROR_MAP) {
    if (pattern.test(message)) {
      return { code, message };
    }
  }
  return { code: 'generic', message };
}
