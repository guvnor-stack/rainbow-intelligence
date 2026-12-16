export interface ParsedDraw {
  draw_id: string;
  draw_time: string | null;
  balls: number[];
  red_count: number;
  green_count: number;
  blue_count: number;
  total: number;
  win_colour: 'red' | 'green' | 'blue' | 'draw';
}

export type RowStatus = 'new' | 'duplicate' | 'conflict' | 'review';

export interface AuditRow {
  parsed: ParsedDraw | null;
  rowStatus: RowStatus;
  issues: string[];
  conflictDetail?: Record<string, unknown>;
}

export interface ImportAudit {
  rows: AuditRow[];
  summary: {
    total: number;
    valid: number;
    duplicates: number;
    conflicts: number;
    review: number;
    invalid: number;
    missingIds: string[];
    missingGapCount: number;
  };
}

export const BALLS_PER_DRAW = 6;

export function colourTallies(balls: number[]) {
  let red = 0;
  let green = 0;
  let blue = 0;
  for (const n of balls) {
    if (n === 49) continue;
    if (n % 3 === 1) red += 1;
    else if (n % 3 === 2) blue += 1;
    else green += 1;
  }
  return { red, green, blue };
}

export function winningColour(t: { red: number; green: number; blue: number }): ParsedDraw['win_colour'] {
  const max = Math.max(t.red, t.green, t.blue);
  const winners = [
    t.red === max && t.red > 0 ? 'red' : null,
    t.green === max && t.green > 0 ? 'green' : null,
    t.blue === max && t.blue > 0 ? 'blue' : null,
  ].filter(Boolean);
  return winners.length === 1 ? (winners[0] as ParsedDraw['win_colour']) : 'draw';
}

function isValidDrawId(id: string): boolean {
  return /^\d{3,16}$/.test(id);
}

function buildParsed(drawId: string, balls: number[], drawTime: string | null): ParsedDraw | null {
  if (!isValidDrawId(drawId) || balls.length !== BALLS_PER_DRAW) return null;
  if (balls.some((n) => !Number.isInteger(n) || n < 1 || n > 49)) return null;
  const t = colourTallies(balls);
  return {
    draw_id: drawId,
    draw_time: drawTime,
    balls,
    red_count: t.red,
    green_count: t.green,
    blue_count: t.blue,
    total: balls.reduce((a, b) => a + b, 0),
    win_colour: winningColour(t),
  };
}

function extractBalls(raw: unknown): number[] {
  let arr: unknown[] = [];
  if (Array.isArray(raw)) arr = raw;
  else if (typeof raw === 'string') arr = raw.split(/[,\s;|\-]+/);
  else if (raw && typeof raw === 'object' && 'dr' in (raw as Record<string, unknown>)) {
    arr = String((raw as Record<string, unknown>).dr ?? '').split(/[,\s;|\-]+/);
  }
  return arr
    .map((v) => parseInt(String(v).trim(), 10))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 49)
    .slice(0, BALLS_PER_DRAW);
}

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  }
  return undefined;
}

const MULTI_BALL_SETS: string[][] = [
  ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'],
  ['ball1', 'ball2', 'ball3', 'ball4', 'ball5', 'ball6'],
  ['ball_1', 'ball_2', 'ball_3', 'ball_4', 'ball_5', 'ball_6'],
  ['ball 1', 'ball 2', 'ball 3', 'ball 4', 'ball 5', 'ball 6'],
  ['num1', 'num2', 'num3', 'num4', 'num5', 'num6'],
  ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'],
  ['1', '2', '3', '4', '5', '6'],
];

function pickSplitBallColumns(lower: Record<string, unknown>): number[] | null {
  for (const keys of MULTI_BALL_SETS) {
    if (keys.every((k) => lower[k] !== undefined && lower[k] !== null && String(lower[k]).trim() !== '')) {
      const nums = keys
        .map((k) => parseInt(String(lower[k]).trim(), 10))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 49);
      if (nums.length === BALLS_PER_DRAW) return nums;
    }
  }
  return null;
}

const ID_KEYS = ['id', 'draw_id', 'draw id', 'drawid', 'draw', 'period', 'period_id', 'period id', 'draw number', 'drawno'];
const BALL_KEYS = ['dr', 'balls', 'numbers', 'drawn', 'results', 'result', 'draw_numbers', 'six numbers'];
const TIME_KEYS = ['timestamp', 'draw_time', 'draw time', 'date', 'datetime', 'draw_date', 'time', 'drawn_at'];

