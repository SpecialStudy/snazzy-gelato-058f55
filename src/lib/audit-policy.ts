// Pure audit policy definitions (no server-only imports, safe to unit test).
//
// The action/entity allow-list below is mirrored in the database migration
// `20260101000800_audit_authorization_hardening.sql` (table
// `public.audit_action_catalog`, populated with upserts). A SQL test verifies
// the catalog stays in sync; keep the two lists identical.
//
// Scopes:
//   self                   - global, attributed to the caller only
//   global                 - super admin only, no store
//   store                  - store-scoped, caller must manage the store
//   task_employee          - employee workflow event for a task assigned to caller
//   store_or_global_super  - store manager for a store, or super admin globally
//   system                 - written only by SECURITY DEFINER triggers/RPCs
//   storage                - written only by log_storage_event()
export type AuditScope =
  | 'self'
  | 'global'
  | 'store'
  | 'task_employee'
  | 'store_or_global_super'
  | 'system'
  | 'storage';

export type AuditEntityType =
  | 'profile'
  | 'system_settings'
  | 'performance'
  | 'task'
  | 'plan'
  | 'bonus_penalty_rule'
  | 'bonus_penalty_record'
  | 'attendance'
  | 'store'
  | 'store_membership'
  | 'storage_object';

export interface AuditRule {
  entityType: AuditEntityType;
  scope: AuditScope;
  /** Must the entity id be supplied? */
  requireEntityId?: boolean;
}

export const AUDIT_ACTIONS = {
  // App-level audit writes (src/lib/audit.ts -> log_audit)
  'profile.updated': { entityType: 'profile', scope: 'self' },
  'profile.deleted': { entityType: 'profile', scope: 'system' },
  'password.changed': { entityType: 'profile', scope: 'self' },
  'settings.updated': { entityType: 'system_settings', scope: 'global' },
  'performance.recalculated': { entityType: 'performance', scope: 'store' },
  'task.created': { entityType: 'task', scope: 'store', requireEntityId: true },
  'task.updated': { entityType: 'task', scope: 'store', requireEntityId: true },
  'task.cancelled': { entityType: 'task', scope: 'store', requireEntityId: true },
  'task.approved': { entityType: 'task', scope: 'store', requireEntityId: true },
  'task.rejected': { entityType: 'task', scope: 'store', requireEntityId: true },
  'task.accepted': { entityType: 'task', scope: 'task_employee', requireEntityId: true },
  'task.started': { entityType: 'task', scope: 'task_employee', requireEntityId: true },
  'task.submitted': { entityType: 'task', scope: 'task_employee', requireEntityId: true },
  'employee.created': { entityType: 'profile', scope: 'store_or_global_super' },
  'employee.updated': { entityType: 'profile', scope: 'store_or_global_super' },
  'employee.activated': { entityType: 'profile', scope: 'store_or_global_super' },
  'employee.deactivated': { entityType: 'profile', scope: 'store_or_global_super' },
  'employee.password_reset_sent': { entityType: 'profile', scope: 'store_or_global_super' },

  // Database-trigger / RPC audit events (still catalogued so log_audit never
  // accepts uncatalogued actions and drift tests can compare both lists).
  'plan.created': { entityType: 'plan', scope: 'store', requireEntityId: true },
  'plan.updated': { entityType: 'plan', scope: 'store', requireEntityId: true },
  'plan.deleted': { entityType: 'plan', scope: 'store', requireEntityId: true },
  'bonus_rule.created': { entityType: 'bonus_penalty_rule', scope: 'store' },
  'bonus_rule.updated': { entityType: 'bonus_penalty_rule', scope: 'store' },
  'bonus_rule.deleted': { entityType: 'bonus_penalty_rule', scope: 'store' },
  'bonus_record.created': { entityType: 'bonus_penalty_record', scope: 'store' },
  'bonus_record.updated': { entityType: 'bonus_penalty_record', scope: 'store' },
  'bonus_record.status_changed': { entityType: 'bonus_penalty_record', scope: 'store' },
  'bonus_record.approved': { entityType: 'bonus_penalty_record', scope: 'store' },
  'bonus_record.rejected': { entityType: 'bonus_penalty_record', scope: 'store' },
  'bonus_record.deleted': { entityType: 'bonus_penalty_record', scope: 'store' },
  'membership.created': { entityType: 'store_membership', scope: 'system', requireEntityId: true },
  'membership.updated': { entityType: 'store_membership', scope: 'system', requireEntityId: true },
  'membership.deleted': { entityType: 'store_membership', scope: 'system', requireEntityId: true },
  'attendance.checked_in': { entityType: 'attendance', scope: 'system', requireEntityId: true },
  'attendance.checked_out': { entityType: 'attendance', scope: 'system', requireEntityId: true },
  'attendance.updated': { entityType: 'attendance', scope: 'system', requireEntityId: true },
  'attendance.deleted': { entityType: 'attendance', scope: 'system', requireEntityId: true },
  'attendance.checkout_overridden': { entityType: 'attendance', scope: 'system', requireEntityId: true },
  'store.created': { entityType: 'store', scope: 'system', requireEntityId: true },
  'store.updated': { entityType: 'store', scope: 'system', requireEntityId: true },
  'storage.uploaded': { entityType: 'storage_object', scope: 'storage' },
  'storage.deleted': { entityType: 'storage_object', scope: 'storage' },
} as const satisfies Record<string, AuditRule>;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export const AUDIT_ENTITY_TYPES: readonly AuditEntityType[] = [
  'profile',
  'system_settings',
  'performance',
  'task',
  'plan',
  'bonus_penalty_rule',
  'bonus_penalty_record',
  'attendance',
  'store',
  'store_membership',
  'storage_object',
];

