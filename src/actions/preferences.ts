'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guards';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import {
  localeOnlySchema,
  preferencesSchema,
  profileSchema,
  themeOnlySchema,
} from '@/lib/validation';
import { LOCALE_COOKIE } from '@/lib/i18n-server';
import type { Locale } from '@/lib/types';

async function writeLocaleCookie(locale: Locale) {
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}

export async function updateLocaleAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = localeOnlySchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await getAuthContext();
    if (!ctx) return failure('unauthorized', 'Not signed in');

    const supabase = await createClient();
    const { error } = await supabase
      .from('profiles')
      .update({ preferred_language: parsed.data.preferredLanguage })
      .eq('id', ctx.userId);
    if (error) throw error;

    await writeLocaleCookie(parsed.data.preferredLanguage);
    revalidatePath('/', 'layout');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function updateThemeAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = themeOnlySchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await getAuthContext();
    if (!ctx) return failure('unauthorized', 'Not signed in');

    const supabase = await createClient();
    const { error } = await supabase
      .from('profiles')
      .update({ theme: parsed.data.theme })
      .eq('id', ctx.userId);
    if (error) throw error;

    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function updatePreferencesAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = preferencesSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await getAuthContext();
    if (!ctx) return failure('unauthorized', 'Not signed in');

    const supabase = await createClient();
    const { error } = await supabase
      .from('profiles')
      .update({
        preferred_language: parsed.data.preferredLanguage,
        theme: parsed.data.theme,
      })
      .eq('id', ctx.userId);
    if (error) throw error;

    await writeLocaleCookie(parsed.data.preferredLanguage);
    revalidatePath('/', 'layout');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function updateProfileAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = profileSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await getAuthContext();
    if (!ctx) return failure('unauthorized', 'Not signed in');

    const supabase = await createClient();
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: parsed.data.fullName, phone: parsed.data.phone })
      .eq('id', ctx.userId);
    if (error) throw error;

    await supabase.rpc('log_audit', {
      p_action: 'profile.updated',
      p_entity_type: 'profile',
      p_entity_id: ctx.userId,
      p_store_id: null,
      p_metadata: {},
    });

    revalidatePath('/', 'layout');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
