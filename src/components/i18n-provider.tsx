'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import {
  createTranslator,
  type Dictionary,
  type TranslationKey,
  type Translator,
} from '@/i18n';
import type { Locale } from '@/lib/types';

interface I18nContextValue {
  locale: Locale;
  dict: Dictionary;
  t: Translator;
}

const fallbackDict = {
  common: { loading: 'Loading…', error: 'Error' },
} as unknown as Dictionary;
const fallbackT = createTranslator(fallbackDict);

const I18nContext = createContext<I18nContextValue>({
  locale: 'uz',
  dict: fallbackDict,
  t: fallbackT,
});

export function I18nProvider({
  locale,
  dictionary,
  children,
}: {
  locale: Locale;
  dictionary: Dictionary;
  children: ReactNode;
}) {
  const value = useMemo<I18nContextValue>(
    () => ({ locale, dict: dictionary, t: createTranslator(dictionary) }),
    [locale, dictionary],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

/**
 * Resolve a server action failure into a localized message. Known error codes
 * are looked up in the dictionary; anything else falls back to the safe
 * server-provided message.
 */
export function resolveActionError(
  t: Translator,
  failure: { code: string; message: string },
): string {
  const map: Record<string, TranslationKey> = {
    unauthorized: 'errors.unauthorized',
    forbidden: 'errors.forbidden',
    notFound: 'errors.notFound',
    invalidInput: 'errors.invalidInput',
    invalidState: 'errors.invalidState',
    invalidTransition: 'errors.invalidTransition',
    missingEnv: 'errors.missingEnv',
    serviceRoleMissing: 'errors.serviceRoleMissing',
    alreadyCheckedIn: 'errors.alreadyCheckedIn',
    outsideGeofence: 'errors.outsideGeofence',
    locationRequired: 'errors.locationRequired',
    uploadInvalidType: 'errors.uploadInvalidType',
    uploadTooLarge: 'errors.uploadTooLarge',
    uploadFailed: 'errors.uploadFailed',
    taskNotFound: 'errors.taskNotFound',
    forbiddenStore: 'errors.forbiddenStore',
  };
  const key = map[failure.code];
  if (key) return t(key);
  return failure.message || t('errors.generic');
}
