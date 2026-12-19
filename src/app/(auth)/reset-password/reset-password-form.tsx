'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { Button, Field, FormBanner, Input } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { updatePasswordAction } from '@/app/(auth)/actions';
import { passwordSchema, type FormInput } from '@/lib/validation';

export function ResetPasswordForm() {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormInput<typeof passwordSchema>>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const result = await updatePasswordAction(values);
      if (!result.ok) {
        setServerError(resolveActionError(t, result));
        return;
      }
      toast.push(t('auth.passwordUpdated'), 'success');
      router.replace('/dashboard');
      router.refresh();
    } catch {
      setServerError(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
      {serverError && <FormBanner variant="error">{serverError}</FormBanner>}

      <Field label={t('auth.newPassword')} htmlFor="new-password" error={errors.password?.message} required>
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.password)}
          disabled={submitting}
          {...register('password')}
        />
      </Field>

      <Field
        label={t('auth.confirmPassword')}
        htmlFor="confirm-password"
        error={errors.confirmPassword?.message}
        required
      >
        <Input
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.confirmPassword)}
          disabled={submitting}
          {...register('confirmPassword')}
        />
      </Field>

      <Button type="submit" size="lg" className="w-full" loading={submitting}>
        {!submitting && <KeyRound className="size-4" aria-hidden />}
        {submitting ? t('auth.updating') : t('auth.updatePassword')}
      </Button>
    </form>
  );
}
