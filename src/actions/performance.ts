'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { assertActionStoreManage, requireActionAdmin } from '@/lib/auth/action-guards';
import { fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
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
    let storeIds: string[];
    if (parsed.data.storeId) {
      assertActionStoreManage(ctx, parsed.data.storeId);
      storeIds = [parsed.data.storeId];
    } else if (ctx.role === 'super_admin') {
      const supabase = await createClient();
      const { data: stores } = await supabase.from('stores').select('id');
      storeIds = ((stores ?? []) as Array<{ id: string }>).map((s) => s.id);
    } else {
      storeIds = [...ctx.managedStoreIds];
    }

    const supabase = await createClient();
    let records = 0;
    let employees = 0;

    for (const storeId of storeIds) {
      const { data: memberships, error: membershipError } = await supabase
        .from('store_memberships')
        .select('user_id')
        .eq('store_id', storeId)
        .eq('membership_role', 'employee');
      if (membershipError) throw membershipError;

      for (const membership of (memberships ?? []) as Array<{ user_id: string }>) {
        await callRpc<PerformanceRecord>(supabase, 'recalc_employee_performance', {
          p_employee_id: membership.user_id,
          p_store_id: storeId,
          p_start: from,
          p_end: to,
        });
        employees += 1;
        records += 1;
      }
    }

    await supabase.rpc('log_audit', {
      p_action: 'performance.recalculated',
      p_entity_type: 'performance',
      p_entity_id: null,
      p_store_id: parsed.data.storeId ?? null,
      p_metadata: { from, to, employees },
    });

    revalidatePath('/performance');
    revalidatePath('/dashboard');
    return ok({ count: records, employees });
  } catch (error) {
    return toFailure(error);
  }
}
