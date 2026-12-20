import type { Metadata } from 'next';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import {
  PlansView,
  type PlanEmployeeOption,
  type PlanItem,
  type PlanStoreOption,
} from '@/components/plans/plans-view';
import type { Plan, Profile, Store, StoreMembership } from '@/lib/types';

export const metadata: Metadata = { title: 'Plans' };

export default async function PlansPage() {
  const ctx = await requireAuth();
  const { locale } = await getServerI18n();
  const supabase = await createClient();

  const canManage = ctx.role !== 'employee';

  const [plansRes, storesRes, membershipsRes, profilesRes] = await Promise.all([
    supabase.from('plans').select('*').order('created_at', { ascending: false }),
    supabase.from('stores').select('id, name, is_active, timezone').order('name'),
    canManage
      ? supabase
          .from('store_memberships')
          .select('user_id, store_id')
          .eq('membership_role', 'employee')
      : Promise.resolve({ data: [] as Array<Pick<StoreMembership, 'user_id' | 'store_id'>>, error: null }),
    canManage
      ? supabase.from('profiles').select('id, full_name').eq('role', 'employee').eq('is_active', true)
      : Promise.resolve({ data: [] as Array<Pick<Profile, 'id' | 'full_name'>>, error: null }),
  ]);

  for (const [label, res] of [
    ['plans', plansRes],
    ['stores', storesRes],
    ['memberships', membershipsRes],
    ['profiles', profilesRes],
  ] as const) {
    if (res.error) console.error(`[androdex:plans] ${label}:`, res.error.message);
  }

  const allStores = (storesRes.data ?? []) as Array<
    Pick<Store, 'id' | 'name' | 'is_active' | 'timezone'>
  >;
  const storeNameById = new Map(allStores.map((store) => [store.id, store.name]));

  const profiles = (profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name'>>;
  const nameById = new Map(profiles.map((profile) => [profile.id, profile.full_name]));

  const manageableStores: PlanStoreOption[] = allStores
    .filter((store) => ctx.role === 'super_admin' || ctx.managedStoreIds.includes(store.id))
    .map((store) => ({
      id: store.id,
      name: store.name,
      isActive: store.is_active,
      timezone: store.timezone,
    }));
  const manageableIds = new Set(manageableStores.map((store) => store.id));

  const employeesByStore: Record<string, PlanEmployeeOption[]> = {};
  for (const membership of (membershipsRes.data ?? []) as Array<
    Pick<StoreMembership, 'user_id' | 'store_id'>
  >) {
    if (!manageableIds.has(membership.store_id)) continue;
    const fullName = nameById.get(membership.user_id);
    if (!fullName) continue;
    const list = employeesByStore[membership.store_id] ?? [];
    if (!list.some((item) => item.id === membership.user_id)) {
      list.push({ id: membership.user_id, fullName });
    }
    employeesByStore[membership.store_id] = list;
  }
  for (const list of Object.values(employeesByStore)) {
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  const plans: PlanItem[] = ((plansRes.data ?? []) as Plan[]).map((plan) => ({
    id: plan.id,
    storeId: plan.store_id,
    storeName: storeNameById.get(plan.store_id) ?? '—',
    employeeId: plan.employee_id,
    employeeName: plan.employee_id ? (nameById.get(plan.employee_id) ?? '—') : null,
    title: plan.title,
    description: plan.description,
    periodType: plan.period_type,
    targetValue: Number(plan.target_value),
    actualValue: Number(plan.actual_value),
    startDate: plan.start_date,
    endDate: plan.end_date,
  }));

  return (
    <PlansView
      plans={plans}
      stores={manageableStores}
      employeesByStore={employeesByStore}
      canManage={canManage}
      locale={locale}
    />
  );
}
