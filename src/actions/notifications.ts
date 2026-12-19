'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireActionAuth } from '@/lib/auth/action-guards';
import { fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { notificationIdSchema } from '@/lib/validation';

export async function markNotificationReadAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = notificationIdSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAuth();
    const supabase = await createClient();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', parsed.data.id)
      .eq('user_id', ctx.userId);
    if (error) throw error;

    revalidatePath('/notifications');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function markAllNotificationsReadAction(): Promise<ActionResult<undefined>> {
  try {
    const ctx = await requireActionAuth();
    const supabase = await createClient();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', ctx.userId)
      .eq('is_read', false);
    if (error) throw error;

    revalidatePath('/notifications');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function deleteNotificationAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = notificationIdSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAuth();
    const supabase = await createClient();
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', parsed.data.id)
      .eq('user_id', ctx.userId);
    if (error) throw error;

    revalidatePath('/notifications');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
