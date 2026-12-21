'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { assertActionStoreManage, requireActionAdmin } from '@/lib/auth/action-guards';
import { logAudit } from '@/lib/audit';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { performanceQuerySchema } from '@/lib/validation';
import { callRpc } from '@/lib/storage/signed';
import type { PerformanceRecord } from '@/lib/types';

export async function recalculatePerformanceAction(
  input: unknown,
): Promise<ActionResult<{ count: number; employees: number }>> {
  try {
    const parsed = performanceQuerySchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const { from, to } = parsed.data;

    const ctx = await requireActionAdmin();
    const supabase = await createClient();
    let storeIds: string[];
    if (parsed.data.storeId) {
      assertActionStoreManage(ctx, parsed.data.storeId);
      storeIds = [parsed.data.storeId];
    } else if (ctx.role === 'super_admin') {
      const { data: stores, error: storesError } = await supabase
        .from('stores')
        .select('id')
        .order('id');
      if (storesError) throw storesError;
      storeIds = ((stores ?? []) as Array<{ id: string }>).map((s) => s.id);
    } else {
      // Store admins recalculate only the stores they manage; the audit entry
      // is written per store so the "All stores" mode is never unaudited.
      if (ctx.managedStoreIds.length === 0) return failure('forbiddenStore');
      storeIds = [...ctx.managedStoreIds];
    }

    let records = 0;
    let employees = 0;

    for (const storeId of storeIds) {
      // Re-assert scope for every store, including the all-stores branches.
      assertActionStoreManage(ctx, storeId);

      const { data: memberships, error: membershipError } = await supabase
        .from('store_memberships')
        .select('user_id')
        .eq('store_id', storeId)
        .eq('membership_role', 'employee');
      if (membershipError) throw membershipError;

      const storeMemberIds = ((memberships ?? []) as Array<{ user_id: string }>).map(
        (m) => m.user_id,
      );
      for (const employeeId of storeMemberIds) {
        const record = await callRpc<PerformanceRecord>(supabase, 'recalc_employee_performance', {
          p_employee_id: employeeId,
          p_store_id: storeId,
          p_start: from,
          p_end: to,
        });
        if (!record || !record.employee_id) {
          throw new Error('PERFORMANCE_RECALC_FAILED');
        }
        employees += 1;
        records += 1;
      }

      await logAudit(supabase, ctx, {
        action: 'performance.recalculated',
        entityType: 'performance',
        entityId: null,
        storeId,
        metadata: { from, to, employees: storeMemberIds.length },
      });
    }

    revalidatePath('/performance');
    revalidatePath('/dashboard');
    return ok({ count: records, employees });
  } catch (error) {
    return toFailure(error);
  }
}
