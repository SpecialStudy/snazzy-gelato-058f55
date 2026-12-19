import type { Metadata } from 'next';
import { requireAuth } from '@/lib/auth/guards';
import { createClient } from '@/lib/supabase/server';
import { SettingsView } from '@/components/settings/settings-view';
import type { SystemSettings } from '@/lib/types';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const ctx = await requireAuth();
  const supabase = await createClient();
  const isSuperAdmin = ctx.role === 'super_admin';

  let settings: SystemSettings | null = null;
  if (isSuperAdmin) {
    const { data, error } = await supabase
      .from('system_settings')
      .select('*')
      .eq('id', true)
      .maybeSingle();
    if (error) console.error('[androdex:settings] system_settings:', error.message);
    settings = (data as SystemSettings | null) ?? null;
  }

  return (
    <SettingsView profile={ctx.profile} settings={settings} isSuperAdmin={isSuperAdmin} />
  );
}
