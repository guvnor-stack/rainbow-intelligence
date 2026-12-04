import type { Draw, Signal } from './types';
import { colourTallies, winningColour } from './importer';

export const COLOURS = ['red', 'green', 'blue'] as const;
export type ColourKey = (typeof COLOURS)[number];

export const COLOUR_HEX: Record<string, string> = {
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6',
};

/** Winning colour of a draw row, supporting six-ball and legacy demo rows. */
export function drawWinColour(d: Draw): string {
  if (d.balls && d.red_count !== null) {
    return winningColour({
      red: d.red_count,
      green: d.green_count ?? 0,
      blue: d.blue_count ?? 0,
    });
  }
  return (d.colour ?? 'unknown').split(',')[0].trim();
}

export function drawNumber(d: Draw): number | null {
  if (d.total !== null) return d.total;
  return d.number;
}

export function colourCounts(draws: Draw[]): Record<ColourKey, number> {
  const counts: Record<ColourKey, number> = { red: 0, green: 0, blue: 0 };
  for (const d of draws) {
    const w = drawWinColour(d) as ColourKey;
    if (w in counts) counts[w] += 1;
  }
  return counts;
}

export function colourPercentages(draws: Draw[]): Record<ColourKey, number> {
  const counts = colourCounts(draws);
  const total = counts.red + counts.green + counts.blue;
  if (total === 0) return { red: 0, green: 0, blue: 0 };
  return {
    red: (counts.red / total) * 100,
    green: (counts.green / total) * 100,
    blue: (counts.blue / total) * 100,
  };
}

export function numberDistribution(draws: Draw[]): number[] {
  const dist = Array(10).fill(0);
  for (const d of draws) {
    const n = drawNumber(d);
    if (n !== null && n >= 0 && n <= 9) dist[n] += 1;
    else if (d.total !== null) dist[d.total % 10] += 1;
  }
  return dist;
}

/** Current active streak + the N most recent completed streaks, from newest-first draws. */
export function analyseStreaks(draws: Draw[], historyLimit = 8) {
  const oldestFirst = [...draws].reverse();
  const streaks: { colour: ColourKey; length: number }[] = [];
  for (const d of oldestFirst) {
    const c = drawWinColour(d) as ColourKey;
    const last = streaks[streaks.length - 1];
    if (last && last.colour === c) last.length += 1;
    else streaks.push({ colour: c, length: 1 });
  }
  const current = streaks[streaks.length - 1] ?? null;
  const completed = streaks.slice(0, -1).reverse().slice(0, historyLimit);
  const longest = streaks.reduce(
    (max, s) => (s.length > (max?.length ?? 0) ? s : max),
    streaks[0] ?? null
  );
  return { current, completed, longest };
}

export function bigSmallSplit(draws: Draw[]) {
  let big = 0;
  for (const d of draws) {
    const n = drawNumber(d);
    if (n !== null && n >= 5) big += 1;
  }
  return { big, small: draws.length - big };
}

export function signalAccuracy(signals: Signal[]) {
  const resolved = signals.filter((s) => s.status === 'won' || s.status === 'lost');
  const wins = resolved.filter((s) => s.status === 'won').length;
  return {
    total: signals.length,
    resolved: resolved.length,
    wins,
    losses: resolved.length - wins,
    pending: signals.filter((s) => s.status === 'pending').length,
    winRate: resolved.length === 0 ? null : (wins / resolved.length) * 100,
  };
}

/** Builds N future signals from simple, transparent heuristics. Demo-only. */
export function generateDemoSignals(draws: Draw[], count = 3) {
  const pct = colourPercentages(draws);
  const { current } = analyseStreaks(draws);
  const leastDrawn = (Object.keys(pct) as ColourKey[]).sort((a, b) => pct[a] - pct[b])[0];
  const signals: { prediction: ColourKey; confidence: number; basis: string }[] = [];

  signals.push({
    prediction: leastDrawn,
    confidence: Math.min(72, 45 + Math.abs(pct.red + pct.green + pct.blue - 3 * pct[leastDrawn]) / 2),
    basis: 'Mean reversion: least-drawn colour over recent window',
  });

  if (current && current.length >= 3) {
    signals.push({
      prediction: current.colour,
      confidence: Math.min(68, 42 + current.length * 4),
      basis: `Streak continuation: ${current.colour} active for ${current.length} rounds`,
    });
    signals.push({
      prediction: (COLOURS.filter((c) => c !== current.colour)[0]),
      confidence: 41 + current.length,
      basis: `Streak break: ${current.colour} streak at ${current.length} rounds is long`,
    });
  } else if (current) {
    signals.push({
      prediction: current.colour,
      confidence: 44 + current.length * 3,
      basis: `Short streak follow: ${current.colour} at ${current.length} round(s)`,
    });
  }

  return signals.slice(0, count).map((s, i) => ({ ...s, id: `gen-${i}` }));
}

export { colourTallies };
