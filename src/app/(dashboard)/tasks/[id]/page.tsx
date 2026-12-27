import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Clock,
  FileText,
  History,
  MapPin,
  Paperclip,
  User as UserIcon,
  type LucideIcon,
} from 'lucide-react';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import {
  TASK_EVIDENCE_BUCKET,
} from '@/lib/storage/paths';
import { createSignedUrlMap } from '@/lib/storage/signed';
import { isValidUuid } from '@/lib/data/validators';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
} from '@/components/ui/primitives';
import { Badge, PRIORITY_TONE, TASK_STATUS_TONE } from '@/components/ui/badge';
import { TaskWorkflow } from '@/components/tasks/task-workflow';
import { TaskAdminActions } from '@/components/tasks/task-admin-actions';
import { ReviewSubmission } from '@/components/tasks/review-submission';
import { displayStatusAsTaskStatus, displayTaskStatus } from '@/lib/task-status';
import { canTransition, isTaskOverdue, normalizeTimeZone } from '@/lib/domain';
import { formatDateTime, formatRelative } from '@/lib/format';
import type {
  Profile,
  Store,
  Task,
  TaskAttachment,
  TaskStatus,
  TaskStatusHistory,
  TaskSubmission,
} from '@/lib/types';

export const metadata: Metadata = { title: 'Task' };

const SUBMISSION_TONE: Record<TaskSubmission['status'], 'warning' | 'success' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
};

function MetaItem({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-muted">{label}</p>
        <p className="text-[13px] leading-snug font-semibold break-words">{value}</p>
      </div>
    </div>
  );
}

