'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireActionAuth } from '@/lib/auth/action-guards';
import { logAudit } from '@/lib/audit';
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

    const ctx = await requireActionAuth();

    const supabase = await createClient();
    const { data: updated, error } = await supabase
      .from('profiles')
      .update({ preferred_language: parsed.data.preferredLanguage })
      .eq('id', ctx.userId)
      .select('id');
    if (error) throw error;
    if (!updated || updated.length !== 1) {
      return failure('notFound', 'Profile not found');
    }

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

    const ctx = await requireActionAuth();

    const supabase = await createClient();
    const { data: updated, error } = await supabase
      .from('profiles')
      .update({ theme: parsed.data.theme })
      .eq('id', ctx.userId)
      .select('id');
    if (error) throw error;
    if (!updated || updated.length !== 1) {
      return failure('notFound', 'Profile not found');
    }

    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function updatePreferencesAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = preferencesSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAuth();

    const supabase = await createClient();
    const { data: updated, error } = await supabase
      .from('profiles')
      .update({
        preferred_language: parsed.data.preferredLanguage,
        theme: parsed.data.theme,
      })
      .eq('id', ctx.userId)
      .select('id');
    if (error) throw error;
    if (!updated || updated.length !== 1) {
      return failure('notFound', 'Profile not found');
    }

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

    const ctx = await requireActionAuth();

    const supabase = await createClient();
    const { data: updated, error } = await supabase
      .from('profiles')
      .update({ full_name: parsed.data.fullName, phone: parsed.data.phone })
      .eq('id', ctx.userId)
      .select('id');
    if (error) throw error;
    if (!updated || updated.length !== 1) {
      return failure('notFound', 'Profile not found');
    }

    await logAudit(supabase, ctx, {
      action: 'profile.updated',
      entityType: 'profile',
      entityId: ctx.userId,
      storeId: null,
      metadata: {},
    });

    revalidatePath('/', 'layout');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
