'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ban, Pencil } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { Button, FormBanner } from '@/components/ui/primitives';
import { cancelTaskAction } from '@/actions/tasks';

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
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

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
    <div className="flex flex-wrap items-center gap-2">
      {canEdit && (
        <Link
          href={`/tasks/${taskId}/edit`}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium transition hover:bg-surface-2"
        >
          <Pencil className="size-3.5" aria-hidden />
          {t('common.edit')}
        </Link>
      )}
      {canCancel && (
        <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
          <Ban className="size-3.5" aria-hidden />
          {t('tasks.cancelTask')}
        </Button>
      )}

      <Modal
        open={confirming}
        onClose={() => (pending ? undefined : setConfirming(false))}
        title={t('tasks.cancelTask')}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" onClick={cancel} loading={pending}>
              {t('tasks.cancelTask')}
            </Button>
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
