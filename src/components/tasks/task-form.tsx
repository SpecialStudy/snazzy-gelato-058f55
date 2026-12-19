'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import {
  Button,
  Card,
  CardContent,
  Field,
  FormBanner,
  Input,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import { applyFieldErrors, zodIssuesToFieldErrors } from '@/components/forms/form-utils';
import { createTaskAction, updateTaskAction } from '@/actions/tasks';
import { taskSchema } from '@/lib/validation';
import { toDateTimeLocalValue } from '@/lib/format';
import type { Store, Task, TaskPriority } from '@/lib/types';

export interface AssigneeOption {
  id: string;
  fullName: string;
  storeId: string;
}

interface TaskFormValues {
  storeId: string;
  assignedTo: string;
  title: string;
  description: string;
  priority: TaskPriority;
  startDate: string;
  deadlineLocal: string;
}

const FIELDS = [
  'storeId',
  'assignedTo',
  'title',
  'description',
  'priority',
  'startDate',
  'deadline',
] as const;

function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function TaskForm({
  stores,
  assignees,
  task,
}: {
  stores: Array<Pick<Store, 'id' | 'name'>>;
  assignees: AssigneeOption[];
  task?: Task;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [banner, setBanner] = useState<string | null>(null);

  const defaultStoreId = task?.store_id ?? stores[0]?.id ?? '';

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({
    defaultValues: {
      storeId: defaultStoreId,
      assignedTo: task?.assigned_to ?? assignees.find((a) => a.storeId === defaultStoreId)?.id ?? '',
      title: task?.title ?? '',
      description: task?.description ?? '',
      priority: task?.priority ?? 'medium',
      startDate: task?.start_date ?? todayLocal(),
      deadlineLocal: toDateTimeLocalValue(task?.deadline),
    },
  });

  const storeId = watch('storeId');
  const storeAssignees = useMemo(
    () => assignees.filter((a) => a.storeId === storeId),
    [assignees, storeId],
  );

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const deadlineIso = values.deadlineLocal ? new Date(values.deadlineLocal).toISOString() : '';
    const payload = {
      id: task?.id,
      storeId: values.storeId,
      title: values.title,
      description: values.description,
      assignedTo: values.assignedTo,
      priority: values.priority,
      startDate: values.startDate,
      deadline: deadlineIso,
    };
    const parsed = taskSchema.safeParse(payload);
    if (!parsed.success) {
      const fieldErrors = zodIssuesToFieldErrors(parsed.error);
      if (fieldErrors.deadlineLocal) {
        fieldErrors.deadline = fieldErrors.deadlineLocal;
        delete fieldErrors.deadlineLocal;
      }
      applyFieldErrors(setError, fieldErrors, FIELDS);
      setBanner(t('errors.invalidInput'));
      return;
    }

    if (task) {
      const result = await updateTaskAction({ ...parsed.data, id: task.id });
      if (!result.ok) {
        const remaining = applyFieldErrors(setError, result.fieldErrors, FIELDS);
        setBanner(remaining[0] ?? result.message ?? t('common.error'));
        return;
      }
      toast.push(t('tasks.taskUpdated'), 'success');
      router.push(`/tasks/${task.id}`);
      router.refresh();
      return;
    }

    const result = await createTaskAction(parsed.data);
    if (!result.ok) {
      const remaining = applyFieldErrors(setError, result.fieldErrors, FIELDS);
      setBanner(remaining[0] ?? result.message ?? t('common.error'));
      return;
    }
    toast.push(t('tasks.taskCreated'), 'success');
    router.push(`/tasks/${result.data.id}`);
    router.refresh();
  });

  return (
    <Card className="max-w-3xl">
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {banner && <FormBanner variant="error">{banner}</FormBanner>}

          <Field label={t('tasks.taskTitle')} htmlFor="task-title" error={errors.title?.message} required>
            <Input
              id="task-title"
              placeholder={t('tasks.taskTitlePlaceholder')}
              aria-invalid={Boolean(errors.title)}
              {...register('title')}
            />
          </Field>

          <Field
            label={t('tasks.description')}
            htmlFor="task-description"
            error={errors.description?.message}
          >
            <Textarea
              id="task-description"
              rows={4}
              placeholder={t('tasks.descriptionPlaceholder')}
              aria-invalid={Boolean(errors.description)}
              {...register('description')}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('tasks.storeLabel')} htmlFor="task-store" error={errors.storeId?.message} required>
              <Select
                id="task-store"
                aria-invalid={Boolean(errors.storeId)}
                {...register('storeId')}
              >
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={t('tasks.assignee')}
              htmlFor="task-assignee"
              error={errors.assignedTo?.message}
              required
            >
              <Select
                id="task-assignee"
                aria-invalid={Boolean(errors.assignedTo)}
                {...register('assignedTo')}
              >
                <option value="">{t('tasks.selectAssignee')}</option>
                {storeAssignees.map((assignee) => (
                  <option key={assignee.id} value={assignee.id}>
                    {assignee.fullName}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label={t('tasks.priority')}
              htmlFor="task-priority"
              error={errors.priority?.message}
              required
            >
              <Select id="task-priority" {...register('priority')}>
                <option value="low">{t('priorities.low')}</option>
                <option value="medium">{t('priorities.medium')}</option>
                <option value="high">{t('priorities.high')}</option>
                <option value="critical">{t('priorities.critical')}</option>
              </Select>
            </Field>
            <Field
              label={t('tasks.startDate')}
              htmlFor="task-start"
              error={errors.startDate?.message}
              required
            >
              <Input
                id="task-start"
                type="date"
                aria-invalid={Boolean(errors.startDate)}
                {...register('startDate')}
              />
            </Field>
            <Field
              label={t('tasks.deadline')}
              htmlFor="task-deadline"
              error={errors.deadlineLocal?.message}
              required
            >
              <Input
                id="task-deadline"
                type="datetime-local"
                aria-invalid={Boolean(errors.deadlineLocal)}
                {...register('deadlineLocal')}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {task ? t('common.save') : t('tasks.newTask')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
