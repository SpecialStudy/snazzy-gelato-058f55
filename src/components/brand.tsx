import Image from 'next/image';
import { cn } from '@/lib/utils';

/**
 * HUMAN brand assets. The supplied originals live in `brand/`; optimised
 * transparent derivatives live in `public/brand/` (see
 * `scripts/generate-brand-assets.mjs`).
 *
 * The wordmark is always the real supplied logo where the symbol itself is
 * the "H" of "Human" — never retyped and never combined with a second "H".
 */

const SYMBOL_WHITE = '/brand/human-symbol-white.png';
const SYMBOL_BLACK = '/brand/human-symbol-black.png';
const WORDMARK_BLACK = '/brand/human-wordmark-black.png';
const WORDMARK_WHITE = '/brand/human-wordmark-white.png';

/** App icon tile: near-black rounded square with the white symbol and a soft purple glow. */
export function BrandMark({
  className,
  tone = 'dark',
}: {
  className?: string;
  /** `light` renders a black symbol on a light tile (light surfaces). */
  tone?: 'dark' | 'light';
}) {
  const light = tone === 'light';
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] shadow-[0_10px_22px_-10px_rgba(124,92,255,0.7)] ring-1',
        light
          ? 'bg-gradient-to-br from-white via-[#f3f0ff] to-[#e4ddff] ring-black/10'
          : 'bg-gradient-to-br from-[#221a3f] via-[#120e22] to-[#07060c] ring-white/12',
        className,
      )}
    >
      <Image
        src={light ? SYMBOL_BLACK : SYMBOL_WHITE}
        alt=""
        width={290}
        height={243}
        className="relative h-[56%] w-auto"
        priority
      />
      {!light && (
        <span className="pointer-events-none absolute -top-2 -right-2 size-5 rounded-full bg-[#a855f7]/55 blur-md" />
      )}
    </span>
  );
}

/**
 * Full HUMAN lockup. `wordmark` renders the supplied logo image (symbol as H);
 * `mark` renders the symbol tile next to the name for tight spaces like nav bars.
 */
export function BrandLogo({
  name = 'HUMAN',
  subtitle,
  className,
  compact = false,
  variant = 'wordmark',
  tone = 'auto',
}: {
  name?: string;
  subtitle?: string;
  className?: string;
  compact?: boolean;
  variant?: 'wordmark' | 'mark';
  /** `auto` follows the light/dark theme; `light` forces white artwork (dark surfaces). */
  tone?: 'auto' | 'light';
}) {
  if (variant === 'mark' || compact) {
    const artworkTone = tone === 'light' ? 'dark' : 'auto';
    return (
      <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
        <span
          className={cn(
            'inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br from-[#221a3f] via-[#120e22] to-[#07060c] ring-1 ring-white/12',
            tone === 'light' && 'ring-white/20',
          )}
          aria-hidden
        >
          <Image
            src={SYMBOL_WHITE}
            alt=""
            width={290}
            height={243}
            className="h-[56%] w-auto"
            priority
          />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span
            className={cn(
              'text-[15px] font-extrabold tracking-[0.02em]',
              artworkTone === 'dark' ? 'text-white' : 'text-foreground',
            )}
          >
            {name}
          </span>
          {subtitle && (
            <span
              className={cn(
                'truncate text-[11px] font-medium',
                artworkTone === 'dark' ? 'text-white/60' : 'text-muted',
              )}
            >
              {subtitle}
            </span>
          )}
        </span>
      </span>
    );
  }

  return (
    <span className={cn('inline-flex min-w-0 flex-col gap-1', className)}>
      {tone === 'light' ? (
        <Image
          src={WORDMARK_WHITE}
          alt={name}
          width={1006}
          height={228}
          className="h-7 w-auto"
          priority
        />
      ) : (
        <>
          <Image
            src={WORDMARK_BLACK}
            alt={name}
            width={1006}
            height={228}
            className="h-7 w-auto dark:hidden"
            priority
          />
          <Image
            src={WORDMARK_WHITE}
            alt={name}
            width={1006}
            height={228}
            className="hidden h-7 w-auto dark:block"
            priority
          />
        </>
      )}
      {subtitle && <span className="text-[11px] font-medium text-muted">{subtitle}</span>}
    </span>
  );
}
