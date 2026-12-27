'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, X } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { SheetFooterButton } from '@/components/ui/sheet';
import { Button, Field, FormBanner, Textarea } from '@/components/ui/primitives';
import { reviewTaskAction } from '@/actions/tasks';
import { formatDateTime } from '@/lib/format';
import type { Locale } from '@/lib/types';

export function ReviewSubmission({
  submissionId,
  taskTitle,
  employeeName,
  submissionComment,
  submittedAt,
  locale,
}: {
  submissionId: string;
  taskTitle: string;
  employeeName: string;
  submissionComment: string | null;
  submittedAt: string;
  locale: Locale;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const open = (next: 'approve' | 'reject') => {
    setDecision(next);
    setComment('');
    setError(null);
  };

  const close = () => {
    if (pending) return;
    setDecision(null);
    setError(null);
  };

  const submit = () => {
    if (!decision) return;
    setError(null);
    if (decision === 'reject' && comment.trim().length === 0) {
      setError(t('tasks.rejectNeedsComment'));
      return;
    }
    startTransition(async () => {
      const result = await reviewTaskAction({ submissionId, decision, comment });
      if (!result.ok) {
        setError(resolveActionError(t, result));
        return;
      }
      toast.push(
        decision === 'approve' ? t('tasks.approved') : t('tasks.rejected'),
        'success',
      );
      setDecision(null);
      router.refresh();
    });
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size="md" variant="success" className="min-w-32 flex-1 sm:flex-none" onClick={() => open('approve')}>
          <Check className="size-4" aria-hidden />
          {t('tasks.approve')}
        </Button>
        <Button size="md" variant="outline" className="min-w-32 flex-1 sm:flex-none" onClick={() => open('reject')}>
          <X className="size-4" aria-hidden />
          {t('tasks.reject')}
        </Button>
      </div>

      <Modal
        open={decision !== null}
        onClose={close}
        title={
          decision === 'approve'
            ? t('tasks.approveConfirm')
            : t('tasks.rejectConfirm')
        }
        description={`${taskTitle} · ${employeeName}`}
        size="md"
        footer={
          <>
            <SheetFooterButton variant="outline" onClick={close} disabled={pending}>
              {t('common.cancel')}
            </SheetFooterButton>
            <SheetFooterButton
              variant={decision === 'approve' ? 'success' : 'danger'}
              onClick={submit}
              loading={pending}
            >
              {decision === 'approve' ? t('tasks.approve') : t('tasks.reject')}
            </SheetFooterButton>
          </>
        }
      >
        <div className="space-y-4">
          {error && <FormBanner variant="error">{error}</FormBanner>}

          <div className="rounded-xl border border-border bg-surface-2 p-3.5 text-sm">
            <p className="text-xs text-muted">
              {t('tasks.submittedAt')}: {formatDateTime(submittedAt, locale)}
            </p>
            {submissionComment ? (
              <p className="mt-2 whitespace-pre-wrap">{submissionComment}</p>
            ) : (
              <p className="mt-2 text-xs text-muted">{t('common.notAvailable')}</p>
            )}
          </div>

          <Field
            label={t('tasks.reviewComment')}
            htmlFor={`review-comment-${submissionId}`}
            error={error && decision === 'reject' ? error : undefined}
            hint={decision === 'reject' ? t('tasks.rejectNeedsComment') : t('tasks.reviewHint')}
            required={decision === 'reject'}
          >
            <Textarea
              id={`review-comment-${submissionId}`}
              rows={3}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder={t('tasks.commentPlaceholder')}
              aria-invalid={Boolean(error)}
            />
          </Field>
          <p className="text-xs leading-relaxed text-muted">{t('tasks.reviewNote')}</p>
        </div>
      </Modal>
    </>
  );
}
