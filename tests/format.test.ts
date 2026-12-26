import { describe, expect, it } from 'vitest';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatNumber,
  formatPercent,
  formatRelative,
  formatTime,
} from '@/lib/format';

const instant = '2026-12-20T10:43:00Z';

describe('Uzbek formatting is deterministic across runtimes', () => {
  it('formats dates and times with Uzbek month names', () => {
    expect(formatDate(instant, 'uz')).toBe('20-dek, 2026');
    expect(formatTime(instant, 'uz')).toBe('15:43');
    expect(formatDateTime(instant, 'uz')).toBe('20-dek, 2026, 15:43');
    expect(formatDayMonth(instant, 'uz')).toEqual({ day: '20', month: 'dek' });
    expect(formatDayMonth(instant, 'en')).toEqual({ day: '20', month: 'Dec' });
    expect(formatDayMonth(instant, 'ru')).toEqual({ day: '20', month: 'дек' });
    expect(formatDayMonth(null, 'uz')).toEqual({ day: '—', month: '' });
  });

  it('formats numbers, currency and percentages', () => {
    expect(formatNumber(1234567.5, 'uz')).toBe('1\u00a0234\u00a0567,5');
    expect(formatCurrency(168500000, 'uz')).toBe('168\u00a0500\u00a0000 so\u02BBm');
    expect(formatPercent(55, 'uz')).toBe('55%');
  });

  it('formats relative times in Uzbek', () => {
    const now = new Date(instant);
    const plus = (ms: number) => new Date(now.getTime() + ms).toISOString();
    const hour = 3600 * 1000;
    const day = 24 * hour;
    expect(formatRelative(now, 'uz', now)).toBe('hozir');
    expect(formatRelative(plus(day), 'uz', now)).toBe('ertaga');
    expect(formatRelative(plus(-day), 'uz', now)).toBe('kecha');
    expect(formatRelative(plus(2 * day), 'uz', now)).toBe('2 kundan keyin');
    expect(formatRelative(plus(-16 * hour), 'uz', now)).toBe('16 soat oldin');
  });
});
