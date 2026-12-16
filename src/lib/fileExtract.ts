import * as XLSX from 'xlsx';
import type { ParsedDraw } from './importer';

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

export async function extractRows(file: File, kind: FileKind): Promise<ExtractResult> {
  if (kind === 'csv') return extractCsv(await file.text());
  if (kind === 'xlsx') return await extractXlsx(file);
  return await extractPdf(file);
}

// Quote-aware CSV line parser (handles "4,11,22,31,40,48" inside a single cell)
function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function extractCsv(text: string): ExtractResult {
  const warnings: string[] = [];
  // Strip UTF-8 BOM if present (common in Excel/Windows CSV exports)
  const cleanText = text.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { rows: [], warnings: ['File is empty'] };

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.replace(/^\uFEFF/, '').trim());
  const rows: Record<string, unknown>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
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

function findSixBalls(text: string): number[] | null {
  const cleaned = text
    .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ');

  const seqMatch = cleaned.match(
    /(?:^|[^\d])([1-9]|[1-4]\d)(?:\s*[-,|/\s]\s*([1-9]|[1-4]\d)){5}(?=$|[^\d])/
  );
  if (seqMatch) {
    const nums = seqMatch[0]
      .match(/\d{1,2}/g)
      ?.map(Number)
      .filter((n) => n >= 1 && n <= 49);
    if (nums && nums.length === 6 && new Set(nums).size === 6) {
      return nums;
    }
  }
  return null;
}

async function extractPdf(file: File): Promise<ExtractResult> {
  const pdfjs = await import('pdfjs-dist');
  const ver = (pdfjs as { version?: string }).version || '4.10.38';
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${ver}/build/pdf.worker.min.mjs`;

  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const rows: Record<string, unknown>[] = [];
  const warnings: string[] = [];
  const sampleLines: string[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const lineMap = new Map<number, { x: number; str: string }[]>();

    for (const item of content.items) {
      if (!('str' in item) || !('transform' in item) || !item.str.trim()) continue;
      const tr = item.transform as number[];
      const y = Math.round(tr[5] / 3) * 3;
      const arr = lineMap.get(y) ?? [];
      arr.push({ x: tr[4], str: item.str });
      lineMap.set(y, arr);
    }

    const lines = [...lineMap.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, parts]) => parts.sort((a, b) => a.x - b.x).map((s) => s.str).join(' ').trim())
      .filter(Boolean);

    if (sampleLines.length < 3) sampleLines.push(...lines.slice(0, 3 - sampleLines.length));

    let pendingId: string | null = null;
    for (const line of lines) {
      const idMatch = line.match(/\b(\d{5,12})\b/) || line.match(/\b(\d{4})\b/);
      const id = idMatch ? idMatch[1] : null;
      const afterId = id && idMatch ? line.slice((idMatch.index ?? 0) + id.length) : line;
      const balls = findSixBalls(afterId);

      if (id && balls) {
        rows.push({ id, dr: balls.join(',') });
        pendingId = null;
      } else if (id && !balls) {
        pendingId = id;
      } else if (!id && pendingId) {
        const nextBalls = findSixBalls(line);
        if (nextBalls) {
          rows.push({ id: pendingId, dr: nextBalls.join(',') });
          pendingId = null;
        }
      }
    }
  }

  if (rows.length === 0) {
    warnings.push(
      sampleLines.length === 0
        ? 'No readable text found in PDF (if it is a scanned screenshot/image PDF, export as CSV or text-based PDF instead).'
        : `No draw rows matched. Sample text read from PDF: "${sampleLines.join(' | ')}"`
    );
  }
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
    : String(row.dr ?? '')
        .split(',')
        .map((s) => parseInt(s, 10))
        .filter((n) => n >= 1 && n <= 49)
        .slice(0, 6);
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