function rowToParsed(row: Record<string, unknown>): { parsed: ParsedDraw | null; issues: string[] } {
  const lower: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    lower[k.replace(/^\uFEFF/, '').toLowerCase().trim()] = v;
  }

  const idRaw = pick(lower, ID_KEYS);
  const ballsRaw = pick(lower, BALL_KEYS);
  const splitBalls = ballsRaw === undefined ? pickSplitBallColumns(lower) : null;
  const timeRaw = pick(lower, TIME_KEYS);

  const issues: string[] = [];
  if (idRaw === undefined) issues.push('Missing draw ID');
  if (ballsRaw === undefined && splitBalls === null) issues.push('Missing drawn numbers');

  const id = idRaw === undefined ? '' : String(idRaw).trim().replace(/^#/, '');
  const balls = splitBalls ?? (ballsRaw === undefined ? [] : extractBalls(ballsRaw));

  if (idRaw !== undefined && !isValidDrawId(id)) issues.push(`Unrecognised draw ID format: "${id}"`);
  if ((ballsRaw !== undefined || splitBalls !== null) && balls.length !== BALLS_PER_DRAW) {
    issues.push(`Expected 6 valid balls (1-49), got ${balls.length}`);
  }

  let drawTime: string | null = null;
  if (timeRaw !== undefined) {
    const tStr = String(timeRaw).trim();
    if (tStr && tStr !== '—' && tStr !== '-' && tStr.toLowerCase() !== 'null' && tStr.toLowerCase() !== 'n/a') {
      const d = new Date(tStr);
      drawTime = Number.isNaN(d.getTime()) ? null : d.toISOString();
      if (drawTime === null) issues.push(`Unreadable timestamp: "${tStr}"`);
    }
  }

  const parsed = issues.every((i) => !i.startsWith('Missing') && !i.startsWith('Expected') && !i.startsWith('Unrecognised'))
    ? buildParsed(id, balls, drawTime)
    : null;
  if (parsed === null && issues.length === 0) issues.push('Record failed validation');

  return { parsed, issues };
}

function detectGaps(rows: AuditRow[]): { missingIds: string[]; gapCount: number } {
  const byId = new Map<string, AuditRow>();
  for (const r of rows) {
    if (r.parsed) byId.set(r.parsed.draw_id, r);
  }
  const ids = [...byId.keys()].map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (ids.length < 2) return { missingIds: [], gapCount: 0 };

  const present = new Set(ids);
  const missing: string[] = [];
  for (let i = ids[0]; i <= ids[ids.length - 1]; i++) {
    if (!present.has(i)) missing.push(String(i));
    if (missing.length > 500) break;
  }
  return { missingIds: missing, gapCount: missing.length };
}

export function auditRows(
  rawRows: Record<string, unknown>[],
  existing: Map<string, { balls: number[]; red: number; green: number; blue: number }>
): ImportAudit {
  const rows: AuditRow[] = [];
  const seen = new Map<string, ParsedDraw>();

  for (const raw of rawRows) {
    const { parsed, issues } = rowToParsed(raw);
    if (!parsed) {
      rows.push({ parsed: null, rowStatus: 'review', issues });
      continue;
    }

    const prev = seen.get(parsed.draw_id);
    if (prev) {
      const same = JSON.stringify(prev.balls) === JSON.stringify(parsed.balls);
      rows.push({
        parsed,
        rowStatus: same ? 'duplicate' : 'conflict',
        issues: same ? ['Duplicate draw ID within file (identical balls)'] : ['Conflicting balls for the same draw ID within file'],
        conflictDetail: same ? undefined : { within_file: [prev.balls, parsed.balls] },
      });
      continue;
    }
    seen.set(parsed.draw_id, parsed);

    const dbRow = existing.get(parsed.draw_id);
    if (dbRow) {
      const same =
        JSON.stringify(dbRow.balls) === JSON.stringify(parsed.balls) &&
        dbRow.red === parsed.red_count &&
        dbRow.green === parsed.green_count &&
        dbRow.blue === parsed.blue_count;
      rows.push({
        parsed,
        rowStatus: same ? 'duplicate' : 'conflict',
        issues: same ? ['Already exists in saved history (identical)'] : ['Draw ID exists with different results'],
        conflictDetail: same ? undefined : { existing: dbRow, incoming: parsed },
      });
      continue;
    }

    rows.push({ parsed, rowStatus: 'new', issues });
  }

  const { missingIds, gapCount } = detectGaps(rows);
  const summary = {
    total: rows.length,
    valid: rows.filter((r) => r.rowStatus === 'new').length,
    duplicates: rows.filter((r) => r.rowStatus === 'duplicate').length,
    conflicts: rows.filter((r) => r.rowStatus === 'conflict').length,
    review: rows.filter((r) => r.rowStatus === 'review').length,
    invalid: 0,
    missingIds,
    missingGapCount: gapCount,
  };
  return { rows, summary };
}
