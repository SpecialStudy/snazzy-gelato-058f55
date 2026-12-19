'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireActionSuperAdmin } from '@/lib/auth/action-guards';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { storeSchema, storeStatusSchema, uuidField } from '@/lib/validation';
import { z } from 'zod';

const storeUpdateSchema = storeSchema.safeExtend({ id: uuidField });

function toRow(input: z.output<typeof storeSchema>) {
  return {
    name: input.name,
    address: input.address,
    phone: input.phone,
    timezone: input.timezone,
    latitude: input.latitude,
    longitude: input.longitude,
    geofence_radius_m: input.geofenceRadius,
    work_start_time: input.workStart,
    work_end_time: input.workEnd,
    is_active: input.isActive,
  };
}

export async function createStoreAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = storeSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    await requireActionSuperAdmin();
    const supabase = await createClient();

    // Normalise time to HH:MM:SS so Postgres `time` comparisons are consistent.
    const row = toRow(parsed.data);
    const { data, error } = await supabase
      .from('stores')
      .insert({
        ...row,
        work_start_time: `${row.work_start_time}:00`,
        work_end_time: `${row.work_end_time}:00`,
      })
      .select('id')
      .single();
    if (error) throw error;

    revalidatePath('/stores');
    revalidatePath('/dashboard');
    return ok({ id: data.id as string });
  } catch (error) {
    return toFailure(error);
  }
}

export async function updateStoreAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = storeUpdateSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    await requireActionSuperAdmin();
    const supabase = await createClient();

    const existing = await supabase
      .from('stores')
      .select('id')
      .eq('id', parsed.data.id)
      .maybeSingle();
    if (!existing.data) return failure('notFound', 'Store not found');

    const row = toRow(parsed.data);
    const { error } = await supabase
      .from('stores')
      .update({
        ...row,
        work_start_time: `${row.work_start_time}:00`,
        work_end_time: `${row.work_end_time}:00`,
      })
      .eq('id', parsed.data.id);
    if (error) throw error;

    revalidatePath('/stores');
    revalidatePath(`/stores/${parsed.data.id}`);
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function setStoreStatusAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = storeStatusSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    await requireActionSuperAdmin();
    const supabase = await createClient();

    const { error } = await supabase
      .from('stores')
      .update({ is_active: parsed.data.isActive })
      .eq('id', parsed.data.storeId);
    if (error) throw error;

    revalidatePath('/stores');
    revalidatePath(`/stores/${parsed.data.storeId}`);
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
