import { cn } from '@/lib/utils';

/** Gold brand mark — the only place the brand gold is used. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f3dc8a] via-[#d4af37] to-[#b0861c] text-[#0e2233] shadow-[0_10px_22px_-10px_rgba(212,175,55,0.7)] ring-1 ring-white/25',
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[58%]" role="presentation">
        <path
          d="M12 3.5 4.5 20h3.2l1.5-3.6h5.6l1.5 3.6h3.2L12 3.5Zm-1.5 10L12 9.2l1.5 4.3h-3Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}

export function BrandLogo({
  name = 'AndroDex',
  subtitle,
  className,
  compact = false,
}: {
  name?: string;
  subtitle?: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <BrandMark />
      {!compact && (
        <span className="flex flex-col leading-tight">
          <span className="text-[15px] font-bold tracking-tight text-foreground">{name}</span>
          {subtitle && <span className="text-[11px] font-medium text-muted">{subtitle}</span>}
        </span>
      )}
    </span>
  );
}
