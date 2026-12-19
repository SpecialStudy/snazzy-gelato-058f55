'use client';

import { ThemeProvider } from 'next-themes';
import type { ReactNode } from 'react';
import { I18nProvider } from '@/components/i18n-provider';
import { ToastProvider } from '@/components/ui/toast';
import type { Dictionary } from '@/i18n';
import type { Locale, ThemePreference } from '@/lib/types';

export function Providers({
  locale,
  dictionary,
  theme,
  children,
}: {
  locale: Locale;
  dictionary: Dictionary;
  theme: ThemePreference;
  children: ReactNode;
}) {
  return (
    <ThemeProvider attribute="class" defaultTheme={theme} enableSystem disableTransitionOnChange>
      <I18nProvider locale={locale} dictionary={dictionary}>
        <ToastProvider>{children}</ToastProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
