'use client';

import Link from 'next/link';
import { CheckCircle2, Clock, FileText, Paperclip, Store as StoreIcon, User as UserIcon } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  EmptyState,
  PageHeader,
} from '@/components/ui/primitives';
import { ReviewSubmission } from '@/components/tasks/review-submission';
import { formatDateTime, formatRelative } from '@/lib/format';

export interface ApprovalItem {
  submissionId: string;
  taskId: string;
  taskTitle: string;
  storeName: string;
  employeeName: string;
  submittedAt: string;
  comment: string | null;
  timezone: string;
  attachments: Array<{
    id: string;
    fileName: string;
    fileType: string | null;
    url: string | null;
  }>;
}

export function ApprovalsView({
  items,
  locale,
}: {
  items: ApprovalItem[];
  locale: 'uz' | 'ru' | 'en';
}) {
  const { t } = useI18n();

  return (
    <div>
      <PageHeader title={t('nav.approvals')} description={t('tasks.reviewHint')} />

      {items.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="size-5" aria-hidden />}
          title={t('dashboard.noSubmissions')}
          description={t('tasks.awaitingReview')}
        />
      ) : (
        <div className="grid gap-4">
          {items.map((item) => (
            <Card key={item.submissionId}>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/tasks/${item.taskId}`}
                      className="text-base font-semibold hover:text-primary"
                    >
                      {item.taskTitle}
                    </Link>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1">
                        <StoreIcon className="size-3.5" aria-hidden />
                        {item.storeName}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <UserIcon className="size-3.5" aria-hidden />
                        {item.employeeName}
                      </span>
                      <span className="inline-flex items-center gap-1" title={formatDateTime(item.submittedAt, locale, item.timezone)}>
                        <Clock className="size-3.5" aria-hidden />
                        {formatRelative(item.submittedAt, locale)}
                      </span>
                    </div>
                  </div>
                  <Badge tone="warning">{t('tasks.pendingReview')}</Badge>
                </div>

                {item.comment && (
                  <p className="rounded-xl border border-border bg-surface-2 px-3.5 py-3 text-sm leading-relaxed whitespace-pre-wrap">
                    {item.comment}
                  </p>
                )}

                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted uppercase">
                    <Paperclip className="size-3.5" aria-hidden />
                    {t('tasks.attachments')}
                  </p>
                  {item.attachments.length === 0 ? (
                    <p className="text-xs text-muted">{t('tasks.noEvidence')}</p>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {item.attachments.map((file) => (
                        <li key={file.id}>
                          {file.url ? (
                            <a
                              href={file.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-64 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-primary transition hover:border-primary/40"
                            >
                              <FileText className="size-3.5 shrink-0" aria-hidden />
                              <span className="truncate">{file.fileName}</span>
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs text-muted">
                              <FileText className="size-3.5 shrink-0" aria-hidden />
                              {file.fileName}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-border pt-4">
                  <ReviewSubmission
                    submissionId={item.submissionId}
                    taskTitle={item.taskTitle}
                    employeeName={item.employeeName}
                    submissionComment={item.comment}
                    submittedAt={item.submittedAt}
                    locale={locale}
                  />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
