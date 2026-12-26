import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const TONES = {
  primary: 'bg-primary/12 text-primary',
  success: 'bg-success/14 text-success',
  warning: 'bg-warning/14 text-warning',
  danger: 'bg-danger/14 text-danger',
  info: 'bg-info/14 text-info',
  neutral: 'bg-surface-3 text-muted',
} as const;

const GLOWS = {
  primary: 'from-primary/10',
  success: 'from-success/10',
  warning: 'from-warning/10',
  danger: 'from-danger/10',
  info: 'from-info/10',
  neutral: 'from-foreground/5',
} as const;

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
  tone?: keyof typeof TONES;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-border/90 bg-surface p-4 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_18px_44px_-32px_rgb(var(--shadow-color)/0.3)] sm:p-5',
        className,
      )}
    >
      <div
        className={cn(
          'pointer-events-none absolute -top-10 -right-8 size-28 rounded-full bg-gradient-to-br to-transparent opacity-70 blur-2xl transition-opacity group-hover:opacity-100',
          GLOWS[tone],
        )}
        aria-hidden
      />
      <div className="relative flex items-start justify-between gap-3">
        <p className="pt-1 text-xs leading-snug font-semibold tracking-wide text-muted uppercase sm:text-[11px]">
          {label}
        </p>
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-2xl', TONES[tone])}>
          <Icon className="size-[18px]" aria-hidden />
        </span>
      </div>
      <p className="relative mt-2.5 text-[1.7rem] leading-none font-bold tracking-[-0.04em] tabular-nums sm:mt-3 sm:text-[2rem]">
        {value}
      </p>
      {hint && (
        <p className="relative mt-2 line-clamp-2 text-xs leading-snug text-muted">{hint}</p>
      )}
    </div>
  );
}
