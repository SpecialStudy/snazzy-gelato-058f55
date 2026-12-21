import 'server-only';

import fs from 'node:fs';
import path from 'node:path';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ReportModel } from '@/lib/reports';
import { buildXlsxBytes } from '@/lib/report-xlsx';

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

/** Remove control characters that PDF fonts cannot render; keep Unicode letters. */
function safePdfText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Excel (.xlsx)
// ---------------------------------------------------------------------------
export async function buildXlsxReport(report: ReportModel): Promise<Buffer> {
  const bytes = await buildXlsxBytes(report);
  return Buffer.from(bytes);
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
