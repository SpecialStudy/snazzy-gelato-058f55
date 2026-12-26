import { formatDayMonth } from '@/lib/format';
import type { Locale } from '@/lib/types';
import { cn } from '@/lib/utils';

const TONES = {
  primary: 'bg-primary-soft text-primary',
  danger: 'bg-danger-soft text-danger',
  success: 'bg-success-soft text-success',
  muted: 'bg-surface-3 text-muted',
} as const;

/** Calendar-style date tile used on task rows and history cards. */
export function DateBlock({
  value,
  locale,
  timeZone,
  tone = 'primary',
  className,
}: {
  value: string | Date | null | undefined;
  locale: Locale;
  timeZone?: string;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  const { day, month } = formatDayMonth(value, locale, timeZone);
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-[52px] shrink-0 flex-col items-center justify-center rounded-[18px] leading-none',
        TONES[tone],
        className,
      )}
    >
      <span className="text-[18px] font-bold tracking-tight tabular-nums">{day}</span>
      <span className="mt-1 text-[9px] font-semibold tracking-[0.08em] uppercase opacity-80">{month}</span>
    </span>
  );
}
