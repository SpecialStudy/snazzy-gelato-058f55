'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import {
  Check,
  Clock,
  Pencil,
  Plus,
  Scale,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import type { TranslationKey, Translator } from '@/i18n';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { SheetFooterButton } from '@/components/ui/sheet';
import { ActionMenu } from '@/components/ui/action-menu';
import { ADJUSTMENT_TONE, Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/ui/stat-card';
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
import {
  deleteRuleAction,
  proposeAdjustmentAction,
  reviewAdjustmentAction,
  saveRuleAction,
} from '@/actions/bonuses';
import {
  adjustmentProposalSchema,
  adjustmentReviewSchema,
  ruleSchema,
} from '@/lib/validation';
import { computeAdjustmentAmount } from '@/lib/domain';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import type {
  AdjustmentStatus,
  CalculationType,
  Locale,
  RuleType,
} from '@/lib/types';

export interface BonusRuleItem {
  id: string;
  storeId: string | null;
  storeName: string | null;
  name: string;
  ruleType: RuleType;
  calculationType: CalculationType;
  amount: number;
  metric: string | null;
  threshold: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BonusRecordItem {
  id: string;
  employeeId: string;
  employeeName: string;
  storeId: string;
  storeName: string;
  ruleId: string | null;
  ruleName: string | null;
  ruleType: RuleType | null;
  amount: number;
  reason: string;
  status: AdjustmentStatus;
  createdByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface BonusStoreOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface BonusEmployeeOption {
  id: string;
  fullName: string;
}

type Tab = 'rules' | 'records';

const STATUS_TONE = ADJUSTMENT_TONE;

/** Human-readable labels for the system-computed metric keys stored on rules. */
const METRIC_LABEL_KEYS: Record<string, TranslationKey> = {
  completed_tasks: 'bonuses.metricLabels.completedTasks',
  overdue_tasks: 'bonuses.metricLabels.overdueTasks',
  submitted_tasks: 'bonuses.metricLabels.submittedTasks',
  late_days: 'bonuses.metricLabels.lateDays',
  attendance_days: 'bonuses.metricLabels.attendanceDays',
  performance_score: 'bonuses.metricLabels.performanceScore',
};
const METRIC_OPTIONS = Object.keys(METRIC_LABEL_KEYS);

function formatRuleMetric(metric: string, t: Translator): string {
  const key = METRIC_LABEL_KEYS[metric];
  return key ? t(key) : metric;
}

function formatRuleAmount(rule: { amount: number; calculationType: CalculationType }, locale: Locale): string {
  if (rule.calculationType === 'percentage') {
    return `${formatNumber(rule.amount, locale)}%`;
  }
  return formatCurrency(rule.amount, locale);
}

export function BonusesView({
  rules,
  records,
  stores,
  employeesByStore,
  canManage,
  isSuperAdmin,
  moduleEnabled,
  locale,
}: {
  rules: BonusRuleItem[];
  records: BonusRecordItem[];
  stores: BonusStoreOption[];
  employeesByStore: Record<string, BonusEmployeeOption[]>;
  canManage: boolean;
  isSuperAdmin: boolean;
  moduleEnabled: boolean;
  locale: Locale;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('rules');
  const [statusFilter, setStatusFilter] = useState<'all' | AdjustmentStatus>('all');
  const [ruleModal, setRuleModal] = useState<{ open: boolean; rule: BonusRuleItem | null }>({
    open: false,
    rule: null,
  });
  const [proposeOpen, setProposeOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<{
    record: BonusRecordItem;
    decision: 'approve' | 'reject';
  } | null>(null);

  const canMutate = canManage && moduleEnabled;
  const canEditRules = canMutate;
  const canPropose = canMutate && stores.length > 0 && Object.values(employeesByStore).some((list) => list.length > 0);

  const summary = useMemo(() => {
    let bonus = 0;
    let penalty = 0;
    let pendingBonus = 0;
    let pendingPenalty = 0;
    let approvedBonusCount = 0;
    let approvedPenaltyCount = 0;
    let pending = 0;
    for (const record of records) {
      if (record.status === 'approved') {
        if (record.ruleType === 'bonus') {
          bonus += record.amount;
          approvedBonusCount += 1;
        } else if (record.ruleType === 'penalty') {
          penalty += record.amount;
          approvedPenaltyCount += 1;
        }
      } else if (record.status === 'proposed') {
        pending += 1;
        if (record.ruleType === 'bonus') pendingBonus += record.amount;
        else if (record.ruleType === 'penalty') pendingPenalty += record.amount;
      }
    }
    return {
      bonus,
      penalty,
      pendingBonus,
      pendingPenalty,
      pending,
      approvedBonusCount,
      approvedPenaltyCount,
    };
  }, [records]);

  const filteredRecords = useMemo(
    () =>
      records.filter((record) => statusFilter === 'all' || record.status === statusFilter),
    [records, statusFilter],
  );

  const statuses: AdjustmentStatus[] = ['proposed', 'approved', 'rejected', 'void'];

  return (
    <div>
      <PageHeader title={t('bonuses.title')} description={t('bonuses.subtitle')} />

      <FormBanner variant="info" className="mb-4">
        {t('bonuses.disclaimer')}
      </FormBanner>

      {!moduleEnabled && (
        <FormBanner variant="warning" className="mb-4">
          {t('bonuses.moduleDisabled')}
        </FormBanner>
      )}

      <div className="mb-3 grid gap-4 sm:grid-cols-3">
        <StatCard
          label={t('bonuses.bonusesSummary')}
          value={formatCurrency(summary.bonus, locale)}
          hint={t('bonuses.approvedRecordsHint', { count: summary.approvedBonusCount })}
          icon={Wallet}
          tone="success"
        />
        <StatCard
          label={t('bonuses.penaltiesSummary')}
          value={formatCurrency(summary.penalty, locale)}
          hint={t('bonuses.approvedRecordsHint', { count: summary.approvedPenaltyCount })}
          icon={Scale}
          tone="danger"
        />
        <StatCard
          label={t('bonuses.pendingSummary')}
          value={summary.pending}
          icon={Clock}
          tone={summary.pending > 0 ? 'warning' : 'neutral'}
        />
      </div>

      <div className="mb-5 space-y-1 text-xs leading-relaxed text-muted">
        <p>{t('bonuses.summaryNote')}</p>
        {summary.pending > 0 && (
          <p className="font-medium text-foreground">
            {t('bonuses.pendingBreakdown', {
              bonus: formatCurrency(summary.pendingBonus, locale),
              penalty: formatCurrency(summary.pendingPenalty, locale),
            })}
          </p>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-surface p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'rules'}
            onClick={() => setTab('rules')}
            className={
              tab === 'rules'
                ? 'inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary-soft px-3.5 py-1.5 text-sm font-semibold text-primary'
                : 'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium text-muted transition hover:text-foreground'
            }
          >
            {t('bonuses.rules')}
            <span className="rounded-full bg-surface-3 px-1.5 text-[10px] font-semibold text-muted">
              {rules.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'records'}
            onClick={() => setTab('records')}
            className={
              tab === 'records'
                ? 'inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary-soft px-3.5 py-1.5 text-sm font-semibold text-primary'
                : 'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium text-muted transition hover:text-foreground'
            }
          >
            {t('bonuses.records')}
            <span className="rounded-full bg-surface-3 px-1.5 text-[10px] font-semibold text-muted">
              {records.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'records' && (
            <Select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as 'all' | AdjustmentStatus)}
              aria-label={t('bonuses.filterStatus')}
              className="h-11 w-auto min-w-36"
            >
              <option value="all">{t('bonuses.allStatuses')}</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {t(`bonuses.${status}`)}
                </option>
              ))}
            </Select>
          )}
          {tab === 'rules' && canEditRules && (
            <Button size="sm" onClick={() => setRuleModal({ open: true, rule: null })}>
              <Plus className="size-4" aria-hidden />
              {t('bonuses.newRule')}
            </Button>
          )}
          {tab === 'records' && canPropose && (
            <Button size="sm" onClick={() => setProposeOpen(true)}>
              <Plus className="size-4" aria-hidden />
              {t('bonuses.newRecord')}
            </Button>
          )}
        </div>
      </div>

      {tab === 'rules' ? (
        rules.length === 0 ? (
          <EmptyState
            icon={<Scale className="size-5" aria-hidden />}
            title={t('bonuses.noRules')}
            description={t('bonuses.noRulesHint')}
            action={
              canEditRules ? (
                <Button size="sm" onClick={() => setRuleModal({ open: true, rule: null })}>
                  <Plus className="size-4" aria-hidden />
                  {t('bonuses.newRule')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {rules.map((rule) => (
              <Card key={rule.id}>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold break-words">{rule.name}</h2>
                      <p className="mt-0.5 text-xs text-muted">
                        {t('bonuses.scope')}: {rule.storeName ?? t('bonuses.globalRule')}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={rule.ruleType === 'bonus' ? 'success' : 'danger'}>
                        {t(`bonuses.${rule.ruleType}`)}
                      </Badge>
                      <Badge tone={rule.isActive ? 'primary' : 'neutral'}>
                        {rule.isActive ? t('common.active') : t('common.inactive')}
                      </Badge>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-2 p-3.5 text-sm">
                    <div>
                      <p className="text-xs text-muted">{t('bonuses.calculationType')}</p>
                      <p className="mt-0.5 font-medium">
                        {t(`bonuses.${rule.calculationType}`)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted">{t('bonuses.amount')}</p>
                      <p className="mt-0.5 text-lg font-semibold tabular-nums">
                        {formatRuleAmount(rule, locale)}
                      </p>
                    </div>
                    {rule.metric && (
                      <div>
                        <p className="text-xs text-muted">{t('bonuses.metric')}</p>
                        <p className="mt-0.5 text-sm font-medium">
                          {formatRuleMetric(rule.metric, t)}
                        </p>
                      </div>
                    )}
                    {rule.threshold !== null && (
                      <div className={rule.metric ? 'text-right' : ''}>
                        <p className="text-xs text-muted">{t('bonuses.threshold')}</p>
                        <p className="mt-0.5 font-medium tabular-nums">
                          {formatNumber(rule.threshold, locale)}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-muted">
                      {t('common.updatedAt')}: {formatDate(rule.updatedAt, locale)}
                    </span>
                    {canEditRules && (
                      <ActionMenu
                        label={t('common.moreActions')}
                        items={[
                          {
                            key: 'edit',
                            label: t('common.edit'),
                            icon: Pencil,
                            onSelect: () => setRuleModal({ open: true, rule }),
                          },
                          {
                            key: 'delete',
                            label: t('common.delete'),
                            icon: Trash2,
                            tone: 'danger',
                            action: () => deleteRuleAction({ id: rule.id }),
                            confirmTitle: t('common.delete'),
                            confirmMessage: t('bonuses.deleteRuleConfirm'),
                            confirmLabel: t('common.delete'),
                            confirmVariant: 'danger',
                            successMessage: t('bonuses.ruleDeleted'),
                          },
                        ]}
                      />
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : records.length === 0 ? (
        <EmptyState
          icon={<Wallet className="size-5" aria-hidden />}
          title={t('bonuses.noRecords')}
          description={t('bonuses.noRecordsHint')}
          action={
            canPropose ? (
              <Button size="sm" onClick={() => setProposeOpen(true)}>
                <Plus className="size-4" aria-hidden />
                {t('bonuses.newRecord')}
              </Button>
            ) : undefined
          }
        />
      ) : filteredRecords.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            {t('common.noData')}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0 sm:p-0">
            {/* Mobile: stacked adjustment cards (no horizontal table scroll) */}
            <ul className="divide-y divide-border md:hidden">
              {filteredRecords.map((record) => (
                <li key={record.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{record.employeeName}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {record.storeName} · {record.ruleName ?? t('bonuses.noRule')}
                      </p>
                    </div>
                    <Badge tone={STATUS_TONE[record.status]}>
                      {t(`bonuses.${record.status}`)}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {record.ruleType && (
                      <Badge tone={record.ruleType === 'bonus' ? 'success' : 'danger'}>
                        {t(`bonuses.${record.ruleType}`)}
                      </Badge>
                    )}
                    <span
                      className={
                        record.ruleType === 'penalty'
                          ? 'text-sm font-bold text-danger tabular-nums'
                          : record.ruleType === 'bonus'
                            ? 'text-sm font-bold text-success tabular-nums'
                            : 'text-sm font-bold tabular-nums'
                      }
                    >
                      {record.ruleType === 'penalty' ? '−' : record.ruleType === 'bonus' ? '+' : ''}
                      {formatCurrency(record.amount, locale)}
                    </span>
                  </div>

                  <p className="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-xs leading-relaxed whitespace-pre-wrap">
                    {record.reason}
                  </p>

                  <div className="space-y-0.5 text-[11px] text-muted">
                    <p>
                      {formatDate(record.createdAt, locale)}
                      {record.createdByName
                        ? ` · ${t('bonuses.createdBy')}: ${record.createdByName}`
                        : ''}
                    </p>
                    {record.status === 'approved' && record.approvedAt && (
                      <p>
                        {t('bonuses.approvedBy')}: {record.approvedByName ?? '—'} ·{' '}
                        {formatDate(record.approvedAt, locale)}
                      </p>
                    )}
                    {record.status === 'proposed' && <p>{t('bonuses.proposedNote')}</p>}
                  </div>

                  {canMutate && record.status === 'proposed' && (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        size="md"
                        variant="success"
                        onClick={() => setReviewTarget({ record, decision: 'approve' })}
                      >
                        <Check className="size-4" aria-hidden />
                        {t('bonuses.approve')}
                      </Button>
                      <Button
                        size="md"
                        variant="outline"
                        onClick={() => setReviewTarget({ record, decision: 'reject' })}
                      >
                        <X className="size-4" aria-hidden />
                        {t('bonuses.reject')}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted">
                    <th className="px-4 py-3 font-medium">{t('bonuses.employee')}</th>
                    <th className="px-4 py-3 font-medium">{t('common.store')}</th>
                    <th className="px-4 py-3 font-medium">{t('bonuses.rule')}</th>
                    <th className="px-4 py-3 text-right font-medium">{t('bonuses.amount')}</th>
                    <th className="px-4 py-3 font-medium">{t('bonuses.reason')}</th>
                    <th className="px-4 py-3 font-medium">{t('bonuses.status')}</th>
                    <th className="px-4 py-3 font-medium">{t('common.createdAt')}</th>
                    {canMutate && <th className="px-4 py-3 text-right font-medium">{t('common.actions')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((record) => {
                    const decided = record.status !== 'proposed';
                    return (
                      <tr key={record.id} className="border-b border-border/60 align-top last:border-0">
                        <td className="px-4 py-3 font-medium whitespace-nowrap">
                          {record.employeeName}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">
                          {record.storeName}
                        </td>
                        <td className="px-4 py-3">
                          <span className="block text-xs">
                            {record.ruleName ?? t('bonuses.noRule')}
                          </span>
                          {record.ruleType && (
                            <Badge
                              tone={record.ruleType === 'bonus' ? 'success' : 'danger'}
                              className="mt-1"
                            >
                              {t(`bonuses.${record.ruleType}`)}
                            </Badge>
                          )}
                        </td>
                        <td
                          className={
                            record.ruleType === 'penalty'
                              ? 'px-4 py-3 text-right font-semibold text-danger tabular-nums whitespace-nowrap'
                              : record.ruleType === 'bonus'
                                ? 'px-4 py-3 text-right font-semibold text-success tabular-nums whitespace-nowrap'
                                : 'px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap'
                          }
                        >
                          {record.ruleType === 'penalty' ? '−' : record.ruleType === 'bonus' ? '+' : ''}
                          {formatCurrency(record.amount, locale)}
                        </td>
                        <td className="max-w-64 px-4 py-3 text-xs leading-relaxed">
                          <p className="whitespace-pre-wrap">{record.reason}</p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge tone={STATUS_TONE[record.status]}>
                            {t(`bonuses.${record.status}`)}
                          </Badge>
                          <p className="mt-1 text-[11px] text-muted">
                            {record.status === 'proposed'
                              ? t('bonuses.proposedNote')
                              : record.status === 'approved'
                                ? t('bonuses.approvedNote')
                                : record.status === 'rejected'
                                  ? t('bonuses.rejectedNote')
                                  : '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className="block">{formatDate(record.createdAt, locale)}</span>
                          {record.createdByName && (
                            <span className="mt-0.5 block text-[11px] text-muted">
                              {t('bonuses.createdBy')}: {record.createdByName}
                            </span>
                          )}
                          {record.status === 'approved' && record.approvedAt && (
                            <span className="mt-0.5 block text-[11px] text-muted">
                              {t('bonuses.approvedBy')}: {record.approvedByName ?? '—'} ·{' '}
                              {formatDate(record.approvedAt, locale)}
                            </span>
                          )}
                        </td>
                        {canMutate && (
                          <td className="px-4 py-3">
                            {record.status === 'proposed' ? (
                              <div className="flex justify-end gap-2">
                                <Button
                                  size="sm"
                                  variant="success"
                                  onClick={() =>
                                    setReviewTarget({ record, decision: 'approve' })
                                  }
                                >
                                  <Check className="size-3.5" aria-hidden />
                                  {t('bonuses.approve')}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setReviewTarget({ record, decision: 'reject' })
                                  }
                                >
                                  <X className="size-3.5" aria-hidden />
                                  {t('bonuses.reject')}
                                </Button>
                              </div>
                            ) : (
                              <span className="block text-right text-xs text-muted">
                                {decided ? '—' : ''}
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="border-t border-border px-4 py-3 text-[11px] text-muted">
              {t('bonuses.currencyNote')}
            </p>
          </CardContent>
        </Card>
      )}

      {ruleModal.open && (
        <RuleFormModal
          key={ruleModal.rule?.id ?? 'new-rule'}
          rule={ruleModal.rule}
          stores={stores}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setRuleModal({ open: false, rule: null })}
        />
      )}

      {proposeOpen && (
        <ProposeAdjustmentModal
          stores={stores}
          employeesByStore={employeesByStore}
          rules={rules}
          locale={locale}
          onClose={() => setProposeOpen(false)}
        />
      )}

      {reviewTarget && (
        <ReviewAdjustmentModal
          record={reviewTarget.record}
          decision={reviewTarget.decision}
          locale={locale}
          onClose={() => setReviewTarget(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Review adjustment modal — requires a documented decision reason
// ---------------------------------------------------------------------------
function ReviewAdjustmentModal({
  record,
  decision,
  locale,
  onClose,
}: {
  record: BonusRecordItem;
  decision: 'approve' | 'reject';
  locale: Locale;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () => {
    setBanner(null);
    setFieldError(null);
    const parsed = adjustmentReviewSchema.safeParse({
      recordId: record.id,
      decision,
      reason,
    });
    if (!parsed.success) {
      const flat = zodIssuesToFieldErrors(parsed.error);
      setFieldError(flat.reason?.[0] ?? t('errors.invalidInput'));
      setBanner(t('errors.invalidInput'));
      return;
    }
    startTransition(async () => {
      const result = await reviewAdjustmentAction(parsed.data);
      if (!result.ok) {
        setBanner(resolveActionError(t, result));
        return;
      }
      toast.push(
        t(decision === 'approve' ? 'bonuses.recordApproved' : 'bonuses.recordRejected'),
        'success',
      );
      router.refresh();
      onClose();
    });
  };

  return (
    <Modal
      open
      onClose={() => {
        if (!pending) onClose();
      }}
      title={t(decision === 'approve' ? 'bonuses.approveTitle' : 'bonuses.rejectTitle')}
      description={`${record.employeeName} · ${formatCurrency(record.amount, locale)}`}
      size="sm"
      footer={
        <>
          <SheetFooterButton variant="outline" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </SheetFooterButton>
          <SheetFooterButton
            variant={decision === 'approve' ? 'success' : 'danger'}
            onClick={submit}
            loading={pending}
            disabled={pending}
          >
            {t(decision === 'approve' ? 'bonuses.approve' : 'bonuses.reject')}
          </SheetFooterButton>
        </>
      }
    >
      <div className="space-y-4">
        {banner && <FormBanner variant="error">{banner}</FormBanner>}
        <FormBanner variant="info">{t('bonuses.decisionHint')}</FormBanner>
        <Field
          label={t('bonuses.decisionReason')}
          htmlFor="adj-decision-reason"
          error={fieldError ?? undefined}
          required
        >
          <Textarea
            id="adj-decision-reason"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('bonuses.decisionReasonPlaceholder')}
            disabled={pending}
            aria-invalid={Boolean(fieldError)}
          />
        </Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Rule create / edit modal
// ---------------------------------------------------------------------------
interface RuleFormValues {
  name: string;
  ruleType: RuleType;
  calculationType: CalculationType;
  amount: string;
  storeId: string;
  metric: string;
  threshold: string;
  isActive: boolean;
}

const RULE_FIELDS = [
  'name',
  'ruleType',
  'calculationType',
  'amount',
  'storeId',
  'metric',
  'threshold',
  'isActive',
] as const;

function RuleFormModal({
  rule,
  stores,
  isSuperAdmin,
  onClose,
}: {
  rule: BonusRuleItem | null;
  stores: BonusStoreOption[];
  isSuperAdmin: boolean;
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
  } = useForm<RuleFormValues>({
    defaultValues: {
      name: rule?.name ?? '',
      ruleType: rule?.ruleType ?? 'bonus',
      calculationType: rule?.calculationType ?? 'fixed',
      amount: rule ? String(rule.amount) : '',
      storeId: rule?.storeId ?? stores[0]?.id ?? '',
      metric: rule?.metric ?? '',
      threshold: rule?.threshold !== null && rule?.threshold !== undefined ? String(rule.threshold) : '',
      isActive: rule?.isActive ?? true,
    },
  });

  const calculationType = watch('calculationType');
  const storeId = watch('storeId');
  const selectedStore = stores.find((store) => store.id === storeId);

  const onSubmit = handleSubmit(async (values) => {
    setBanner(null);
    const parsed = ruleSchema.safeParse({
      id: rule?.id,
      storeId: values.storeId ? values.storeId : null,
      name: values.name,
      ruleType: values.ruleType,
      calculationType: values.calculationType,
      amount: values.amount === '' ? NaN : Number(values.amount),
      metric: values.metric,
      threshold: values.threshold === '' ? null : Number(values.threshold),
      isActive: values.isActive,
    });
    if (!parsed.success) {
      const fieldErrors = zodIssuesToFieldErrors(parsed.error);
      applyFieldErrors(setError, fieldErrors, RULE_FIELDS);
      setBanner(t('errors.invalidInput'));
      return;
    }
    const result = await saveRuleAction(parsed.data);
    if (!result.ok) {
      const remaining = applyFieldErrors(setError, result.fieldErrors, RULE_FIELDS);
      setBanner(remaining[0] ?? resolveActionError(t, result));
      return;
    }
    toast.push(rule ? t('bonuses.ruleUpdated') : t('bonuses.ruleCreated'), 'success');
    router.refresh();
    onClose();
  });

  const showThresholdHint = calculationType === 'percentage' || calculationType === 'fixed';

  return (
    <Modal
      open
      onClose={onClose}
      title={rule ? t('bonuses.editRule') : t('bonuses.newRule')}
      size="lg"
      footer={
        <>
          <SheetFooterButton variant="outline" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </SheetFooterButton>
          <SheetFooterButton type="submit" form="rule-form" loading={isSubmitting}>
            {isSubmitting ? t('common.saving') : t('common.save')}
          </SheetFooterButton>
        </>
      }
    >
      <form id="rule-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        {banner && <FormBanner variant="error">{banner}</FormBanner>}

        <Field label={t('bonuses.ruleName')} htmlFor="rule-name" error={errors.name?.message} required>
          <Input
            id="rule-name"
            placeholder={t('bonuses.ruleNamePlaceholder')}
            aria-invalid={Boolean(errors.name)}
            {...register('name')}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('bonuses.ruleType')} htmlFor="rule-type" error={errors.ruleType?.message} required>
            <Select id="rule-type" {...register('ruleType')}>
              <option value="bonus">{t('bonuses.bonus')}</option>
              <option value="penalty">{t('bonuses.penalty')}</option>
            </Select>
          </Field>
          <Field
            label={t('bonuses.calculationType')}
            htmlFor="rule-calc"
            error={errors.calculationType?.message}
            required
          >
            <Select id="rule-calc" {...register('calculationType')}>
              <option value="fixed">{t('bonuses.fixed')}</option>
              <option value="percentage">{t('bonuses.percentage')}</option>
              <option value="per_task">{t('bonuses.per_task')}</option>
              <option value="per_attendance">{t('bonuses.per_attendance')}</option>
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={calculationType === 'percentage' ? `${t('bonuses.amount')} (%)` : t('bonuses.amount')}
            htmlFor="rule-amount"
            error={errors.amount?.message}
            required
          >
            <Input
              id="rule-amount"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              aria-invalid={Boolean(errors.amount)}
              {...register('amount')}
            />
          </Field>
          <Field
            label={t('bonuses.scope')}
            htmlFor="rule-store"
            error={errors.storeId?.message}
            required={!isSuperAdmin}
          >
            <Select id="rule-store" aria-invalid={Boolean(errors.storeId)} {...register('storeId')}>
              {isSuperAdmin && <option value="">{t('bonuses.globalRule')}</option>}
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                  {store.isActive ? '' : ` (${t('common.inactive')})`}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {!selectedStore && (
          <p className="text-xs text-muted">{t('bonuses.globalRule')}</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('bonuses.metric')} htmlFor="rule-metric" error={errors.metric?.message}>
            <Select
              id="rule-metric"
              aria-invalid={Boolean(errors.metric)}
              {...register('metric')}
            >
              <option value="">{t('bonuses.noMetric')}</option>
              {METRIC_OPTIONS.map((metric) => (
                <option key={metric} value={metric}>
                  {formatRuleMetric(metric, t)}
                </option>
              ))}
              {rule?.metric && !METRIC_LABEL_KEYS[rule.metric] && (
                <option value={rule.metric}>{rule.metric}</option>
              )}
            </Select>
          </Field>
          <Field
            label={t('bonuses.threshold')}
            htmlFor="rule-threshold"
            error={errors.threshold?.message}
            hint={showThresholdHint ? t('bonuses.thresholdHint') : undefined}
          >
            <Input
              id="rule-threshold"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              aria-invalid={Boolean(errors.threshold)}
              {...register('threshold')}
            />
          </Field>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--primary)]"
            {...register('isActive')}
          />
          <span className="font-medium">{t('bonuses.isActive')}</span>
        </label>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Propose adjustment modal
// ---------------------------------------------------------------------------
function ProposeAdjustmentModal({
  stores,
  employeesByStore,
  rules,
  locale,
  onClose,
}: {
  stores: BonusStoreOption[];
  employeesByStore: Record<string, BonusEmployeeOption[]>;
  rules: BonusRuleItem[];
  locale: Locale;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();

  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [employeeId, setEmployeeId] = useState(employeesByStore[stores[0]?.id ?? '']?.[0]?.id ?? '');
  const [ruleId, setRuleId] = useState('');
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [baseAmount, setBaseAmount] = useState('');
  const [count, setCount] = useState('1');
  const [banner, setBanner] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const employees = employeesByStore[storeId] ?? [];
  const availableRules = useMemo(
    () =>
      rules.filter(
        (rule) => rule.isActive && (rule.storeId === null || rule.storeId === storeId),
      ),
    [rules, storeId],
  );
  const selectedRule = availableRules.find((rule) => rule.id === ruleId) ?? null;

  const previewAmount = useMemo(() => {
    if (!selectedRule) return null;
    return computeAdjustmentAmount({
      calculationType: selectedRule.calculationType,
      amount: selectedRule.amount,
      base: Number(baseAmount) || 0,
      count: Number(count) || 0,
    });
  }, [selectedRule, baseAmount, count]);

  const onStoreChange = (nextStoreId: string) => {
    setStoreId(nextStoreId);
    setRuleId('');
    const list = employeesByStore[nextStoreId] ?? [];
    setEmployeeId(list[0]?.id ?? '');
    setFieldErrors({});
  };

  const submit = () => {
    setBanner(null);
    setFieldErrors({});
    const parsed = adjustmentProposalSchema.safeParse({
      storeId,
      employeeId,
      ruleId: ruleId || null,
      reason,
      amount: ruleId ? undefined : amount === '' ? undefined : Number(amount),
      baseAmount:
        selectedRule?.calculationType === 'percentage' ? Number(baseAmount || 0) : 0,
      count:
        selectedRule &&
        (selectedRule.calculationType === 'per_task' ||
          selectedRule.calculationType === 'per_attendance')
          ? Number(count || 0)
          : 1,
    });
    if (!parsed.success) {
      const flat = zodIssuesToFieldErrors(parsed.error);
      const mapped: Record<string, string> = {};
      for (const [key, messages] of Object.entries(flat)) {
        if (messages[0]) mapped[key] = messages[0];
      }
      setFieldErrors(mapped);
      setBanner(t('errors.invalidInput'));
      return;
    }
    startTransition(async () => {
      const result = await proposeAdjustmentAction(parsed.data);
      if (!result.ok) {
        if (result.fieldErrors) {
          const mapped: Record<string, string> = {};
          for (const [key, messages] of Object.entries(result.fieldErrors)) {
            if (messages[0]) mapped[key] = messages[0];
          }
          setFieldErrors(mapped);
        }
        setBanner(resolveActionError(t, result));
        return;
      }
      toast.push(t('bonuses.recordCreated'), 'success');
      router.refresh();
      onClose();
    });
  };

  const noEmployees = employees.length === 0;

  return (
    <Modal
      open
      onClose={() => {
        if (!pending) onClose();
      }}
      title={t('bonuses.newRecord')}
      description={t('bonuses.proposedNote')}
      size="lg"
      footer={
        <>
          <SheetFooterButton variant="outline" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </SheetFooterButton>
          <SheetFooterButton onClick={submit} loading={pending} disabled={pending || noEmployees}>
            {pending ? t('common.submitting') : t('common.submit')}
          </SheetFooterButton>
        </>
      }
    >
      <div className="space-y-4">
        {banner && <FormBanner variant="error">{banner}</FormBanner>}
        <FormBanner variant="info">{t('bonuses.disclaimer')}</FormBanner>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.store')} htmlFor="adj-store" error={fieldErrors.storeId} required>
            <Select
              id="adj-store"
              value={storeId}
              onChange={(event) => onStoreChange(event.target.value)}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.storeId)}
            >
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('bonuses.employee')}
            htmlFor="adj-employee"
            error={fieldErrors.employeeId}
            hint={noEmployees ? t('bonuses.noEmployees') : undefined}
            required
          >
            <Select
              id="adj-employee"
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
              disabled={pending || noEmployees}
              aria-invalid={Boolean(fieldErrors.employeeId)}
            >
              {noEmployees && <option value="">{t('bonuses.noEmployees')}</option>}
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.fullName}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label={t('bonuses.rule')}
          htmlFor="adj-rule"
          error={fieldErrors.ruleId}
          hint={selectedRule ? t('bonuses.autoAmount') : undefined}
        >
          <Select
            id="adj-rule"
            value={ruleId}
            onChange={(event) => setRuleId(event.target.value)}
            disabled={pending}
            aria-invalid={Boolean(fieldErrors.ruleId)}
          >
            <option value="">{t('bonuses.noRule')}</option>
            {availableRules.map((rule) => (
              <option key={rule.id} value={rule.id}>
                {rule.name} · {t(`bonuses.${rule.ruleType}`)} ·{' '}
                {formatRuleAmount(rule, locale)}
              </option>
            ))}
          </Select>
        </Field>

        {selectedRule ? (
          <div className="space-y-4 rounded-xl border border-border bg-surface-2 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={selectedRule.ruleType === 'bonus' ? 'success' : 'danger'}>
                {t(`bonuses.${selectedRule.ruleType}`)}
              </Badge>
              <Badge tone="neutral">{t(`bonuses.${selectedRule.calculationType}`)}</Badge>
              <span className="text-xs text-muted">
                {formatRuleAmount(selectedRule, locale)}
              </span>
            </div>

            {selectedRule.calculationType === 'percentage' && (
              <Field
                label={t('bonuses.baseAmount')}
                htmlFor="adj-base"
                hint={t('bonuses.baseAmountHint')}
                error={fieldErrors.baseAmount}
              >
                <Input
                  id="adj-base"
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={baseAmount}
                  onChange={(event) => setBaseAmount(event.target.value)}
                  disabled={pending}
                  aria-invalid={Boolean(fieldErrors.baseAmount)}
                />
              </Field>
            )}

            {(selectedRule.calculationType === 'per_task' ||
              selectedRule.calculationType === 'per_attendance') && (
              <Field
                label={t('bonuses.count')}
                htmlFor="adj-count"
                hint={t('bonuses.countHint')}
                error={fieldErrors.count}
              >
                <Input
                  id="adj-count"
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={count}
                  onChange={(event) => setCount(event.target.value)}
                  disabled={pending}
                  aria-invalid={Boolean(fieldErrors.count)}
                />
              </Field>
            )}

            {previewAmount !== null && (
              <p className="text-sm font-semibold text-primary">
                {t('bonuses.calculationPreview', {
                  amount: formatCurrency(previewAmount, locale),
                })}
              </p>
            )}
          </div>
        ) : (
          <Field
            label={t('bonuses.amount')}
            htmlFor="adj-amount"
            error={fieldErrors.amount}
            required
          >
            <Input
              id="adj-amount"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.amount)}
            />
          </Field>
        )}

        <Field label={t('bonuses.reason')} htmlFor="adj-reason" error={fieldErrors.reason} required>
          <Textarea
            id="adj-reason"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('bonuses.reasonPlaceholder')}
            disabled={pending}
            aria-invalid={Boolean(fieldErrors.reason)}
          />
        </Field>

        <p className="text-xs leading-relaxed text-muted">{t('bonuses.currencyNote')}</p>
      </div>
    </Modal>
  );
}
