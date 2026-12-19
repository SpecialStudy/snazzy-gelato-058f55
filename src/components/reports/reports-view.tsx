'use client';

import { useState } from 'react';
import {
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
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void download('xlsx')}
              loading={downloading === 'xlsx'}
              disabled={exportingDisabled}
            >
              {downloading !== 'xlsx' && <FileSpreadsheet className="size-4 text-success" aria-hidden />}
              {downloading === 'xlsx' ? t('reports.generating') : t('reports.exportExcel')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void download('pdf')}
              loading={downloading === 'pdf'}
              disabled={exportingDisabled}
            >
              {downloading !== 'pdf' && <FileText className="size-4 text-danger" aria-hidden />}
              {downloading === 'pdf' ? t('reports.generating') : t('reports.exportPdf')}
            </Button>
          </>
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
                className="min-w-52 flex-1 sm:max-w-xs"
              >
                <Select id="report-type" name="type" defaultValue={type} className="h-9">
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
                  className="h-9 w-auto"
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
                  className="h-9 w-auto"
                />
              </div>

              {stores.length > 0 && (
                <Field label={t('reports.storeFilter')} htmlFor="report-store">
                  <Select
                    id="report-store"
                    name="store"
                    defaultValue={storeId ?? ''}
                    className="h-9 w-auto min-w-44"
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

              <Button type="submit" size="sm" variant="secondary" className="h-9">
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
            <div className="overflow-x-auto">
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
