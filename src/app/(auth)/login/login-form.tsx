'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Lock, LogIn, Mail } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { Button, Field, FormBanner, Input } from '@/components/ui/primitives';
import { signInAction } from '@/app/(auth)/actions';
import { loginSchema, type FormInput } from '@/lib/validation';

export function LoginForm({
  configured,
  deactivated,
  linkExpired,
  nextPath,
}: {
  configured: boolean;
  deactivated: boolean;
  linkExpired: boolean;
  nextPath?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormInput<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const result = await signInAction(values, nextPath);
      if (!result.ok) {
        setServerError(
          result.code === 'invalidCredentials'
            ? t('auth.invalidCredentials')
            : result.code === 'accountDeactivated'
              ? t('auth.accountDeactivated')
              : resolveActionError(t, result),
        );
        return;
      }
      router.replace(result.data.redirectTo);
      router.refresh();
    } catch {
      setServerError(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4 sm:mt-7" noValidate>
      {!configured && (
        <FormBanner variant="warning">{t('errors.missingEnv')}</FormBanner>
      )}
      {linkExpired && <FormBanner variant="warning">{t('auth.resetInvalidLink')}</FormBanner>}
      {deactivated && <FormBanner variant="error">{t('auth.accountDeactivated')}</FormBanner>}
      {serverError && <FormBanner variant="error">{serverError}</FormBanner>}

      <Field label={t('auth.emailLabel')} htmlFor="email" error={errors.email?.message} required>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="name@company.uz"
            className="pl-11"
            aria-invalid={Boolean(errors.email)}
            disabled={!configured || submitting}
            {...register('email')}
          />
        </div>
      </Field>

      <Field label={t('auth.passwordLabel')} htmlFor="password" error={errors.password?.message} required>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="••••••••"
            className="pr-12 pl-11"
            aria-invalid={Boolean(errors.password)}
            disabled={!configured || submitting}
            {...register('password')}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted transition hover:bg-surface-3 hover:text-foreground"
            aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
          >
            {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
      </Field>

      <div className="flex items-center justify-end">
        <Link
          href="/forgot-password"
          className="inline-flex h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          {t('auth.forgotPassword')}
        </Link>
      </div>

      <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={!configured}>
        {!submitting && <LogIn className="size-4" aria-hidden />}
        {submitting ? t('auth.signingIn') : t('auth.signIn')}
      </Button>

      <p className="text-center text-xs leading-relaxed text-muted">{t('auth.inviteOnly')}</p>
      <p className="flex items-start justify-center gap-1.5 text-center text-[11px] leading-relaxed text-muted">
        <Lock className="mt-[3px] size-3 shrink-0" aria-hidden />
        <span>{t('auth.secureSession')}</span>
      </p>
    </form>
  );
}
