'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireActionAuth } from '@/lib/auth/action-guards';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { checkInSchema, checkOutSchema } from '@/lib/validation';
import {
  ATTENDANCE_PHOTOS_BUCKET,
  attendancePhotoPath,
  validateSelfieFile,
  type ValidatedFile,
} from '@/lib/storage/paths';
import { callRpc, removeObject, uploadObject } from '@/lib/storage/signed';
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
    const photo = readPhoto(formData, 'photo');
    let validatedPhoto: ValidatedFile | null = null;
    if (photo) {
      validatedPhoto = await validateSelfieFile(photo);
      uploadedPath = attendancePhotoPath(data.storeId, ctx.userId, validatedPhoto.type);
      await uploadObject(supabase, ATTENDANCE_PHOTOS_BUCKET, uploadedPath, validatedPhoto);
    }

    const row = await callRpc<Attendance>(supabase, 'check_in', {
      p_store_id: data.storeId,
      p_lat: data.latitude,
      p_lng: data.longitude,
      p_photo_path: uploadedPath,
      p_notes: data.notes,
    });

    revalidatePath('/attendance');
    revalidatePath('/dashboard');
    return ok({ id: String(row.id) });
  } catch (error) {
    if (uploadedPath) {
      try {
        const supabase = await createClient();
        await removeObject(supabase, ATTENDANCE_PHOTOS_BUCKET, uploadedPath);
      } catch {
        // best-effort cleanup
      }
    }
    return toFailure(error);
  }
}

export async function checkOutAction(formData: FormData): Promise<ActionResult<undefined>> {
  let uploadedPath: string | null = null;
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
      const validatedPhoto = await validateSelfieFile(photo);
      uploadedPath = attendancePhotoPath(row.store_id as string, ctx.userId, validatedPhoto.type);
      await uploadObject(supabase, ATTENDANCE_PHOTOS_BUCKET, uploadedPath, validatedPhoto);
    }

    await callRpc<Attendance>(supabase, 'check_out', {
      p_attendance_id: data.attendanceId,
      p_lat: data.latitude,
      p_lng: data.longitude,
      p_photo_path: uploadedPath,
    });

    revalidatePath('/attendance');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    if (uploadedPath) {
      try {
        const supabase = await createClient();
        await removeObject(supabase, ATTENDANCE_PHOTOS_BUCKET, uploadedPath);
      } catch {
        // best-effort cleanup
      }
    }
    return toFailure(error);
  }
}
