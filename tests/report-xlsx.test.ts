import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildXlsxBytes, columnName, sanitizeSheetName } from '@/lib/report-xlsx';
import type { ReportModel } from '@/lib/reports';

function report(overrides: Partial<ReportModel> = {}): ReportModel {
  return {
    type: 'task_completion',
    title: 'Task <completion> & "review"',
    subtitle: 'Store A · 2026-01-01 .. 2026-01-31',
    columns: ['Task', 'Employee', 'Status'],
    rows: [
      ['Open the store', 'Ali & Vali', 'approved'],
      ['Inventory', 'Zarina', 'pending'],
    ],
    totalRecords: 2,
    summaryTitle: 'Summary',
    summaryHeaders: { metric: 'Metric', value: 'Value' },
    summary: [{ metric: 'Total', value: '2' }],
    emptyText: 'No records',
    generatedAt: '2026-02-01T00:00:00.000Z',
    range: { from: '2026-01-01', to: '2026-01-31', storeId: null, storeName: null },
    ...overrides,
  };
}

describe('XLSX writer (JSZip, no ExcelJS)', () => {
  it('maps 1-based indexes to spreadsheet column names', () => {
    expect(columnName(1)).toBe('A');
    expect(columnName(26)).toBe('Z');
    expect(columnName(27)).toBe('AA');
    expect(columnName(52)).toBe('AZ');
    expect(columnName(53)).toBe('BA');
    expect(columnName(0)).toBe('A');
  });

  it('sanitizes forbidden sheet-name characters and length', () => {
    expect(sanitizeSheetName('Store [A]: report?')).toBe('Store A report');
    expect(sanitizeSheetName('x'.repeat(50))).toHaveLength(31);
    expect(sanitizeSheetName('')).toBe('Report');
  });

  it('produces a valid ZIP/OOXML package with the expected parts', async () => {
    const bytes = await buildXlsxBytes(report());
    expect(bytes.byteLength).toBeGreaterThan(500);
    // Local file header signature for a zip archive.
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/workbook.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/worksheets/sheet1.xml',
      ]),
    );

    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet).toContain('Task &lt;completion&gt; &amp; &quot;review&quot;');
    expect(sheet).toContain('Ali &amp; Vali');
    expect(sheet).toContain('Open the store');
    expect(sheet).toContain('<mergeCell ref="A1:C1"/>');
    expect(sheet).toContain('state="frozen"');

    const workbook = await zip.file('xl/workbook.xml')!.async('string');
    expect(workbook).toContain('Task &lt;completion&gt; &amp; &quot;review&quot;');

    const contentTypes = await zip.file('[Content_Types].xml')!.async('string');
    expect(contentTypes).toContain('spreadsheetml.sheet.main+xml');
    expect(contentTypes).toContain('spreadsheetml.worksheet+xml');
  });

  it('writes an empty-state row when there is no data', async () => {
    const bytes = await buildXlsxBytes(report({ rows: [], totalRecords: 0 }));
    const zip = await JSZip.loadAsync(bytes);
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet).toContain('No records');
  });
});
