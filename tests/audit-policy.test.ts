import { describe, expect, it } from 'vitest';
import {
  AUDIT_ACTIONS,
  AUDIT_CATALOG_ROWS,
  AUDIT_ENTITY_TYPES,
  MAX_AUDIT_METADATA_BYTES,
  validateAuditEntry,
  validateAuditScope,
  type AuditPolicyContext,
} from '@/lib/audit-policy';

const UID = '44444444-4444-4444-8444-444444444444';
const OTHER = '55555555-5555-4555-8555-555555555555';
const STORE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STORE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TASK = 'c0000000-0000-4000-8000-000000000001';

function ctx(overrides: Partial<AuditPolicyContext> = {}): AuditPolicyContext {
  return {
    userId: UID,
    role: 'employee',
    managedStoreIds: [],
    isActive: true,
    ...overrides,
  };
}

describe('audit action catalog', () => {
  it('keeps every rule internally consistent', () => {
    for (const [action, rule] of Object.entries(AUDIT_ACTIONS)) {
      expect(action, 'action must be trimmed').toBe(action.trim());
      expect(AUDIT_ENTITY_TYPES).toContain(rule.entityType);
      expect([
        'self',
        'global',
        'store',
        'task_employee',
        'store_or_global_super',
        'system',
        'storage',
      ]).toContain(rule.scope);
    }
  });

  it('exposes one drift row per catalogued action without duplicates', () => {
    expect(AUDIT_CATALOG_ROWS).toHaveLength(Object.keys(AUDIT_ACTIONS).length);
    const actions = AUDIT_CATALOG_ROWS.map((row) => row.action);
    expect(new Set(actions).size).toBe(actions.length);
    const taskCreated = AUDIT_CATALOG_ROWS.find((row) => row.action === 'task.created');
    expect(taskCreated).toEqual({
      action: 'task.created',
      entityType: 'task',
      scope: 'store',
      requireEntityId: true,
    });
  });
});

describe('validateAuditEntry', () => {
  it('accepts a catalogued entry', () => {
    expect(
      validateAuditEntry({
        action: 'task.approved',
        entityType: 'task',
        entityId: TASK,
        storeId: STORE_A,
      }),
    ).toEqual({ ok: true });
  });

  it('rejects uncatalogued actions and entity mismatches', () => {
    expect(
      validateAuditEntry({ action: 'attendance.forged', entityType: 'attendance' }),
    ).toMatchObject({ ok: false, message: 'INVALID_AUDIT_ACTION' });
    expect(
      validateAuditEntry({ action: 'task.approved', entityType: 'profile', entityId: TASK }),
    ).toMatchObject({ ok: false, message: 'INVALID_AUDIT_ENTITY' });
  });

  it('requires a UUID entity id and enforces catalog requirements', () => {
    expect(
      validateAuditEntry({ action: 'task.approved', entityType: 'task', entityId: 'not-a-uuid' }),
    ).toMatchObject({ ok: false, message: 'INVALID_AUDIT_ENTITY_ID' });
    expect(
      validateAuditEntry({ action: 'task.approved', entityType: 'task', storeId: STORE_A }),
    ).toMatchObject({ ok: false, message: 'AUDIT_ENTITY_REQUIRED' });
    expect(
      validateAuditEntry({ action: 'task.approved', entityType: 'task', entityId: TASK, storeId: 'x' }),
    ).toMatchObject({ ok: false, message: 'INVALID_AUDIT_STORE' });
  });

  it('rejects non-object and oversized metadata', () => {
    expect(
      validateAuditEntry({
        action: 'profile.updated',
        entityType: 'profile',
        entityId: UID,
        metadata: [] as unknown as Record<string, unknown>,
      }),
    ).toMatchObject({ ok: false, message: 'INVALID_AUDIT_METADATA' });
    expect(
      validateAuditEntry({
        action: 'profile.updated',
        entityType: 'profile',
        entityId: UID,
        metadata: { pad: 'x'.repeat(MAX_AUDIT_METADATA_BYTES + 1) },
      }),
    ).toMatchObject({ ok: false, message: 'INVALID_AUDIT_METADATA' });
  });
});

