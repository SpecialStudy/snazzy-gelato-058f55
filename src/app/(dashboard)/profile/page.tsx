import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight, LogOut } from 'lucide-react';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { ProfileView } from '@/components/settings/settings-view';
import { Card, CardContent } from '@/components/ui/primitives';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { getRoleMoreSections } from '@/lib/navigation';

export const metadata: Metadata = { title: 'Profile' };

/**
 * Employee "Profil" tab doubles as their hub for every other authorized
 * feature (Plans, Performance, Bonuses, Notifications, System settings).
 * Store and super admins reach their secondary destinations from "Yana",
 * and land here from the profile link in the header/user menu.
 */
export default async function ProfilePage() {
  const ctx = await requireAuth();
  const { t } = await getServerI18n();
  const sections = getRoleMoreSections(ctx.role);

  const quickLinks = (
    <Card className="mb-4">
      <CardContent className="space-y-4 p-3 sm:p-5">
        {sections.map((section) => (
          <div key={section.labelKey}>
            <p className="px-1.5 pb-2.5 text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
              {t(`nav.${section.labelKey}`)}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {section.items.map((item) => (
                <Link
                  key={`${item.href}:${item.labelKey}`}
                  href={item.href}
                  className="native-tap group flex min-w-0 items-center gap-2.5 rounded-full border border-border bg-surface-2 py-2 pr-3 pl-2 text-[13px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft/60"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    <item.icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 text-xs font-semibold sm:text-[13px]">
                    {item.href === '/notifications' && ctx.role === 'employee'
                      ? t('nav.notifications')
                      : t(`nav.${item.labelKey}`)}
                  </span>
                  <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
                </Link>
              ))}
            </div>
          </div>
        ))}
        <SignOutButton
          userId={ctx.userId}
          className="native-tap flex h-11 w-full items-center justify-center gap-2 rounded-full bg-danger-soft text-sm font-semibold text-danger transition-colors hover:bg-danger/15 disabled:opacity-60"
        >
          <LogOut className="size-4" aria-hidden />
          {t('common.logout')}
        </SignOutButton>
      </CardContent>
    </Card>
  );

  return <ProfileView profile={ctx.profile} quickLinks={quickLinks} />;
}
