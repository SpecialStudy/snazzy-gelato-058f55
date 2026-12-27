'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { CalendarRange, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { SheetFooterButton } from '@/components/ui/sheet';
import { ActionMenu } from '@/components/ui/action-menu';
import { Badge } from '@/components/ui/badge';
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  Field,
  FormBanner,
  Input,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import { applyFieldErrors, zodIssuesToFieldErrors } from '@/components/forms/form-utils';
import { deletePlanAction, savePlanAction } from '@/actions/plans';
import { planSchema, type FormInput } from '@/lib/validation';
import { PERIOD_TYPES, normalizeTimeZone, periodRange } from '@/lib/domain';
import { formatDate, formatNumber, formatPercent } from '@/lib/format';
import type { PeriodType } from '@/lib/types';

export interface PlanItem {
  id: string;
  storeId: string;
  storeName: string;
  employeeId: string | null;
  employeeName: string | null;
  title: string;
  description: string | null;
  periodType: PeriodType;
  targetValue: number;
  actualValue: number;
  startDate: string;
  endDate: string;
}

export interface PlanStoreOption {
  id: string;
  name: string;
  isActive: boolean;
  timezone: string;
}

export interface PlanEmployeeOption {
  id: string;
  fullName: string;
}

type PlanFormValues = FormInput<typeof planSchema>;

const PLAN_FIELDS = [
  'storeId',
  'employeeId',
  'title',
  'description',
  'periodType',
  'targetValue',
  'actualValue',
  'startDate',
  'endDate',
] as const;

function defaultDates(timeZone: string): { startDate: string; endDate: string } {
  const range = periodRange('monthly', new Date(), normalizeTimeZone(timeZone));
  return { startDate: range.from, endDate: range.to };
}