describe('validateAuditScope', () => {
  it('allows self-service profile events only for the caller', () => {
    expect(
      validateAuditScope(ctx(), { action: 'profile.updated', entityType: 'profile', entityId: UID }),
    ).toEqual({ ok: true });
    expect(
      validateAuditScope(ctx(), { action: 'profile.updated', entityType: 'profile', entityId: OTHER }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
    expect(
      validateAuditScope(ctx(), {
        action: 'profile.updated',
        entityType: 'profile',
        entityId: UID,
        storeId: STORE_A,
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('reserves global events for active super admins', () => {
    expect(
      validateAuditScope(ctx({ role: 'super_admin' }), {
        action: 'settings.updated',
        entityType: 'system_settings',
      }),
    ).toEqual({ ok: true });
    expect(
      validateAuditScope(ctx({ role: 'store_admin', managedStoreIds: [STORE_A] }), {
        action: 'settings.updated',
        entityType: 'system_settings',
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('scopes store events to managed stores', () => {
    const admin = ctx({ role: 'store_admin', managedStoreIds: [STORE_A] });
    expect(
      validateAuditScope(admin, {
        action: 'performance.recalculated',
        entityType: 'performance',
        storeId: STORE_A,
      }),
    ).toEqual({ ok: true });
    expect(
      validateAuditScope(admin, {
        action: 'performance.recalculated',
        entityType: 'performance',
        storeId: STORE_B,
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
    expect(
      validateAuditScope(admin, { action: 'performance.recalculated', entityType: 'performance' }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('lets employees log own task workflow events; managers need their store', () => {
    expect(
      validateAuditScope(ctx(), {
        action: 'task.accepted',
        entityType: 'task',
        entityId: TASK,
        storeId: STORE_A,
      }),
    ).toEqual({ ok: true });
    expect(
      validateAuditScope(ctx({ role: 'store_admin', managedStoreIds: [STORE_A] }), {
        action: 'task.accepted',
        entityType: 'task',
        entityId: TASK,
        storeId: STORE_B,
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('handles store_or_global_super employee management events', () => {
    expect(
      validateAuditScope(ctx({ role: 'super_admin' }), {
        action: 'employee.created',
        entityType: 'profile',
        entityId: OTHER,
      }),
    ).toEqual({ ok: true });
    expect(
      validateAuditScope(ctx({ role: 'store_admin', managedStoreIds: [STORE_A] }), {
        action: 'employee.created',
        entityType: 'profile',
        entityId: OTHER,
        storeId: STORE_A,
      }),
    ).toEqual({ ok: true });
    expect(
      validateAuditScope(ctx({ role: 'store_admin', managedStoreIds: [STORE_A] }), {
        action: 'employee.created',
        entityType: 'profile',
        entityId: OTHER,
        storeId: STORE_B,
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
    expect(
      validateAuditScope(ctx({ role: 'store_admin', managedStoreIds: [STORE_A] }), {
        action: 'employee.created',
        entityType: 'profile',
        entityId: OTHER,
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('never lets clients write trigger-only system or storage events', () => {
    for (const action of ['attendance.checked_in', 'store.created'] as const) {
      expect(
        validateAuditScope(ctx({ role: 'super_admin' }), {
          action,
          entityType: action === 'store.created' ? 'store' : 'attendance',
          entityId: TASK,
          storeId: STORE_A,
        }),
      ).toMatchObject({ ok: false, code: 'forbidden' });
    }
    expect(
      validateAuditScope(ctx({ role: 'super_admin' }), {
        action: 'storage.uploaded',
        entityType: 'storage_object',
        storeId: STORE_A,
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('rejects inactive users before any scope check', () => {
    expect(
      validateAuditScope(ctx({ isActive: false }), {
        action: 'profile.updated',
        entityType: 'profile',
        entityId: UID,
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });
});
