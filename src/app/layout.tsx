import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from '@/components/providers';
import { getServerI18n } from '@/lib/i18n-server';

export const metadata: Metadata = {
  title: {
    default: 'HUMAN — Work Smarter. Achieve More.',
    template: '%s · HUMAN',
  },
  description:
    'HUMAN — Work Smarter. Achieve More. Connects head office, store managers and frontline staff with tasks, approvals, attendance and performance.',
  applicationName: 'HUMAN',
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f5fb' },
    { media: '(prefers-color-scheme: dark)', color: '#07060c' },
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
