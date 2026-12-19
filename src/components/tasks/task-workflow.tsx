'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, FileUp, Play, Send, Upload, X } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { Button, Field, FormBanner, Textarea } from '@/components/ui/primitives';
import { advanceTaskAction, submitTaskAction } from '@/actions/tasks';
import type { TaskStatus } from '@/lib/types';

const MAX_FILES = 4;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

/**
 * Employee workflow buttons for a single task: accept → start → submit.
 * Submissions carry a comment plus up to 4 evidence files, uploaded through the
 * submitTaskAction server action (private bucket, signed URLs for reviewers).
 */
export function TaskWorkflow({
  taskId,
  status,
  isAssignee,
}: {
  taskId: string;
  status: TaskStatus;
  isAssignee: boolean;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [submitOpen, setSubmitOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isAssignee) return null;

  const canAccept = status === 'new';
  const canStart = status === 'accepted' || status === 'rejected' || status === 'overdue';
  const canSubmit =
    status === 'accepted' || status === 'in_progress' || status === 'rejected' || status === 'overdue';

  if (status === 'submitted') {
    return (
      <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
        {t('tasks.awaitingReview')}
      </div>
    );
  }

  if (status === 'approved') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">
        <CheckCircle2 className="size-4" aria-hidden />
        {t('statuses.approved')}
      </div>
    );
  }

  if (status === 'cancelled') {
    return (
      <div className="rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-muted">
        {t('statuses.cancelled')}
      </div>
    );
  }

  if (!canAccept && !canStart && !canSubmit) return null;

  const advance = (action: 'accept' | 'start') => {
    setError(null);
    startTransition(async () => {
      const result = await advanceTaskAction({ taskId, action });
      if (!result.ok) {
        toast.push(resolveActionError(t, result), 'error');
        return;
      }
      toast.push(action === 'accept' ? t('tasks.taskAccepted') : t('tasks.taskStarted'), 'success');
      router.refresh();
    });
  };

  const onPickFiles = (list: FileList | null) => {
    setFileError(null);
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= MAX_FILES) {
        setFileError(t('tasks.evidenceUploaded', { count: MAX_FILES }));
        break;
      }
      if (file.size > MAX_FILE_BYTES) {
        setFileError(t('tasks.uploadFailed', { name: file.name }));
        continue;
      }
      next.push(file);
    }
    setFiles(next);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openSubmit = () => {
    setComment('');
    setFiles([]);
    setError(null);
    setFileError(null);
    setSubmitOpen(true);
  };

  const submit = () => {
    setError(null);
    if (files.length === 0) {
      setFileError(t('tasks.cannotSubmitYet'));
      return;
    }
    const formData = new FormData();
    formData.append('taskId', taskId);
    formData.append('comment', comment.trim());
    for (const file of files) formData.append('files', file, file.name);

    startTransition(async () => {
      const result = await submitTaskAction(formData);
      if (!result.ok) {
        setError(resolveActionError(t, result));
        return;
      }
      toast.push(t('tasks.taskSubmitted'), 'success');
      setSubmitOpen(false);
      router.refresh();
    });
  };

  return (
    <div className="space-y-3">
      {error && !submitOpen && <FormBanner variant="error">{error}</FormBanner>}
      <div className="flex flex-wrap gap-2">
        {canAccept && (
          <Button onClick={() => advance('accept')} loading={pending && !submitOpen} disabled={pending}>
            <CheckCircle2 className="size-4" aria-hidden />
            {t('tasks.acceptTask')}
          </Button>
        )}
        {canStart && (
          <Button
            variant={canAccept ? 'primary' : 'primary'}
            onClick={() => advance('start')}
            loading={pending && !submitOpen}
            disabled={pending}
          >
            <Play className="size-4" aria-hidden />
            {t('tasks.startTask')}
          </Button>
        )}
        {canSubmit && (
          <Button variant={canStart || canAccept ? 'outline' : 'primary'} onClick={openSubmit} disabled={pending}>
            <Send className="size-4" aria-hidden />
            {t('tasks.submitTask')}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">
        {canAccept
          ? t('tasks.acceptHint')
          : canStart
            ? t('tasks.startHint')
            : t('tasks.submitHint')}
      </p>

      <Modal
        open={submitOpen}
        onClose={() => (pending ? undefined : setSubmitOpen(false))}
        title={t('tasks.submitForReview')}
        description={t('tasks.submitHint')}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setSubmitOpen(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button onClick={submit} loading={pending}>
              {t('tasks.submitForReview')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {error && <FormBanner variant="error">{error}</FormBanner>}

          <Field label={t('tasks.submissionComment')} htmlFor="submission-comment">
            <Textarea
              id="submission-comment"
              rows={3}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder={t('tasks.submissionCommentPlaceholder')}
              disabled={pending}
            />
          </Field>

          <Field
            label={t('tasks.evidence')}
            htmlFor="submission-files"
            hint={t('tasks.evidenceHint')}
            error={fileError ?? undefined}
            required
          >
            <input
              ref={fileInputRef}
              id="submission-files"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
              capture="environment"
              onChange={(event) => onPickFiles(event.target.files)}
              disabled={pending}
              className="block w-full cursor-pointer rounded-lg border border-dashed border-border-strong bg-surface-2 px-3 py-3 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
            />
          </Field>

          {files.length > 0 && (
            <ul className="space-y-2">
              {files.map((file, index) => (
                <li
                  key={`${file.name}-${index}`}
                  className="flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm"
                >
                  <FileUp className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </span>
                  <button
                    type="button"
                    onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                    className="rounded-md p-1 text-muted transition hover:bg-surface-3 hover:text-danger"
                    aria-label={t('common.delete')}
                    disabled={pending}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Upload className="size-3.5" aria-hidden />
            {t('tasks.evidenceUploaded', { count: files.length })}
          </p>
        </div>
      </Modal>
    </div>
  );
}
