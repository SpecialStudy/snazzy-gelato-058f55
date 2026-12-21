'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { assertActionStoreManage, requireActionAdmin } from '@/lib/auth/action-guards';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { computeAdjustmentAmount } from '@/lib/domain';
import {
  adjustmentProposalSchema,
  adjustmentReviewSchema,
  ruleIdSchema,
  ruleSchema,
} from '@/lib/validation';
import { callRpc } from '@/lib/storage/signed';
import type { BonusPenaltyRecord, BonusPenaltyRule } from '@/lib/types';

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** Returns an error action when the store does not exist or is inactive. */
async function checkStoreActive(
  supabase: ServerClient,
  storeId: string,
): Promise<ActionResult<never> | null> {
  const { data: store, error } = await supabase
    .from('stores')
    .select('id, is_active')
    .eq('id', storeId)
    .maybeSingle();
  if (error) throw error;
  if (!store) return failure('notFound', 'Store not found');
  if (!store.is_active) return failure('invalidState', 'This store is inactive');
  return null;
}

/**
 * Rule mutations are audited at the database boundary by triggers on
 * `bonus_penalty_rules` (migration 0008), so this action must not also call
 * `log_audit` — that would produce a duplicate audit row.
 */
export async function saveRuleAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = ruleSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionAdmin();
    if (data.storeId) {
      assertActionStoreManage(ctx, data.storeId);
    } else if (ctx.role !== 'super_admin') {
      return failure('forbiddenStore', 'Select one of your stores', {
        storeId: ['Select a store'],
      });
    }

    const supabase = await createClient();
    if (data.storeId) {
      const storeProblem = await checkStoreActive(supabase, data.storeId);
      if (storeProblem) return storeProblem;
    }

    const row = {
      store_id: data.storeId,
      name: data.name,
      rule_type: data.ruleType,
      calculation_type: data.calculationType,
      amount: data.amount,
      metric: data.metric,
      threshold: data.threshold,
      is_active: data.isActive,
    };

    if (data.id) {
      const { data: existing, error: existingError } = await supabase
        .from('bonus_penalty_rules')
        .select('id, store_id')
        .eq('id', data.id)
        .maybeSingle();
      if (existingError) throw existingError;
      if (!existing) return failure('notFound', 'Rule not found');
      if (existing.store_id) {
        assertActionStoreManage(ctx, existing.store_id as string);
        if (existing.store_id !== data.storeId) {
          return failure('invalidInput', 'Rules cannot be moved between stores', {
            storeId: ['Rules cannot be moved between stores'],
          });
        }
      } else if (ctx.role !== 'super_admin') {
        return failure('forbidden');
      }

      const { data: updated, error } = await supabase
        .from('bonus_penalty_rules')
        .update(row)
        .eq('id', data.id)
        .select('id');
      if (error) throw error;
      if (!updated || updated.length !== 1) {
        return failure('invalidState', 'Rule could not be updated');
      }
      revalidatePath('/bonuses');
      return ok({ id: data.id });
    }

    const { data: created, error } = await supabase
      .from('bonus_penalty_rules')
      .insert({ ...row, created_by: ctx.userId })
      .select('id')
      .single();
    if (error) throw error;
    if (!created) throw new Error('RULE_CREATE_FAILED');
    revalidatePath('/bonuses');
    return ok({ id: created.id as string });
  } catch (error) {
    return toFailure(error);
  }
}

export async function deleteRuleAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = ruleIdSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAdmin();
    const supabase = await createClient();

    const { data: existing, error: existingError } = await supabase
      .from('bonus_penalty_rules')
      .select('id, store_id, name')
      .eq('id', parsed.data.id)
      .maybeSingle();
    if (existingError) throw existingError;
    if (!existing) return failure('notFound', 'Rule not found');
    if (existing.store_id) {
      assertActionStoreManage(ctx, existing.store_id as string);
    } else if (ctx.role !== 'super_admin') {
      return failure('forbidden');
    }

    const { data: deleted, error } = await supabase
      .from('bonus_penalty_rules')
      .delete()
      .eq('id', parsed.data.id)
      .select('id');
    if (error) throw error;
    if (!deleted || deleted.length !== 1) {
      return failure('notFound', 'Rule could not be deleted');
    }
    revalidatePath('/bonuses');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

