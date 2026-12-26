import type { Locale } from '@/lib/types';
import { normalizeTimeZone } from '@/lib/domain';

const INTL_LOCALE: Record<Locale, string> = {
  uz: 'uz-UZ',
  ru: 'ru-RU',
  en: 'en-GB',
};

export const DEFAULT_TIMEZONE = 'Asia/Tashkent';

function intlLocale(locale: Locale): string {
  return INTL_LOCALE[locale] ?? 'en-GB';
}

function safeDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(d.getTime()) ? null : d;
}

const UZ_MONTHS_SHORT = [
  'yan', 'fev', 'mar', 'apr', 'may', 'iyn',
  'iyl', 'avg', 'sen', 'okt', 'noy', 'dek',
];

type ZonedParts = {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
};

// Chromium has no `uz-UZ` ICU locale data (it falls back to English-ish
// patterns) while Node ships full ICU, which breaks SSR hydration and shows
// mixed-language dates on Android WebView. Format numeric zone parts via
// `en-CA` (supported everywhere) and assemble Uzbek strings ourselves.
function zonedParts(d: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: normalizeTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return {
    year: map.year ?? '',
    month: map.month ?? '',
    day: map.day ?? '',
    hour: map.hour ?? '',
    minute: map.minute ?? '',
  };
}

function uzDate(d: Date, timeZone: string): string {
  const p = zonedParts(d, timeZone);
  const month = UZ_MONTHS_SHORT[Number(p.month) - 1] ?? p.month;
  return `${p.day}-${month}, ${p.year}`;
}

function uzNumber(
  value: number,
  minimumFractionDigits = 0,
  maximumFractionDigits = 3,
): string {
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(value);
}

export function formatDate(
  value: string | Date | null | undefined,
  locale: Locale,
  timeZone = DEFAULT_TIMEZONE,
): string {
  const d = safeDate(value);
  if (!d) return '—';
  const tz = normalizeTimeZone(timeZone);
  if (locale === 'uz') return uzDate(d, tz);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: tz,
  }).format(d);
}

/** Compact day + short month used by date-block cards. */
export function formatDayMonth(
  value: string | Date | null | undefined,
  locale: Locale,
  timeZone = DEFAULT_TIMEZONE,
): { day: string; month: string } {
  const d = safeDate(value);
  if (!d) return { day: '—', month: '' };
  const tz = normalizeTimeZone(timeZone);
  if (locale === 'uz') {
    const p = zonedParts(d, tz);
    return { day: p.day, month: UZ_MONTHS_SHORT[Number(p.month) - 1] ?? p.month };
  }
  const parts = new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    month: 'short',
    timeZone: tz,
  }).formatToParts(d);
  const day = parts.find((part) => part.type === 'day')?.value ?? '—';
  const month = (parts.find((part) => part.type === 'month')?.value ?? '').replace(/\.$/, '');
  return { day, month };
}

export function formatDateTime(
  value: string | Date | null | undefined,
  locale: Locale,
  timeZone = DEFAULT_TIMEZONE,
): string {
  const d = safeDate(value);
  if (!d) return '—';
  const tz = normalizeTimeZone(timeZone);
  if (locale === 'uz') {
    const p = zonedParts(d, tz);
    return `${uzDate(d, tz)}, ${p.hour}:${p.minute}`;
  }
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: tz,
  }).format(d);
}

export function formatTime(
  value: string | Date | null | undefined,
  locale: Locale,
  timeZone = DEFAULT_TIMEZONE,
): string {
  const d = safeDate(value);
  if (!d) return '—';
  const tz = normalizeTimeZone(timeZone);
  if (locale === 'uz') {
    const p = zonedParts(d, tz);
    return `${p.hour}:${p.minute}`;
  }
  return new Intl.DateTimeFormat(intlLocale(locale), {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: tz,
  }).format(d);
}

export function formatNumber(value: number | null | undefined, locale: Locale): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (locale === 'uz') return uzNumber(value);
  return new Intl.NumberFormat(intlLocale(locale)).format(value);
}

export function formatCurrency(value: number | null | undefined, locale: Locale): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (locale === 'uz') return `${uzNumber(value, 0, 0)} so\u02BBm`;
  try {
    return new Intl.NumberFormat(intlLocale(locale), {
      style: 'currency',
      currency: 'UZS',
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${formatNumber(value, locale)} UZS`;
  }
}

export function formatPercent(value: number | null | undefined, locale: Locale, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (locale === 'uz') return `${uzNumber(value, digits, digits)}%`;
  return new Intl.NumberFormat(intlLocale(locale), {
    style: 'percent',
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value / 100);
}

/** "2h 15m" style compact duration. */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '—';
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** "in 3 hours" / "2 days ago" */
export function formatRelative(
  value: string | Date | null | undefined,
  locale: Locale,
  now: Date = new Date(),
): string {
  const d = safeDate(value);
  if (!d) return '—';
  const diffMs = d.getTime() - now.getTime();
  const abs = Math.abs(diffMs);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 365 * 24 * 3600 * 1000],
    ['month', 30 * 24 * 3600 * 1000],
    ['day', 24 * 3600 * 1000],
    ['hour', 3600 * 1000],
    ['minute', 60 * 1000],
  ];
  if (locale === 'uz') {
    // Chromium falls back to English for `uz-UZ` RelativeTimeFormat, so build
    // the Uzbek strings deterministically on both server and client.
    let unit: Intl.RelativeTimeFormatUnit = 'minute';
    let unitMs = 60 * 1000;
    for (const [u, ms] of units) {
      if (abs >= ms || u === 'minute') {
        unit = u;
        unitMs = ms;
        break;
      }
    }
    const amount = Math.round(diffMs / unitMs);
    if (amount === 0) return 'hozir';
    if (unit === 'day' && amount === 1) return 'ertaga';
    if (unit === 'day' && amount === -1) return 'kecha';
    const names: Record<string, string> = {
      year: 'yil',
      month: 'oy',
      day: 'kun',
      hour: 'soat',
      minute: 'daqiqa',
    };
    const name = names[unit] ?? unit;
    return amount > 0 ? `${amount} ${name}dan keyin` : `${Math.abs(amount)} ${name} oldin`;
  }
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: 'auto' });
  for (const [unit, ms] of units) {
    if (abs >= ms || unit === 'minute') {
      return rtf.format(Math.round(diffMs / ms), unit);
    }
  }
  return rtf.format(0, 'minute');
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function toDateInputValue(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Convert an ISO timestamp to a value usable in <input type="datetime-local"> (local browser time). */
export function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function humanizeAction(action: string): string {
  return action
    .replace(/[._]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
