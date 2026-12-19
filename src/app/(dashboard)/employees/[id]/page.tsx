import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth/guards';
import { canManageUser } from '@/lib/auth/permissions';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { isValidUuid } from '@/lib/data/validators';
import { EmployeeDetailView, type EmployeeDetailData } from '@/components/employees/employee-detail';
import type { Profile, Store, StoreMembership } from '@/lib/types';

export const metadata: Metadata = { title: 'Employee' };

export default async function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAdmin();
  await getServerI18n();
  const { id } = await params;
  if (!isValidUuid(id)) notFound();

  const supabase = await createClient();
  const { data: profileRow } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
  if (!profileRow) notFound();
  const profile = profileRow as Profile;

  const [membershipsRes, tasksRes, attendanceRes, performanceRes] = await Promise.all([
    supabase.from('store_memberships').select('*').eq('user_id', id),
    supabase
      .from('tasks')
      .select('id, title, status, priority, deadline, completed_at')
      .eq('assigned_to', id)
      .order('deadline', { ascending: false })
      .limit(50),
    supabase
      .from('v_attendance_daily')
      .select(
        'id, work_date, store_name, timezone, check_in_time, check_out_time, worked_minutes, is_late, is_early_leave',
      )
      .eq('employee_id', id)
      .order('work_date', { ascending: false })
      .limit(30),
    supabase
      .from('performance_records')
      .select(
        'id, period_start, period_end, performance_score, completed_tasks, overdue_tasks, attendance_days, late_days',
      )
      .eq('employee_id', id)
      .order('created_at', { ascending: false })
      .limit(12),
  ]);

  for (const [label, res] of [
    ['memberships', membershipsRes],
    ['tasks', tasksRes],
    ['attendance', attendanceRes],
    ['performance', performanceRes],
  ] as const) {
    if (res.error) console.error(`[androdex:employee] ${label}:`, res.error.message);
  }

  const memberships = (membershipsRes.data ?? []) as StoreMembership[];

  // Store admins may only inspect employee accounts that belong to their stores.
  if (
    ctx.role !== 'super_admin' &&
    !canManageUser(ctx, { id, role: profile.role, storeIds: memberships.map((m) => m.store_id) })
  ) {
    notFound();
  }

  const storeIds = memberships.map((m) => m.store_id);
  const storeNames = new Map<string, string>();
  if (storeIds.length > 0) {
    const { data: stores } = await supabase.from('stores').select('id, name').in('id', storeIds);
    for (const store of (stores ?? []) as Array<Pick<Store, 'id' | 'name'>>) {
      storeNames.set(store.id, store.name);
    }
  }

  const data: EmployeeDetailData = {
    id: profile.id,
    fullName: profile.full_name,
    email: profile.email,
    phone: profile.phone,
    role: profile.role,
    isActive: profile.is_active,
    createdAt: profile.created_at,
    storeNames: storeIds.map((storeId) => storeNames.get(storeId) ?? '—'),
    tasks: (tasksRes.data ?? []) as EmployeeDetailData['tasks'],
    attendance: (attendanceRes.data ?? []) as EmployeeDetailData['attendance'],
    performance: (performanceRes.data ?? []) as EmployeeDetailData['performance'],
  };

  return <EmployeeDetailView employee={data} />;
}
