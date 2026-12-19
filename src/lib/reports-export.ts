import 'server-only';

import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ReportModel } from '@/lib/reports';

// ---------------------------------------------------------------------------
// Fonts for PDF export (DejaVu Sans covers Latin, Cyrillic and Uzbek glyphs)
// ---------------------------------------------------------------------------
const FONT_DIR = path.join(process.cwd(), 'src', 'assets', 'fonts');
let fontCache: { regular: string; bold: string } | null = null;

function loadFonts(): { regular: string; bold: string } {
  if (fontCache) return fontCache;
  const regular = fs.readFileSync(path.join(FONT_DIR, 'DejaVuSans.ttf')).toString('base64');
  const bold = fs.readFileSync(path.join(FONT_DIR, 'DejaVuSans-Bold.ttf')).toString('base64');
  fontCache = { regular, bold };
  return fontCache;
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return (cleaned || 'Report').slice(0, 31);
}

/** Remove control characters that PDF fonts cannot render; keep Unicode letters. */
function safePdfText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Excel (.xlsx)
// ---------------------------------------------------------------------------
export async function buildXlsxReport(report: ReportModel): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AndroDex';
  workbook.created = new Date(report.generatedAt);

  const sheet = workbook.addWorksheet(sanitizeSheetName(report.title));
  const colCount = Math.max(1, report.columns.length);
  const lastCol = sheet.getColumn(colCount).letter ?? 'A';
  const lastRow = (rowNumber: number) => `${lastCol}${rowNumber}`;

  // Title block
  sheet.mergeCells(`A1:${lastRow(1)}`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = safePdfText(report.title);
  titleCell.font = { bold: true, size: 16, color: { argb: 'FF111827' } };
  titleCell.alignment = { vertical: 'middle' };
  sheet.getRow(1).height = 24;

  sheet.mergeCells(`A2:${lastRow(2)}`);
  const subtitleCell = sheet.getCell('A2');
  subtitleCell.value = report.subtitle;
  subtitleCell.font = { size: 10, color: { argb: 'FF6B7280' } };
  subtitleCell.alignment = { wrapText: true, vertical: 'top' };

  let cursor = 4;
  if (report.summary.length > 0) {
    sheet.getCell(cursor, 1).value = report.summaryTitle;
    sheet.getCell(cursor, 1).font = { bold: true, size: 11 };
    cursor += 1;
    const summaryHeadMetric = sheet.getCell(cursor, 1);
    const summaryHeadValue = sheet.getCell(cursor, 2);
    summaryHeadMetric.value = report.summaryHeaders.metric;
    summaryHeadValue.value = report.summaryHeaders.value;
    for (const cell of [summaryHeadMetric, summaryHeadValue]) {
      cell.font = { bold: true, size: 10, color: { argb: 'FF374151' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
    }
    cursor += 1;
    for (const item of report.summary) {
      sheet.getCell(cursor, 1).value = item.metric;
      sheet.getCell(cursor, 2).value = item.value;
      cursor += 1;
    }
    cursor += 1;
  }

  const headerRowNumber = cursor;
  const headerRow = sheet.getRow(headerRowNumber);
  report.columns.forEach((column, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = column;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF1D4ED8' } } };
  });
  headerRow.height = 22;
  cursor += 1;

  for (let r = 0; r < report.rows.length; r += 1) {
    const row = sheet.getRow(cursor + r);
    const values = report.rows[r] ?? [];
    for (let c = 0; c < colCount; c += 1) {
      const cell = row.getCell(c + 1);
      cell.value = values[c] ?? '';
      cell.alignment = { vertical: 'top', wrapText: true };
      cell.font = { size: 10 };
      if (r % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9FAFB' } };
      }
    }
  }
  cursor += report.rows.length;

  if (report.rows.length === 0) {
    sheet.mergeCells(cursor, 1, cursor, colCount);
    const emptyCell = sheet.getCell(cursor, 1);
    emptyCell.value = report.emptyText;
    emptyCell.font = { italic: true, color: { argb: 'FF6B7280' } };
    cursor += 1;
  }

  // Column widths derived from content length (bounded for readability).
  for (let c = 0; c < colCount; c += 1) {
    let maxLen = String(report.columns[c] ?? '').length;
    for (const row of report.rows.slice(0, 200)) {
      maxLen = Math.max(maxLen, String(row[c] ?? '').length);
    }
    sheet.getColumn(c + 1).width = Math.min(48, Math.max(12, maxLen + 2));
  }

  sheet.views = [{ state: 'frozen', ySplit: headerRowNumber }];
  sheet.autoFilter = {
    from: { row: headerRowNumber, column: 1 },
    to: { row: headerRowNumber, column: colCount },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
export function buildPdfReport(report: ReportModel): Buffer {
  const fonts = loadFonts();
  const landscape = report.columns.length > 5;
  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 28;

  doc.addFileToVFS('DejaVuSans.ttf', fonts.regular);
  doc.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
  doc.addFileToVFS('DejaVuSans-Bold.ttf', fonts.bold);
  doc.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');

  // Title
  doc.setFont('DejaVuSans', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(17, 24, 39);
  const titleLines = doc.splitTextToSize(
    safePdfText(report.title),
    pageWidth - margin * 2,
  ) as string[];
  doc.text(titleLines, margin, margin + 12);

  let y = margin + 12 + titleLines.length * 18;
  doc.setFont('DejaVuSans', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(107, 114, 128);
  const subtitleLines = doc.splitTextToSize(
    safePdfText(report.subtitle),
    pageWidth - margin * 2,
  ) as string[];
  doc.text(subtitleLines, margin, y);
  y += subtitleLines.length * 12 + 8;

  // Summary
  if (report.summary.length > 0) {
    doc.setFont('DejaVuSans', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(31, 41, 55);
    doc.text(safePdfText(report.summaryTitle), margin, y);
    y += 14;
    doc.setFont('DejaVuSans', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(55, 65, 81);
    const summaryText = report.summary
      .map((item) => `${safePdfText(item.metric)}: ${safePdfText(item.value)}`)
      .join('   ·   ');
    const summaryLines = doc.splitTextToSize(summaryText, pageWidth - margin * 2) as string[];
    doc.text(summaryLines, margin, y);
    y += summaryLines.length * 12 + 10;
  }

  if (report.rows.length === 0) {
    doc.setFont('DejaVuSans', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(107, 114, 128);
    doc.text(safePdfText(report.emptyText), margin, y + 4);
  } else {
    const fontSize =
      report.columns.length > 9 ? 6.4 : report.columns.length > 7 ? 7 : 7.6;

    autoTable(doc, {
      head: [report.columns.map(safePdfText)],
      body: report.rows.map((row) => row.map((cell) => safePdfText(String(cell ?? '')))),
      startY: y,
      theme: 'striped',
      margin: { top: margin + 8, right: margin, bottom: margin + 16, left: margin },
      styles: {
        font: 'DejaVuSans',
        fontSize,
        cellPadding: 3.2,
        overflow: 'linebreak',
        valign: 'top',
        textColor: [31, 41, 55],
        lineColor: [229, 231, 235],
        lineWidth: 0.4,
      },
      headStyles: {
        font: 'DejaVuSans',
        fontStyle: 'bold',
        fillColor: [37, 99, 235],
        textColor: [255, 255, 255],
        lineColor: [37, 99, 235],
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      showHead: 'everyPage',
    });
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  doc.setFont('DejaVuSans', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(107, 114, 128);
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.text(`AndroDex · ${safePdfText(report.title)}`, margin, pageHeight - 16);
    doc.text(`${page} / ${pages}`, pageWidth - margin, pageHeight - 16, { align: 'right' });
  }

  const output = doc.output('arraybuffer') as ArrayBuffer;
  return Buffer.from(output);
}
