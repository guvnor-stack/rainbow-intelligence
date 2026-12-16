export type BallColour = 'RED' | 'BLUE' | 'GREEN' | 'GOLD';
export type WinningColour = 'RED' | 'BLUE' | 'GREEN' | 'DRAW';
export type HmlTag = 'LO' | 'MID' | 'HI';

export interface DrawRecord {
  drawId: string;
  timestamp: string | null;
  balls: number[]; // 6 unique sorted balls (1–49)
  sum: number;     // 21–279
  hml: HmlTag;
  redCount: number;
  blueCount: number;
  greenCount: number;
  hasGold49: boolean;
  winningColour: WinningColour;
  origin: 'live' | 'csv' | 'pdf' | 'manual' | 'picker';
}

export const MAX_SLIP_STAKE_NGN = 1_000_000;

export function getBallColour(ball: number): BallColour {
  if (ball === 49) return 'GOLD';
  if (ball % 3 === 1) return 'RED';
  if (ball % 3 === 2) return 'BLUE';
  return 'GREEN';
}

export function getHmlTag(sum: number): HmlTag {
  if (sum <= 148) return 'LO';
  if (sum <= 151) return 'MID';
  return 'HI';
}

export function getWinningColour(red: number, green: number, blue: number): WinningColour {
  const max = Math.max(red, green, blue);
  if (max === 0) return 'DRAW';
  const leaders = [
    red === max ? 'RED' : null,
    green === max ? 'GREEN' : null,
    blue === max ? 'BLUE' : null,
  ].filter(Boolean) as WinningColour[];
  return leaders.length === 1 ? leaders[0] : 'DRAW';
}

// Bet9ja Stake Ladder: 50, 75, 100, and 50 increments above 100
export function snapBet9jaStake(raw: number, roundUp = false): number {
  if (!Number.isFinite(raw) || raw <= 50) return 50;
  if (raw <= 100) {
    if (roundUp) {
      if (raw <= 50) return 50;
      if (raw <= 75) return 75;
      return 100;
    }
    if (raw < 62.5) return 50;
    if (raw < 87.5) return 75;
    return 100;
  }
  return roundUp ? Math.ceil(raw / 50) * 50 : Math.round(raw / 50) * 50;
}

export function computeSlipsNeeded(stake: number, slipCap = MAX_SLIP_STAKE_NGN): number {
  if (stake <= 0) return 0;
  return Math.ceil(stake / Math.max(50, slipCap));
}

export function normalizeAndValidateDraw(
  rawId: string | number,
  rawBalls: number[],
  timestamp: string | null = null,
  origin: DrawRecord['origin'] = 'manual'
): { ok: true; draw: DrawRecord } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const drawId = String(rawId ?? '').trim().replace(/^#/, '');
  if (!/^\d{3,16}$/.test(drawId)) errors.push(`Invalid Draw ID "${drawId}"`);

  const sorted = [...rawBalls].map(Number).filter(Number.isInteger).sort((a, b) => a - b);
  if (sorted.length !== 6) errors.push(`Expected 6 balls, got ${sorted.length}`);
  if (sorted.some((b) => b < 1 || b > 49)) errors.push('Balls must be in range 1–49');
  if (new Set(sorted).size !== sorted.length) errors.push('Balls must be 6 unique numbers');

  const sum = sorted.reduce((a, b) => a + b, 0);
  if (sorted.length === 6 && (sum < 21 || sum > 279)) errors.push(`Invalid sum ${sum}`);

  if (errors.length > 0) return { ok: false, errors };

  let redCount = 0;
  let blueCount = 0;
  let greenCount = 0;
  let hasGold49 = false;
  for (const b of sorted) {
    const col = getBallColour(b);
    if (col === 'GOLD') hasGold49 = true;
    else if (col === 'RED') redCount++;
    else if (col === 'BLUE') blueCount++;
    else greenCount++;
  }

  const hml = getHmlTag(sum);
  const winningColour = getWinningColour(redCount, greenCount, blueCount);

  return {
    ok: true,
    draw: {
      drawId,
      timestamp,
      balls: sorted,
      sum,
      hml,
      redCount,
      blueCount,
      greenCount,
      hasGold49,
      winningColour,
      origin,
    },
  };
}

export interface GapAudit {
  totalDraws: number;
  minId: number | null;
  maxId: number | null;
  missingIds: string[];
  gapCount: number;
  continuityPct: number;
}

export function detectSequentialGaps(draws: DrawRecord[]): GapAudit {
  const ids = draws.map((d) => Number(d.drawId)).filter(Number.isFinite).sort((a, b) => a - b);
  if (ids.length < 2) {
    return { totalDraws: draws.length, minId: ids[0] ?? null, maxId: ids[0] ?? null, missingIds: [], gapCount: 0, continuityPct: 100 };
  }
  const present = new Set(ids);
  const minId = ids[0];
  const maxId = ids[ids.length - 1];
  const missingIds: string[] = [];
  for (let i = minId; i <= maxId; i++) {
    if (!present.has(i)) missingIds.push(String(i));
    if (missingIds.length >= 2000) break;
  }
  const expected = maxId - minId + 1;
  const continuityPct = expected > 0 ? Math.min(100, (present.size / expected) * 100) : 100;
  return { totalDraws: draws.length, minId, maxId, missingIds, gapCount: missingIds.length, continuityPct };
}
