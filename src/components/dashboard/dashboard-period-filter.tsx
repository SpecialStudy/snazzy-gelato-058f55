'use client';

import { useState } from 'react';
import { useI18n } from '@/components/i18n-provider';
import { PERIOD_TYPES } from '@/lib/domain';
import type { PeriodType } from '@/lib/types';

const PERIOD_KEYS: Record<
  PeriodType,
  | 'periods.daily'
  | 'periods.weekly'
  | 'periods.monthly'
  | 'periods.quarterly'
  | 'periods.annual'
  | 'periods.custom'
> = {
  daily: 'periods.daily',
  weekly: 'periods.weekly',
  monthly: 'periods.monthly',
  quarterly: 'periods.quarterly',
  annual: 'periods.annual',
  custom: 'periods.custom',
};

const controlClass =
  'h-10 w-full min-w-0 rounded-full border border-border bg-surface-2 px-3.5 text-sm font-medium text-foreground focus:border-primary focus:ring-4 focus:ring-primary/20 focus:outline-none';

/**
 * Dashboard period controls. Editing either date switches the period to
 * "custom" so the server always honours the picked range; preset periods keep
 * their own computed ranges (the server ignores from/to for presets).
 */
export function DashboardPeriodFilter({
  period,
  from,
  to,
  rangeLabel,
}: {
  period: PeriodType;
  from: string;
  to: string;
  rangeLabel: string;
}) {
  const { t } = useI18n();
  const [periodValue, setPeriodValue] = useState<PeriodType>(period);
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);

  return (
    <form
      method="get"
      action="/dashboard"
      className="mb-4 rounded-[24px] border border-border/80 bg-surface p-3 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_22px_48px_-34px_rgb(var(--shadow-color)/0.35)] sm:mb-5 sm:p-4"
    >
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-end">
        <div className="col-span-2 sm:w-44">
          <label
            htmlFor="dashboard-period"
            className="mb-1 block text-[10px] font-semibold tracking-wider text-muted uppercase"
          >
            {t('reports.period')}
          </label>
          <select
            id="dashboard-period"
            name="period"
            value={periodValue}
            onChange={(event) => setPeriodValue(event.target.value as PeriodType)}
            className={controlClass}
          >
            {PERIOD_TYPES.map((option) => (
              <option key={option} value={option}>
                {t(PERIOD_KEYS[option])}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label
            htmlFor="dashboard-from"
            className="mb-1 block text-[10px] font-semibold tracking-wider text-muted uppercase"
          >
            {t('common.from')}
          </label>
          <input
            id="dashboard-from"
            name="from"
            type="date"
            value={fromValue}
            max={toValue || undefined}
            onChange={(event) => {
              setFromValue(event.target.value);
              setPeriodValue('custom');
            }}
            className={controlClass}
          />
        </div>
        <div className="min-w-0">
          <label
            htmlFor="dashboard-to"
            className="mb-1 block text-[10px] font-semibold tracking-wider text-muted uppercase"
          >
            {t('common.to')}
          </label>
          <input
            id="dashboard-to"
            name="to"
            type="date"
            value={toValue}
            min={fromValue || undefined}
            onChange={(event) => {
              setToValue(event.target.value);
              setPeriodValue('custom');
            }}
            className={controlClass}
          />
        </div>
        <button
          type="submit"
          className="col-span-2 inline-flex h-10 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_14px_28px_-16px_color-mix(in_oklab,var(--primary)_90%,transparent)] transition hover:bg-primary-hover active:scale-[0.97] sm:col-span-1"
        >
          {t('common.apply')}
        </button>
        <span className="col-span-2 text-center text-xs text-muted sm:ml-auto sm:self-center sm:text-right">
          {rangeLabel}
        </span>
      </div>
    </form>
  );
}
