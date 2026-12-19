import type { Metadata } from 'next';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import {
  BonusesView,
  type BonusEmployeeOption,
  type BonusRecordItem,
  type BonusRuleItem,
  type BonusStoreOption,
} from '@/components/bonuses/bonuses-view';
import type {
  BonusPenaltyRecord,
  BonusPenaltyRule,
  Profile,
  Store,
  StoreMembership,
  SystemSettings,
} from '@/lib/types';

export const metadata: Metadata = { title: 'Bonuses & penalties' };

export default async function BonusesPage() {
  const ctx = await requireAuth();
  const { locale } = await getServerI18n();
  const supabase = await createClient();
  const canManage = ctx.role !== 'employee';

  const [settingsRes, rulesRes, recordsRes, storesRes, membershipsRes, profilesRes] =
    await Promise.all([
      supabase.from('system_settings').select('bonus_module_enabled').maybeSingle(),
      supabase.from('bonus_penalty_rules').select('*').order('created_at', { ascending: false }),
      supabase
        .from('bonus_penalty_records')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300),
      supabase.from('stores').select('id, name, is_active').order('name'),
      canManage
        ? supabase
            .from('store_memberships')
            .select('user_id, store_id')
            .eq('membership_role', 'employee')
        : Promise.resolve({ data: [] as Array<Pick<StoreMembership, 'user_id' | 'store_id'>>, error: null }),
      supabase.from('profiles').select('id, full_name'),
    ]);

  for (const [label, res] of [
    ['settings', settingsRes],
    ['rules', rulesRes],
    ['records', recordsRes],
    ['stores', storesRes],
    ['memberships', membershipsRes],
    ['profiles', profilesRes],
  ] as const) {
    if (res.error) console.error(`[androdex:bonuses] ${label}:`, res.error.message);
  }

  const settings = (settingsRes.data ?? null) as Pick<SystemSettings, 'bonus_module_enabled'> | null;
  const moduleEnabled = settings?.bonus_module_enabled ?? true;

  const nameById = new Map(
    ((profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name'>>).map((profile) => [
      profile.id,
      profile.full_name,
    ]),
  );

  const allStores = (storesRes.data ?? []) as Array<Pick<Store, 'id' | 'name' | 'is_active'>>;
  const storeNameById = new Map(allStores.map((store) => [store.id, store.name]));

  const manageableStores: BonusStoreOption[] = allStores
    .filter((store) => ctx.role === 'super_admin' || ctx.managedStoreIds.includes(store.id))
    .map((store) => ({ id: store.id, name: store.name, isActive: store.is_active }));
  const manageableIds = new Set(manageableStores.map((store) => store.id));

  const employeesByStore: Record<string, BonusEmployeeOption[]> = {};
  for (const membership of (membershipsRes.data ?? []) as Array<
    Pick<StoreMembership, 'user_id' | 'store_id'>
  >) {
    if (!manageableIds.has(membership.store_id)) continue;
    const fullName = nameById.get(membership.user_id);
    if (!fullName) continue;
    const list = employeesByStore[membership.store_id] ?? [];
    if (!list.some((item) => item.id === membership.user_id)) {
      list.push({ id: membership.user_id, fullName });
    }
    employeesByStore[membership.store_id] = list;
  }
  for (const list of Object.values(employeesByStore)) {
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  const rules: BonusRuleItem[] = ((rulesRes.data ?? []) as BonusPenaltyRule[]).map((rule) => ({
    id: rule.id,
    storeId: rule.store_id,
    storeName: rule.store_id ? (storeNameById.get(rule.store_id) ?? '—') : null,
    name: rule.name,
    ruleType: rule.rule_type,
    calculationType: rule.calculation_type,
    amount: Number(rule.amount),
    metric: rule.metric,
    threshold: rule.threshold === null ? null : Number(rule.threshold),
    isActive: rule.is_active,
    createdAt: rule.created_at,
    updatedAt: rule.updated_at,
  }));
  const ruleById = new Map(rules.map((rule) => [rule.id, rule]));

  const records: BonusRecordItem[] = ((recordsRes.data ?? []) as BonusPenaltyRecord[]).map(
    (record) => {
      const rule = record.rule_id ? ruleById.get(record.rule_id) : undefined;
      return {
        id: record.id,
        employeeId: record.employee_id,
        employeeName: nameById.get(record.employee_id) ?? '—',
        storeId: record.store_id,
        storeName: storeNameById.get(record.store_id) ?? '—',
        ruleId: record.rule_id,
        ruleName: rule?.name ?? null,
        ruleType: rule?.ruleType ?? null,
        amount: Number(record.amount),
        reason: record.reason,
        status: record.status,
        createdByName: record.created_by ? (nameById.get(record.created_by) ?? null) : null,
        approvedByName: record.approved_by ? (nameById.get(record.approved_by) ?? null) : null,
        approvedAt: record.approved_at,
        createdAt: record.created_at,
      };
    },
  );

  return (
    <BonusesView
      rules={rules}
      records={records}
      stores={manageableStores}
      employeesByStore={employeesByStore}
      canManage={canManage}
      isSuperAdmin={ctx.role === 'super_admin'}
      moduleEnabled={moduleEnabled}
      locale={locale}
    />
  );
}
