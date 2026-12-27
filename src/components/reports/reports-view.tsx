'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  Filter,
  TriangleAlert,
} from 'lucide-react';
import type { TranslationKey } from '@/i18n';
import { useI18n } from '@/components/i18n-provider';
import { Badge } from '@/components/ui/badge';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
} from '@/components/ui/primitives';
import type { ReportType } from '@/lib/validation';

const TYPE_OPTIONS: Array<{ value: ReportType; key: TranslationKey }> = [
  { value: 'employee_performance', key: 'reports.employeePerformance' },
  { value: 'task_completion', key: 'reports.taskCompletion' },
  { value: 'attendance', key: 'reports.attendance' },
  { value: 'store_performance', key: 'reports.storePerformance' },
  { value: 'bonus_penalty', key: 'reports.bonusPenalty' },
];

export interface ReportStoreOption {
  id: string;
  name: string;
}

export function ReportsView({
  type,
  from,
  to,
  storeId,
  stores,
  title,
  columns,
  rows,
  totalRecords,
  summary,
}: {
  type: ReportType;
  from: string;
  to: string;
  storeId: string | null;
  stores: ReportStoreOption[];
  title: string;
  columns: string[];
  rows: string[][];
  totalRecords: number;
  summary: Array<{ metric: string; value: string }>;
}) {
  const { t } = useI18n();
  const [downloading, setDownloading] = useState<'xlsx' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = async (format: 'xlsx' | 'pdf') => {
    if (downloading) return;
    setDownloading(format);
    setError(null);
    try {
      const params = new URLSearchParams({ type, format, from, to });
      if (storeId) params.set('storeId', storeId);
      const response = await fetch(`/api/reports?${params.toString()}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `androdex-${type}-${from}_${to}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError(t('reports.exportFailed'));
    } finally {
      setDownloading(null);
    }
  };

  const exportingDisabled = downloading !== null || totalRecords === 0;

  return (
    <div>
      <PageHeader
        title={t('reports.title')}
        description={t('reports.subtitle')}
        actions={
          <ExportMenu
            loading={downloading !== null}
            disabled={exportingDisabled}
            onExport={(format) => void download(format)}
          />
        }
      />

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
        >
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          {error}
        </div>
      )}

      <Card className="mb-5">
        <CardContent>
          <form method="get" action="/reports" className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field
                label={t('reports.type')}
                htmlFor="report-type"
                className="min-w-0 flex-1 basis-full sm:basis-auto sm:max-w-xs"
              >
                <Select id="report-type" name="type" defaultValue={type} className="h-11">
                  {TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {t(option.key)}
                    </option>
                  ))}
                </Select>
              </Field>

              <div>
                <label
                  htmlFor="report-from"
                  className="mb-1 block text-[11px] font-semibold text-muted uppercase"
                >
                  {t('reports.fromDate')}
                </label>
                <Input
                  id="report-from"
                  name="from"
                  type="date"
                  defaultValue={from}
                  className="h-11 w-auto"
                />
              </div>
              <div>
                <label
                  htmlFor="report-to"
                  className="mb-1 block text-[11px] font-semibold text-muted uppercase"
                >
                  {t('reports.toDate')}
                </label>
                <Input
                  id="report-to"
                  name="to"
                  type="date"
                  defaultValue={to}
                  className="h-11 w-auto"
                />
              </div>

              {stores.length > 0 && (
                <Field
                  label={t('reports.storeFilter')}
                  htmlFor="report-store"
                  className="min-w-0 w-full sm:w-auto"
                >
                  <Select
                    id="report-store"
                    name="store"
                    defaultValue={storeId ?? ''}
                    className="h-11 w-full min-w-0 sm:w-auto sm:min-w-44"
                  >
                    <option value="">{t('reports.allStores')}</option>
                    {stores.map((store) => (
                      <option key={store.id} value={store.id}>
                        {store.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}

              <Button type="submit" size="sm" variant="secondary">
                <Filter className="size-3.5" aria-hidden />
                {t('reports.apply')}
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted">{t('reports.exportHint')}</p>
          </form>
        </CardContent>
      </Card>

      {summary.length > 0 && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {summary.map((item) => (
            <div
              key={item.metric}
              className="rounded-2xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)]"
            >
              <p className="text-xs font-medium text-muted">{item.metric}</p>
              <p className="mt-1.5 text-xl font-semibold tracking-tight tabular-nums">
                {item.value}
              </p>
            </div>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <FileBarChart className="size-4 text-primary" aria-hidden />
              <span className="truncate">{title}</span>
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted">{t('reports.previewHint')}</p>
          </div>
          <Badge tone="primary">{t('reports.rowCount', { count: totalRecords })}</Badge>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          {rows.length === 0 ? (
            <div className="p-5 sm:p-6">
              <EmptyState
                icon={<FileBarChart className="size-5" aria-hidden />}
                title={t('reports.noData')}
                description={t('reports.exportHint')}
                className="border-0 bg-transparent py-8"
              />
            </div>
          ) : (
            <>
              {/* Mobile: stacked column/value rows (no horizontal table scroll) */}
              <ul className="divide-y divide-border md:hidden">
                {rows.map((row, rowIndex) => (
                  <li key={rowIndex} className="space-y-2 p-4">
                    {columns.map((column, columnIndex) => (
                      <div
                        key={column}
                        className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-3 text-xs leading-relaxed"
                      >
                        <span className="font-medium break-words text-muted">{column}</span>
                        <span className="break-words whitespace-pre-wrap">
                          {row[columnIndex] ?? ''}
                        </span>
                      </div>
                    ))}
                  </li>
                ))}
              </ul>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-y border-border bg-surface-2 text-left text-xs text-muted">
                      {columns.map((column) => (
                        <th key={column} className="px-4 py-3 font-medium whitespace-nowrap">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, rowIndex) => (
                      <tr
                        key={rowIndex}
                        className="border-b border-border/60 align-top last:border-0"
                      >
                        {columns.map((column, columnIndex) => (
                          <td
                            key={column}
                            className="max-w-72 px-4 py-2.5 text-xs leading-relaxed break-words whitespace-pre-wrap"
                          >
                            {row[columnIndex] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted">
        <Download className="size-3.5" aria-hidden />
        {t('reports.pdfNote')}
      </p>
    </div>
  );
}

/**
 * Single primary export action whose format choices (Excel / PDF) live in a
 * contextual menu, so the report header does not offer two competing buttons.
 */
function ExportMenu({
  loading,
  disabled,
  onExport,
}: {
  loading: boolean;
  disabled: boolean;
  onExport: (format: 'xlsx' | 'pdf') => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const choose = (format: 'xlsx' | 'pdf') => {
    setOpen(false);
    if (loading || disabled) return;
    onExport(format);
  };

  return (
    <div className="relative" ref={ref}>
      <Button
        type="button"
        size="sm"
        onClick={() => setOpen((value) => !value)}
        loading={loading}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {!loading && <Download className="size-4" aria-hidden />}
        {loading ? t('reports.generating') : t('common.export')}
        {!loading && <ChevronDown className="size-4" aria-hidden />}
      </Button>

      {open && !disabled && (
        <div
          role="menu"
          className="animate-in-up absolute top-full right-0 z-30 mt-2 w-56 rounded-[20px] border border-border bg-surface p-1.5 shadow-[0_24px_48px_-20px_rgb(var(--shadow-color)/0.45)]"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => choose('xlsx')}
            className="flex min-h-11 w-full items-center gap-2 rounded-[14px] px-3 text-left text-sm font-medium transition-colors hover:bg-surface-3"
          >
            <FileSpreadsheet className="size-4 shrink-0 text-success" aria-hidden />
            {t('reports.exportExcel')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => choose('pdf')}
            className="flex min-h-11 w-full items-center gap-2 rounded-[14px] px-3 text-left text-sm font-medium transition-colors hover:bg-surface-3"
          >
            <FileText className="size-4 shrink-0 text-danger" aria-hidden />
            {t('reports.exportPdf')}
          </button>
        </div>
      )}
    </div>
  );
}
