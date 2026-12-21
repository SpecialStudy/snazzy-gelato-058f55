import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { PushRegistration } from '@/components/push/push-registration';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const ctx = await requireAuth();
  const { locale, dict } = await getServerI18n();
  const supabase = await createClient();

  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', ctx.userId)
    .eq('is_read', false);

  return (
    <AppShell
      user={{
        id: ctx.userId,
        fullName: ctx.profile.full_name,
        email: ctx.profile.email,
        role: ctx.profile.role,
      }}
      locale={locale}
      dict={dict}
      initialUnread={count ?? 0}
    >
      <PushRegistration userId={ctx.userId} />
      {children}
    </AppShell>
  );
}
