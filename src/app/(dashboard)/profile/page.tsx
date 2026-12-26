import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Bell,
  ChevronRight,
  LogOut,
  ScrollText,
  Settings,
  Target,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { ProfileView } from '@/components/settings/settings-view';
import { Card, CardContent } from '@/components/ui/primitives';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';

export const metadata: Metadata = { title: 'Profile' };

/**
 * Profile doubles as the employee's "More" hub on mobile: personal modules,
 * language/theme preferences (inside ProfileView) and sign-out are reachable
 * without a fifth navigation tab.
 */
export default async function ProfilePage() {
  const ctx = await requireAuth();
  const { t } = await getServerI18n();

  const links: Array<{ href: string; label: string; icon: LucideIcon }> = [
    { href: '/plans', label: t('nav.plans'), icon: Target },
    { href: '/performance', label: t('nav.performance'), icon: TrendingUp },
    { href: '/bonuses', label: t('nav.bonuses'), icon: Wallet },
    { href: '/notifications', label: t('nav.notifications'), icon: Bell },
  ];
  if (ctx.role === 'super_admin') {
    links.push({ href: '/audit', label: t('nav.audit'), icon: ScrollText });
  }
  links.push({ href: '/settings', label: t('nav.settings'), icon: Settings });

  const quickLinks = (
    <Card className="mb-4">
      <CardContent className="p-3 sm:p-5">
        <p className="px-1.5 pb-2.5 text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
          {t('nav.sectionInsights')} · {t('nav.sectionSystem')}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="native-tap group flex min-w-0 items-center gap-2.5 rounded-full border border-border bg-surface-2 py-2 pr-3 pl-2 text-[13px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft/60"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <link.icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate text-xs font-semibold sm:text-[13px]">
                {link.label}
              </span>
              <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
            </Link>
          ))}
        </div>
        <SignOutButton
          userId={ctx.userId}
          className="native-tap mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-danger-soft text-sm font-semibold text-danger transition-colors hover:bg-danger/15 disabled:opacity-60"
        >
          <LogOut className="size-4" aria-hidden />
          {t('common.logout')}
        </SignOutButton>
      </CardContent>
    </Card>
  );

  return <ProfileView profile={ctx.profile} quickLinks={quickLinks} />;
}
