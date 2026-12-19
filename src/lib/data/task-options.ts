import 'server-only';

import { createClient } from '@/lib/supabase/server';
import type { AuthContext, Profile, Store, StoreMembership } from '@/lib/types';
import type { AssigneeOption } from '@/components/tasks/task-form';

/**
 * Stores and assignable employees the current administrator may use when
 * creating or editing a task. RLS scopes the underlying rows.
 */
export async function getTaskFormOptions(ctx: AuthContext): Promise<{
  stores: Array<Pick<Store, 'id' | 'name'>>;
  assignees: AssigneeOption[];
}> {
  const supabase = await createClient();
  const isSuper = ctx.role === 'super_admin';

  const [storesRes, membershipsRes, profilesRes] = await Promise.all([
    supabase.from('stores').select('id, name, is_active').order('name'),
    supabase.from('store_memberships').select('user_id, store_id').eq('membership_role', 'employee'),
    supabase.from('profiles').select('id, full_name, role, is_active').eq('role', 'employee'),
  ]);

  for (const [label, res] of [
    ['stores', storesRes],
    ['memberships', membershipsRes],
    ['profiles', profilesRes],
  ] as const) {
    if (res.error) console.error(`[androdex:task-options] ${label}:`, res.error.message);
  }

  const stores = ((storesRes.data ?? []) as Array<Pick<Store, 'id' | 'name' | 'is_active'>>)
    .filter((store) => isSuper || ctx.managedStoreIds.includes(store.id))
    .map((store) => ({ id: store.id, name: store.name }));

  const allowedStoreIds = new Set(stores.map((s) => s.id));
  const profileById = new Map(
    ((profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name' | 'is_active'>>).map((p) => [
      p.id,
      p,
    ]),
  );

  const assignees: AssigneeOption[] = [];
  const seen = new Set<string>();
  for (const membership of (membershipsRes.data ?? []) as Array<
    Pick<StoreMembership, 'user_id' | 'store_id'>
  >) {
    if (!allowedStoreIds.has(membership.store_id)) continue;
    const profile = profileById.get(membership.user_id);
    if (!profile || !profile.is_active) continue;
    const key = `${membership.store_id}:${membership.user_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    assignees.push({
      id: profile.id,
      fullName: profile.full_name,
      storeId: membership.store_id,
    });
  }
  assignees.sort((a, b) => a.fullName.localeCompare(b.fullName));

  return { stores, assignees };
}
