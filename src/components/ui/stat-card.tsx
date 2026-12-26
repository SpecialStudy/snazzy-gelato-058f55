import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const TONES = {
  primary: 'bg-primary-soft text-primary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-surface-3 text-muted',
} as const;

export type StatTone = keyof typeof TONES;

const CARD_SHADOW =
  'shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_22px_48px_-34px_rgb(var(--shadow-color)/0.35)]';

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'primary',
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: StatTone;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-[22px] border border-border/80 bg-surface p-4 sm:p-5',
        CARD_SHADOW,
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="pt-0.5 text-xs leading-snug font-medium text-muted sm:text-[13px]">{label}</p>
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', TONES[tone])}>
          <Icon className="size-[18px]" aria-hidden />
        </span>
      </div>
      <p className="mt-2 text-[1.75rem] leading-none font-bold tracking-[-0.04em] tabular-nums sm:text-[2rem]">
        {value}
      </p>
      {hint && <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-muted">{hint}</p>}
    </div>
  );
}

export interface StatStripItem {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: StatTone;
}

/**
 * Three-column stat card with soft dividers, matching the reference
 * "Overview" tile. Collapses gracefully down to 320px (labels wrap).
 */
export function StatStrip({
  items,
  className,
  label,
}: {
  items: StatStripItem[];
  className?: string;
  label?: string;
}) {
  return (
    <div className={cn('rounded-[24px] border border-border/80 bg-surface p-1.5 sm:p-2', CARD_SHADOW, className)}>
      <div
        className="grid grid-cols-3 divide-x divide-border"
        role="group"
        aria-label={label}
      >
        {items.map(({ label: itemLabel, value, hint, icon: Icon, tone = 'primary' }) => (
          <div key={itemLabel} className="min-w-0 px-2 py-3 sm:px-4 sm:py-4">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full sm:size-9',
                  TONES[tone],
                )}
              >
                <Icon className="size-4" aria-hidden />
              </span>
            </div>
            <p className="mt-2 text-[10.5px] leading-[1.25] font-medium text-muted sm:text-xs">{itemLabel}</p>
            <p className="mt-1.5 text-[1.45rem] leading-none font-bold tracking-[-0.04em] tabular-nums sm:text-[1.9rem]">
              {value}
            </p>
            {hint && <p className="mt-1.5 line-clamp-2 text-[10px] leading-snug text-muted sm:text-[11px]">{hint}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
