'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, FileUp, Play, Send, Upload, X } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Button, Field, FormBanner, Textarea } from '@/components/ui/primitives';
import { advanceTaskAction, submitTaskAction } from '@/actions/tasks';
import type { TaskStatus } from '@/lib/types';

const MAX_FILES = 4;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

/**
 * Employee workflow for a single task: accept → start → submit.
 * Evidence upload + submit live inline on the task screen (no modal): the
 * comment and selected files stay untouched if an upload fails, the submit
 * button is locked while a submission is in flight (no double submits), and an
 * activity bar is shown while the server action uploads and registers files.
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
  const [comment, setComment] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [activeAction, setActiveAction] = useState<'accept' | 'start' | 'submit' | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const lockRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isAssignee) return null;

  if (justSubmitted || status === 'submitted') {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
        <Send className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t('tasks.awaitingReview')}</span>
      </div>
    );
  }

  if (status === 'approved') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden />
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

  const canAccept = status === 'new';
  const canStart = status === 'accepted' || status === 'rejected' || status === 'overdue';
  const canSubmit =
    status === 'accepted' || status === 'in_progress' || status === 'rejected' || status === 'overdue';

  if (!canAccept && !canStart && !canSubmit) return null;

  const advance = (action: 'accept' | 'start') => {
    // Synchronous ref lock blocks rapid double clicks before pending flips.
    if (lockRef.current) return;
    lockRef.current = true;
    setError(null);
    setActiveAction(action);
    startTransition(async () => {
      const result = await advanceTaskAction({ taskId, action });
      if (!result.ok) {
        lockRef.current = false;
        setActiveAction(null);
        const message = resolveActionError(t, result);
        setError(message);
        toast.push(message, 'error');
        return;
      }
      toast.push(action === 'accept' ? t('tasks.taskAccepted') : t('tasks.taskStarted'), 'success');
      setActiveAction(null);
      lockRef.current = false;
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

  const submit = () => {
    if (lockRef.current) return;
    setError(null);
    setFileError(null);
    if (files.length === 0) {
      setFileError(t('tasks.cannotSubmitYet'));
      return;
    }
    const formData = new FormData();
    formData.append('taskId', taskId);
    formData.append('comment', comment.trim());
    for (const file of files) formData.append('files', file, file.name);

    lockRef.current = true;
    setActiveAction('submit');
    startTransition(async () => {
      const result = await submitTaskAction(formData);
      if (!result.ok) {
        // Keep the comment + selected files so the employee can retry.
        lockRef.current = false;
        setActiveAction(null);
        setError(resolveActionError(t, result));
        return;
      }
      toast.push(t('tasks.taskSubmitted'), 'success');
      setActiveAction(null);
      setJustSubmitted(true);
      router.refresh();
    });
  };

  const submitting = activeAction === 'submit';
  const busy = pending || activeAction !== null;

  return (
    <div className="space-y-4">
      {error && !canSubmit && <FormBanner variant="error">{error}</FormBanner>}

      {(canAccept || canStart) && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {canAccept && (
              <Button
                type="button"
                className="min-h-11"
                onClick={() => advance('accept')}
                loading={activeAction === 'accept'}
                disabled={busy}
              >
                <CheckCircle2 className="size-4" aria-hidden />
                {t('tasks.acceptTask')}
              </Button>
            )}
            {canStart && (
              <Button
                type="button"
                variant={canSubmit ? 'outline' : 'primary'}
                className="min-h-11"
                onClick={() => advance('start')}
                loading={activeAction === 'start'}
                disabled={busy}
              >
                <Play className="size-4" aria-hidden />
                {t('tasks.startTask')}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted">
            {canAccept ? t('tasks.acceptHint') : t('tasks.startHint')}
          </p>
        </div>
      )}

      {canSubmit && (
        <div
          className="rounded-[22px] border border-border bg-surface-2/60 p-4"
          aria-busy={submitting}
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Send className="size-4 shrink-0 text-primary" aria-hidden />
            {t('tasks.submitForReview')}
          </div>

          <div className="space-y-3.5">
            {error && <FormBanner variant="error">{error}</FormBanner>}

            <Field label={t('tasks.submissionComment')} htmlFor="submission-comment">
              <Textarea
                id="submission-comment"
                rows={3}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder={t('tasks.submissionCommentPlaceholder')}
                disabled={submitting}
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
                disabled={submitting}
                className="block min-h-11 w-full cursor-pointer rounded-[18px] border border-dashed border-border-strong bg-surface px-3 py-2.5 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
              />
            </Field>

            {files.length > 0 && (
              <ul className="space-y-2">
                {files.map((file, index) => (
                  <li
                    key={`${file.name}-${file.size}-${index}`}
                    className="flex items-center gap-2 rounded-[18px] border border-border bg-surface px-3 py-2 text-sm"
                  >
                    <FileUp className="size-4 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <span className="shrink-0 text-xs text-muted">
                      {(file.size / (1024 * 1024)).toFixed(1)} MB
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                      className="inline-flex size-11 items-center justify-center rounded-full text-muted transition hover:bg-surface-3 hover:text-danger disabled:opacity-50"
                      aria-label={`${t('common.delete')}: ${file.name}`}
                      disabled={submitting}
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {submitting ? (
              <div role="status" aria-live="polite" className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                  <Upload className="size-3.5 shrink-0" aria-hidden />
                  {t('tasks.uploadProgress')}
                </p>
                <div className="h-2 overflow-hidden rounded-full bg-primary-soft">
                  <div className="upload-progress-bar h-full rounded-full bg-primary" />
                </div>
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <Upload className="size-3.5 shrink-0" aria-hidden />
                {t('tasks.evidenceUploaded', { count: files.length })}
              </p>
            )}

            <div className="flex justify-end">
              <Button
                type="button"
                className="min-h-11 w-full sm:w-auto"
                onClick={submit}
                loading={submitting}
                disabled={busy}
              >
                <Send className="size-4" aria-hidden />
                {submitting ? t('tasks.uploading') : t('tasks.submitForReview')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {canSubmit && <p className="text-xs text-muted">{t('tasks.submitHint')}</p>}
    </div>
  );
}
