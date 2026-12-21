'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  assertActionStoreManage,
  requireActionAdmin,
  requireActionAuth,
} from '@/lib/auth/action-guards';
import { logAudit } from '@/lib/audit';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { canTransition } from '@/lib/domain';
import {
  reviewSchema,
  taskActionSchema,
  taskIdSchema,
  taskSchema,
  uuidField,
} from '@/lib/validation';
import {
  TASK_EVIDENCE_BUCKET,
  taskEvidencePath,
  validateEvidenceFile,
  type ValidatedFile,
} from '@/lib/storage/paths';
import {
  MAX_EVIDENCE_FILES,
  isValidTaskAttachmentSet,
  type EvidenceAttachmentMeta,
} from '@/lib/storage/path-policy';
import { discardServerUpload, storeServerUpload } from '@/lib/storage/server-upload';
import { callRpc } from '@/lib/storage/signed';
import type { Task, TaskStatus } from '@/lib/types';

const taskUpdateSchema = taskSchema.safeExtend({ id: uuidField });

async function loadTaskForAdmin(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string,
): Promise<Task> {
  const { data, error } = await supabase.from('tasks').select('*').eq('id', taskId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('TASK_NOT_FOUND');
  return data as Task;
}

async function assertAssigneeEligible(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storeId: string,
  assigneeId: string,
): Promise<boolean> {
  const { data: membership } = await supabase
    .from('store_memberships')
    .select('id')
    .eq('store_id', storeId)
    .eq('user_id', assigneeId)
    .eq('membership_role', 'employee')
    .maybeSingle();
  if (!membership) return false;
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, is_active')
    .eq('id', assigneeId)
    .maybeSingle();
  return Boolean(profile && profile.role === 'employee' && profile.is_active);
}

export async function createTaskAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = taskSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionAdmin();
    assertActionStoreManage(ctx, data.storeId);

    const supabase = await createClient();
    const { data: store } = await supabase
      .from('stores')
      .select('id, is_active')
      .eq('id', data.storeId)
      .maybeSingle();
    if (!store) return failure('notFound', 'Store not found');
    if (!store.is_active) {
      return failure('invalidState', 'Cannot create tasks for an inactive store');
    }

    if (!(await assertAssigneeEligible(supabase, data.storeId, data.assignedTo))) {
      return failure('invalidInput', 'Assignee must be an active employee of the store', {
        assignedTo: ['Select an active employee of this store'],
      });
    }

    const { data: created, error } = await supabase
      .from('tasks')
      .insert({
        store_id: data.storeId,
        title: data.title,
        description: data.description,
        assigned_to: data.assignedTo,
        created_by: ctx.userId,
        priority: data.priority,
        status: 'new',
        start_date: data.startDate,
        deadline: data.deadline,
      })
      .select('id')
      .single();
    if (error) throw error;
    if (!created) throw new Error('TASK_CREATE_FAILED');

    await logAudit(supabase, ctx, {
      action: 'task.created',
      entityType: 'task',
      entityId: created.id as string,
      storeId: data.storeId,
      metadata: { assigned_to: data.assignedTo, priority: data.priority },
    });

    revalidatePath('/tasks');
    revalidatePath('/dashboard');
    return ok({ id: created.id as string });
  } catch (error) {
    return toFailure(error);
  }
}

