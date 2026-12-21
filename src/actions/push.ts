'use server';

import { createClient } from '@/lib/supabase/server';
import { requireActionAuth } from '@/lib/auth/action-guards';
import { fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import {
  pushTokenRegistrationSchema,
  pushTokenSchema,
} from '@/lib/push/validation';

/**
 * Register the current Android device's FCM token for the signed-in user.
 * The RPC reassigns an existing token on a shared device to the current user.
 */
export async function registerPushTokenAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = pushTokenRegistrationSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    await requireActionAuth();
    const supabase = await createClient();
    const { error } = await supabase.rpc('register_push_token', {
      p_token: parsed.data.token,
      p_platform: parsed.data.platform,
      p_device_name: parsed.data.deviceName,
    });
    if (error) throw error;

    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

/** Remove this device's token for the signed-in user (called on logout). */
export async function unregisterPushTokenAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = pushTokenSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    await requireActionAuth();
    const supabase = await createClient();
    const { error } = await supabase.rpc('unregister_push_token', {
      p_token: parsed.data.token,
    });
    if (error) throw error;

    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
