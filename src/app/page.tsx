import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand';
import { getServerI18n } from '@/lib/i18n-server';

export default async function LandingPage() {
  const { t, ctx } = await getServerI18n();

  if (ctx && ctx.profile.is_active) {
    redirect('/dashboard');
  }

  const features = [
    { icon: ClipboardCheck, title: t('landing.feature1Title'), desc: t('landing.feature1Desc') },
    { icon: MapPin, title: t('landing.feature2Title'), desc: t('landing.feature2Desc') },
    { icon: BarChart3, title: t('landing.feature3Title'), desc: t('landing.feature3Desc') },
  ];

  const roles = [
    { icon: ShieldCheck, name: t('roles.super_admin'), desc: t('landing.roleSuperAdmin') },
    { icon: Store, name: t('roles.store_admin'), desc: t('landing.roleStoreAdmin') },
    { icon: Users, name: t('roles.employee'), desc: t('landing.roleEmployee') },
  ];

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="bg-grid pointer-events-none absolute inset-x-0 top-0 h-[560px] opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden />
      <div
        className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[820px] -translate-x-1/2 rounded-full bg-[#a8f5c0]/45 blur-3xl"
        aria-hidden
      />

      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <BrandLogo />
        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_14px_28px_-16px_color-mix(in_oklab,var(--primary)_90%,transparent)] transition hover:bg-primary-hover active:scale-[0.97]"
          >
            {t('auth.signIn')}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-5 pb-20 sm:px-8">
        <section className="pt-14 pb-16 text-center sm:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full bg-[#a8f5c0]/45 px-3.5 py-1.5 text-xs font-semibold text-[#0e2233] ring-1 ring-[#0e2233]/10">
            <Store className="size-3.5" aria-hidden />
            {t('landing.badge')}
          </p>
          <h1 className="text-balance mx-auto mt-6 max-w-3xl text-4xl leading-[1.08] font-bold tracking-tight sm:text-6xl">
            {t('landing.headline')}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            {t('landing.subheadline')}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/login"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-7 text-sm font-semibold text-primary-foreground shadow-[0_18px_36px_-18px_color-mix(in_oklab,var(--primary)_90%,transparent)] transition hover:bg-primary-hover active:scale-[0.97]"
            >
              {t('landing.cta')}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          {features.map((feature) => (
            <div
              key={feature.title}
              className="rounded-[24px] border border-border/80 bg-surface p-6 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_22px_48px_-34px_rgb(var(--shadow-color)/0.35)]"
            >
              <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary">
                <feature.icon className="size-5" aria-hidden />
              </div>
              <h3 className="text-base font-semibold">{feature.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{feature.desc}</p>
            </div>
          ))}
        </section>

        <section className="mt-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('landing.rolesTitle')}</h2>
            <p className="mt-2 text-sm text-muted">{t('landing.rolesDesc')}</p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {roles.map((role, index) => (
              <div key={role.name} className="rounded-[24px] border border-border/80 bg-surface p-6 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_22px_48px_-34px_rgb(var(--shadow-color)/0.35)]">
                <div className="flex items-center justify-between">
                  <div className="flex size-11 items-center justify-center rounded-full bg-[#a8f5c0]/45 text-[#0e2233]">
                    <role.icon className="size-5" aria-hidden />
                  </div>
                  <span className="text-xs font-bold text-muted tabular-nums">0{index + 1}</span>
                </div>
                <h3 className="mt-4 text-base font-semibold">{role.name}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{role.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="tile-deep mt-20 overflow-hidden rounded-[28px] shadow-[0_28px_60px_-30px_rgba(12,39,49,0.7)]">
          <div className="grid gap-8 p-8 sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
            <div>
              <div className="inline-flex size-11 items-center justify-center rounded-full bg-[#a8f5c0]/15 text-[#a8f5c0] ring-1 ring-[#a8f5c0]/25">
                <ShieldCheck className="size-5" aria-hidden />
              </div>
              <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white">{t('landing.securityTitle')}</h2>
              <p className="mt-2 text-sm leading-relaxed text-white/70">{t('landing.securityDesc')}</p>
              <ul className="mt-6 space-y-2.5 text-sm text-white/90">
                {[
                  t('landing.feature2Title'),
                  t('landing.feature1Title'),
                  t('landing.feature3Title'),
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2.5">
                    <CheckCircle2 className="size-4 shrink-0 text-[#a8f5c0]" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[22px] border border-white/10 bg-white/[0.06] p-5">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-full bg-[#a8f5c0] text-[#0e2233]">
                  <Camera className="size-5" aria-hidden />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{t('landing.feature1Title')}</p>
                  <p className="text-xs text-white/60">{t('brand.tagline')}</p>
                </div>
              </div>
              <div className="mt-4 space-y-2.5">
                {[70, 45, 90].map((width, index) => (
                  <div key={index} className="rounded-[16px] border border-white/10 bg-white/[0.06] px-3 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="h-2.5 rounded-full bg-white/20" style={{ width: `${width}%` }} />
                      <div className="h-4 w-14 rounded-full bg-[#a8f5c0]/80" />
                    </div>
                    <div className="mt-2 h-2 w-1/3 rounded-full bg-white/15" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-5 py-6 text-xs text-muted sm:flex-row sm:px-8">
          <BrandLogo subtitle={t('brand.tagline')} />
          <p>{t('brand.footerNote')}</p>
        </div>
      </footer>
    </div>
  );
}