export async function updateTaskAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = taskUpdateSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionAdmin();
    assertActionStoreManage(ctx, data.storeId);

    const supabase = await createClient();
    const existing = await loadTaskForAdmin(supabase, data.id);
    assertActionStoreManage(ctx, existing.store_id);

    if (['submitted', 'approved', 'cancelled'].includes(existing.status)) {
      return failure('invalidState', 'This task can no longer be edited');
    }
    if (data.storeId !== existing.store_id) {
      return failure('invalidState', 'Tasks cannot be moved between stores');
    }
    const assigneeChanged = data.assignedTo !== existing.assigned_to;
    if (assigneeChanged && existing.status !== 'new') {
      return failure('invalidState', 'Only new tasks can be reassigned', {
        assignedTo: ['Reassigning is only allowed while the task is new'],
      });
    }
    if (assigneeChanged && !(await assertAssigneeEligible(supabase, data.storeId, data.assignedTo))) {
      return failure('invalidInput', 'Assignee must be an active employee of the store', {
        assignedTo: ['Select an active employee of this store'],
      });
    }

    const { data: updated, error } = await supabase
      .from('tasks')
      .update({
        title: data.title,
        description: data.description,
        assigned_to: data.assignedTo,
        priority: data.priority,
        start_date: data.startDate,
        deadline: data.deadline,
      })
      .eq('id', data.id)
      .select('id');
    if (error) throw error;
    if (!updated || updated.length !== 1) {
      return failure('invalidState', 'Task could not be updated');
    }

    await logAudit(supabase, ctx, {
      action: 'task.updated',
      entityType: 'task',
      entityId: data.id,
      storeId: data.storeId,
      metadata: { priority: data.priority },
    });

    revalidatePath('/tasks');
    revalidatePath(`/tasks/${data.id}`);
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function cancelTaskAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = taskIdSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAdmin();
    const supabase = await createClient();
    const task = await loadTaskForAdmin(supabase, parsed.data.taskId);
    assertActionStoreManage(ctx, task.store_id);

    if (!canTransition(task.status, 'cancelled')) {
      return failure('invalidTransition', `Cannot cancel a task in status ${task.status}`);
    }

    const { data: updated, error } = await supabase
      .from('tasks')
      .update({ status: 'cancelled' })
      .eq('id', task.id)
      .eq('status', task.status)
      .select('id');
    if (error) throw error;
    if (!updated || updated.length !== 1) {
      return failure('invalidState', 'Task status changed, please reload and try again');
    }

    await logAudit(supabase, ctx, {
      action: 'task.cancelled',
      entityType: 'task',
      entityId: task.id,
      storeId: task.store_id,
      metadata: { from_status: task.status },
    });

    revalidatePath('/tasks');
    revalidatePath(`/tasks/${task.id}`);
    revalidatePath('/approvals');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

/** Employee accepts a new task or starts work on an accepted/rejected/overdue task. */
export async function advanceTaskAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = taskActionSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAuth();
    const supabase = await createClient();

    const task = await callRpc<Task>(supabase, 'advance_task', {
      p_task_id: parsed.data.taskId,
      p_action: parsed.data.action,
    });
    if (!task || !task.id || !task.store_id) {
      throw new Error('TASK_NOT_FOUND');
    }

    await logAudit(supabase, ctx, {
      action: parsed.data.action === 'accept' ? 'task.accepted' : 'task.started',
      entityType: 'task',
      entityId: parsed.data.taskId,
      storeId: task.store_id,
      metadata: { actor: ctx.userId },
    });

    revalidatePath('/tasks');
    revalidatePath(`/tasks/${parsed.data.taskId}`);
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

/**
 * Employee submits a task for review with at least one evidence file.
 * Accepts a FormData payload (taskId, comment, files). Every file is validated
 * (magic bytes, MIME/extension consistency, size, safe name), uploaded to the
 * private bucket through the server-only client under the caller's own prefix
 * with an audit event, then registered atomically by submit_task() (which
 * re-validates the evidence and requires a non-empty set).
 */
