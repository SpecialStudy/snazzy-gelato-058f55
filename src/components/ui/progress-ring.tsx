import { cn } from '@/lib/utils';

/** Circular completion gauge (SVG, server-safe). */
export function ProgressRing({
  value,
  size = 104,
  stroke = 10,
  label,
  sublabel,
  className,
}: {
  value: number | null;
  size?: number;
  stroke?: number;
  label?: string;
  sublabel?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, value ?? 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div
      role="img"
      aria-label={label ?? `${pct}%`}
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[1.4rem] leading-none font-bold tracking-[-0.04em] tabular-nums">
          {value === null ? '—' : `${pct}%`}
        </span>
        {sublabel && (
          <span className="mt-1 max-w-[74%] text-center text-[9px] leading-tight font-medium text-muted">
            {sublabel}
          </span>
        )}
      </span>
    </div>
  );
}
