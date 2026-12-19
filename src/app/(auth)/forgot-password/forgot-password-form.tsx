'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail, Send } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { Button, Field, FormBanner, Input } from '@/components/ui/primitives';
import { requestPasswordResetAction } from '@/app/(auth)/actions';
import { forgotPasswordSchema, type FormInput } from '@/lib/validation';

export function ForgotPasswordForm({ configured }: { configured: boolean }) {
  const { t } = useI18n();
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormInput<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const result = await requestPasswordResetAction(values);
      if (!result.ok) {
        setServerError(resolveActionError(t, result));
        return;
      }
      setSent(true);
    } catch {
      setServerError(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  });

  if (sent) {
    return (
      <div className="mt-7 space-y-4">
        <FormBanner variant="success">{t('auth.resetSent')}</FormBanner>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
      {!configured && <FormBanner variant="warning">{t('errors.missingEnv')}</FormBanner>}
      {serverError && <FormBanner variant="error">{serverError}</FormBanner>}

      <Field label={t('auth.emailLabel')} htmlFor="reset-email" error={errors.email?.message} required>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            id="reset-email"
            type="email"
            autoComplete="email"
            placeholder="name@company.uz"
            className="pl-9"
            aria-invalid={Boolean(errors.email)}
            disabled={!configured || submitting}
            {...register('email')}
          />
        </div>
      </Field>

      <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={!configured}>
        {!submitting && <Send className="size-4" aria-hidden />}
        {submitting ? t('auth.sending') : t('auth.sendResetLink')}
      </Button>
    </form>
  );
}
