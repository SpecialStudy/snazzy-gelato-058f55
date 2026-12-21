'use server';

import 'server-only';

import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  assertActionStoreManage,
  requireActionAdmin,
} from '@/lib/auth/action-guards';
import { assignableRoles, canManageUser } from '@/lib/auth/permissions';
import { getSiteUrl } from '@/lib/auth/site-url';
import { logAudit } from '@/lib/audit';
import { failure, fromZodError, ok, toFailure, type ActionResult } from '@/lib/action-result';
import {
  employeeCreateSchema,
  employeeUpdateSchema,
  setUserStatusSchema,
} from '@/lib/validation';
import type { MembershipRole, UserRole } from '@/lib/types';

function generateTempPassword(): string {
  const body = randomBytes(12).toString('base64url').replace(/[-_]/g, 'x');
  return `Ad7!${body.slice(0, 12)}`;
}

function authErrorMessage(error: { message?: string; code?: string } | null): string {
  return `${error?.code ?? ''} ${error?.message ?? ''}`.trim();
}

function isDuplicateAuthError(error: { message?: string; code?: string } | null): boolean {
  const text = authErrorMessage(error).toLowerCase();
  return (
    text.includes('already') &&
    (text.includes('registered') || text.includes('exists') || text.includes('email'))
  );
}

interface TargetUser {
  id: string;
  role: UserRole;
  storeIds: string[];
}

async function loadTarget(adminSupabase: ReturnType<typeof createAdminClient>, userId: string) {
  const { data: profile } = await adminSupabase
    .from('profiles')
    .select('id, role, is_active, full_name')
    .eq('id', userId)
    .maybeSingle();
  if (!profile) return null;
  const { data: memberships } = await adminSupabase
    .from('store_memberships')
    .select('store_id')
    .eq('user_id', userId);
  const target: TargetUser = {
    id: profile.id as string,
    role: profile.role as UserRole,
    storeIds: ((memberships ?? []) as Array<{ store_id: string }>).map((m) => m.store_id),
  };
  return {
    target,
    isActive: profile.is_active as boolean,
    fullName: profile.full_name as string,
  };
}

export async function createEmployeeAction(
  input: unknown,
): Promise<ActionResult<{ id: string; tempPassword: string | null }>> {
  try {
    const parsed = employeeCreateSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionAdmin();
    const isSuper = ctx.role === 'super_admin';

    // Enforce the roles this administrator may assign — never trust the client.
    if (data.role !== 'employee' && data.role !== 'store_admin') {
      return failure('forbidden');
    }
    if (!assignableRoles(ctx).includes(data.role)) {
      return failure('roleRestricted', 'You cannot assign this role');
    }

    const storeId: string | null = data.storeId ?? null;
    if (!isSuper && data.role === 'employee' && !storeId) {
      return failure('storeRequired', 'Select a store for this user', {
        storeId: ['Select a store for this user'],
      });
    }
    if (storeId) {
      assertActionStoreManage(ctx, storeId);
    }
    if (data.role === 'store_admin' && !storeId) {
      return failure('storeAdminNeedsStore', 'Store administrators must be assigned to a store');
    }

    const supabase = await createClient();
    const admin = createAdminClient();

    // Store admins may create at most one store_admin per store, and only super
    // admins can create store_admin accounts at all (assignableRoles enforces it).
    if (storeId) {
      const { data: store } = await admin
        .from('stores')
        .select('id, is_active')
        .eq('id', storeId)
        .maybeSingle();
      if (!store) return failure('notFound', 'Store not found');
      if (!store.is_active) {
        return failure('invalidState', 'Cannot assign users to an inactive store');
      }
      if (data.role === 'store_admin') {
        const { data: existingAdmin } = await admin
          .from('store_memberships')
          .select('user_id')
          .eq('store_id', storeId)
          .eq('membership_role', 'store_admin')
          .maybeSingle();
        if (existingAdmin) {
          return failure('oneStoreAdmin', 'This store already has an administrator');
        }
      }
    }

    // Pre-check by email (citext unique). Auth will also reject duplicates.
    const { data: existingProfile } = await admin
      .from('profiles')
      .select('id')
      .eq('email', data.email)
      .maybeSingle();
    if (existingProfile) {
      return failure('emailExists', 'A user with this email already exists', {
        email: ['A user with this email already exists'],
      });
    }

    const origin = getSiteUrl();
    let userId: string | null = null;
    let tempPassword: string | null = null;

    try {
      if (data.mode === 'invite') {
        const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(data.email, {
          data: { full_name: data.fullName, preferred_language: 'uz' },
          redirectTo: `${origin}/auth/callback?next=/reset-password`,
        });
        if (error || !invited?.user) {
          if (isDuplicateAuthError(error)) {
            return failure('emailExists', 'A user with this email already exists');
          }
          return failure('inviteFailed', error?.message ?? 'Invitation failed');
        }
        userId = invited.user.id;
      } else {
        tempPassword = generateTempPassword();
        const { data: created, error } = await admin.auth.admin.createUser({
          email: data.email,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { full_name: data.fullName, preferred_language: 'uz' },
          app_metadata: { role: data.role },
        });
        if (error || !created?.user) {
          if (isDuplicateAuthError(error)) {
            return failure('emailExists', 'A user with this email already exists');
          }
          return failure('createFailed', error?.message ?? 'Could not create the account');
        }
        userId = created.user.id;
      }

      // The auth trigger creates the profile; ensure role/name/phone are exact.
      const { error: profileError } = await admin
        .from('profiles')
        .upsert(
          {
            id: userId,
            full_name: data.fullName,
            email: data.email,
            phone: data.phone,
            role: data.role,
            is_active: true,
            preferred_language: 'uz',
          },
          { onConflict: 'id' },
        );
      if (profileError) throw profileError;

      if (storeId) {
        const membershipRole: MembershipRole = data.role === 'store_admin' ? 'store_admin' : 'employee';
        const { error: membershipError } = await admin.from('store_memberships').insert({
          user_id: userId,
          store_id: storeId,
          membership_role: membershipRole,
        });
        if (membershipError) throw membershipError;
      }

      // Audit using the acting user's session so actor_id is recorded.
      await logAudit(supabase, ctx, {
        action: 'employee.created',
        entityType: 'profile',
        entityId: userId,
        storeId,
        metadata: {
          role: data.role,
          mode: data.mode,
          full_name: data.fullName,
        },
      });
    } catch (error) {
      // Roll back the auth user so no orphan account remains.
      if (userId) {
        try {
          await admin.auth.admin.deleteUser(userId);
        } catch {
          // best-effort
        }
      }
      throw error;
    }

    revalidatePath('/employees');
    revalidatePath('/stores');
    revalidatePath('/dashboard');
    return ok({ id: userId, tempPassword });
  } catch (error) {
    return toFailure(error);
  }
}

