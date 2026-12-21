// Minimal, dependency-light OOXML (.xlsx) writer built on JSZip.
//
// ExcelJS 4.x pulled a vulnerable dependency tree (archiver/glob/fstream/
// unzipper/uuid). This writer produces a valid single-sheet workbook with
// inline strings, basic styles, merged title rows, column widths, frozen
// header and auto-filter using only JSZip (clean tree).

import JSZip from 'jszip';
import type { ReportModel } from '@/lib/reports';

const XML_ESCAPE_RE = /[<>&"']/g;
const XML_ESCAPE_MAP: Record<string, string> = {
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
  '"': '&quot;',
  "'": '&apos;',
};
const INVALID_XML_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

function xmlText(value: unknown): string {
  return String(value ?? '')
    .replace(INVALID_XML_CHARS_RE, ' ')
    .replace(XML_ESCAPE_RE, (ch) => XML_ESCAPE_MAP[ch] ?? ch);
}

export function columnName(index: number): string {
  // 1-based column index -> A, B, ..., Z, AA, AB, ...
  let n = index;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name || 'A';
}

export function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return (cleaned || 'Report').slice(0, 31);
}

function cell(ref: string, value: unknown, style?: number): string {
  const s = style ? ` s="${style}"` : '';
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
}

function row(rowNumber: number, cells: string[], height?: number): string {
  const attrs = height ? ` ht="${height}" customHeight="1"` : '';
  return `<row r="${rowNumber}"${attrs}>${cells.join('')}</row>`;
}

const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="4">' +
  '<font><sz val="10"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="16"/><color rgb="FF111827"/><name val="Calibri"/></font>' +
  '<font><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
  '</fonts>' +
  '<fills count="4">' +
  '<fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/><bgColor indexed="64"/></patternFill></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/><bgColor indexed="64"/></patternFill></fill>' +
  '</fills>' +
  '<borders count="2">' +
  '<border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left/><right/><top/><bottom style="thin"><color rgb="FF1D4ED8"/></bottom><diagonal/></border>' +
  '</borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="7">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

/**
 * Build a valid single-sheet XLSX workbook for a report. Pure and testable:
 * returns the raw zip bytes.
 */
export async function buildXlsxBytes(report: ReportModel): Promise<Uint8Array> {
  const sheetName = sanitizeSheetName(report.title);
  const colCount = Math.max(1, report.columns.length);
  const lastCol = columnName(colCount);
  const rowsXml: string[] = [];
  const merges: string[] = [];

  // Row 1: merged title.
  rowsXml.push(row(1, [cell('A1', report.title, 1)], 24));
  merges.push(`A1:${lastCol}1`);

  // Row 2: merged subtitle.
  rowsXml.push(row(2, [cell('A2', report.subtitle, 2)]));
  merges.push(`A2:${lastCol}2`);

  let cursor = 4;
  if (report.summary.length > 0) {
    rowsXml.push(row(cursor, [cell(`A${cursor}`, report.summaryTitle, 3)]));
    cursor += 1;
    rowsXml.push(
      row(cursor, [
        cell(`A${cursor}`, report.summaryHeaders.metric, 3),
        cell(`B${cursor}`, report.summaryHeaders.value, 3),
      ]),
    );
    cursor += 1;
    for (const item of report.summary) {
      rowsXml.push(
        row(cursor, [cell(`A${cursor}`, item.metric, 5), cell(`B${cursor}`, item.value, 5)]),
      );
      cursor += 1;
    }
    cursor += 1;
  }

  const headerRowNumber = cursor;
  rowsXml.push(
    row(
      headerRowNumber,
      report.columns.map((column, index) => cell(`${columnName(index + 1)}${headerRowNumber}`, column, 4)),
      22,
    ),
  );
  cursor += 1;

  report.rows.forEach((values, rowIndex) => {
    const r = cursor + rowIndex;
    const cells: string[] = [];
    for (let c = 0; c < colCount; c += 1) {
      cells.push(cell(`${columnName(c + 1)}${r}`, values[c] ?? '', 5));
    }
    rowsXml.push(row(r, cells));
  });
  cursor += report.rows.length;

  if (report.rows.length === 0) {
    rowsXml.push(row(cursor, [cell(`A${cursor}`, report.emptyText, 6)]));
    merges.push(`A${cursor}:${lastCol}${cursor}`);
    cursor += 1;
  }
  const finalRow = Math.max(1, cursor - 1);

  // Column widths from content length (bounded for readability).
  const colsXml: string[] = [];
  for (let c = 0; c < colCount; c += 1) {
    let maxLen = String(report.columns[c] ?? '').length;
    for (const dataRow of report.rows.slice(0, 200)) {
      maxLen = Math.max(maxLen, String(dataRow[c] ?? '').length);
    }
    const width = Math.min(48, Math.max(12, maxLen + 2));
    const idx = c + 1;
    colsXml.push(`<col min="${idx}" max="${idx}" width="${width}" customWidth="1"/>`);
  }

  const worksheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<dimension ref="A1:${lastCol}${finalRow}"/>` +
    '<sheetViews><sheetView workbookViewId="0">' +
    `<pane ySplit="${headerRowNumber}" topLeftCell="A${headerRowNumber + 1}" activePane="bottomLeft" state="frozen"/>` +
    '</sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    `<cols>${colsXml.join('')}</cols>` +
    `<sheetData>${rowsXml.join('')}</sheetData>` +
    `<autoFilter ref="A${headerRowNumber}:${lastCol}${headerRowNumber}"/>` +
    `<mergeCells count="${merges.length}">${merges
      .map((ref) => `<mergeCell ref="${ref}"/>`)
      .join('')}</mergeCells>` +
    '</worksheet>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${xmlText(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
    '</workbook>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', rootRelsXml);
  zip.folder('xl')?.file('workbook.xml', workbookXml);
  zip.folder('xl')?.folder('_rels')?.file('workbook.xml.rels', workbookRelsXml);
  zip.folder('xl')?.file('styles.xml', STYLES_XML);
  zip.folder('xl')?.folder('worksheets')?.file('sheet1.xml', worksheetXml);

  const out = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return out;
}
