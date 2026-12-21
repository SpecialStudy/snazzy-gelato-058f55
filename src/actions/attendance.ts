'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireActionAdmin, requireActionAuth } from '@/lib/auth/action-guards';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { checkInSchema, checkOutSchema, overrideCheckOutSchema } from '@/lib/validation';
import {
  ATTENDANCE_PHOTOS_BUCKET,
  attendancePhotoPath,
  validateSelfieFile,
  type ValidatedFile,
} from '@/lib/storage/paths';
import { discardServerUpload, storeServerUpload } from '@/lib/storage/server-upload';
import { callRpc } from '@/lib/storage/signed';
import type { Attendance } from '@/lib/types';

function nullableNumber(value: FormDataEntryValue | null): number | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : Number.NaN;
}

function readPhoto(formData: FormData, key: string): File | null {
  const value = formData.get(key);
  if (value instanceof File && value.size > 0) return value;
  return null;
}

export async function checkInAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  let uploadedPath: string | null = null;
  let callerSupabase: Awaited<ReturnType<typeof createClient>> | null = null;
  try {
    const ctx = await requireActionAuth();

    const parsed = checkInSchema.safeParse({
      storeId: formData.get('storeId'),
      latitude: nullableNumber(formData.get('latitude')),
      longitude: nullableNumber(formData.get('longitude')),
      notes: typeof formData.get('notes') === 'string' ? formData.get('notes') : '',
    });
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    // Server-verified membership: the caller must belong to this store.
    if (!ctx.memberships.some((m) => m.store_id === data.storeId)) {
      return failure('forbiddenStore');
    }

    const supabase = await createClient();
    callerSupabase = supabase;
    const photo = readPhoto(formData, 'photo');
    if (photo) {
      const validatedPhoto: ValidatedFile = await validateSelfieFile(photo);
      const path = attendancePhotoPath(data.storeId, ctx.userId, validatedPhoto.type);
      await storeServerUpload({
        callerSupabase: supabase,
        bucket: ATTENDANCE_PHOTOS_BUCKET,
        path,
        file: validatedPhoto,
        storeId: data.storeId,
        actorId: ctx.userId,
      });
      uploadedPath = path;
    }

    const row = await callRpc<Attendance>(supabase, 'check_in', {
      p_store_id: data.storeId,
      p_lat: data.latitude,
      p_lng: data.longitude,
      p_photo_path: uploadedPath,
      p_notes: data.notes,
    });
    if (!row || !row.id) throw new Error('ATTENDANCE_NOT_FOUND');

    revalidatePath('/attendance');
    revalidatePath('/dashboard');
    return ok({ id: String(row.id) });
  } catch (error) {
    if (uploadedPath && callerSupabase) {
      await discardServerUpload(callerSupabase, ATTENDANCE_PHOTOS_BUCKET, uploadedPath);
    }
    return toFailure(error);
  }
}

export async function checkOutAction(formData: FormData): Promise<ActionResult<undefined>> {
  let uploadedPath: string | null = null;
  let callerSupabase: Awaited<ReturnType<typeof createClient>> | null = null;
  try {
    const ctx = await requireActionAuth();

    const parsed = checkOutSchema.safeParse({
      attendanceId: formData.get('attendanceId'),
      latitude: nullableNumber(formData.get('latitude')),
      longitude: nullableNumber(formData.get('longitude')),
    });
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const supabase = await createClient();
    callerSupabase = supabase;
    const { data: row, error } = await supabase
      .from('attendance')
      .select('id, employee_id, store_id, check_out_time')
      .eq('id', data.attendanceId)
      .maybeSingle();
    if (error) throw error;
    if (!row) return failure('notFound', 'Attendance record not found');
    if (row.employee_id !== ctx.userId) return failure('forbidden');
    if (row.check_out_time) return failure('invalidState', 'You have already checked out today');

    const photo = readPhoto(formData, 'photo');
    if (photo) {
      const validatedPhoto: ValidatedFile = await validateSelfieFile(photo);
      const path = attendancePhotoPath(row.store_id as string, ctx.userId, validatedPhoto.type);
      await storeServerUpload({
        callerSupabase: supabase,
        bucket: ATTENDANCE_PHOTOS_BUCKET,
        path,
        file: validatedPhoto,
        storeId: row.store_id as string,
        actorId: ctx.userId,
      });
      uploadedPath = path;
    }

    const updated = await callRpc<Attendance>(supabase, 'check_out', {
      p_attendance_id: data.attendanceId,
      p_lat: data.latitude,
      p_lng: data.longitude,
      p_photo_path: uploadedPath,
    });
    if (!updated || !updated.id) throw new Error('ATTENDANCE_NOT_FOUND');

    revalidatePath('/attendance');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    if (uploadedPath && callerSupabase) {
      await discardServerUpload(callerSupabase, ATTENDANCE_PHOTOS_BUCKET, uploadedPath);
    }
    return toFailure(error);
  }
}

/**
 * Explicit, audited administrator exception for closing an attendance shift
 * when the employee cannot complete a geofenced self check-out (e.g. device
 * lost, GPS unavailable on site, emergency evacuation). Only super admins and
 * the store's admin may call this, never for their own attendance, always with
 * a documented reason; the override_check_out() RPC writes the immutable audit
 * entry itself.
 */
export async function overrideCheckOutAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = overrideCheckOutSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAdmin();
    if (ctx.role !== 'super_admin' && ctx.managedStoreIds.length === 0) {
      return failure('forbidden');
    }

    const supabase = await createClient();
    const { data: record, error } = await supabase
      .from('attendance')
      .select('id, employee_id, store_id, check_out_time')
      .eq('id', parsed.data.attendanceId)
      .maybeSingle();
    if (error) throw error;
    if (!record) return failure('notFound', 'Attendance record not found');
    if (record.employee_id === ctx.userId) {
      return failure('forbidden', 'You cannot override your own attendance');
    }
    if (ctx.role !== 'super_admin' && !ctx.managedStoreIds.includes(record.store_id as string)) {
      return failure('forbiddenStore');
    }
    if (record.check_out_time) {
      return failure('invalidState', 'Attendance is already checked out');
    }

    const updated = await callRpc<Attendance>(supabase, 'override_check_out', {
      p_attendance_id: parsed.data.attendanceId,
      p_reason: parsed.data.reason,
      p_lat: parsed.data.latitude,
      p_lng: parsed.data.longitude,
    });
    if (!updated || !updated.id) throw new Error('ATTENDANCE_NOT_FOUND');

    revalidatePath('/attendance');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
