'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { Button } from '@/components/ui/primitives';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();

  useEffect(() => {
    console.error('[androdex] route error:', error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="animate-in-up max-w-md text-center">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-danger-soft text-danger">
          <AlertTriangle className="size-6" aria-hidden />
        </div>
        <h1 className="text-xl font-semibold">{t('errors.errorTitle')}</h1>
        <p className="mt-2 text-sm text-muted">{t('errors.errorDesc')}</p>
        <Button className="mt-5" onClick={reset}>
          <RotateCcw className="size-4" aria-hidden />
          {t('common.retry')}
        </Button>
      </div>
    </div>
  );
}
