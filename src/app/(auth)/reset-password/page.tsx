import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getServerI18n } from '@/lib/i18n-server';
import { FormBanner } from '@/components/ui/primitives';
import { ResetPasswordForm } from './reset-password-form';

export const metadata: Metadata = { title: 'Choose a new password' };

export default async function ResetPasswordPage() {
  const { t, ctx } = await getServerI18n();

  return (
    <div className="animate-in-up">
      <h1 className="text-2xl font-semibold tracking-tight">{t('auth.resetPasswordTitle')}</h1>
      <p className="mt-1.5 text-sm text-muted">{t('auth.resetPasswordDesc')}</p>

      {ctx ? (
        <ResetPasswordForm />
      ) : (
        <div className="mt-7 space-y-4">
          <FormBanner variant="error">{t('auth.resetInvalidLink')}</FormBanner>
          <Link
            href="/forgot-password"
            className="inline-flex h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t('auth.forgotPasswordTitle')}
          </Link>
        </div>
      )}
    </div>
  );
}
