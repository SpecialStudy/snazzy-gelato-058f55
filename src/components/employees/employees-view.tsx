'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import {
  KeyRound,
  ListChecks,
  Mail,
  Pencil,
  Phone,
  Search,
  Store as StoreIcon,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { SheetFooterButton } from '@/components/ui/sheet';
import { ActionMenu } from '@/components/ui/action-menu';
import { Badge } from '@/components/ui/badge';
import {
  Avatar,
  Button,
  Card,
  CardContent,
  EmptyState,
  Field,
  FormBanner,
  Input,
  PageHeader,
  Select,
} from '@/components/ui/primitives';
import { applyFieldErrors, zodIssuesToFieldErrors } from '@/components/forms/form-utils';
import { createEmployeeAction, updateEmployeeAction } from '@/actions/employees';
import {
  employeeCreateSchema,
  employeeUpdateSchema,
  type FormInput,
} from '@/lib/validation';
import type { UserRole } from '@/lib/types';

export interface EmployeeRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  storeIds: string[];
  storeNames: string[];
}

export interface StoreOption {
  id: string;
  name: string;
  isActive: boolean;
}

const CREATE_FIELDS = ['fullName', 'email', 'phone', 'role', 'storeId'] as const;
const UPDATE_FIELDS = ['fullName', 'phone', 'isActive', 'role', 'storeId'] as const;

