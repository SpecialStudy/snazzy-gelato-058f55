'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useForm } from 'react-hook-form';
import { KeyRound, Palette, ShieldCheck, UserRound } from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  FormBanner,
  Input,
  PageHeader,
  Select,
} from '@/components/ui/primitives';
import { applyFieldErrors, zodIssuesToFieldErrors } from '@/components/forms/form-utils';
import { updatePreferencesAction, updateProfileAction } from '@/actions/preferences';
import { changePasswordAction, updateSettingsAction } from '@/actions/settings';
import {
  passwordSchema,
  preferencesSchema,
  profileSchema,
  settingsSchema,
} from '@/lib/validation';
import type { Locale, Profile, SystemSettings, ThemePreference } from '@/lib/types';

// ---------------------------------------------------------------------------
// Preferences (language + theme)
// ---------------------------------------------------------------------------
type PreferenceValues = { preferredLanguage: Locale; theme: ThemePreference };
const PREFERENCE_FIELDS = ['preferredLanguage', 'theme'] as const;

function PreferencesCard({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const { setTheme } = useTheme();
  const [banner, setBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PreferenceValues>({
    defaultValues: {
      preferredLanguage: profile.preferred_language,
      theme: profile.theme,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const parsed = preferencesSchema.safeParse(values);
    if (!parsed.success) {
      applyFieldErrors(setError, zodIssuesToFieldErrors(parsed.error), PREFERENCE_FIELDS);
      setBanner(t('errors.invalidInput'));
      return;
    }
    const result = await updatePreferencesAction(parsed.data);
    if (!result.ok) {
      setBanner(resolveActionError(t, result));
      return;
    }
    setTheme(parsed.data.theme);
    toast.push(t('settings.preferencesSaved'), 'success');
    router.refresh();
  });

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <Palette className="size-4 text-primary" aria-hidden />
            {t('settings.preferences')}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {banner && <FormBanner variant="error">{banner}</FormBanner>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('settings.language')}
              htmlFor="pref-language"
              hint={t('settings.languageHint')}
              error={errors.preferredLanguage?.message}
            >
              <Select
                id="pref-language"
                aria-invalid={Boolean(errors.preferredLanguage)}
                {...register('preferredLanguage')}
              >
                <option value="uz">O‘zbekcha</option>
                <option value="ru">Русский</option>
                <option value="en">English</option>
              </Select>
            </Field>
            <Field
              label={t('settings.theme')}
              htmlFor="pref-theme"
              hint={t('settings.themeHint')}
              error={errors.theme?.message}
            >
              <Select
                id="pref-theme"
                aria-invalid={Boolean(errors.theme)}
                {...register('theme')}
              >
                <option value="light">{t('settings.themeLight')}</option>
                <option value="dark">{t('settings.themeDark')}</option>
                <option value="system">{t('settings.themeSystem')}</option>
              </Select>
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Profile information
// ---------------------------------------------------------------------------
type ProfileValues = { fullName: string; phone: string };
const PROFILE_FIELDS = ['fullName', 'phone'] as const;

function ProfileInfoCard({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [banner, setBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProfileValues>({
    defaultValues: {
      fullName: profile.full_name,
      phone: profile.phone ?? '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const candidate = { fullName: values.fullName, phone: values.phone };
    const parsed = profileSchema.safeParse(candidate);
    if (!parsed.success) {
      applyFieldErrors(setError, zodIssuesToFieldErrors(parsed.error), PROFILE_FIELDS);
      setBanner(t('errors.invalidInput'));
      return;
    }
    const result = await updateProfileAction(candidate);
    if (!result.ok) {
      const remaining = applyFieldErrors(setError, result.fieldErrors, PROFILE_FIELDS);
      setBanner(remaining[0] ?? resolveActionError(t, result));
      return;
    }
    toast.push(t('settings.profileUpdated'), 'success');
    router.refresh();
  });

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <UserRound className="size-4 text-primary" aria-hidden />
            {t('settings.profileInfo')}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {banner && <FormBanner variant="error">{banner}</FormBanner>}
          <Field
            label={t('settings.fullName')}
            htmlFor="profile-full-name"
            error={errors.fullName?.message}
            required
          >
            <Input
              id="profile-full-name"
              autoComplete="name"
              aria-invalid={Boolean(errors.fullName)}
              {...register('fullName')}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('settings.phone')}
              htmlFor="profile-phone"
              error={errors.phone?.message}
            >
              <Input
                id="profile-phone"
                type="tel"
                autoComplete="tel"
                placeholder="+998 90 000 00 00"
                aria-invalid={Boolean(errors.phone)}
                {...register('phone')}
              />
            </Field>
            <Field
              label={t('settings.emailReadonly')}
              htmlFor="profile-email"
              hint={t('settings.emailHint')}
            >
              <Input id="profile-email" type="email" value={profile.email} readOnly disabled />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Password change
// ---------------------------------------------------------------------------
type PasswordValues = { password: string; confirmPassword: string };
const PASSWORD_FIELDS = ['password', 'confirmPassword'] as const;

function PasswordCard() {
  const { t } = useI18n();
  const toast = useToast();
  const [banner, setBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const parsed = passwordSchema.safeParse(values);
    if (!parsed.success) {
      applyFieldErrors(setError, zodIssuesToFieldErrors(parsed.error), PASSWORD_FIELDS);
      setBanner(t('errors.invalidInput'));
      return;
    }
    const result = await changePasswordAction(parsed.data);
    if (!result.ok) {
      setBanner(
        result.fieldErrors
          ? resolveActionError(t, result)
          : result.message || resolveActionError(t, result),
      );
      return;
    }
    reset();
    toast.push(t('settings.passwordUpdated'), 'success');
  });

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" aria-hidden />
            {t('settings.changePassword')}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {banner && <FormBanner variant="error">{banner}</FormBanner>}
          <Field
            label={t('settings.newPassword')}
            htmlFor="pw-new"
            error={errors.password?.message}
            hint={t('settings.passwordTooShort')}
            required
          >
            <Input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.password)}
              {...register('password')}
            />
          </Field>
          <Field
            label={t('settings.confirmPassword')}
            htmlFor="pw-confirm"
            error={errors.confirmPassword?.message}
            required
          >
            <Input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirmPassword)}
              {...register('confirmPassword')}
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('settings.changePassword')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Global settings (super admin only)
// ---------------------------------------------------------------------------
type SettingsValues = {
  platformName: string;
  supportEmail: string;
  defaultLocale: Locale;
  lateGraceMinutes: string;
  taskDueSoonHours: string;
  maxUploadMb: string;
  bonusModuleEnabled: boolean;
};
const SETTINGS_FIELDS = [
  'platformName',
  'supportEmail',
  'defaultLocale',
  'lateGraceMinutes',
  'taskDueSoonHours',
  'maxUploadMb',
  'bonusModuleEnabled',
] as const;

function toNumberOrNaN(value: string): number {
  return value.trim() === '' ? Number.NaN : Number(value);
}

function GlobalSettingsCard({ settings }: { settings: SystemSettings }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [banner, setBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SettingsValues>({
    defaultValues: {
      platformName: settings.platform_name,
      supportEmail: settings.support_email ?? '',
      defaultLocale: settings.default_locale,
      lateGraceMinutes: String(settings.late_grace_minutes),
      taskDueSoonHours: String(settings.task_due_soon_hours),
      maxUploadMb: String(settings.max_upload_mb),
      bonusModuleEnabled: settings.bonus_module_enabled,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const candidate = {
      platformName: values.platformName,
      supportEmail: values.supportEmail,
      defaultLocale: values.defaultLocale,
      lateGraceMinutes: toNumberOrNaN(values.lateGraceMinutes),
      taskDueSoonHours: toNumberOrNaN(values.taskDueSoonHours),
      maxUploadMb: toNumberOrNaN(values.maxUploadMb),
      bonusModuleEnabled: values.bonusModuleEnabled,
    };
    const parsed = settingsSchema.safeParse(candidate);
    if (!parsed.success) {
      const remaining = applyFieldErrors(
        setError,
        zodIssuesToFieldErrors(parsed.error),
        SETTINGS_FIELDS,
      );
      setBanner(remaining[0] ?? t('errors.invalidInput'));
      return;
    }
    const result = await updateSettingsAction(candidate);
    if (!result.ok) {
      const remaining = applyFieldErrors(setError, result.fieldErrors, SETTINGS_FIELDS);
      setBanner(remaining[0] ?? resolveActionError(t, result));
      return;
    }
    toast.push(t('settings.saved'), 'success');
    router.refresh();
  });

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" aria-hidden />
            {t('settings.globalSettings')}
          </CardTitle>
          <CardDescription>{t('settings.adminOnly')}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {banner && <FormBanner variant="error">{banner}</FormBanner>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('settings.platformName')}
              htmlFor="set-platform-name"
              error={errors.platformName?.message}
              required
            >
              <Input
                id="set-platform-name"
                aria-invalid={Boolean(errors.platformName)}
                {...register('platformName')}
              />
            </Field>
            <Field
              label={t('settings.supportEmail')}
              htmlFor="set-support-email"
              error={errors.supportEmail?.message}
            >
              <Input
                id="set-support-email"
                type="email"
                aria-invalid={Boolean(errors.supportEmail)}
                {...register('supportEmail')}
              />
            </Field>
            <Field
              label={t('settings.defaultLocale')}
              htmlFor="set-default-locale"
              error={errors.defaultLocale?.message}
            >
              <Select
                id="set-default-locale"
                aria-invalid={Boolean(errors.defaultLocale)}
                {...register('defaultLocale')}
              >
                <option value="uz">O‘zbekcha</option>
                <option value="ru">Русский</option>
                <option value="en">English</option>
              </Select>
            </Field>
            <Field
              label={t('settings.lateGraceMinutes')}
              htmlFor="set-late-grace"
              hint={t('settings.lateGraceHint')}
              error={errors.lateGraceMinutes?.message}
            >
              <Input
                id="set-late-grace"
                type="number"
                min={0}
                max={240}
                step={1}
                inputMode="numeric"
                aria-invalid={Boolean(errors.lateGraceMinutes)}
                {...register('lateGraceMinutes')}
              />
            </Field>
            <Field
              label={t('settings.taskDueSoonHours')}
              htmlFor="set-due-soon"
              hint={t('settings.taskDueSoonHint')}
              error={errors.taskDueSoonHours?.message}
            >
              <Input
                id="set-due-soon"
                type="number"
                min={1}
                max={168}
                step={1}
                inputMode="numeric"
                aria-invalid={Boolean(errors.taskDueSoonHours)}
                {...register('taskDueSoonHours')}
              />
            </Field>
            <Field
              label={t('settings.maxUploadMb')}
              htmlFor="set-max-upload"
              error={errors.maxUploadMb?.message}
            >
              <Input
                id="set-max-upload"
                type="number"
                min={1}
                max={25}
                step={1}
                inputMode="numeric"
                aria-invalid={Boolean(errors.maxUploadMb)}
                {...register('maxUploadMb')}
              />
            </Field>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-[var(--primary)]"
              {...register('bonusModuleEnabled')}
            />
            <span className="font-medium">{t('settings.bonusModuleEnabled')}</span>
          </label>
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page compositions
// ---------------------------------------------------------------------------
export function SettingsView({
  profile,
  settings,
  isSuperAdmin,
}: {
  profile: Profile;
  settings: SystemSettings | null;
  isSuperAdmin: boolean;
}) {
  const { t } = useI18n();
  return (
    <div>
      <PageHeader title={t('settings.title')} description={t('settings.subtitle')} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <PreferencesCard profile={profile} />
          <ProfileInfoCard profile={profile} />
        </div>
        <div className="space-y-4">
          <PasswordCard />
          {isSuperAdmin ? (
            settings ? (
              <GlobalSettingsCard settings={settings} />
            ) : (
              <FormBanner variant="warning">{t('errors.generic')}</FormBanner>
            )
          ) : (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="size-4 text-primary" aria-hidden />
                    {t('settings.globalSettings')}
                  </CardTitle>
                  <CardDescription>{t('settings.adminOnly')}</CardDescription>
                </div>
              </CardHeader>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProfileView({ profile, quickLinks }: { profile: Profile; quickLinks?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div>
      <PageHeader title={t('nav.profile')} description={t('settings.subtitle')} />
      <Card className="bg-hero-mint mb-4 overflow-hidden border-0">
        <CardContent className="flex flex-wrap items-center gap-4 p-5 sm:p-6">
          <span
            aria-hidden
            className="flex size-16 shrink-0 items-center justify-center rounded-full bg-[#17112b] text-lg font-bold text-[#c4b5fd] shadow-[0_14px_28px_-16px_rgba(23,17,43,0.7)] ring-2 ring-white/60"
          >
            {profile.full_name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase() ?? '')
              .join('') || 'AD'}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-[#17112b] sm:text-xl">
                {profile.full_name}
              </h2>
              <span className="inline-flex rounded-full bg-[#17112b] px-2.5 py-0.5 text-[10px] font-bold text-[#c4b5fd]">
                {t(`roles.${profile.role}`)}
              </span>
            </div>
            <p className="mt-1 text-[13px] break-all text-[#17112b]/75">
              {profile.email}
              {profile.phone ? ` · ${profile.phone}` : ''}
            </p>
          </div>
        </CardContent>
      </Card>
      {quickLinks}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <ProfileInfoCard profile={profile} />
          <PreferencesCard profile={profile} />
        </div>
        <div className="space-y-4">
          <PasswordCard />
        </div>
      </div>
    </div>
  );
}
