'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireActionAuth, requireActionSuperAdmin } from '@/lib/auth/action-guards';
import { logAudit } from '@/lib/audit';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { passwordSchema, settingsSchema } from '@/lib/validation';

export async function updateSettingsAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = settingsSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionSuperAdmin();
    const supabase = await createClient();

    const { data: updated, error } = await supabase
      .from('system_settings')
      .update({
        platform_name: data.platformName,
        support_email: data.supportEmail,
        default_locale: data.defaultLocale,
        late_grace_minutes: data.lateGraceMinutes,
        task_due_soon_hours: data.taskDueSoonHours,
        max_upload_mb: data.maxUploadMb,
        bonus_module_enabled: data.bonusModuleEnabled,
        updated_by: ctx.userId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', true)
      .select('id');
    if (error) throw error;
    if (!updated || updated.length !== 1) {
      return failure('notFound', 'Settings could not be updated');
    }

    await logAudit(supabase, ctx, {
      action: 'settings.updated',
      entityType: 'system_settings',
      entityId: null,
      storeId: null,
      metadata: {
        platform_name: data.platformName,
        default_locale: data.defaultLocale,
        bonus_module_enabled: data.bonusModuleEnabled,
      },
    });

    revalidatePath('/', 'layout');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function changePasswordAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = passwordSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAuth();
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) {
      return failure('invalidInput', error.message);
    }

    await logAudit(supabase, ctx, {
      action: 'password.changed',
      entityType: 'profile',
      entityId: ctx.userId,
      storeId: null,
      metadata: {},
    });
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
