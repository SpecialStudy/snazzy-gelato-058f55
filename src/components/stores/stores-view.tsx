'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import {
  Clock,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Power,
  Radar,
  Store as StoreIcon,
  Users,
} from 'lucide-react';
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
} from '@/components/ui/primitives';
import { applyFieldErrors, zodIssuesToFieldErrors } from '@/components/forms/form-utils';
import { createStoreAction, setStoreStatusAction, updateStoreAction } from '@/actions/stores';
import { storeSchema, type FormInput } from '@/lib/validation';
import type { Store } from '@/lib/types';
import { formatDate } from '@/lib/format';

type StoreFormValues = FormInput<typeof storeSchema>;

function emptyValues(): StoreFormValues {
  return {
    name: '',
    address: '',
    phone: '',
    timezone: 'UTC',
    latitude: null,
    longitude: null,
    geofenceRadius: 150,
    workStart: '09:00',
    workEnd: '18:00',
    isActive: true,
  };
}

function toFormValues(store: Store): StoreFormValues {
  return {
    name: store.name,
    address: store.address ?? '',
    phone: store.phone ?? '',
    timezone: store.timezone,
    latitude: store.latitude === null || store.latitude === undefined ? null : Number(store.latitude),
    longitude: store.longitude === null || store.longitude === undefined ? null : Number(store.longitude),
    geofenceRadius: store.geofence_radius_m,
    workStart: store.work_start_time.slice(0, 5),
    workEnd: store.work_end_time.slice(0, 5),
    isActive: store.is_active,
  };
}

const FIELDS = [
  'name',
  'address',
  'phone',
  'timezone',
  'latitude',
  'longitude',
  'geofenceRadius',
  'workStart',
  'workEnd',
  'isActive',
] as const;

