import * as XLSX from 'xlsx';
import type { ParsedDraw } from './importer';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export type FileKind = 'csv' | 'xlsx' | 'pdf';

export function detectFileKind(file: File): FileKind | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) return 'csv';
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) return 'xlsx';
  if (name.endsWith('.pdf')) return 'pdf';
  return null;
}

export interface ExtractResult {
  rows: Record<string, unknown>[];
  warnings: string[];
}

export type ExtractProgress = (message: string) => void;

export async function extractRows(
  file: File,
  kind: FileKind,
  onProgress?: ExtractProgress,
): Promise<ExtractResult> {
  if (kind === 'csv') {
    onProgress?.('Reading CSV file…');
    return extractCsv(await file.text());
  }
  if (kind === 'xlsx') {
    onProgress?.('Reading Excel workbook…');
    return await extractXlsx(file);
  }
  return await extractPdf(file, onProgress);
}

function extractCsv(text: string): ExtractResult {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { rows: [], warnings: ['File is empty'] };

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = lines[0].split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ''));
  const rows: Record<string, unknown>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      row[h] = cells[idx] ?? '';
    });
    rows.push(row);
  }
  if (delimiter === ';') warnings.push('Semicolon delimiter detected.');
  return { rows, warnings };
}

async function extractXlsx(file: File): Promise<ExtractResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const rows: Record<string, unknown>[] = [];
  const warnings: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    if (json.length > 0) {
      warnings.push(`Sheet "${sheetName}": ${json.length} rows.`);
      rows.push(...json);
    }
  }
  if (rows.length === 0) warnings.push('No data rows found in workbook.');
  return { rows, warnings };
}

/**
 * Extract text from PDF reports using the worker bundled with this app.
 * Keeping the worker version matched to pdfjs-dist avoids the old CDN
 * version mismatch and removes an external network dependency.
 */
async function extractPdf(file: File, onProgress?: ExtractProgress): Promise<ExtractResult> {
  onProgress?.('Loading PDF reader…');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

  onProgress?.('Opening PDF…');
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const rows: Record<string, unknown>[] = [];
  const warnings: string[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    onProgress?.(`Reading PDF page ${p} of ${doc.numPages}…`);
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const lineMap = new Map<number, { x: number; str: string }[]>();
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const tr = item.transform as number[];
      const y = Math.round(tr[5]);
      const arr = lineMap.get(y) ?? [];
      arr.push({ x: tr[4], str: item.str });
      lineMap.set(y, arr);
    }
    const lines = [...lineMap.values()]
      .map((parts) => parts.sort((a, b) => a.x - b.x).map((s) => s.str).join(' ').trim())
      .filter(Boolean);

    for (const line of lines) {
      const m = line.match(/(\d{4,12})[^0-9]{0,40}((?:\d{1,2}[^\d]{1,4}){5,7}\d{1,2})/);
      if (m) {
        const balls = m[2].match(/\d{1,2}/g)?.map(Number).filter((n) => n >= 1 && n <= 49).slice(0, 6) ?? [];
        if (balls.length === 6) rows.push({ id: m[1], dr: balls.join(',') });
      }
    }
    page.cleanup();
  }

  if (rows.length === 0) {
    warnings.push('No draw-like rows (ID followed by 6 numbers) were found in the PDF. This may be a scanned/image-only PDF; use CSV or Excel if available.');
  }
  onProgress?.(`Finished reading ${doc.numPages} PDF page(s). Validating ${rows.length} extracted draw rows…`);
  await doc.destroy();
  return { rows, warnings };
}

export function feedRowToParsed(row: {
  id: string;
  dr?: string;
  numbers?: number[];
  timestamp?: string | null;
}): ParsedDraw | null {
  const balls = Array.isArray(row.numbers)
    ? row.numbers.map(Number).filter((n) => n >= 1 && n <= 49).slice(0, 6)
    : String(row.dr ?? '').split(',').map((s) => parseInt(s, 10)).filter((n) => n >= 1 && n <= 49).slice(0, 6);
  if (!/^\d{4,12}$/.test(String(row.id)) || balls.length !== 6) return null;
  const t = { red: 0, green: 0, blue: 0 };
  for (const n of balls) {
    if (n === 49) continue;
    if (n % 3 === 1) t.red += 1;
    else if (n % 3 === 2) t.blue += 1;
    else t.green += 1;
  }
  const max = Math.max(t.red, t.green, t.blue);
  const winners = [
    t.red === max && t.red > 0 ? 'red' : null,
    t.green === max && t.green > 0 ? 'green' : null,
    t.blue === max && t.blue > 0 ? 'blue' : null,
  ].filter(Boolean);
  return {
    draw_id: String(row.id),
    draw_time: row.timestamp ? new Date(row.timestamp).toISOString() : null,
    balls,
    red_count: t.red,
    green_count: t.green,
    blue_count: t.blue,
    total: balls.reduce((a, b) => a + b, 0),
    win_colour: winners.length === 1 ? (winners[0] as 'red' | 'green' | 'blue') : 'draw',
  };
}