export async function submitTaskAction(
  formData: FormData,
): Promise<ActionResult<{ submissionId: string }>> {
  const uploadedPaths: string[] = [];
  let callerSupabase: Awaited<ReturnType<typeof createClient>> | null = null;
  // Once submit_task() persists the submission + attachment rows, the
  // uploaded objects are referenced and must NOT be rolled back if the
  // follow-up audit write fails (the workflow itself has committed).
  let submissionPersisted = false;
  try {
    const ctx = await requireActionAuth();

    const taskIdParsed = taskIdSchema.safeParse({ taskId: formData.get('taskId') });
    if (!taskIdParsed.success) return fromZodError(taskIdParsed.error);
    const taskId = taskIdParsed.data.taskId;

    const rawComment = formData.get('comment');
    const comment = typeof rawComment === 'string' ? rawComment.trim() : '';
    if (comment.length > 4000) {
      return failure('invalidInput', 'Comment is too long', { comment: ['Comment is too long'] });
    }

    const supabase = await createClient();
    callerSupabase = supabase;
    const { data: taskRow, error: taskError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', taskId)
      .maybeSingle();
    if (taskError) throw taskError;
    if (!taskRow) return failure('taskNotFound', 'Task not found');
    const task = taskRow as Task;

    if (task.assigned_to !== ctx.userId) {
      return failure('forbidden', 'This task is not assigned to you');
    }
    const allowedStatuses: TaskStatus[] = ['accepted', 'in_progress', 'rejected', 'overdue'];
    if (!allowedStatuses.includes(task.status)) {
      return failure('invalidState', 'This task cannot be submitted in its current state');
    }

    const rawFiles = formData.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
    if (rawFiles.length === 0) {
      return failure('invalidInput', 'Upload at least one evidence file', {
        files: ['Upload at least one evidence file'],
      });
    }
    if (rawFiles.length > MAX_EVIDENCE_FILES) {
      return failure('invalidInput', `Up to ${MAX_EVIDENCE_FILES} files are allowed`, {
        files: [`Up to ${MAX_EVIDENCE_FILES} files are allowed`],
      });
    }

    const validated: ValidatedFile[] = [];
    for (const file of rawFiles) {
      validated.push(await validateEvidenceFile(file));
    }

    const planned = validated.map((file) => {
      const path = taskEvidencePath(task.store_id, ctx.userId, file.type);
      const meta: EvidenceAttachmentMeta = {
        storage_path: path,
        file_name: file.name,
        file_type: file.type,
        file_size: file.size,
      };
      return { file, path, meta };
    });

    const setCheck = isValidTaskAttachmentSet(
      planned.map((p) => p.meta),
      task.store_id,
      ctx.userId,
    );
    if (!setCheck.ok) {
      return failure('invalidInput', 'Invalid evidence attachments', {
        files: ['Invalid evidence attachments'],
      });
    }

    for (const item of planned) {
      await storeServerUpload({
        callerSupabase: supabase,
        bucket: TASK_EVIDENCE_BUCKET,
        path: item.path,
        file: item.file,
        storeId: task.store_id,
        actorId: ctx.userId,
      });
      uploadedPaths.push(item.path);
    }

    const submissionId = await callRpc<string>(supabase, 'submit_task', {
      p_task_id: taskId,
      p_comment: comment || null,
      p_attachments: planned.map((p) => p.meta),
    });
    if (typeof submissionId !== 'string' || submissionId.length === 0) {
      throw new Error('SUBMISSION_NOT_FOUND');
    }
    submissionPersisted = true;

    await logAudit(supabase, ctx, {
      action: 'task.submitted',
      entityType: 'task',
      entityId: taskId,
      storeId: task.store_id,
      metadata: { submission_id: submissionId, files: planned.length },
    });

    revalidatePath('/tasks');
    revalidatePath(`/tasks/${taskId}`);
    revalidatePath('/approvals');
    revalidatePath('/dashboard');
    return ok({ submissionId });
  } catch (error) {
    // Remove any evidence uploaded before the workflow failed so private files
    // never linger without a database reference.
    if (!submissionPersisted && uploadedPaths.length > 0) {
      try {
        if (!callerSupabase) callerSupabase = await createClient();
        for (const path of uploadedPaths) {
          await discardServerUpload(callerSupabase, TASK_EVIDENCE_BUCKET, path);
        }
      } catch {
        // best-effort cleanup
      }
    }
    return toFailure(error);
  }
}

/** Administrator reviews a pending submission — the only path to `approved`. */
export async function reviewTaskAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = reviewSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionAdmin();
    const supabase = await createClient();

    const { data: submission, error: submissionError } = await supabase
      .from('task_submissions')
      .select('*')
      .eq('id', data.submissionId)
      .maybeSingle();
    if (submissionError) throw submissionError;
    if (!submission) return failure('notFound', 'Submission not found');
    if (submission.status !== 'pending') {
      return failure('invalidState', 'This submission has already been reviewed');
    }

    const task = await loadTaskForAdmin(supabase, submission.task_id as string);
    assertActionStoreManage(ctx, task.store_id);

    const reviewed = await callRpc<Task>(supabase, 'review_task', {
      p_submission_id: data.submissionId,
      p_approve: data.decision === 'approve',
      p_comment: data.comment ? data.comment : null,
    });
    if (!reviewed || !reviewed.id) throw new Error('TASK_NOT_FOUND');

    await logAudit(supabase, ctx, {
      action: data.decision === 'approve' ? 'task.approved' : 'task.rejected',
      entityType: 'task',
      entityId: task.id,
      storeId: task.store_id,
      metadata: { submission_id: data.submissionId, has_comment: Boolean(data.comment) },
    });

    revalidatePath('/approvals');
    revalidatePath('/tasks');
    revalidatePath(`/tasks/${task.id}`);
    revalidatePath('/dashboard');
    revalidatePath('/performance');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

/** Flags open tasks past their deadline as `overdue` (admin-triggered sweep). */
export async function refreshOverdueTasksAction(): Promise<ActionResult<{ count: number }>> {
  try {
    await requireActionAdmin();
    const supabase = await createClient();
    const count = await callRpc<number>(supabase, 'refresh_overdue_tasks', {});
    revalidatePath('/tasks');
    revalidatePath('/approvals');
    revalidatePath('/dashboard');
    return ok({ count: Number(count ?? 0) });
  } catch (error) {
    return toFailure(error);
  }
}
