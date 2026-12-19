import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { StoresView } from '@/components/stores/stores-view';
import type { Store } from '@/lib/types';

export const metadata: Metadata = { title: 'Stores' };

export default async function StoresPage() {
  const ctx = await requireAdmin();
  await getServerI18n();
  const supabase = await createClient();

  const [storesRes, membershipsRes] = await Promise.all([
    supabase.from('stores').select('*').order('name', { ascending: true }),
    supabase.from('store_memberships').select('store_id'),
  ]);

  if (storesRes.error) console.error('[androdex:stores]', storesRes.error.message);
  if (membershipsRes.error) console.error('[androdex:memberships]', membershipsRes.error.message);

  const stores = (storesRes.data ?? []) as Store[];
  const memberCounts: Record<string, number> = {};
  for (const row of (membershipsRes.data ?? []) as Array<{ store_id: string }>) {
    memberCounts[row.store_id] = (memberCounts[row.store_id] ?? 0) + 1;
  }

  return (
    <StoresView stores={stores} memberCounts={memberCounts} canManage={ctx.role === 'super_admin'} />
  );
}