export function EmployeesView({
  employees,
  stores,
  canAssignStoreAdmin,
  currentUserId,
  initialStoreFilter,
}: {
  employees: EmployeeRow[];
  stores: StoreOption[];
  canAssignStoreAdmin: boolean;
  currentUserId: string;
  initialStoreFilter?: string;
}) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [storeFilter, setStoreFilter] = useState<string>(initialStoreFilter ?? 'all');
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRow | null>(null);
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((employee) => {
      if (roleFilter !== 'all' && employee.role !== roleFilter) return false;
      if (storeFilter !== 'all' && !employee.storeIds.includes(storeFilter)) return false;
      if (!q) return true;
      return (
        employee.fullName.toLowerCase().includes(q) ||
        employee.email.toLowerCase().includes(q) ||
        (employee.phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [employees, roleFilter, storeFilter, search]);

  return (
    <div>
      <PageHeader
        title={t('employees.title')}
        description={t('employees.subtitle')}
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <UserPlus className="size-4" aria-hidden />
            {t('employees.addEmployee')}
          </Button>
        }
      />

      <div className="mb-4 space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('employees.searchPlaceholder')}
              className="h-12 bg-surface pl-10 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_18px_36px_-28px_rgb(var(--shadow-color)/0.35)]"
              aria-label={t('common.search')}
            />
          </div>
          <span className="hidden shrink-0 text-xs text-muted sm:inline">
            {t('common.showing', { count: filtered.length })}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as 'all' | UserRole)}
            aria-label={t('employees.filterRole')}
            className="w-full min-w-0 px-2.5 pr-7 text-[13px] sm:w-auto sm:min-w-36 sm:px-3.5 sm:pr-9 sm:text-sm"
          >
            <option value="all">{t('common.all')}</option>
            <option value="employee">{t('roles.employee')}</option>
            <option value="store_admin">{t('roles.store_admin')}</option>
          </Select>
          <Select
            value={storeFilter}
            onChange={(event) => setStoreFilter(event.target.value)}
            aria-label={t('common.store')}
            className="w-full min-w-0 px-2.5 pr-7 text-[13px] sm:w-auto sm:min-w-40 sm:px-3.5 sm:pr-9 sm:text-sm"
          >
            <option value="all">{t('dashboard.allStores')}</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </Select>
          <span className="col-span-2 text-xs text-muted sm:hidden">
            {t('common.showing', { count: filtered.length })}
          </span>
        </div>
      </div>

      {employees.length === 0 ? (
        <EmptyState
          icon={<Users className="size-5" aria-hidden />}
          title={t('employees.noEmployees')}
          description={t('employees.emptyHint')}
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <UserPlus className="size-4" aria-hidden />
              {t('employees.addEmployee')}
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">{t('common.noData')}</CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile: employee cards (no horizontal table scroll) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filtered.map((employee) => (
              <Card key={employee.id}>
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <Avatar name={employee.fullName} />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate text-sm font-semibold">{employee.fullName}</p>
                        {employee.id === currentUserId && (
                          <span className="shrink-0 text-[10px] font-semibold text-muted uppercase">
                            ({t('common.profile')})
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <Badge tone={employee.role === 'store_admin' ? 'primary' : 'neutral'}>
                          {t(`roles.${employee.role}`)}
                        </Badge>
                        <Badge tone={employee.isActive ? 'success' : 'neutral'}>
                          {employee.isActive ? t('common.active') : t('common.inactive')}
                        </Badge>
                      </div>
                    </div>
                    <ActionMenu
                      label={t('common.moreActions')}
                      items={[
                        {
                          key: 'edit',
                          label: t('common.edit'),
                          icon: Pencil,
                          onSelect: () => setEditing(employee),
                        },
                      ]}
                    />
                  </div>

                  <dl className="mt-3 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 text-muted">
                      <Mail className="size-3.5 shrink-0" aria-hidden />
                      <dt className="sr-only">{t('common.email')}</dt>
                      <dd className="min-w-0 truncate">{employee.email}</dd>
                    </div>
                    {employee.phone && (
                      <div className="flex items-center gap-2 text-muted">
                        <Phone className="size-3.5 shrink-0" aria-hidden />
                        <dt className="sr-only">{t('common.phone')}</dt>
                        <dd>{employee.phone}</dd>
                      </div>
                    )}
                    <div className="flex items-start gap-2 text-muted">
                      <StoreIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <dt className="sr-only">{t('common.store')}</dt>
                      <dd className="min-w-0 flex-1">
                        {employee.storeNames.length > 0
                          ? employee.storeNames.join(', ')
                          : t('employees.unassigned')}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/70 pt-3">
                    <Link
                      href={`/employees/${employee.id}`}
                      className="native-tap inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
                    >
                      <UserRound className="size-3.5 shrink-0" aria-hidden />
                      {t('employees.viewProfile')}
                    </Link>
                    <Link
                      href={`/tasks?assignee=${employee.id}`}
                      className="native-tap inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-semibold transition hover:border-primary/40"
                    >
                      <ListChecks className="size-3.5 shrink-0" aria-hidden />
                      {t('employees.relatedTasks')}
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Desktop: table */}
          <Card className="hidden md:block">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium sm:px-5">{t('common.name')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.role')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.store')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.status')}</th>
                  <th className="px-4 py-3 text-right font-medium sm:px-5">
                    {t('common.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((employee) => (
                  <tr key={employee.id} className="border-t border-border">
                    <td className="px-4 py-3 sm:px-5">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {employee.fullName}
                          {employee.id === currentUserId && (
                            <span className="ml-1.5 text-[10px] font-semibold text-muted uppercase">
                              ({t('common.profile')})
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted">
                          <Mail className="size-3" aria-hidden />
                          {employee.email}
                        </p>
                        {employee.phone && (
                          <p className="mt-0.5 text-xs text-muted">{employee.phone}</p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={employee.role === 'store_admin' ? 'primary' : 'neutral'}>
                        {t(`roles.${employee.role}`)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {employee.storeNames.length > 0 ? (
                        <span className="inline-flex max-w-48 items-center gap-1.5 text-xs text-muted">
                          <StoreIcon className="size-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{employee.storeNames.join(', ')}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-muted">{t('employees.unassigned')}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={employee.isActive ? 'success' : 'neutral'}>
                        {employee.isActive ? t('common.active') : t('common.inactive')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right sm:px-5">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/employees/${employee.id}`}
                          className="inline-flex h-11 items-center rounded-full px-3 text-xs font-semibold text-primary transition hover:bg-primary-soft"
                        >
                          {t('common.view')}
                        </Link>
                        <ActionMenu
                          label={t('common.moreActions')}
                          items={[
                            {
                              key: 'edit',
                              label: t('common.edit'),
                              icon: Pencil,
                              onSelect: () => setEditing(employee),
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {createOpen && (
        <CreateEmployeeModal
          stores={stores}
          canAssignStoreAdmin={canAssignStoreAdmin}
          defaultStoreId={storeFilter !== 'all' ? storeFilter : (stores[0]?.id ?? '')}
          onClose={() => setCreateOpen(false)}
          onCreated={(result) => {
            setCreateOpen(false);
            if (result.tempPassword) {
              setCredentials({ email: result.email, password: result.tempPassword });
            }
          }}
        />
      )}

      {editing && (
        <EditEmployeeModal
          key={editing.id}
          employee={editing}
          stores={stores}
          canAssignStoreAdmin={canAssignStoreAdmin}
          onClose={() => setEditing(null)}
        />
      )}

      {credentials && (
        <Modal
          open
          onClose={() => setCredentials(null)}
          title={t('employees.tempPasswordTitle')}
          description={t('employees.tempPasswordHint')}
          size="sm"
          footer={
            <SheetFooterButton onClick={() => setCredentials(null)}>
              {t('common.close')}
            </SheetFooterButton>
          }
        >
          <div className="space-y-3">
            <div className="rounded-[20px] border border-border bg-surface-2 p-4">
              <p className="text-xs text-muted">{t('common.email')}</p>
              <p className="mt-0.5 font-medium break-all">{credentials.email}</p>
              <p className="mt-3 text-xs text-muted">{t('employees.passwordGenerated')}</p>
              <p className="mt-0.5 flex items-center gap-2 font-mono text-base font-semibold">
                <KeyRound className="size-4 text-primary" aria-hidden />
                {credentials.password}
              </p>
            </div>
            <FormBanner variant="warning">{t('employees.passwordNote')}</FormBanner>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CreateEmployeeModal({
  stores,
  canAssignStoreAdmin,
  defaultStoreId,
  onClose,
  onCreated,
}: {
  stores: StoreOption[];
  canAssignStoreAdmin: boolean;
  defaultStoreId: string;
  onClose: () => void;
  onCreated: (result: { email: string; tempPassword: string | null }) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [banner, setBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormInput<typeof employeeCreateSchema>>({
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      role: 'employee',
      storeId: defaultStoreId || null,
      mode: 'invite',
    },
  });

  const role = watch('role');
  const mode = watch('mode');

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const parsed = employeeCreateSchema.safeParse(values);
    if (!parsed.success) {
      applyFieldErrors(setError, zodIssuesToFieldErrors(parsed.error), CREATE_FIELDS);
      return;
    }
    const result = await createEmployeeAction(parsed.data);
    if (!result.ok) {
      const remaining = applyFieldErrors(setError, result.fieldErrors, CREATE_FIELDS);
      const message =
        result.code === 'emailExists'
          ? t('employees.emailExists')
          : result.code === 'roleRestricted'
            ? t('employees.roleRestricted')
            : result.code === 'oneStoreAdmin'
              ? t('employees.oneStoreAdmin')
              : result.code === 'storeRequired'
                ? t('employees.storeRequired')
                : result.code === 'inviteFailed'
                  ? t('employees.inviteFailed')
                  : result.code === 'createFailed'
                    ? t('employees.createFailed')
                    : result.code === 'serviceRoleMissing'
                      ? t('errors.serviceRoleMissing')
                      : (remaining[0] ?? result.message ?? t('common.error'));
      setBanner(message);
      return;
    }
    if (result.data.tempPassword) {
      toast.push(t('employees.accountCreated'), 'success');
    } else {
      toast.push(t('employees.invited', { email: parsed.data.email }), 'success');
    }
    router.refresh();
    onCreated({ email: parsed.data.email, tempPassword: result.data.tempPassword });
  });

  return (
    <Modal
      open
      onClose={onClose}
      title={t('employees.addEmployee')}
      size="lg"
      footer={
        <>
          <SheetFooterButton variant="outline" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </SheetFooterButton>
          <SheetFooterButton type="submit" form="create-employee-form" loading={isSubmitting}>
            {isSubmitting ? t('common.saving') : t('common.create')}
          </SheetFooterButton>
        </>
      }
    >
      <form id="create-employee-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        {banner && <FormBanner variant="error">{banner}</FormBanner>}

        <Field label={t('employees.fullName')} htmlFor="emp-name" error={errors.fullName?.message} required>
          <Input id="emp-name" aria-invalid={Boolean(errors.fullName)} {...register('fullName')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('employees.email')} htmlFor="emp-email" error={errors.email?.message} required>
            <Input
              id="emp-email"
              type="email"
              autoComplete="off"
              aria-invalid={Boolean(errors.email)}
              {...register('email')}
            />
          </Field>
          <Field label={t('employees.phone')} htmlFor="emp-phone" error={errors.phone?.message}>
            <Input
              id="emp-phone"
              placeholder="+998 90 123 45 67"
              aria-invalid={Boolean(errors.phone)}
              {...register('phone')}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('employees.role')} htmlFor="emp-role" error={errors.role?.message} required>
            <Select id="emp-role" aria-invalid={Boolean(errors.role)} {...register('role')}>
              <option value="employee">{t('roles.employee')}</option>
              {canAssignStoreAdmin && (
                <option value="store_admin">{t('roles.store_admin')}</option>
              )}
            </Select>
          </Field>
          <Field
            label={t('employees.assignStore')}
            htmlFor="emp-store"
            error={errors.storeId?.message}
            required={role === 'store_admin' || stores.length === 1}
          >
            <Select
              id="emp-store"
              aria-invalid={Boolean(errors.storeId)}
              {...register('storeId', {
                setValueAs: (v: unknown) => (v === '' || v === null ? null : v),
              })}
            >
              <option value="">
                {role === 'store_admin' ? t('employees.storeRequired') : t('employees.unassigned')}
              </option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                  {store.isActive ? '' : ` (${t('common.inactive')})`}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{t('employees.inviteMethod')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-[18px] border border-border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
              <input type="radio" value="invite" className="mt-0.5 accent-primary" {...register('mode')} />
              <span>
                <span className="block font-medium">{t('employees.inviteByEmail')}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                  {t('employees.inviteNote')}
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-[18px] border border-border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
              <input type="radio" value="password" className="mt-0.5 accent-primary" {...register('mode')} />
              <span>
                <span className="block font-medium">{t('employees.createWithPassword')}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                  {t('employees.passwordNote')}
                </span>
              </span>
            </label>
          </div>
        </fieldset>
        <p className="text-xs text-muted">
          {mode === 'invite' ? t('employees.inviteNote') : t('employees.passwordNote')}
        </p>
      </form>
    </Modal>
  );
}

function EditEmployeeModal({
  employee,
  stores,
  canAssignStoreAdmin,
  onClose,
}: {
  employee: EmployeeRow;
  stores: StoreOption[];
  canAssignStoreAdmin: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [banner, setBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormInput<typeof employeeUpdateSchema>>({
    defaultValues: {
      userId: employee.id,
      fullName: employee.fullName,
      phone: employee.phone ?? '',
      isActive: employee.isActive,
      role: employee.role === 'store_admin' ? 'store_admin' : 'employee',
      storeId: employee.storeIds[0] ?? null,
    },
  });

  const role = watch('role');

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const parsed = employeeUpdateSchema.safeParse(values);
    if (!parsed.success) {
      applyFieldErrors(setError, zodIssuesToFieldErrors(parsed.error), UPDATE_FIELDS);
      return;
    }
    const result = await updateEmployeeAction(parsed.data);
    if (!result.ok) {
      const remaining = applyFieldErrors(setError, result.fieldErrors, UPDATE_FIELDS);
      const message =
        result.code === 'forbidden'
          ? t('employees.cannotManage')
          : result.code === 'oneStoreAdmin'
            ? t('employees.oneStoreAdmin')
            : result.code === 'storeAdminNeedsStore' || result.code === 'storeRequired'
              ? t('employees.storeAdminNeedsStore')
              : (remaining[0] ?? result.message ?? t('common.error'));
      setBanner(message);
      return;
    }
    toast.push(t('employees.updated'), 'success');
    router.refresh();
    onClose();
  });

  const selectStore = register('storeId', {
    setValueAs: (v: unknown) => (v === '' || v === null ? null : v),
  });

  return (
    <Modal
      open
      onClose={onClose}
      title={t('employees.editEmployee')}
      description={employee.email}
      size="lg"
      footer={
        <>
          <SheetFooterButton variant="outline" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </SheetFooterButton>
          <SheetFooterButton type="submit" form="edit-employee-form" loading={isSubmitting}>
            {isSubmitting ? t('common.saving') : t('common.save')}
          </SheetFooterButton>
        </>
      }
    >
      <form id="edit-employee-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        {banner && <FormBanner variant="error">{banner}</FormBanner>}

        <Field label={t('employees.fullName')} htmlFor="edit-name" error={errors.fullName?.message} required>
          <Input id="edit-name" aria-invalid={Boolean(errors.fullName)} {...register('fullName')} />
        </Field>
        <Field label={t('employees.phone')} htmlFor="edit-phone" error={errors.phone?.message}>
          <Input id="edit-phone" aria-invalid={Boolean(errors.phone)} {...register('phone')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('employees.role')} htmlFor="edit-role" error={errors.role?.message}>
            <Select
              id="edit-role"
              disabled={!canAssignStoreAdmin}
              {...register('role')}
            >
              <option value="employee">{t('roles.employee')}</option>
              <option value="store_admin">{t('roles.store_admin')}</option>
            </Select>
          </Field>
          <Field
            label={t('employees.assignStore')}
            htmlFor="edit-store"
            error={errors.storeId?.message}
            required={role === 'store_admin'}
          >
            <Select id="edit-store" disabled={!canAssignStoreAdmin} {...selectStore}>
              <option value="">
                {role === 'store_admin' ? t('employees.storeRequired') : t('employees.unassigned')}
              </option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4 rounded border-border-strong accent-primary"
            {...register('isActive')}
          />
          {t('common.active')}
        </label>
      </form>
    </Modal>
  );
}
