import { normalizeAndValidateDraw, type DrawRecord } from './bet9jaDomain';

const DB_NAME = 'bet9ja_49ja_quant_db';
const STORE_NAME = 'draws_backup';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'drawId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDrawsToIndexedDb(draws: DrawRecord[]): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const d of draws) {
      store.put(d);
    }
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } catch {
    // Ignore IndexedDB quota errors in private browsing
  }
}

export async function loadDrawsFromIndexedDb(): Promise<DrawRecord[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    const rows = await new Promise<DrawRecord[]>((res, rej) => {
      req.onsuccess = () => res((req.result as DrawRecord[]) || []);
      req.onerror = () => rej(req.error);
    });
    return rows.sort((a, b) => Number(b.drawId) - Number(a.drawId));
  } catch {
    return [];
  }
}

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

export function parseCsvDraws(text: string): { valid: DrawRecord[]; invalidRows: number } {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { valid: [], invalidRows: 0 };

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.replace(/^\uFEFF/, '').toLowerCase().trim());

  const idKeys = ['draw_id', 'draw id', 'id', 'period', 'period_id', 'draw'];
  const ballKeys = ['balls', 'dr', 'numbers', 'results', 'drawn'];
  const timeKeys = ['draw_time', 'timestamp', 'date', 'time'];
  const multiBallSets = [
    ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'],
    ['ball1', 'ball2', 'ball3', 'ball4', 'ball5', 'ball6'],
    ['ball_1', 'ball_2', 'ball_3', 'ball_4', 'ball_5', 'ball_6'],
  ];

  const valid: DrawRecord[] = [];
  let invalidRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
    const map: Record<string, string> = {};
    headers.forEach((h, idx) => {
      map[h] = cells[idx] ?? '';
    });

    const idVal = idKeys.map((k) => map[k]).find((v) => v);
    let balls: number[] = [];

    const singleBallCol = ballKeys.map((k) => map[k]).find((v) => v);
    if (singleBallCol) {
      balls = singleBallCol.split(/[,\s;|\-]+/).map((x) => parseInt(x.trim(), 10)).filter(Number.isFinite);
    } else {
      for (const set of multiBallSets) {
        if (set.every((k) => map[k] !== undefined && map[k] !== '')) {
          balls = set.map((k) => parseInt(map[k], 10)).filter(Number.isFinite);
          break;
        }
      }
    }

    const timeVal = timeKeys.map((k) => map[k]).find((v) => v) || null;
    const check = normalizeAndValidateDraw(idVal ?? '', balls, timeVal, 'csv');
    if (check.ok) valid.push(check.draw);
    else invalidRows++;
  }

  return { valid, invalidRows };
}

export async function parsePdfDraws(file: File): Promise<{ valid: DrawRecord[]; invalidRows: number }> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs`;

  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const valid: DrawRecord[] = [];
  let invalidRows = 0;

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const linesMap = new Map<number, string[]>();
    for (const item of content.items) {
      if (!('str' in item) || !('transform' in item) || !item.str.trim()) continue;
      const y = Math.round((item.transform as number[])[5] / 3) * 3;
      const arr = linesMap.get(y) ?? [];
      arr.push(item.str);
      linesMap.set(y, arr);
    }
    const lines = [...linesMap.entries()].sort((a, b) => b[0] - a[0]).map(([, parts]) => parts.join(' '));
    for (const line of lines) {
      const idMatch = line.match(/\b(\d{4,12})\b/);
      if (!idMatch) continue;
      const after = line.slice((idMatch.index ?? 0) + idMatch[1].length);
      const nums = (after.match(/\b([1-9]|[1-4]\d)\b/g) || []).map(Number).slice(0, 6);
      if (nums.length === 6) {
        const res = normalizeAndValidateDraw(idMatch[1], nums, null, 'pdf');
        if (res.ok) valid.push(res.draw);
        else invalidRows++;
      }
    }
  }
  return { valid, invalidRows };
}

export function exportDrawsCsv(draws: DrawRecord[]) {
  const header = 'draw_id,draw_time,b1,b2,b3,b4,b5,b6,sum,hml,red,green,blue,win_colour,origin';
  const rows = draws.map((d) =>
    [d.drawId, d.timestamp ?? '', ...d.balls, d.sum, d.hml, d.redCount, d.greenCount, d.blueCount, d.winningColour, d.origin].join(',')
  );
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bet9ja_49ja_${draws.length}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportDrawsPdfReport(draws: DrawRecord[], title = 'Bet9ja 49ja Verified Draw Report') {
  const win = window.open('', '_blank');
  if (!win) return;
  const rowsHtml = draws.slice(0, 500).map((d) => `
    <tr>
      <td>#${d.drawId}</td>
      <td>${d.balls.join(' - ')}</td>
      <td>${d.sum} (${d.hml})</td>
      <td>${d.redCount}/${d.greenCount}/${d.blueCount}${d.hasGold49 ? ' +49' : ''}</td>
      <td><b>${d.winningColour}</b></td>
    </tr>
  `).join('');

  win.document.write(`
    <html><head><title>${title}</title>
    <style>
      body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a}
      table{width:100%;border-collapse:collapse;font-size:12px;margin-top:16px}
      th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}
      th{background:#f1f5f9}
    </style></head>
    <body>
      <h2>${title}</h2>
      <p>Showing latest ${Math.min(500, draws.length)} of ${draws.length} verified draws • Generated ${new Date().toLocaleString()}</p>
      <table><thead><tr><th>Draw ID</th><th>Balls</th><th>Sum / HML</th><th>R/G/B</th><th>Win Colour</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <script>window.onload = () => window.print();</script>
    </body></html>
  `);
  win.document.close();
}
