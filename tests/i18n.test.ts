import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  createTranslator,
  dictionaries,
  getDictionary,
  interpolate,
  isLocale,
  translate,
  type Dictionary,
} from '@/i18n';

function flatten(value: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (!value || typeof value !== 'object') return out;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'string') out[path] = child;
    else Object.assign(out, flatten(child, path));
  }
  return out;
}

const enFlat = flatten(dictionaries.en);

describe('i18n dictionaries', () => {
  it('has identical key sets across uz, ru and en', () => {
    for (const locale of ['uz', 'ru'] as const) {
      const flat = flatten(dictionaries[locale]);
      expect(Object.keys(flat).sort(), `${locale} keys`).toEqual(Object.keys(enFlat).sort());
      for (const [key, value] of Object.entries(flat)) {
        expect(value.trim().length, `${locale}.${key} is empty`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps interpolation placeholders consistent in every locale', () => {
    const placeholders = (value: string) => (value.match(/\{(\w+)\}/g) ?? []).sort();
    for (const locale of ['uz', 'ru'] as const) {
      const flat = flatten(dictionaries[locale]);
      for (const [key, enValue] of Object.entries(enFlat)) {
        expect(placeholders(flat[key] ?? ''), `${locale}.${key}`).toEqual(placeholders(enValue));
      }
    }
  });
});

describe('translation helpers', () => {
  it('recognizes supported locales', () => {
    expect(isLocale('uz')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('de')).toBe(false);
    expect(DEFAULT_LOCALE).toBe('uz');
  });

  it('interpolates variables and leaves unknown ones intact', () => {
    expect(interpolate('Rows: {count} of {total}', { count: 3 })).toBe('Rows: 3 of {total}');
    expect(interpolate('No variables')).toBe('No variables');
  });

  it('falls back to English and then the key', () => {
    const dict = { common: { save: 'Saqlash' } } as unknown as Dictionary;
    expect(translate(dict, 'common.save')).toBe('Saqlash');
    expect(translate(dict, 'common.cancel')).toBe(dictionaries.en.common.cancel);
    expect(translate(dict, 'does.not.exist')).toBe('does.not.exist');
    expect(createTranslator(dict)('common.save')).toBe('Saqlash');
  });

  it('returns the requested dictionary or falls back to the default', () => {
    expect(getDictionary('ru')).toBe(dictionaries.ru);
    expect(getDictionary('en')).toBe(dictionaries.en);
  });
});
