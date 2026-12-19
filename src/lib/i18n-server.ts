import 'server-only';

import { cookies } from 'next/headers';
import { createTranslator, getDictionary } from '@/i18n';
import { getAuthContext } from '@/lib/auth/guards';
import type { Locale } from '@/lib/types';

export const LOCALE_COOKIE = 'androdex_locale';

/**
 * Server-side translator. Uses the authenticated profile's saved language
 * preference, falling back to the locale cookie (for auth pages) or Uzbek.
 */
export async function getServerI18n() {
  const ctx = await getAuthContext();
  let locale: Locale = 'uz';

  if (ctx?.profile.preferred_language) {
    locale = ctx.profile.preferred_language;
  } else {
    try {
      const store = await cookies();
      const cookieLocale = store.get(LOCALE_COOKIE)?.value;
      if (cookieLocale === 'uz' || cookieLocale === 'ru' || cookieLocale === 'en') {
        locale = cookieLocale;
      }
    } catch {
      // Not in a request scope (e.g. build-time static rendering).
    }
  }

  const dict = getDictionary(locale);
  return { ctx, locale, dict, t: createTranslator(dict) };
}
