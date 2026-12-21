import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthContext } from '@/lib/types';
import { AppError, mapDbError } from '@/lib/errors';
import {
  validateAuditEntry,
  validateAuditScope,
  type AuditAction,
  type AuditEntityType,
} from '@/lib/audit-policy';

export interface AuditEntry {
  action: AuditAction;
  entityType: AuditEntityType;
  entityId?: string | null;
  storeId?: string | null;
  metadata?: Record<string, unknown>;
}

function policyContext(ctx: AuthContext) {
  return {
    userId: ctx.userId,
    role: ctx.role,
    managedStoreIds: ctx.managedStoreIds,
    isActive: ctx.profile.is_active,
  };
}

/**
 * Centralized, fail-closed audit writer.
 *
 * Every caller gets its `log_audit` RPC result checked: an invalid entry,
 * unauthorized store attribution or database failure throws an `AppError`
 * instead of silently dropping the audit trail. Actions that mutate data and
 * then audit will surface the failure to the caller; the mutation must not be
 * reported as a success without its audit row.
 */
export async function logAudit(
  supabase: SupabaseClient,
  ctx: AuthContext,
  entry: AuditEntry,
): Promise<string> {
  const input = {
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    storeId: entry.storeId ?? null,
    metadata: entry.metadata ?? {},
  };

  const shape = validateAuditEntry(input);
  if (!shape.ok) {
    console.error(`[androdex:audit] rejected local entry: ${shape.message}`);
    throw new AppError(shape.code, shape.message);
  }
  const scope = validateAuditScope(policyContext(ctx), input);
  if (!scope.ok) {
    console.error(`[androdex:audit] rejected out-of-scope entry: ${scope.message}`);
    throw new AppError(scope.code, scope.message);
  }

  const { data, error } = await supabase.rpc('log_audit', {
    p_action: entry.action,
    p_entity_type: entry.entityType,
    p_entity_id: entry.entityId ?? null,
    p_store_id: entry.storeId ?? null,
    p_metadata: entry.metadata ?? {},
  });
  if (error) {
    const mapped = mapDbError(error);
    console.error(`[androdex:audit] log_audit failed for ${entry.action}:`, error.message);
    throw new AppError(mapped.code, mapped.message);
  }
  if (typeof data !== 'string' || data.length === 0) {
    console.error(`[androdex:audit] log_audit returned no audit id for ${entry.action}`);
    throw new AppError('generic', 'AUDIT_WRITE_FAILED');
  }
  return data;
}
