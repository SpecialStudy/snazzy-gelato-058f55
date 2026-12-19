'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireActionAuth, requireActionSuperAdmin } from '@/lib/auth/action-guards';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import { passwordSchema, settingsSchema } from '@/lib/validation';

export async function updateSettingsAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = settingsSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionSuperAdmin();
    const supabase = await createClient();

    const { error } = await supabase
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
      .eq('id', true);
    if (error) throw error;

    await supabase.rpc('log_audit', {
      p_action: 'settings.updated',
      p_entity_type: 'system_settings',
      p_entity_id: null,
      p_store_id: null,
      p_metadata: {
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

    await requireActionAuth();
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) {
      return failure('invalidInput', error.message);
    }

    await supabase.rpc('log_audit', {
      p_action: 'password.changed',
      p_entity_type: 'profile',
      p_entity_id: null,
      p_store_id: null,
      p_metadata: {},
    });
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