export function StoresView({
  stores,
  memberCounts,
  canManage,
}: {
  stores: Store[];
  memberCounts: Record<string, number>;
  canManage: boolean;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Store | null>(null);

  const openCreate = () => {
    setEditing(null);
    setOpen(true);
  };
  const openEdit = (store: Store) => {
    setEditing(store);
    setOpen(true);
  };

  return (
    <div>
      <PageHeader
        title={t('stores.title')}
        description={t('stores.subtitle')}
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="size-4" aria-hidden />
              {t('stores.newStore')}
            </Button>
          ) : undefined
        }
      />

      {stores.length === 0 ? (
        <EmptyState
          icon={<StoreIcon className="size-5" aria-hidden />}
          title={t('stores.noStores')}
          description={t('stores.emptyHint')}
          action={
            canManage ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="size-4" aria-hidden />
                {t('stores.newStore')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {stores.map((store) => {
            const geofenceOn = store.latitude !== null && store.longitude !== null;
            return (
              <Card key={store.id} className="flex min-w-0 flex-col">
                <CardContent className="flex min-w-0 flex-1 flex-col">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                        <StoreIcon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base leading-snug font-semibold break-words">
                          {store.name}
                        </h2>
                        <p className="text-xs text-muted">
                          {t('common.createdAt')}: {formatDate(store.created_at, locale)}
                        </p>
                      </div>
                    </div>
                    <Badge tone={store.is_active ? 'success' : 'neutral'}>
                      {store.is_active ? t('common.active') : t('common.inactive')}
                    </Badge>
                  </div>

                  <dl className="mt-4 min-w-0 space-y-2 text-sm">
                    {store.address && (
                      <div className="flex items-start gap-2">
                        <MapPin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                        <dd className="min-w-0 text-muted break-words">{store.address}</dd>
                      </div>
                    )}
                    {store.phone && (
                      <div className="flex items-start gap-2">
                        <Phone className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                        <dd className="min-w-0 text-muted break-words">{store.phone}</dd>
                      </div>
                    )}
                    <div className="flex items-start gap-2">
                      <Clock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      <dd className="min-w-0 text-muted break-words">
                        {store.work_start_time.slice(0, 5)} – {store.work_end_time.slice(0, 5)} ·{' '}
                        {store.timezone}
                      </dd>
                    </div>
                    <div className="flex items-start gap-2">
                      <Radar className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      <dd className="min-w-0 text-muted break-words">
                        {geofenceOn
                          ? t('stores.geofenceOn', { radius: store.geofence_radius_m })
                          : t('stores.geofenceOff')}
                      </dd>
                    </div>
                    <div className="flex items-start gap-2">
                      <Users className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      <dd className="min-w-0 text-muted break-words">
                        {t('stores.membersCount', { count: memberCounts[store.id] ?? 0 })}
                      </dd>
                    </div>
                  </dl>

                  {!store.is_active && (
                    <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
                      {t('stores.inactiveNote')}
                    </p>
                  )}

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                    <Link
                      href={`/employees?store=${store.id}`}
                      className="inline-flex h-11 items-center gap-1.5 rounded-full bg-surface-3 px-3.5 text-xs font-medium transition hover:bg-border"
                    >
                      <Users className="size-3.5" aria-hidden />
                      {t('stores.manageEmployees')}
                    </Link>
                    {canManage && (
                      <div className="ml-auto">
                        <ActionMenu
                          label={t('common.moreActions')}
                          items={[
                            {
                              key: 'edit',
                              label: t('common.edit'),
                              icon: Pencil,
                              onSelect: () => openEdit(store),
                            },
                            {
                              key: 'status',
                              label: store.is_active ? t('stores.deactivate') : t('common.active'),
                              icon: Power,
                              tone: store.is_active ? 'danger' : 'success',
                              action: () =>
                                setStoreStatusAction({
                                  storeId: store.id,
                                  isActive: !store.is_active,
                                }),
                              confirmTitle: store.is_active
                                ? t('stores.deactivate')
                                : t('common.active'),
                              confirmMessage: store.is_active
                                ? t('stores.deactivateConfirm')
                                : t('stores.activateConfirm'),
                              confirmLabel: store.is_active
                                ? t('stores.deactivate')
                                : t('common.confirm'),
                              confirmVariant: store.is_active ? 'danger' : 'success',
                              successMessage: store.is_active
                                ? t('stores.deactivate')
                                : t('stores.updated'),
                            },
                          ]}
                        />
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {open && (
        <StoreFormModal
          key={editing?.id ?? 'new'}
          store={editing}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function StoreFormModal({ store, onClose }: { store: Store | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [banner, setBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<StoreFormValues>({
    defaultValues: store ? toFormValues(store) : emptyValues(),
  });

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const parsed = storeSchema.safeParse(values);
    if (!parsed.success) {
      applyFieldErrors(setError, zodIssuesToFieldErrors(parsed.error), FIELDS);
      return;
    }
    const result = store
      ? await updateStoreAction({ ...parsed.data, id: store.id })
      : await createStoreAction(parsed.data);
    if (!result.ok) {
      const remaining = applyFieldErrors(setError, result.fieldErrors, FIELDS);
      setBanner(remaining[0] ?? result.message ?? t('common.error'));
      return;
    }
    toast.push(store ? t('stores.updated') : t('stores.created'), 'success');
    router.refresh();
    onClose();
  });

  const numeric = {
    setValueAs: (v: unknown) =>
      v === '' || v === null || v === undefined ? null : Number(v),
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={store ? t('stores.editStore') : t('stores.newStore')}
      size="lg"
      footer={
        <>
          <SheetFooterButton variant="outline" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </SheetFooterButton>
          <SheetFooterButton type="submit" form="store-form" loading={isSubmitting}>
            {isSubmitting ? t('common.saving') : t('common.save')}
          </SheetFooterButton>
        </>
      }
    >
      <form id="store-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        {banner && <FormBanner variant="error">{banner}</FormBanner>}

        <Field label={t('stores.name')} htmlFor="store-name" error={errors.name?.message} required>
          <Input id="store-name" aria-invalid={Boolean(errors.name)} {...register('name')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('stores.phone')} htmlFor="store-phone" error={errors.phone?.message}>
            <Input
              id="store-phone"
              placeholder="+998 71 200 00 00"
              aria-invalid={Boolean(errors.phone)}
              {...register('phone')}
            />
          </Field>
          <Field
            label={t('stores.timezone')}
            htmlFor="store-timezone"
            error={errors.timezone?.message}
            required
          >
            <Input
              id="store-timezone"
              list="store-timezones"
              aria-invalid={Boolean(errors.timezone)}
              {...register('timezone')}
            />
            <datalist id="store-timezones">
              <option value="Asia/Tashkent" />
              <option value="Asia/Samarkand" />
              <option value="Asia/Bishkek" />
              <option value="Asia/Almaty" />
              <option value="Europe/Moscow" />
            </datalist>
          </Field>
        </div>

        <Field label={t('stores.address')} htmlFor="store-address" error={errors.address?.message}>
          <Input id="store-address" aria-invalid={Boolean(errors.address)} {...register('address')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label={t('stores.latitude')}
            htmlFor="store-lat"
            error={errors.latitude?.message}
            hint={t('stores.coordinatesHint')}
          >
            <Input
              id="store-lat"
              type="number"
              step="any"
              inputMode="decimal"
              aria-invalid={Boolean(errors.latitude)}
              {...register('latitude', numeric)}
            />
          </Field>
          <Field
            label={t('stores.longitude')}
            htmlFor="store-lng"
            error={errors.longitude?.message}
          >
            <Input
              id="store-lng"
              type="number"
              step="any"
              inputMode="decimal"
              aria-invalid={Boolean(errors.longitude)}
              {...register('longitude', numeric)}
            />
          </Field>
          <Field
            label={t('stores.geofenceRadius')}
            htmlFor="store-radius"
            error={errors.geofenceRadius?.message}
            required
          >
            <Input
              id="store-radius"
              type="number"
              step="1"
              aria-invalid={Boolean(errors.geofenceRadius)}
              {...register('geofenceRadius', {
                setValueAs: (v: unknown) => (v === '' || v === null ? undefined : Number(v)),
              })}
            />
          </Field>
        </div>
        <p className="-mt-2 text-xs leading-relaxed text-muted">{t('stores.geofenceHint')}</p>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('stores.workStart')}
            htmlFor="store-start"
            error={errors.workStart?.message}
            required
          >
            <Input
              id="store-start"
              type="time"
              aria-invalid={Boolean(errors.workStart)}
              {...register('workStart')}
            />
          </Field>
          <Field
            label={t('stores.workEnd')}
            htmlFor="store-end"
            error={errors.workEnd?.message}
            required
          >
            <Input
              id="store-end"
              type="time"
              aria-invalid={Boolean(errors.workEnd)}
              {...register('workEnd')}
            />
          </Field>
        </div>

        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4 rounded border-border-strong accent-primary"
            {...register('isActive')}
          />
          {t('stores.isActive')}
        </label>
      </form>
    </Modal>
  );
}
