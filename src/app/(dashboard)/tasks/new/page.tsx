import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireAdmin } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { getTaskFormOptions } from '@/lib/data/task-options';
import { TaskForm } from '@/components/tasks/task-form';

export const metadata: Metadata = { title: 'New task' };

export default async function NewTaskPage() {
  const ctx = await requireAdmin();
  const { t } = await getServerI18n();
  const { stores, assignees } = await getTaskFormOptions(ctx);

  return (
    <div>
      <div className="mb-6">
        <Link
          href="/tasks"
          className="mb-1 inline-flex h-11 items-center gap-1.5 text-xs font-medium text-muted transition hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {t('tasks.backToList')}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.7rem]">
          {t('tasks.newTask')}
        </h1>
        <p className="mt-1 text-sm text-muted">{t('tasks.subtitle')}</p>
      </div>

      {stores.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface-2/50 p-8 text-center text-sm text-muted">
          {t('stores.noStores')}
        </div>
      ) : (
        <TaskForm stores={stores} assignees={assignees} />
      )}
    </div>
  );
}
