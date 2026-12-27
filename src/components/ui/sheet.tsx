'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { X } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { Button, type ButtonProps } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Shared bottom-sheet / modal shell
//
// Layout contract (mobile-first, safe-area + keyboard aware):
//
//   overlay  -> fixed, tracks the visual viewport while the keyboard is open
//   panel    -> column, max-height 88% of the visible viewport
//     handle  -> visual grabber (mobile only)
//     header  -> shrink-0 (title, description, close)
//     body    -> min-h-0 flex-1 overflow-y-auto (the only scroll container)
//     footer  -> shrink-0 SheetFooter, outside the scroll area
//
// All dialogs, action sheets and confirmations in the app go through this
// component so padding, safe-area and button sizing never drift per screen.
// ---------------------------------------------------------------------------

type ViewportBounds = { height: number; offsetTop: number };

/**
 * Web/Capacitor equivalent of KeyboardAvoidingView: on iOS (and any WebView
 * that overlays the keyboard without resizing the layout viewport) the
 * visualViewport shrinks while window.innerHeight stays the same. When that
 * happens we pin the fixed overlay to the visible area so the footer stays
 * above the keyboard. On Android with `adjustResize` the layout viewport
 * already shrinks and no override is needed.
 */
function useVisualViewportBounds(open: boolean): ViewportBounds | null {
  const [bounds, setBounds] = useState<ViewportBounds | null>(null);

  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    if (!vv) return;

    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const layoutHeight = window.innerHeight;
        const shrunk = vv.height < layoutHeight - 1 || Math.abs(vv.offsetTop) > 1;
        if (!shrunk) {
          setBounds((prev) => (prev ? null : prev));
          return;
        }
        setBounds((prev) =>
          prev && prev.height === vv.height && prev.offsetTop === vv.offsetTop
            ? prev
            : { height: vv.height, offsetTop: vv.offsetTop },
        );
      });
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [open]);

  return open ? bounds : null;
}

export interface AppBottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** Default header title. Omit when passing `header`. */
  title?: string;
  description?: string;
  /** Accessible name for custom-header / title-less sheets. */
  ariaLabel?: string;
  /** Custom header replacing the default title + close row. */
  header?: ReactNode;
  children: ReactNode;
  /** Footer slot. Use <SheetFooter> / <SheetFooterButton> for action rows. */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Mobile grabber handle. Defaults to true. */
  showHandle?: boolean;
  /** Hide the whole sheet on large screens (used by the mobile "Yana" menu). */
  hiddenFromDesktop?: boolean;
  hideCloseButton?: boolean;
  className?: string;
  bodyClassName?: string;
  overlayClassName?: string;
}

const SHEET_WIDTHS: Record<NonNullable<AppBottomSheetProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
};

export function AppBottomSheet({
  open,
  onClose,
  title,
  description,
  ariaLabel,
  header,
  children,
  footer,
  size = 'md',
  showHandle = true,
  hiddenFromDesktop = false,
  hideCloseButton = false,
  className,
  bodyClassName,
  overlayClassName,
}: AppBottomSheetProps) {
  const { t } = useI18n();
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const viewport = useVisualViewportBounds(open);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = requestAnimationFrame(() => {
      // Focus the panel itself instead of the first input: on phones focusing
      // an input immediately pops the keyboard and hides half the sheet.
      panelRef.current?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  // Keep the focused field visible above the keyboard inside the scrollable body.
  useEffect(() => {
    if (!open) return;
    const body = bodyRef.current;
    if (!body) return;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || !body.contains(target)) return;
      if (!target.matches('input, textarea, select, [contenteditable="true"]')) return;
      window.setTimeout(() => {
        target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }, 280);
    };
    body.addEventListener('focusin', onFocusIn);
    return () => body.removeEventListener('focusin', onFocusIn);
  }, [open]);

  if (!open) return null;

  const overlayStyle: CSSProperties | undefined = viewport
    ? { top: viewport.offsetTop, height: viewport.height, bottom: 'auto' }
    : undefined;

  const hasDefaultHeader = Boolean(title);
  const heading = title || ariaLabel;

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4',
        hiddenFromDesktop && 'lg:hidden',
        overlayClassName,
      )}
      style={overlayStyle}
    >
      <div
        className="animate-fade absolute inset-0 bg-[#05040a]/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={!hasDefaultHeader ? heading : undefined}
        aria-labelledby={hasDefaultHeader ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'animate-sheet-up relative flex max-h-[88%] w-full flex-col overflow-hidden rounded-t-[28px] border border-border bg-surface shadow-[0_-24px_60px_-20px_rgba(5,4,10,0.65)] outline-none sm:rounded-[28px] sm:shadow-2xl',
          SHEET_WIDTHS[size],
          className,
        )}
      >
        {showHandle && (
          <div
            className="mx-auto mt-2.5 mb-0.5 h-1.5 w-10 shrink-0 rounded-full bg-border-strong sm:hidden"
            aria-hidden
          />
        )}

        {header ? (
          <div className="shrink-0">{header}</div>
        ) : (
          hasDefaultHeader && (
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-4 pt-3 pb-4 sm:px-5 sm:pt-4">
              <div className="min-w-0 flex-1">
                <h2
                  id={titleId}
                  className="text-base font-bold tracking-tight break-words text-foreground"
                >
                  {title}
                </h2>
                {description && (
                  <p id={descriptionId} className="mt-0.5 text-sm break-words text-muted">
                    {description}
                  </p>
                )}
              </div>
              {!hideCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('common.close')}
                  className="native-tap flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted transition hover:text-foreground"
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </div>
          )
        )}

        <div
          ref={bodyRef}
          className={cn(
            'sheet-body scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 pb-6 sm:px-5 sm:py-5 sm:pb-6',
            bodyClassName,
          )}
        >
          {children}
        </div>

        {footer}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// SheetFooter / SheetFooterButton
// ---------------------------------------------------------------------------

/**
 * Fixed footer bar rendered outside the scroll area. Handles the top divider,
 * horizontal padding, bottom safe-area inset (+20px breathing room) and the
 * 12px gap between equal-width action buttons.
 */
export function SheetFooter({
  children,
  className,
  stacked = false,
}: {
  children: ReactNode;
  className?: string;
  /** Vertical layout for custom footer controls (e.g. the mobile "Yana" sheet). */
  stacked?: boolean;
}) {
  return (
    <div
      data-sheet-footer
      className={cn(
        stacked ? 'sheet-footer-stack' : 'sheet-footer',
        'shrink-0 border-t border-border bg-surface-2/80 px-4 pt-3 sm:px-5 sm:bg-surface-2/60',
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Footer action button: equal-width flex item, 48px tall on phones / 44px on
 * larger screens, with single-line truncated label so text never overflows.
 */
export function SheetFooterButton({
  children,
  className,
  ...props
}: ButtonProps) {
  return (
    <Button
      {...props}
      className={cn('h-12 min-h-12 min-w-0 shrink px-3.5 sm:h-11 sm:min-h-11', className)}
    >
      <span className="min-w-0 truncate">{children}</span>
    </Button>
  );
}
