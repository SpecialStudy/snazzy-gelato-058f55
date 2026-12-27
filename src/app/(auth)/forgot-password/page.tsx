import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getServerI18n } from '@/lib/i18n-server';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import { ForgotPasswordForm } from './forgot-password-form';

export const metadata: Metadata = { title: 'Reset password' };

export default async function ForgotPasswordPage() {
  const { t } = await getServerI18n();
  return (
    <div className="animate-in-up">
      <h1 className="text-2xl font-semibold tracking-tight">{t('auth.forgotPasswordTitle')}</h1>
      <p className="mt-1.5 text-sm text-muted">{t('auth.forgotPasswordDesc')}</p>
      <ForgotPasswordForm configured={isSupabaseConfigured()} />
      <Link
        href="/login"
        className="mt-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t('auth.backToLogin')}
      </Link>
    </div>
  );
}
