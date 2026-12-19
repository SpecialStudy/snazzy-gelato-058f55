import type { TaskStatus, TaskPriority, AdjustmentStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-3 text-muted ring-border-strong/60',
  primary: 'bg-primary-soft text-primary ring-primary/20',
  success: 'bg-success-soft text-success ring-success/25',
  warning: 'bg-warning-soft text-warning ring-warning/25',
  danger: 'bg-danger-soft text-danger ring-danger/25',
  info: 'bg-info-soft text-info ring-info/25',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export const TASK_STATUS_TONE: Record<TaskStatus, BadgeTone> = {
  new: 'info',
  accepted: 'primary',
  in_progress: 'primary',
  submitted: 'warning',
  approved: 'success',
  rejected: 'danger',
  overdue: 'danger',
  cancelled: 'neutral',
};

export const PRIORITY_TONE: Record<TaskPriority, BadgeTone> = {
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  critical: 'danger',
};

export const ADJUSTMENT_TONE: Record<AdjustmentStatus, BadgeTone> = {
  proposed: 'warning',
  approved: 'success',
  rejected: 'danger',
  void: 'neutral',
};
