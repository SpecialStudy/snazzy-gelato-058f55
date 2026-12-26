import type { ReactNode } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { BrandLogo } from '@/components/brand';
import { getServerI18n } from '@/lib/i18n-server';

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const { t, ctx, dict } = await getServerI18n();
  const appName = dict.brand.appName;
  void ctx;

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel — near-black feature surface with purple glow and the supplied wordmark */}
      <aside className="relative hidden overflow-hidden bg-[#08070d] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="bg-grid absolute inset-0 opacity-[0.07]" aria-hidden />
        <div
          className="absolute -top-24 -left-16 size-[28rem] rounded-full bg-[#8b6cf7]/25 blur-3xl"
          aria-hidden
        />
        <div
          className="absolute right-[-10%] bottom-[-10%] size-[26rem] rounded-full bg-[#c084fc]/20 blur-3xl"
          aria-hidden
        />
        <Link href="/" className="relative inline-flex items-center gap-3">
          <BrandLogo tone="light" subtitle={dict.brand.tagline} className="items-start" />
        </Link>

        <div className="relative max-w-md">
          <p className="inline-flex items-center rounded-full bg-[#8b6cf7]/15 px-3 py-1 text-[11px] font-semibold tracking-[0.12em] text-[#c4b5fd] uppercase ring-1 ring-[#8b6cf7]/30">
            {t('landing.badge')}
          </p>
          <h2 className="text-balance mt-5 text-4xl leading-[1.08] font-bold tracking-[-0.03em]">
            {t('landing.headline')}
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-white/70">{t('landing.subheadline')}</p>

          <ul className="mt-8 space-y-3 text-sm">
            {[
              [t('landing.feature1Title'), t('landing.feature1Desc')],
              [t('landing.feature2Title'), t('landing.feature2Desc')],
              [t('landing.feature3Title'), t('landing.feature3Desc')],
            ].map(([title, desc]) => (
              <li key={title} className="flex gap-3">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#c4b5fd]" aria-hidden />
                <span>
                  <span className="font-semibold text-white">{title}.</span>{' '}
                  <span className="text-white/65">{desc}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/45">{t('brand.footerNote')}</p>
      </aside>

      {/* Form panel */}
      <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-5 py-10 sm:px-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-[#8b6cf7]/30 via-[#8b6cf7]/10 to-transparent blur-2xl lg:hidden"
          aria-hidden
        />
        <div className="relative w-full max-w-sm">
          <div className="mb-7 flex flex-col items-start gap-1 lg:hidden">
            <BrandLogo subtitle={dict.brand.tagline} className="items-start" />
            <span className="sr-only">{appName}</span>
          </div>
          <div className="rounded-[28px] border border-border/80 bg-surface/95 p-5 shadow-[0_24px_60px_-32px_rgb(var(--shadow-color)/0.4)] backdrop-blur sm:p-7 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