export async function updateEmployeeAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = employeeUpdateSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);
    const data = parsed.data;

    const ctx = await requireActionAdmin();
    const isSuper = ctx.role === 'super_admin';
    const admin = createAdminClient();

    const loaded = await loadTarget(admin, data.userId);
    if (!loaded) return failure('notFound', 'Employee not found');

    if (!canManageUser(ctx, loaded.target)) {
      return failure('forbidden', 'You cannot manage this account');
    }
    if (data.userId === ctx.userId && !data.isActive) {
      return failure('invalidState', 'You cannot deactivate your own account');
    }

    const nextRole: UserRole = isSuper && data.role ? data.role : loaded.target.role;
    const storeProvided = isSuper && data.storeId !== undefined;
    const currentStoreId = loaded.target.storeIds[0] ?? null;
    const desiredStoreId = storeProvided ? (data.storeId ?? null) : currentStoreId;

    if (nextRole === 'store_admin' && !desiredStoreId) {
      return failure('storeAdminNeedsStore', 'Store administrators must be assigned to a store', {
        storeId: ['Select a store for the store administrator'],
      });
    }
    if (nextRole === 'store_admin' && loaded.target.storeIds.length > 1 && !storeProvided) {
      return failure('oneStoreAdmin', 'This user already administers another store. Remove that assignment first.');
    }

    if (desiredStoreId && (storeProvided || nextRole !== loaded.target.role)) {
      const { data: store } = await admin
        .from('stores')
        .select('id')
        .eq('id', desiredStoreId)
        .maybeSingle();
      if (!store) return failure('notFound', 'Store not found');
      if (nextRole === 'store_admin' && desiredStoreId !== currentStoreId) {
        const { data: existingAdmin } = await admin
          .from('store_memberships')
          .select('user_id')
          .eq('store_id', desiredStoreId)
          .eq('membership_role', 'store_admin')
          .neq('user_id', data.userId)
          .maybeSingle();
        if (existingAdmin) {
          return failure('oneStoreAdmin', 'This store already has an administrator');
        }
      }
    }

    const supabase = await createClient();
    const roleChanged = nextRole !== loaded.target.role;
    const storeChanged = storeProvided && desiredStoreId !== currentStoreId;

    // Basic profile fields can be written by the acting admin (RLS + trigger
    // guard allow super admins and store admins of employees).
    if (!isSuper) {
      const { data: updatedRows, error } = await supabase
        .from('profiles')
        .update({ full_name: data.fullName, phone: data.phone, is_active: data.isActive })
        .eq('id', data.userId)
        .select('id');
      if (error) throw error;
      if (!updatedRows || updatedRows.length !== 1) {
        return failure('forbidden', 'You cannot update this account');
      }
    } else if (roleChanged || storeChanged) {
      // Privileged auth-affecting changes run through the service role only
      // after the server-side checks above have passed.
      const { data: updatedProfile, error: profileError } = await admin
        .from('profiles')
        .update({
          full_name: data.fullName,
          phone: data.phone,
          is_active: data.isActive,
          role: nextRole,
        })
        .eq('id', data.userId)
        .select('id');
      if (profileError) throw profileError;
      if (!updatedProfile || updatedProfile.length !== 1) {
        return failure('notFound', 'Employee could not be updated');
      }

      if (nextRole === 'store_admin' && desiredStoreId) {
        const { error: deleteError } = await admin
          .from('store_memberships')
          .delete()
          .eq('user_id', data.userId);
        if (deleteError) throw deleteError;
        const { error: insertError } = await admin.from('store_memberships').insert({
          user_id: data.userId,
          store_id: desiredStoreId,
          membership_role: 'store_admin',
        });
        if (insertError) throw insertError;
      } else if (nextRole === 'employee') {
        if (loaded.target.role === 'store_admin') {
          // Demotion: the single admin row becomes an employee row.
          const { error: demoteError } = await admin
            .from('store_memberships')
            .update({ membership_role: 'employee' })
            .eq('user_id', data.userId);
          if (demoteError) throw demoteError;
        }
        if (storeChanged) {
          const { error: deleteError } = await admin
            .from('store_memberships')
            .delete()
            .eq('user_id', data.userId);
          if (deleteError) throw deleteError;
          if (desiredStoreId) {
            const { error: insertError } = await admin.from('store_memberships').insert({
              user_id: data.userId,
              store_id: desiredStoreId,
              membership_role: 'employee',
            });
            if (insertError) throw insertError;
          }
        }
      }
    } else {
      const { data: updatedRows, error } = await supabase
        .from('profiles')
        .update({ full_name: data.fullName, phone: data.phone, is_active: data.isActive })
        .eq('id', data.userId)
        .select('id');
      if (error) throw error;
      if (!updatedRows || updatedRows.length !== 1) {
        return failure('notFound', 'Employee could not be updated');
      }
    }

    await logAudit(supabase, ctx, {
      action: 'employee.updated',
      entityType: 'profile',
      entityId: data.userId,
      storeId: desiredStoreId ?? currentStoreId,
      metadata: {
        role: nextRole,
        is_active: data.isActive,
        role_changed: roleChanged,
        store_changed: storeChanged,
      },
    });

    revalidatePath('/employees');
    revalidatePath(`/employees/${data.userId}`);
    revalidatePath('/stores');
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function setUserActiveAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const parsed = setUserStatusSchema.safeParse(input);
    if (!parsed.success) return fromZodError(parsed.error);

    const ctx = await requireActionAdmin();
    if (parsed.data.userId === ctx.userId && !parsed.data.isActive) {
      return failure('invalidState', 'You cannot deactivate your own account');
    }

    const admin = createAdminClient();
    const loaded = await loadTarget(admin, parsed.data.userId);
    if (!loaded) return failure('notFound', 'Employee not found');
    if (!canManageUser(ctx, loaded.target)) {
      return failure('forbidden', 'You cannot manage this account');
    }

    const supabase = await createClient();
    const { data: updatedRows, error } = await supabase
      .from('profiles')
      .update({ is_active: parsed.data.isActive })
      .eq('id', parsed.data.userId)
      .select('id');
    if (error) throw error;
    if (!updatedRows || updatedRows.length !== 1) {
      return failure('forbidden', 'You cannot update this account');
    }

    await logAudit(supabase, ctx, {
      action: parsed.data.isActive ? 'employee.activated' : 'employee.deactivated',
      entityType: 'profile',
      entityId: parsed.data.userId,
      storeId: loaded.target.storeIds[0] ?? null,
      metadata: { is_active: parsed.data.isActive },
    });

    revalidatePath('/employees');
    revalidatePath(`/employees/${parsed.data.userId}`);
    revalidatePath('/dashboard');
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}

