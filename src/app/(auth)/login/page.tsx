import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getServerI18n } from '@/lib/i18n-server';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import { sanitizeNextPath } from '@/lib/redirect';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; deactivated?: string; reason?: string }>;
}) {
  const params = await searchParams;
  const { ctx, t } = await getServerI18n();

  if (ctx && ctx.profile.is_active) {
    redirect(sanitizeNextPath(params.next ?? null));
  }

  const deactivated =
    params.deactivated === '1' || Boolean(ctx && !ctx.profile.is_active);

  return (
    <div className="animate-in-up">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-[-0.03em]">
        {t('auth.loginTitle')}
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{t('auth.loginSubtitle')}</p>

      <LoginForm
        configured={isSupabaseConfigured()}
        deactivated={deactivated}
        linkExpired={params.reason === 'link_expired'}
        nextPath={params.next}
      />
    </div>
  );
}
