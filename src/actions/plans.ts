'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { assertActionStoreManage, requireActionAdmin } from '@/lib/auth/action-guards';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { planIdSchema, planSchema } from '@/lib/validation';

export async function savePlanAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = planSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionAdmin();
    assertActionStoreManage(ctx, data.storeId);

    const supabase = await createClient();

    if (data.employeeId) {
      const { data: membership } = await supabase
        .from('store_memberships')
        .select('id')
        .eq('store_id', data.storeId)
        .eq('user_id', data.employeeId)
        .eq('membership_role', 'employee')
        .maybeSingle();
      if (!membership) {
        return failure('invalidInput', 'Employee is not a member of this store', {
          employeeId: ['Select an employee of this store'],
        });
      }
    }

    const row = {
      store_id: data.storeId,
      employee_id: data.employeeId ?? null,
      title: data.title,
      description: data.description,
      period_type: data.periodType,
      target_value: data.targetValue,
      actual_value: data.actualValue,
      start_date: data.startDate,
      end_date: data.endDate,
    };

    if (data.id) {
      const { data: existing } = await supabase
        .from('plans')
        .select('id, store_id')
        .eq('id', data.id)
        .maybeSingle();
      if (!existing) return failure('notFound', 'Plan not found');
      assertActionStoreManage(ctx, existing.store_id as string);

      const { error } = await supabase.from('plans').update(row).eq('id', data.id);
      if (error) throw error;

      await supabase.rpc('log_audit', {
        p_action: 'plan.updated',
        p_entity_type: 'plan',
        p_entity_id: data.id,
        p_store_id: data.storeId,
        p_metadata: { period_type: data.periodType },
      });

      revalidatePath('/plans');
      revalidatePath('/dashboard');
      return ok({ id: data.id });
    }

    const { data: created, error } = await supabase
      .from('plans')
      .insert({ ...row, created_by: ctx.userId })
      .select('id')
      .single();
    if (error) throw error;

    await supabase.rpc('log_audit', {
      p_action: 'plan.created',
      p_entity_type: 'plan',
      p_entity_id: created.id,
      p_store_id: data.storeId,
      p_metadata: { period_type: data.periodType, employee_id: data.employeeId ?? null },
    });

    revalidatePath('/plans');
    revalidatePath('/dashboard');
    return ok({ id: created.id as string });
  } catch (error) {
    return toFailure(error);
  }
}

export async function deletePlanAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = planIdSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAdmin();
    const supabase = await createClient();

    const { data: existing } = await supabase
      .from('plans')
      .select('id, store_id')
      .eq('id', parsed.data.id)
      .maybeSingle();
    if (!existing) return failure('notFound', 'Plan not found');
    assertActionStoreManage(ctx, existing.store_id as string);

    const { error } = await supabase.from('plans').delete().eq('id', parsed.data.id);
    if (error) throw error;

    await supabase.rpc('log_audit', {
      p_action: 'plan.deleted',
      p_entity_type: 'plan',
      p_entity_id: parsed.data.id,
      p_store_id: existing.store_id as string,
      p_metadata: {},
    });

    revalidatePath('/plans');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