/**
 * Administrators create bonus/penalty PROPOSALS. Amounts are computed from the
 * selected rule (or entered manually) and stored as `proposed`; they never
 * change payroll and require a separate approval. Audit rows come from the
 * `bonus_penalty_records` trigger.
 */
export async function proposeAdjustmentAction(
  input: unknown,
): Promise<ActionResult<{ id: string; amount: number }>> {
  try {
    const parsed = adjustmentProposalSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionAdmin();
    assertActionStoreManage(ctx, data.storeId);
    const supabase = await createClient();

    const storeProblem = await checkStoreActive(supabase, data.storeId);
    if (storeProblem) return storeProblem;

    // Employee must be an active employee of the store being adjusted.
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

    let rule: BonusPenaltyRule | null = null;
    if (data.ruleId) {
      const { data: ruleRow, error: ruleError } = await supabase
        .from('bonus_penalty_rules')
        .select('*')
        .eq('id', data.ruleId)
        .maybeSingle();
      if (ruleError) throw ruleError;
      if (!ruleRow) return failure('notFound', 'Rule not found');
      rule = ruleRow as BonusPenaltyRule;
      if (!rule.is_active) return failure('invalidState', 'This rule is inactive');
      if (rule.store_id && rule.store_id !== data.storeId) {
        return failure('invalidInput', 'Rule belongs to a different store', {
          ruleId: ['Select a rule for this store'],
        });
      }
    }

    let amount: number;
    if (rule) {
      amount = computeAdjustmentAmount({
        calculationType: rule.calculation_type,
        amount: Number(rule.amount),
        count: data.count ?? 1,
        base: data.baseAmount ?? 0,
      });
    } else {
      if (data.amount === undefined) {
        return failure('invalidInput', 'Enter an amount or choose a rule', {
          amount: ['Enter an amount or choose a rule'],
        });
      }
      amount = Math.round(data.amount * 100) / 100;
    }

    const { data: created, error } = await supabase
      .from('bonus_penalty_records')
      .insert({
        employee_id: data.employeeId,
        store_id: data.storeId,
        rule_id: rule?.id ?? null,
        amount,
        reason: data.reason,
        status: 'proposed',
        created_by: ctx.userId,
      })
      .select('id')
      .single();
    if (error) throw error;
    if (!created) throw new Error('ADJUSTMENT_CREATE_FAILED');

    revalidatePath('/bonuses');
    return ok({ id: created.id as string, amount });
  } catch (error) {
    return toFailure(error);
  }
}

export async function reviewAdjustmentAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = adjustmentReviewSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAdmin();
    const supabase = await createClient();

    const { data: record, error: recordError } = await supabase
      .from('bonus_penalty_records')
      .select('id, store_id, status')
      .eq('id', parsed.data.recordId)
      .maybeSingle();
    if (recordError) throw recordError;
    if (!record) return failure('notFound', 'Adjustment not found');
    assertActionStoreManage(ctx, record.store_id as string);
    if (record.status !== 'proposed') {
      return failure('invalidState', 'This proposal has already been decided');
    }

    // Decisions must go through the SECURITY DEFINER RPC: it enforces the
    // proposed -> approved/rejected state machine, separation of duties
    // (never self-approval), a documented reason and immutable audit trail.
    const reviewed = await callRpc<BonusPenaltyRecord>(supabase, 'review_bonus_record', {
      p_record_id: parsed.data.recordId,
      p_decision: parsed.data.decision,
      p_reason: parsed.data.reason,
    });
    if (!reviewed || !reviewed.id) throw new Error('ADJUSTMENT_NOT_FOUND');

    revalidatePath('/bonuses');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
