'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Button, type ButtonProps } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/modal';
import { SheetFooterButton } from '@/components/ui/sheet';
import type { ActionResult } from '@/lib/action-result';

interface ActionButtonProps extends Omit<ButtonProps, 'onClick' | 'loading'> {
  /** Server action to run. Must return an ActionResult. */
  action: () => Promise<ActionResult<unknown>>;
  /** When provided, a confirmation modal is shown first. */
  confirmTitle?: string;
  confirmMessage?: string;
  confirmLabel?: string;
  confirmVariant?: ButtonProps['variant'];
  /** Toast message shown on success (localized by caller). */
  successMessage?: string;
  /** Optional callback after success (e.g. close a modal). */
  onSuccess?: () => void;
  children: ReactNode;
}

/**
 * Runs a server action with loading state, optional confirmation, toast
 * feedback and router refresh. Guarantees every button performs a real action.
 */
export function ActionButton({
  action,
  confirmTitle,
  confirmMessage,
  confirmLabel,
  confirmVariant = 'danger',
  successMessage,
  onSuccess,
  children,
  ...buttonProps
}: ActionButtonProps) {
  const router = useRouter();
  const { t } = useI18n();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);

  const run = () => {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setConfirming(false);
        if (successMessage) toast.push(successMessage, 'success');
        onSuccess?.();
        router.refresh();
      } else {
        setConfirming(false);
        toast.push(resolveActionError(t, result), 'error');
      }
    });
  };

  const handleClick = () => {
    if (confirmTitle) {
      setConfirming(true);
    } else {
      run();
    }
  };

  return (
    <>
      <Button type="button" loading={pending && !confirming} onClick={handleClick} {...buttonProps}>
        {children}
      </Button>
      {confirmTitle && (
        <Modal
          open={confirming}
          onClose={() => (pending ? undefined : setConfirming(false))}
          title={confirmTitle}
          description={confirmMessage}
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
              <SheetFooterButton variant={confirmVariant} onClick={run} loading={pending}>
                {confirmLabel ?? t('common.confirm')}
              </SheetFooterButton>
            </>
          }
        >
          <p className="text-sm text-muted">{confirmMessage}</p>
        </Modal>
      )}
    </>
  );
}
