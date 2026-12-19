import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { EmployeesView, type EmployeeRow, type StoreOption } from '@/components/employees/employees-view';
import type { Profile, Store, StoreMembership } from '@/lib/types';

export const metadata: Metadata = { title: 'Employees' };

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string }>;
}) {
  const ctx = await requireAdmin();
  await getServerI18n();
  const params = await searchParams;
  const supabase = await createClient();

  const [profilesRes, membershipsRes, storesRes] = await Promise.all([
    supabase.from('profiles').select('*').in('role', ['employee', 'store_admin']).order('full_name'),
    supabase.from('store_memberships').select('*'),
    supabase.from('stores').select('id, name, is_active').order('name'),
  ]);

  for (const [label, res] of [
    ['profiles', profilesRes],
    ['memberships', membershipsRes],
    ['stores', storesRes],
  ] as const) {
    if (res.error) console.error(`[androdex:employees] ${label}:`, res.error.message);
  }

  const profiles = ((profilesRes.data ?? []) as Profile[]).filter((p) => p.id !== ctx.userId);
  const memberships = (membershipsRes.data ?? []) as StoreMembership[];
  const canAssignStoreAdmin = ctx.role === 'super_admin';
  const stores = ((storesRes.data ?? []) as Array<Pick<Store, 'id' | 'name' | 'is_active'>>)
    .filter((store) => canAssignStoreAdmin || ctx.managedStoreIds.includes(store.id))
    .map<StoreOption>((store) => ({ id: store.id, name: store.name, isActive: store.is_active }));

  const membershipsByUser = new Map<string, StoreMembership[]>();
  for (const membership of memberships) {
    const list = membershipsByUser.get(membership.user_id) ?? [];
    list.push(membership);
    membershipsByUser.set(membership.user_id, list);
  }

  const storeNameById = new Map(stores.map((s) => [s.id, s.name]));
  // Store admins only see store IDs for stores they manage (RLS scopes the rows).
  const employees: EmployeeRow[] = profiles.map((profile) => {
    const list = (membershipsByUser.get(profile.id) ?? []).filter(
      (m) => canAssignStoreAdmin || ctx.accessibleStoreIds.includes(m.store_id),
    );
    return {
      id: profile.id,
      fullName: profile.full_name,
      email: profile.email,
      phone: profile.phone,
      role: profile.role,
      isActive: profile.is_active,
      createdAt: profile.created_at,
      storeIds: list.map((m) => m.store_id),
      storeNames: list.map((m) => storeNameById.get(m.store_id) ?? '—'),
    };
  });

  const initialStoreFilter =
    params.store && stores.some((s) => s.id === params.store) ? params.store : undefined;

  return (
    <EmployeesView
      employees={employees}
      stores={stores}
      canAssignStoreAdmin={canAssignStoreAdmin}
      currentUserId={ctx.userId}
      initialStoreFilter={initialStoreFilter}
    />
  );
}
