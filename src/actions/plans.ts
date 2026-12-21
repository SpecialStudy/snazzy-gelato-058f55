'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { assertActionStoreManage, requireActionAdmin } from '@/lib/auth/action-guards';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { planIdSchema, planSchema } from '@/lib/validation';

/**
 * Plan mutations are audited at the database boundary by the
 * `plans_audit` trigger (migration 20260101000800), which records
 * plan.created / plan.updated / plan.deleted with the real actor and store.
 * Do not call log_audit here as well or every change would be recorded twice.
 */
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

    const { data: store } = await supabase
      .from('stores')
      .select('id, is_active')
      .eq('id', data.storeId)
      .maybeSingle();
    if (!store) return failure('notFound', 'Store not found');
    if (!store.is_active) {
      return failure('invalidState', 'Cannot save plans for an inactive store');
    }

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
      const { data: employeeProfile } = await supabase
        .from('profiles')
        .select('role, is_active')
        .eq('id', data.employeeId)
        .maybeSingle();
      if (!employeeProfile || employeeProfile.role !== 'employee' || !employeeProfile.is_active) {
        return failure('invalidInput', 'Employee account is not active', {
          employeeId: ['Select an active employee of this store'],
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
      if (existing.store_id !== data.storeId) {
        return failure('invalidInput', 'Plans cannot be moved between stores', {
          storeId: ['Plans cannot be moved between stores'],
        });
      }

      const { data: updated, error } = await supabase
        .from('plans')
        .update(row)
        .eq('id', data.id)
        .select('id');
      if (error) throw error;
      if (!updated || updated.length !== 1) {
        return failure('invalidState', 'Plan could not be updated');
      }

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
    if (!created) throw new Error('PLAN_CREATE_FAILED');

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

    const { data: existing, error: existingError } = await supabase
      .from('plans')
      .select('id, store_id')
      .eq('id', parsed.data.id)
      .maybeSingle();
    if (existingError) throw existingError;
    if (!existing) return failure('notFound', 'Plan not found');
    assertActionStoreManage(ctx, existing.store_id as string);

    const { data: deleted, error } = await supabase
      .from('plans')
      .delete()
      .eq('id', parsed.data.id)
      .select('id');
    if (error) throw error;
    if (!deleted || deleted.length !== 1) {
      return failure('notFound', 'Plan could not be deleted');
    }

    revalidatePath('/plans');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
