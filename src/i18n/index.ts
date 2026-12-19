import type { Locale } from '@/lib/types';
import en from './en';
import ru from './ru';
import uz from './uz';

/** Recursively widens literal dictionary values to `string`. */
type Translated<T> = {
  [K in keyof T]: T[K] extends string ? string : Translated<T[K]>;
};

export type Dictionary = Translated<typeof en>;

type Paths<T> = T extends string
  ? never
  : {
      [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
    }[keyof T & string];

/** Dot-separated key union derived from the English dictionary. */
export type TranslationKey = Paths<typeof en>;

export const dictionaries: Record<Locale, Dictionary> = { en, ru, uz };

export const DEFAULT_LOCALE: Locale = 'uz';

export const LOCALE_LABELS: Record<Locale, string> = {
  uz: "O‘zbekcha",
  ru: 'Русский',
  en: 'English',
};

export function isLocale(value: unknown): value is Locale {
  return value === 'uz' || value === 'ru' || value === 'en';
}

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale] ?? dictionaries[DEFAULT_LOCALE];
}

function lookup(dict: Dictionary, key: string): string | undefined {
  let current: unknown = dict;
  for (const part of key.split('.')) {
    if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    name in vars ? String(vars[name]) : `{${name}}`,
  );
}

/**
 * Translate a key with graceful fallback: requested locale -> English -> key.
 * Pure function so it can be used in server components, actions and tests.
 */
export function translate(
  dict: Dictionary,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const value = lookup(dict, key) ?? lookup(dictionaries.en, key) ?? key;
  return interpolate(value, vars);
}

export type Translator = (key: TranslationKey, vars?: Record<string, string | number>) => string;

export function createTranslator(dict: Dictionary): Translator {
  return (key, vars) => translate(dict, key, vars);
}
