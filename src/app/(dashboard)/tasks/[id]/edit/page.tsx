import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireAdmin } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { getTaskFormOptions } from '@/lib/data/task-options';
import { createClient } from '@/lib/supabase/server';
import { TaskForm } from '@/components/tasks/task-form';
import { isValidUuid } from '@/lib/data/validators';
import type { Task } from '@/lib/types';

export const metadata: Metadata = { title: 'Edit task' };

export default async function EditTaskPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireAdmin();
  const { t } = await getServerI18n();
  const { id } = await params;
  if (!isValidUuid(id)) notFound();

  const supabase = await createClient();
  const { data } = await supabase.from('tasks').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const task = data as Task;

  if (['submitted', 'approved', 'cancelled'].includes(task.status)) {
    redirect(`/tasks/${task.id}`);
  }

  const { stores, assignees } = await getTaskFormOptions(ctx);

  return (
    <div>
      <div className="mb-6">
        <Link
          href={`/tasks/${task.id}`}
          className="mb-1 inline-flex h-11 items-center gap-1.5 text-xs font-medium text-muted transition hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {t('tasks.backToList')}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.7rem]">
          {t('tasks.editTask')}
        </h1>
      </div>

      <TaskForm stores={stores} assignees={assignees} task={task} />
    </div>
  );
}
