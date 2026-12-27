'use client';

import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh items-center justify-center px-6">
      <div className="animate-in-up max-w-md text-center">
        <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <Compass className="size-7" aria-hidden />
        </div>
        <p className="text-sm font-semibold text-primary">404</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t('errors.notFoundTitle')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{t('errors.notFoundDesc')}</p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:bg-primary-hover"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t('errors.goHome')}
        </Link>
      </div>
    </div>
  );
}
