import { isTaskOverdue } from '@/lib/domain';
import type { TaskStatus } from '@/lib/types';

/**
 * Display-level task statuses required by the task workspace.
 * Stored statuses are NOT changed — this only groups them for labels/filters:
 *  - stored `new`                      → New
 *  - stored `accepted` + `in_progress` → In progress
 *  - stored `submitted`                → Submitted for review
 *  - stored `approved`                 → Approved
 *  - stored `rejected`                 → Returned for correction
 *  - derived overdue (open + past due) → Overdue (stored `overdue` also shown)
 *  - stored `cancelled`                → Cancelled (kept reachable; existing extra state)
 */
export type DisplayTaskStatus =
  | 'new'
  | 'in_progress'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'overdue'
  | 'cancelled';

export const DISPLAY_TASK_STATUSES: DisplayTaskStatus[] = [
  'new',
  'in_progress',
  'submitted',
  'approved',
  'rejected',
  'overdue',
  'cancelled',
];

export function displayTaskStatus(
  task: { status: TaskStatus; deadline: string },
  now = new Date(),
): DisplayTaskStatus {
  if (isTaskOverdue(task, now)) return 'overdue';
  if (task.status === 'accepted') return 'in_progress';
  return task.status as DisplayTaskStatus;
}

/** Tone lookup compatible with Badge (display statuses are stored keys). */
export function displayStatusAsTaskStatus(status: DisplayTaskStatus): TaskStatus {
  return status === 'in_progress' ? 'in_progress' : (status as TaskStatus);
}