export async function sendPasswordResetAction(input: unknown): Promise<ActionResult<undefined>> {
  try {
    const userId = typeof (input as { userId?: unknown })?.userId === 'string' ? (input as { userId: string }).userId : null;
    if (!userId) return failure('invalidInput', 'Invalid identifier');

    const ctx = await requireActionAdmin();
    const admin = createAdminClient();
    const loaded = await loadTarget(admin, userId);
    if (!loaded) return failure('notFound', 'Employee not found');
    if (!canManageUser(ctx, loaded.target)) {
      return failure('forbidden', 'You cannot manage this account');
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('email')
      .eq('id', userId)
      .maybeSingle();
    if (profileError || !profile) return failure('notFound', 'Employee not found');

    const origin = getSiteUrl();
    const { error } = await admin.auth.resetPasswordForEmail(profile.email as string, {
      redirectTo: `${origin}/auth/callback?next=/reset-password`,
    });
    if (error) return failure('generic', error.message);

    const supabase = await createClient();
    await logAudit(supabase, ctx, {
      action: 'employee.password_reset_sent',
      entityType: 'profile',
      entityId: userId,
      storeId: loaded.target.storeIds[0] ?? null,
      metadata: {},
    });
    return ok(undefined);
  } catch (error) {
    return toFailure(error);
  }
}
