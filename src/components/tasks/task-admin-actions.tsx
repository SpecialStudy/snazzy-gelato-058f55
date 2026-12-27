'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ban, MoreHorizontal, Pencil } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { SheetFooterButton } from '@/components/ui/sheet';
import { FormBanner } from '@/components/ui/primitives';
import { cancelTaskAction } from '@/actions/tasks';

/**
 * Secondary manager actions on a task (edit, cancel) live in a contextual
 * overflow menu so the task screen keeps one clear primary decision
 * (approve / return) next to the evidence.
 */
export function TaskAdminActions({
  taskId,
  canEdit,
  canCancel,
}: {
  taskId: string;
  canEdit: boolean;
  canCancel: boolean;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  if (!canEdit && !canCancel) return null;

  const cancel = () => {
    setError(null);
    startTransition(async () => {
      const result = await cancelTaskAction({ taskId });
      if (!result.ok) {
        setError(resolveActionError(t, result));
        return;
      }
      toast.push(t('tasks.cancelled'), 'success');
      setConfirming(false);
      router.refresh();
    });
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((open) => !open)}
        aria-label={t('common.moreActions')}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className="native-tap inline-flex size-11 items-center justify-center rounded-full border border-border bg-surface text-muted transition hover:border-primary/40 hover:text-primary active:scale-[0.97]"
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-2 w-52 rounded-[20px] border border-border bg-surface p-1.5 shadow-[0_24px_48px_-20px_rgb(var(--shadow-color)/0.45)]"
        >
          {canEdit && (
            <Link
              role="menuitem"
              href={`/tasks/${taskId}/edit`}
              onClick={() => setMenuOpen(false)}
              className="flex min-h-11 items-center gap-2 rounded-[14px] px-3 text-sm font-medium transition hover:bg-surface-2"
            >
              <Pencil className="size-4 text-muted" aria-hidden />
              {t('common.edit')}
            </Link>
          )}
          {canCancel && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setError(null);
                setConfirming(true);
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-[14px] px-3 text-sm font-medium text-danger transition hover:bg-danger-soft"
            >
              <Ban className="size-4" aria-hidden />
              {t('tasks.cancelTask')}
            </button>
          )}
        </div>
      )}

      <Modal
        open={confirming}
        onClose={() => (pending ? undefined : setConfirming(false))}
        title={t('tasks.cancelTask')}
        size="sm"
        footer={
          <>
            <SheetFooterButton
              variant="outline"
              onClick={() => setConfirming(false)}
              disabled={pending}
            >
              {t('common.cancel')}
            </SheetFooterButton>
            <SheetFooterButton variant="danger" onClick={cancel} loading={pending}>
              {t('tasks.cancelTask')}
            </SheetFooterButton>
          </>
        }
      >
        <div className="space-y-3">
          {error && <FormBanner variant="error">{error}</FormBanner>}
          <p className="text-sm text-muted">{t('tasks.cancelConfirm')}</p>
        </div>
      </Modal>
    </div>
  );
}
