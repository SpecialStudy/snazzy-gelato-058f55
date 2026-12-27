'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { SheetFooterButton } from '@/components/ui/sheet';
import { FormBanner, type ButtonProps } from '@/components/ui/primitives';
import type { ActionResult } from '@/lib/action-result';
import { cn } from '@/lib/utils';

export type ActionMenuItem =
  | {
      key: string;
      label: string;
      icon?: LucideIcon;
      href: string;
    }
  | {
      key: string;
      label: string;
      icon?: LucideIcon;
      tone?: 'default' | 'danger' | 'success';
      onSelect: () => void;
    }
  | {
      key: string;
      label: string;
      icon?: LucideIcon;
      tone?: 'default' | 'danger' | 'success';
      action: () => Promise<ActionResult<unknown>>;
      confirmTitle?: string;
      confirmMessage?: string;
      confirmLabel?: string;
      confirmVariant?: ButtonProps['variant'];
      successMessage?: string;
      onSuccess?: () => void;
    };

type ServerMenuItem = Extract<ActionMenuItem, { action: () => Promise<ActionResult<unknown>> }>;

function isLinkItem(item: ActionMenuItem): item is Extract<ActionMenuItem, { href: string }> {
  return 'href' in item;
}

function isServerItem(item: ActionMenuItem): item is ServerMenuItem {
  return 'action' in item;
}

/**
 * Contextual overflow menu for secondary card/row actions. Keeps one clear
 * primary action on each screen while edit/delete/status actions stay one
 * tap away, with confirmations and server-action feedback handled here.
 */
export function ActionMenu({
  items,
  label,
  align = 'right',
  triggerClassName,
}: {
  items: ActionMenuItem[];
  label: string;
  align?: 'left' | 'right';
  triggerClassName?: string;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<ServerMenuItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (items.length === 0) return null;

  const run = (item: ServerMenuItem, inModal: boolean) => {
    setError(null);
    startTransition(async () => {
      const result = await item.action();
      if (!result.ok) {
        const message = resolveActionError(t, result);
        if (inModal) setError(message);
        else toast.push(message, 'error');
        return;
      }
      setConfirming(null);
      setOpen(false);
      if (item.successMessage) toast.push(item.successMessage, 'success');
      item.onSuccess?.();
      router.refresh();
    });
  };

  const select = (item: ActionMenuItem) => {
    setOpen(false);
    if (isServerItem(item)) {
      setError(null);
      if (item.confirmTitle) {
        setConfirming(item);
      } else {
        run(item, false);
      }
      return;
    }
    if (!isLinkItem(item)) item.onSelect();
  };

  const toneClass = (tone?: 'default' | 'danger' | 'success') =>
    tone === 'danger'
      ? 'text-danger hover:bg-danger-soft'
      : tone === 'success'
        ? 'text-success hover:bg-success-soft'
        : 'text-foreground hover:bg-surface-3';

  return (
    <div ref={menuRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          'native-tap inline-flex size-11 items-center justify-center rounded-full border border-border bg-surface text-muted transition hover:border-primary/40 hover:text-primary active:scale-[0.97]',
          triggerClassName,
        )}
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            'animate-in-up absolute top-full z-30 mt-1.5 w-52 rounded-[20px] border border-border bg-surface p-1.5 shadow-[0_24px_48px_-20px_rgb(var(--shadow-color)/0.45)]',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((item) => {
            const Icon = item.icon;
            const className = cn(
              'flex min-h-11 w-full items-center gap-2 rounded-[14px] px-3 text-left text-sm font-medium transition-colors',
              toneClass('tone' in item ? item.tone : undefined),
            );
            if (isLinkItem(item)) {
              return (
                <Link
                  key={item.key}
                  role="menuitem"
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={className}
                >
                  {Icon && <Icon className="size-4 shrink-0 text-muted" aria-hidden />}
                  {item.label}
                </Link>
              );
            }
            return (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                onClick={() => select(item)}
                className={className}
              >
                {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      <Modal
        open={confirming !== null}
        onClose={() => {
          if (pending) return;
          setConfirming(null);
          setError(null);
        }}
        title={confirming?.confirmTitle ?? ''}
        size="sm"
        footer={
          <>
            <SheetFooterButton
              variant="outline"
              onClick={() => {
                setConfirming(null);
                setError(null);
              }}
              disabled={pending}
            >
              {t('common.cancel')}
            </SheetFooterButton>
            <SheetFooterButton
              variant={confirming?.confirmVariant ?? 'danger'}
              onClick={() => confirming && run(confirming, true)}
              loading={pending}
            >
              {confirming?.confirmLabel ?? t('common.confirm')}
            </SheetFooterButton>
          </>
        }
      >
        <div className="space-y-3">
          {error && <FormBanner variant="error">{error}</FormBanner>}
          {confirming?.confirmMessage && (
            <p className="text-sm text-muted">{confirming.confirmMessage}</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
