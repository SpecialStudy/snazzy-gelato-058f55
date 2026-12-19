import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from '@/components/providers';
import { getServerI18n } from '@/lib/i18n-server';

export const metadata: Metadata = {
  title: {
    default: 'AndroDex — Retail workforce & store management',
    template: '%s · AndroDex',
  },
  description:
    'AndroDex connects head office, store managers and frontline staff with tasks, approvals, attendance and performance.',
  applicationName: 'AndroDex',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f4f9' },
    { media: '(prefers-color-scheme: dark)', color: '#070b16' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { ctx, locale, dict } = await getServerI18n();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <Providers locale={locale} dictionary={dict} theme={ctx?.profile.theme ?? 'system'}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
