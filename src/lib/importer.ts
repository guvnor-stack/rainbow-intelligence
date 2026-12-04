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

/** KuroSoft verified colour rule: count balls by n % 3, 49 is excluded. */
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
  return /^\d{4,12}$/.test(id);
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

/** Accepts a combined numbers field or six separate ball columns. */
function parseBall(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 1 && value <= 49 ? value : null;
  }
  const text = String(value ?? '').trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= 49 ? n : null;
}

function extractBalls(raw: unknown): number[] {
  let values: unknown[] = [];
  if (Array.isArray(raw)) values = raw;
  else if (typeof raw === 'string') values = raw.split(/[ ,;|\s]+/).filter(Boolean);
  else if (raw && typeof raw === 'object' && 'dr' in (raw as Record<string, unknown>)) {
    values = String((raw as Record<string, unknown>).dr ?? '').split(/[ ,;|\s]+/).filter(Boolean);
  }
  return values.map(parseBall).filter((n): n is number => n !== null).slice(0, BALLS_PER_DRAW);
}

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') return obj[k];
  }
  return undefined;
}

const ID_KEYS = ['id', 'draw_id', 'drawid', 'draw', 'period', 'period_id', 'draw number', 'drawno'];
const BALL_KEYS = ['dr', 'balls', 'numbers', 'drawn', 'results', 'result', 'draw_numbers', 'six numbers'];
const TIME_KEYS = ['timestamp', 'draw_time', 'date', 'datetime', 'draw_date', 'time', 'drawn_at'];

function rowToParsed(row: Record<string, unknown>): { parsed: ParsedDraw | null; issues: string[] } {
  const lower: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const key = k.toLowerCase().trim().replace(/\s+/g, ' ');
    lower[key] = v;
  }

  const idRaw = pick(lower, ID_KEYS);
  const ballsRaw = pick(lower, BALL_KEYS);
  const timeRaw = pick(lower, TIME_KEYS);

  const separateBallValues = Array.from({ length: BALLS_PER_DRAW }, (_, index) => {
    const n = index + 1;
    return pick(lower, [`ball_${n}`, `ball ${n}`, `ball${n}`, `ball-${n}`]);
  });
  const hasAnySeparateBall = separateBallValues.some((value) => value !== undefined);
  const hasAllSeparateBalls = separateBallValues.every((value) => value !== undefined);

  const issues: string[] = [];
  if (idRaw === undefined) issues.push('Missing draw ID');
  if (ballsRaw === undefined && !hasAnySeparateBall) issues.push('Missing drawn numbers');
  if (hasAnySeparateBall && !hasAllSeparateBalls) {
    issues.push('Incomplete separate ball columns — expected ball_1 through ball_6');
  }

  const id = idRaw === undefined ? '' : String(idRaw).trim();
  const balls = ballsRaw !== undefined
    ? extractBalls(ballsRaw)
    : hasAllSeparateBalls
      ? separateBallValues.map(parseBall).filter((n): n is number => n !== null)
      : [];

  if (idRaw !== undefined && !isValidDrawId(id)) issues.push(`Unrecognised draw ID format: "${id}"`);
  if ((ballsRaw !== undefined || hasAllSeparateBalls) && balls.length !== BALLS_PER_DRAW) {
    issues.push(`Expected 6 valid balls (1-49), got ${balls.length}`);
  }

  let drawTime: string | null = null;
  if (timeRaw !== undefined) {
    const d = new Date(String(timeRaw));
    drawTime = Number.isNaN(d.getTime()) ? null : d.toISOString();
    if (drawTime === null) issues.push(`Unreadable timestamp: "${String(timeRaw)}"`);
  } else {
    issues.push('No timestamp column found — draw time will be blank');
  }

  const blockingIssue = issues.some((issue) =>
    issue.startsWith('Missing') ||
    issue.startsWith('Incomplete') ||
    issue.startsWith('Expected') ||
    issue.startsWith('Unrecognised')
  );
  const parsed = !blockingIssue ? buildParsed(id, balls, drawTime) : null;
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

/** Audit parsed rows against each other + existing DB draws (id-keyed). */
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
        issues: same ? ['Already exists in database (identical)'] : ['Draw ID exists in database with different results'],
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
