import type { ReactNode } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { BrandMark } from '@/components/brand';
import { getServerI18n } from '@/lib/i18n-server';

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const { t, ctx } = await getServerI18n();
  const appName = ctx ? 'AndroDex' : t('brand.appName');

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="bg-grid absolute inset-0 opacity-[0.12]" aria-hidden />
        <div
          className="absolute -top-24 -right-24 size-96 rounded-full bg-white/10 blur-3xl"
          aria-hidden
        />
        <Link href="/" className="relative inline-flex items-center gap-3">
          <BrandMark className="ring-2 ring-white/30" />
          <span className="text-lg font-bold tracking-tight">{appName}</span>
        </Link>

        <div className="relative max-w-md">
          <p className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide uppercase ring-1 ring-white/20">
            {t('landing.badge')}
          </p>
          <h2 className="text-balance mt-5 text-4xl leading-[1.1] font-bold tracking-tight">
            {t('landing.headline')}
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-white/80">{t('landing.subheadline')}</p>

          <ul className="mt-8 space-y-3 text-sm">
            {[
              [t('landing.feature1Title'), t('landing.feature1Desc')],
              [t('landing.feature2Title'), t('landing.feature2Desc')],
              [t('landing.feature3Title'), t('landing.feature3Desc')],
            ].map(([title, desc]) => (
              <li key={title} className="flex gap-3">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden />
                <span>
                  <span className="font-semibold">{title}.</span>{' '}
                  <span className="text-white/75">{desc}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/60">{t('brand.footerNote')}</p>
      </aside>

      {/* Form panel */}
      <main className="flex items-center justify-center bg-background px-5 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandMark />
            <span className="text-lg font-bold tracking-tight">{appName}</span>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