export const MAX_AUDIT_METADATA_BYTES = 8000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AuditEntryInput {
  action: string;
  entityType: string;
  entityId?: string | null;
  storeId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface AuditPolicyContext {
  userId: string;
  role: 'super_admin' | 'store_admin' | 'employee';
  managedStoreIds: readonly string[];
  isActive: boolean;
}

export type AuditValidation =
  | { ok: true }
  | { ok: false; code: 'invalidInput' | 'forbidden'; message: string };

function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function getRule(action: string): AuditRule | undefined {
  return (AUDIT_ACTIONS as Record<string, AuditRule | undefined>)[action];
}

/**
 * Validate the shape of an audit entry before it is sent to `log_audit`.
 * Rejects unknown actions, mismatched entity types, malformed ids and
 * oversized / non-object metadata.
 */
export function validateAuditEntry(entry: AuditEntryInput): AuditValidation {
  const rule = getRule(entry.action);
  if (!rule) {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_ACTION' };
  }
  if (entry.entityType !== rule.entityType) {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_ENTITY' };
  }
  if (entry.entityId != null && !isUuid(entry.entityId)) {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_ENTITY_ID' };
  }
  if (entry.storeId != null && !isUuid(entry.storeId)) {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_STORE' };
  }
  if (rule.requireEntityId && !entry.entityId) {
    return { ok: false, code: 'invalidInput', message: 'AUDIT_ENTITY_REQUIRED' };
  }
  const metadata = entry.metadata ?? {};
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_METADATA' };
  }
  let encoded: string;
  try {
    encoded = JSON.stringify(metadata);
  } catch {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_METADATA' };
  }
  if (new TextEncoder().encode(encoded).length > MAX_AUDIT_METADATA_BYTES) {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_METADATA' };
  }
  return { ok: true };
}

/**
 * Validate that the caller may attribute this audit event to the store /
 * entity in the entry. Mirrors the scope checks in `public.log_audit`.
 */
export function validateAuditScope(
  ctx: AuditPolicyContext,
  entry: AuditEntryInput,
): AuditValidation {
  if (!ctx.isActive) {
    return { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
  }
  const rule = getRule(entry.action);
  if (!rule) {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_ACTION' };
  }
  if (entry.entityType !== rule.entityType) {
    return { ok: false, code: 'invalidInput', message: 'INVALID_AUDIT_ENTITY' };
  }
  if (rule.requireEntityId && !entry.entityId) {
    return { ok: false, code: 'invalidInput', message: 'AUDIT_ENTITY_REQUIRED' };
  }
  const storeId = entry.storeId ?? null;
  const entityId = entry.entityId ?? null;
  const canManageStore = (id: string) =>
    ctx.role === 'super_admin' || ctx.managedStoreIds.includes(id);

  switch (rule.scope) {
    case 'self': {
      if (storeId !== null) return { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
      if (entityId !== null && entityId !== ctx.userId) {
        return { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
      }
      return { ok: true };
    }
    case 'global': {
      if (storeId !== null || ctx.role !== 'super_admin') {
        return { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
      }
      return { ok: true };
    }
    case 'store': {
      if (storeId === null || !canManageStore(storeId)) {
        return { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
      }
      return { ok: true };
    }
    case 'task_employee': {
      if (!entityId) return { ok: false, code: 'invalidInput', message: 'AUDIT_ENTITY_REQUIRED' };
      if (storeId !== null && !canManageStore(storeId)) {
        // Employees have no managed stores; the database verifies task
        // ownership and store match inside log_audit.
        return ctx.role === 'employee' ? { ok: true } : { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
      }
      return { ok: true };
    }
    case 'store_or_global_super': {
      if (storeId === null) {
        if (ctx.role !== 'super_admin') {
          return { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
        }
        return { ok: true };
      }
      if (!canManageStore(storeId)) {
        return { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
      }
      return { ok: true };
    }
    case 'system':
    case 'storage': {
      // Only database triggers / the validated storage RPC may write these.
      return { ok: false, code: 'forbidden', message: 'FORBIDDEN' };
    }
  }
}

/** Rows seeded in `public.audit_action_catalog`, for drift tests. */
export const AUDIT_CATALOG_ROWS: ReadonlyArray<{
  action: AuditAction;
  entityType: AuditEntityType;
  scope: AuditScope;
  requireEntityId: boolean;
}> = (Object.entries(AUDIT_ACTIONS) as Array<[AuditAction, AuditRule]>).map(
  ([action, rule]) => ({
    action,
    entityType: rule.entityType,
    scope: rule.scope,
    requireEntityId: Boolean(rule.requireEntityId),
  }),
);