export function PlansView({
  plans,
  stores,
  employeesByStore,
  canManage,
  locale,
}: {
  plans: PlanItem[];
  stores: PlanStoreOption[];
  employeesByStore: Record<string, PlanEmployeeOption[]>;
  canManage: boolean;
  locale: 'uz' | 'ru' | 'en';
}) {
  const { t } = useI18n();
  const [periodFilter, setPeriodFilter] = useState<'all' | PeriodType>('all');
  const [storeFilter, setStoreFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PlanItem | null>(null);

  const filtered = useMemo(
    () =>
      plans.filter((plan) => {
        if (periodFilter !== 'all' && plan.periodType !== periodFilter) return false;
        if (storeFilter !== 'all' && plan.storeId !== storeFilter) return false;
        return true;
      }),
    [plans, periodFilter, storeFilter],
  );

  const storeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const plan of plans) map.set(plan.storeId, plan.storeName);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [plans]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (plan: PlanItem) => {
    setEditing(plan);
    setFormOpen(true);
  };

  const canCreate = canManage && stores.length > 0;

  return (
    <div>
      <PageHeader
        title={t('plans.title')}
        description={t('plans.subtitle')}
        actions={
          canCreate ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="size-4" aria-hidden />
              {t('plans.newPlan')}
            </Button>
          ) : undefined
        }
      />

      {plans.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Select
            value={periodFilter}
            onChange={(event) => setPeriodFilter(event.target.value as 'all' | PeriodType)}
            aria-label={t('plans.period')}
            className="w-auto min-w-36"
          >
            <option value="all">{t('plans.allPeriods')}</option>
            {PERIOD_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`periods.${type}`)}
              </option>
            ))}
          </Select>
          {storeOptions.length > 1 && (
            <Select
              value={storeFilter}
              onChange={(event) => setStoreFilter(event.target.value)}
              aria-label={t('common.store')}
              className="w-auto min-w-40"
            >
              <option value="all">{t('dashboard.allStores')}</option>
              {storeOptions.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </Select>
          )}
          <span className="ml-auto text-xs text-muted">
            {t('common.showing', { count: filtered.length })}
          </span>
        </div>
      )}

      {plans.length === 0 ? (
        <EmptyState
          icon={<Target className="size-5" aria-hidden />}
          title={t('plans.noPlans')}
          description={canManage ? t('plans.emptyHint') : t('common.noData')}
          action={
            canCreate ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="size-4" aria-hidden />
                {t('plans.newPlan')}
              </Button>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            {t('common.noData')}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((plan) => {
            const rawProgress =
              plan.targetValue > 0 ? (plan.actualValue / plan.targetValue) * 100 : 0;
            const progress = Math.max(0, Math.min(100, rawProgress));
            return (
              <Card key={plan.id}>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold">{plan.title}</h2>
                      <p className="mt-0.5 text-xs text-muted">
                        {plan.storeName}
                        {' · '}
                        {plan.employeeName
                          ? `${t('plans.forEmployee')}: ${plan.employeeName}`
                          : t('plans.storeWide')}
                      </p>
                    </div>
                    <Badge tone="primary">{t(`periods.${plan.periodType}`)}</Badge>
                  </div>

                  {plan.description && (
                    <p className="text-sm leading-relaxed text-muted whitespace-pre-wrap">
                      {plan.description}
                    </p>
                  )}

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted">
                        {t('plans.ofTarget', {
                          actual: formatNumber(plan.actualValue, locale),
                          target: formatNumber(plan.targetValue, locale),
                        })}
                      </span>
                      <span className="font-semibold text-foreground">
                        {formatPercent(Math.min(100, rawProgress), locale, 0)}
                      </span>
                    </div>
                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-surface-3"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress)}
                      aria-label={t('plans.progress')}
                    >
                      <div
                        className={
                          progress >= 100
                            ? 'h-full rounded-full bg-success transition-all'
                            : 'h-full rounded-full bg-primary transition-all'
                        }
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                      <CalendarRange className="size-3.5" aria-hidden />
                      {formatDate(`${plan.startDate}T12:00:00Z`, locale)} –{' '}
                      {formatDate(`${plan.endDate}T12:00:00Z`, locale)}
                    </span>
                    {canManage && (
                      <ActionMenu
                        label={t('common.moreActions')}
                        items={[
                          {
                            key: 'edit',
                            label: t('common.edit'),
                            icon: Pencil,
                            onSelect: () => openEdit(plan),
                          },
                          {
                            key: 'delete',
                            label: t('common.delete'),
                            icon: Trash2,
                            tone: 'danger',
                            action: () => deletePlanAction({ id: plan.id }),
                            confirmTitle: t('common.delete'),
                            confirmMessage: t('plans.deleteConfirm'),
                            confirmLabel: t('common.delete'),
                            confirmVariant: 'danger',
                            successMessage: t('plans.deleted'),
                          },
                        ]}
                      />
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {formOpen && (
        <PlanFormModal
          key={editing?.id ?? 'new'}
          plan={editing}
          stores={stores}
          employeesByStore={employeesByStore}
          onClose={() => setFormOpen(false)}
        />
      )}
    </div>
  );
}

function PlanFormModal({
  plan,
  stores,
  employeesByStore,
  onClose,
}: {
  plan: PlanItem | null;
  stores: PlanStoreOption[];
  employeesByStore: Record<string, PlanEmployeeOption[]>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [banner, setBanner] = useState<string | null>(null);
  const initialStoreId = plan?.storeId ?? stores[0]?.id ?? '';
  const initialStore = stores.find((store) => store.id === initialStoreId);
  const dates = useMemo(() => defaultDates(initialStore?.timezone ?? 'UTC'), [initialStore?.timezone]);

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PlanFormValues>({
    defaultValues: {
      storeId: initialStoreId,
      employeeId: plan?.employeeId ?? '',
      title: plan?.title ?? '',
      description: plan?.description ?? '',
      periodType: plan?.periodType ?? 'monthly',
      targetValue: plan?.targetValue ?? 0,
      actualValue: plan?.actualValue ?? 0,
      startDate: plan?.startDate ?? dates.startDate,
      endDate: plan?.endDate ?? dates.endDate,
    },
  });

  const storeId = watch('storeId');
  const employees = employeesByStore[storeId] ?? [];

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const parsed = planSchema.safeParse({
      ...values,
      id: plan?.id,
      employeeId: values.employeeId ? values.employeeId : null,
    });
    if (!parsed.success) {
      const fieldErrors = zodIssuesToFieldErrors(parsed.error);
      applyFieldErrors(setError, fieldErrors, PLAN_FIELDS);
      setBanner(t('errors.invalidInput'));
      return;
    }
    const result = await savePlanAction(parsed.data);
    if (!result.ok) {
      const remaining = applyFieldErrors(setError, result.fieldErrors, PLAN_FIELDS);
      setBanner(remaining[0] ?? result.message ?? t('common.error'));
      return;
    }
    toast.push(plan ? t('plans.updated') : t('plans.created'), 'success');
    router.refresh();
    onClose();
  });

  const numberField = {
    setValueAs: (v: unknown) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={plan ? t('plans.editPlan') : t('plans.newPlan')}
      size="lg"
      footer={
        <>
          <SheetFooterButton variant="outline" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </SheetFooterButton>
          <SheetFooterButton type="submit" form="plan-form" loading={isSubmitting}>
            {isSubmitting ? t('common.saving') : t('common.save')}
          </SheetFooterButton>
        </>
      }
    >
      <form id="plan-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        {banner && <FormBanner variant="error">{banner}</FormBanner>}

        <Field label={t('plans.planTitle')} htmlFor="plan-title" error={errors.title?.message} required>
          <Input
            id="plan-title"
            placeholder={t('plans.planTitlePlaceholder')}
            aria-invalid={Boolean(errors.title)}
            {...register('title')}
          />
        </Field>

        <Field label={t('plans.description')} htmlFor="plan-description" error={errors.description?.message}>
          <Textarea
            id="plan-description"
            rows={2}
            aria-invalid={Boolean(errors.description)}
            {...register('description')}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.store')} htmlFor="plan-store" error={errors.storeId?.message} required>
            <Select id="plan-store" aria-invalid={Boolean(errors.storeId)} {...register('storeId')}>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                  {store.isActive ? '' : ` (${t('common.inactive')})`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('plans.scope')} htmlFor="plan-employee" error={errors.employeeId?.message}>
            <Select
              id="plan-employee"
              aria-invalid={Boolean(errors.employeeId)}
              {...register('employeeId', {
                setValueAs: (v: unknown) => (v === '' || v === null ? null : v),
              })}
            >
              <option value="">{t('plans.storeWide')}</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.fullName}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label={t('plans.period')}
            htmlFor="plan-period"
            error={errors.periodType?.message}
            required
          >
            <Select id="plan-period" {...register('periodType')}>
              {PERIOD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`periods.${type}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('plans.targetValue')}
            htmlFor="plan-target"
            error={errors.targetValue?.message}
            required
          >
            <Input
              id="plan-target"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder={t('plans.targetPlaceholder')}
              aria-invalid={Boolean(errors.targetValue)}
              {...register('targetValue', numberField)}
            />
          </Field>
          <Field
            label={t('plans.actualValue')}
            htmlFor="plan-actual"
            error={errors.actualValue?.message}
            required
          >
            <Input
              id="plan-actual"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder={t('plans.actualPlaceholder')}
              aria-invalid={Boolean(errors.actualValue)}
              {...register('actualValue', numberField)}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('plans.startDate')}
            htmlFor="plan-start"
            error={errors.startDate?.message}
            required
          >
            <Input
              id="plan-start"
              type="date"
              aria-invalid={Boolean(errors.startDate)}
              {...register('startDate')}
            />
          </Field>
          <Field label={t('plans.endDate')} htmlFor="plan-end" error={errors.endDate?.message} required>
            <Input
              id="plan-end"
              type="date"
              aria-invalid={Boolean(errors.endDate)}
              {...register('endDate')}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
