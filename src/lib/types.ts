// Shared domain types. These mirror the SQL schema in supabase/migrations.

export type UserRole = 'super_admin' | 'store_admin' | 'employee';
export type MembershipRole = 'store_admin' | 'employee';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type TaskStatus =
  | 'new'
  | 'accepted'
  | 'in_progress'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'overdue'
  | 'cancelled';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';
export type PeriodType = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual' | 'custom';
export type RuleType = 'bonus' | 'penalty';
export type CalculationType = 'fixed' | 'percentage' | 'per_task' | 'per_attendance';
export type AdjustmentStatus = 'proposed' | 'approved' | 'rejected' | 'void';
export type NotificationType =
  | 'task_assigned'
  | 'task_due_soon'
  | 'task_overdue'
  | 'task_submitted'
  | 'task_approved'
  | 'task_rejected'
  | 'check_in'
  | 'check_out'
  | 'system';
export type Locale = 'uz' | 'ru' | 'en';
export type ThemePreference = 'light' | 'dark' | 'system';

export interface Profile {
  id: string;
  full_name: string;
  phone: string | null;
  email: string;
  role: UserRole;
  preferred_language: Locale;
  theme: ThemePreference;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Store {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  work_start_time: string;
  work_end_time: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StoreMembership {
  id: string;
  user_id: string;
  store_id: string;
  membership_role: MembershipRole;
  created_at: string;
}

export interface Task {
  id: string;
  store_id: string;
  title: string;
  description: string | null;
  assigned_to: string;
  created_by: string;
  priority: TaskPriority;
  status: TaskStatus;
  start_date: string;
  deadline: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskStatusHistory {
  id: string;
  task_id: string;
  from_status: TaskStatus | null;
  to_status: TaskStatus;
  changed_by: string | null;
  note: string | null;
  created_at: string;
}

export interface TaskSubmission {
  id: string;
  task_id: string;
  employee_id: string;
  comment: string | null;
  submitted_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_comment: string | null;
  status: SubmissionStatus;
  created_at: string;
}

export interface TaskAttachment {
  id: string;
  task_id: string;
  submission_id: string | null;
  uploaded_by: string;
  storage_path: string;
  file_name: string | null;
  file_type: string | null;
  file_size: number | null;
  created_at: string;
}

export interface Attendance {
  id: string;
  employee_id: string;
  store_id: string;
  work_date: string;
  check_in_time: string;
  check_out_time: string | null;
  check_in_latitude: number | null;
  check_in_longitude: number | null;
  check_out_latitude: number | null;
  check_out_longitude: number | null;
  check_in_distance_m: number | null;
  check_out_distance_m: number | null;
  check_in_photo_path: string | null;
  check_out_photo_path: string | null;
  notes: string | null;
  created_at: string;
}

export interface AttendanceDaily extends Attendance {
  store_name: string;
  timezone: string;
  employee_name: string;
  is_late: boolean;
  is_early_leave: boolean;
  worked_minutes: number | null;
}

export interface Plan {
  id: string;
  store_id: string;
  employee_id: string | null;
  title: string;
  description: string | null;
  period_type: PeriodType;
  target_value: number;
  actual_value: number;
  start_date: string;
  end_date: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface PerformanceRecord {
  id: string;
  employee_id: string;
  store_id: string;
  period_start: string;
  period_end: string;
  completed_tasks: number;
  overdue_tasks: number;
  submitted_tasks: number;
  attendance_days: number;
  late_days: number;
  performance_score: number;
  created_at: string;
}

export interface BonusPenaltyRule {
  id: string;
  store_id: string | null;
  name: string;
  rule_type: RuleType;
  calculation_type: CalculationType;
  amount: number;
  metric: string | null;
  threshold: number | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BonusPenaltyRecord {
  id: string;
  employee_id: string;
  store_id: string;
  rule_id: string | null;
  amount: number;
  reason: string;
  status: AdjustmentStatus;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  is_read: boolean;
  link: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  store_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface SystemSettings {
  id: boolean;
  platform_name: string;
  support_email: string | null;
  default_locale: Locale;
  late_grace_minutes: number;
  task_due_soon_hours: number;
  max_upload_mb: number;
  bonus_module_enabled: boolean;
  updated_by: string | null;
  updated_at: string;
}

/** Server-resolved identity. Never constructed from client input. */
export interface AuthContext {
  userId: string;
  profile: Profile;
  role: UserRole;
  memberships: StoreMembership[];
  /** Stores whose data the user may read (all stores for super admins). */
  accessibleStoreIds: string[];
  /** Stores the user may administer. */
  managedStoreIds: string[];
  /** True for super_admin. */
  isSuperAdmin: boolean;
  /** True for store_admin (and super_admin for convenience checks). */
  canManage: boolean;
}
