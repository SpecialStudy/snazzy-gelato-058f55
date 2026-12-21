'use server';

import { createClient } from '@/lib/supabase/server';
import { getSiteUrl } from '@/lib/auth/site-url';
import { loginSchema, forgotPasswordSchema, passwordSchema } from '@/lib/validation';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { sanitizeNextPath } from '@/lib/redirect';

export async function signInAction(
  input: unknown,
  next?: string,
): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return failure('invalidCredentials', 'Invalid email or password');
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('is_active')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!profile || !profile.is_active) {
      await supabase.auth.signOut();
      return failure('accountDeactivated', 'Your account is deactivated');
    }

    return ok({ redirectTo: sanitizeNextPath(next ?? null) });
  } catch (error) {
    return toFailure(error);
  }
}

export async function requestPasswordResetAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = forgotPasswordSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const supabase = await createClient();

    // Trusted configuration only: in production a missing/invalid
    // NEXT_PUBLIC_SITE_URL fails closed instead of trusting Host /
    // X-Forwarded-Host headers (which an attacker can spoof).
    const base = getSiteUrl();

    // Always report success to avoid leaking whether the email exists.
    await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${base}/auth/callback?next=/reset-password`,
    });

    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function updatePasswordAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = passwordSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return failure('resetInvalidLink', 'Reset link is invalid or expired');
    }

    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) {
      return failure('validation', error.message);
    }

    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