export default async function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAuth();
  const { t, locale } = await getServerI18n();
  const { id } = await params;
  if (!isValidUuid(id)) notFound();

  const supabase = await createClient();
  const { data: taskRow } = await supabase.from('tasks').select('*').eq('id', id).maybeSingle();
  if (!taskRow) notFound();
  const task = taskRow as Task;

  const [storeRes, profilesRes, submissionsRes, attachmentsRes, historyRes] = await Promise.all([
    supabase.from('stores').select('*').eq('id', task.store_id).maybeSingle(),
    supabase.from('profiles').select('id, full_name, role').order('full_name'),
    supabase
      .from('task_submissions')
      .select('*')
      .eq('task_id', task.id)
      .order('submitted_at', { ascending: false }),
    supabase
      .from('task_attachments')
      .select('*')
      .eq('task_id', task.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('task_status_history')
      .select('*')
      .eq('task_id', task.id)
      .order('created_at', { ascending: true }),
  ]);

  for (const [label, res] of [
    ['store', storeRes],
    ['profiles', profilesRes],
    ['submissions', submissionsRes],
    ['attachments', attachmentsRes],
    ['history', historyRes],
  ] as const) {
    if (res.error) console.error(`[androdex:task] ${label}:`, res.error.message);
  }

  const store = (storeRes.data ?? null) as Store | null;
  const timezone = normalizeTimeZone(store?.timezone);
  const profileNames = new Map(
    ((profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name' | 'role'>>).map((p) => [
      p.id,
      { name: p.full_name, role: p.role },
    ]),
  );
  const submissions = (submissionsRes.data ?? []) as TaskSubmission[];
  const attachments = (attachmentsRes.data ?? []) as TaskAttachment[];
  const history = (historyRes.data ?? []) as TaskStatusHistory[];

  const urlMap = await createSignedUrlMap(
    TASK_EVIDENCE_BUCKET,
    attachments.map((a) => a.storage_path),
  );

  const status: TaskStatus = isTaskOverdue(task) ? 'overdue' : task.status;
  const displayStatus = displayTaskStatus(task);
  const isAssignee = task.assigned_to === ctx.userId;
  const isAdmin = ctx.role !== 'employee';
  const manages = ctx.role === 'super_admin' || ctx.managedStoreIds.includes(task.store_id);
  const assigneeName = profileNames.get(task.assigned_to)?.name ?? '—';
  const creatorName = profileNames.get(task.created_by)?.name ?? '—';
  const pendingSubmission = submissions.find((s) => s.status === 'pending') ?? null;
  const canEdit = manages && !['submitted', 'approved', 'cancelled'].includes(task.status);
  const canCancel = manages && canTransition(task.status, 'cancelled');
  const attachmentsBySubmission = new Map<string, TaskAttachment[]>();
  for (const attachment of attachments) {
    const key = attachment.submission_id ?? 'none';
    const list = attachmentsBySubmission.get(key) ?? [];
    list.push(attachment);
    attachmentsBySubmission.set(key, list);
  }
  // Task-level attachments (uploaded with the task by the manager, not tied to a submission).
  const taskAttachments = attachmentsBySubmission.get('none') ?? [];

  const deadlinePassed = isTaskOverdue(task);
  // Manager's return note for a task sent back for correction, surfaced at
  // the top of the employee's task screen next to status and deadline.
  const latestRejection = submissions.find((submission) => submission.status === 'rejected') ?? null;
  const returnComment =
    task.status === 'rejected' && latestRejection?.review_comment
      ? latestRejection.review_comment
      : null;

  return (
    <div>
      <Link
        href="/tasks"
        className="mb-4 inline-flex h-11 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-muted shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)] transition hover:border-primary/40 hover:text-primary"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        {t('tasks.backToList')}
      </Link>

      <PageHeader
        title={task.title}
        description={`${t('tasks.storeLabel')}: ${store?.name ?? '—'} · ${t('tasks.assignee')}: ${assigneeName}`}
        actions={
          manages ? (
            <TaskAdminActions taskId={task.id} canEdit={canEdit} canCancel={canCancel} />
          ) : undefined
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Badge tone={TASK_STATUS_TONE[displayStatusAsTaskStatus(displayStatus)]}>
          {t(`statuses.${displayStatus}`)}
        </Badge>
        <Badge tone={PRIORITY_TONE[task.priority]}>{t(`priorities.${task.priority}`)}</Badge>
        {deadlinePassed && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-0.5 text-[11px] font-semibold text-danger">
            <AlertTriangle className="size-3" aria-hidden />
            {t('tasks.overdueNotice')}
          </span>
        )}
        <span className="text-xs text-muted">
          {t('tasks.dueIn', { when: formatRelative(task.deadline, locale) })}
        </span>
      </div>

      {returnComment && (
        <Card className="mb-4 border-danger/30 bg-danger-soft/40">
          <CardContent className="p-4 sm:p-5">
            <p className="flex items-center gap-2 text-[11px] font-bold tracking-[0.12em] text-danger uppercase">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
              {t('tasks.managerFeedback')}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap">{returnComment}</p>
          </CardContent>
        </Card>
      )}

      {/* Mobile meta summary — the desktop sidebar is below the workflow on small screens */}
      <Card className="mb-4 xl:hidden">
        <CardContent className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 text-sm">
          <MetaItem icon={MapPin} label={t('tasks.storeLabel')} value={store?.name ?? '—'} />
          <MetaItem icon={UserIcon} label={t('tasks.assignee')} value={assigneeName} />
          <MetaItem
            icon={CalendarClock}
            label={t('tasks.deadline')}
            value={formatDateTime(task.deadline, locale, timezone)}
          />
          <MetaItem icon={UserIcon} label={t('tasks.createdBy')} value={creatorName} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 xl:col-span-2">
          {/* Workflow */}
          <Card className={isAssignee ? 'order-2' : 'order-1'}>
            <CardHeader>
              <div>
                <CardTitle>{t('tasks.workflow')}</CardTitle>
                <CardDescription>
                  {status === 'submitted'
                    ? t('tasks.awaitingReview')
                    : isAssignee
                      ? t('tasks.currentStep')
                      : t('common.status')}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {isAssignee ? (
                <TaskWorkflow taskId={task.id} status={status} isAssignee={isAssignee} />
              ) : pendingSubmission && manages ? (
                <div className="rounded-[20px] border border-warning/30 bg-warning-soft/60 p-4">
                  <p className="text-sm font-medium text-warning">{t('tasks.pendingReview')}</p>
                  <p className="mt-1 text-xs text-muted">
                    {assigneeName} · {formatDateTime(pendingSubmission.submitted_at, locale, timezone)}
                  </p>
                  {pendingSubmission.comment && (
                    <p className="mt-2 whitespace-pre-wrap text-sm">{pendingSubmission.comment}</p>
                  )}
                  {(attachmentsBySubmission.get(pendingSubmission.id) ?? []).length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {(attachmentsBySubmission.get(pendingSubmission.id) ?? []).map((file) => {
                        const url = urlMap[file.storage_path];
                        return (
                          <li key={file.id} className="flex items-center gap-2 text-sm">
                            <Paperclip className="size-3.5 shrink-0 text-muted" aria-hidden />
                            {url ? (
                              <a
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="truncate font-medium text-primary hover:underline"
                              >
                                {file.file_name ?? t('tasks.download')}
                              </a>
                            ) : (
                              <span className="truncate text-muted">
                                {file.file_name ?? t('common.notAvailable')}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="mt-4">
                    <ReviewSubmission
                      submissionId={pendingSubmission.id}
                      taskTitle={task.title}
                      employeeName={assigneeName}
                      submissionComment={pendingSubmission.comment}
                      submittedAt={pendingSubmission.submitted_at}
                      locale={locale}
                    />
                  </div>
                </div>
              ) : status === 'submitted' ? (
                <p className="text-sm text-muted">{t('tasks.awaitingReview')}</p>
              ) : isAdmin ? (
                <p className="text-sm text-muted">
                  {status === 'approved'
                    ? t('statuses.approved')
                    : status === 'cancelled'
                      ? t('statuses.cancelled')
                      : t('tasks.waitingForEmployee')}
                </p>
              ) : (
                <p className="text-sm text-muted">{t('tasks.notYourTask')}</p>
              )}
            </CardContent>
          </Card>

          {/* Description / instructions */}
          <Card className={isAssignee ? 'order-1' : 'order-2'}>
            <CardHeader>
              <div>
                <CardTitle>{t('tasks.description')}</CardTitle>
                <CardDescription>{t('tasks.instructions')}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {task.description ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{task.description}</p>
              ) : (
                <p className="text-sm text-muted">{t('common.notAvailable')}</p>
              )}

              {taskAttachments.length > 0 && (
                <div className="rounded-[20px] border border-border bg-surface-2 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Paperclip className="size-3.5 shrink-0 text-muted" aria-hidden />
                    {t('tasks.managerAttachments')}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {taskAttachments.map((file) => {
                      const url = urlMap[file.storage_path];
                      return (
                        <li key={file.id} className="min-w-0 max-w-full">
                          {url ? (
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-60 items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-primary transition hover:border-primary/40"
                            >
                              <Paperclip className="size-3.5 shrink-0" aria-hidden />
                              <span className="truncate">
                                {file.file_name ?? t('tasks.download')}
                              </span>
                            </a>
                          ) : (
                            <span className="inline-flex max-w-60 items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted">
                              <Paperclip className="size-3.5 shrink-0" aria-hidden />
                              {file.file_name ?? t('common.notAvailable')}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Submissions */}
          <Card className="order-3">
            <CardHeader>
              <div>
                <CardTitle>{t('tasks.submissionHistory')}</CardTitle>
                <CardDescription>
                  {t('tasks.reviewHistory')}: {submissions.length}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-2">
              {submissions.length === 0 ? (
                <p className="py-4 text-sm text-muted">{t('tasks.noHistory')}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {submissions.map((submission) => {
                    const files = attachmentsBySubmission.get(submission.id) ?? [];
                    const reviewer = submission.reviewed_by
                      ? (profileNames.get(submission.reviewed_by)?.name ?? '—')
                      : null;
                    return (
                      <li key={submission.id} className="py-4 first:pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={SUBMISSION_TONE[submission.status]}>
                            {submission.status === 'pending'
                              ? t('tasks.pendingReview')
                              : submission.status === 'approved'
                                ? t('tasks.approved')
                                : t('tasks.rejected')}
                          </Badge>
                          <span className="text-xs text-muted">
                            {t('tasks.submittedAt')}:{' '}
                            {formatDateTime(submission.submitted_at, locale, timezone)}
                          </span>
                        </div>
                        {submission.comment && (
                          <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap">
                            {submission.comment}
                          </p>
                        )}
                        {files.length > 0 && (
                          <ul className="mt-2.5 flex flex-wrap gap-2">
                            {files.map((file) => {
                              const url = urlMap[file.storage_path];
                              return (
                                <li key={file.id}>
                                  {url ? (
                                    <a
                                      href={url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex max-w-60 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 py-1.5 text-xs font-medium text-primary transition hover:border-primary/40"
                                    >
                                      <Paperclip className="size-3.5 shrink-0" aria-hidden />
                                      <span className="truncate">{file.file_name ?? t('tasks.download')}</span>
                                    </a>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 py-1.5 text-xs text-muted">
                                      <Paperclip className="size-3.5 shrink-0" aria-hidden />
                                      {file.file_name ?? t('common.notAvailable')}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        {submission.status !== 'pending' && (
                          <p className="mt-2 text-xs text-muted">
                            {t('tasks.reviewedAt')}:{' '}
                            {formatDateTime(submission.reviewed_at, locale, timezone)}
                            {reviewer ? ` · ${t('tasks.reviewedBy')}: ${reviewer}` : ''}
                          </p>
                        )}
                        {submission.review_comment && (
                          <div className="mt-2.5 rounded-[18px] border border-border bg-surface-2 px-3.5 py-3">
                            <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                              {t('tasks.managerFeedback')}
                            </p>
                            <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap">
                              {submission.review_comment}
                            </p>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('tasks.taskDetails')}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="text-xs text-muted">{t('tasks.storeLabel')}</p>
                  <p className="font-medium">{store?.name ?? '—'}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <UserIcon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="text-xs text-muted">{t('tasks.assignee')}</p>
                  <p className="font-medium">{assigneeName}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <UserIcon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="text-xs text-muted">{t('tasks.createdBy')}</p>
                  <p className="font-medium">{creatorName}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="text-xs text-muted">{t('tasks.startDate')}</p>
                  <p className="font-medium">{task.start_date}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="text-xs text-muted">{t('tasks.deadline')}</p>
                  <p className="font-medium">{formatDateTime(task.deadline, locale, timezone)}</p>
                </div>
              </div>
              {task.completed_at && (
                <div className="flex items-start gap-2.5">
                  <FileText className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  <div>
                    <p className="text-xs text-muted">{t('statuses.approved')}</p>
                    <p className="font-medium">{formatDateTime(task.completed_at, locale, timezone)}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <History className="size-4 text-muted" aria-hidden />
                <CardTitle>{t('tasks.statusHistory')}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              {history.length === 0 ? (
                <p className="text-sm text-muted">{t('tasks.noHistory')}</p>
              ) : (
                <ol className="relative space-y-4 border-l border-border pl-4">
                  {history.map((entry) => (
                    <li key={entry.id} className="relative">
                      <span
                        className="absolute top-1 -left-[21px] size-2.5 rounded-full border-2 border-surface bg-primary"
                        aria-hidden
                      />
                      <p className="text-sm font-medium">
                        {entry.from_status
                          ? `${t(`statuses.${entry.from_status}`)} → ${t(`statuses.${entry.to_status}`)}`
                          : t(`statuses.${entry.to_status}`)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {formatDateTime(entry.created_at, locale, timezone)}
                        {entry.changed_by
                          ? ` · ${profileNames.get(entry.changed_by)?.name ?? '—'}`
                          : ''}
                      </p>
                      {entry.note && <p className="mt-1 text-sm text-muted">{entry.note}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
