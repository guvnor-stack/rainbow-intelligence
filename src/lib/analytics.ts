import type { Draw, Signal } from './types';
import { colourTallies, winningColour } from './importer';

export const COLOURS = ['red', 'green', 'blue'] as const;
export type ColourKey = (typeof COLOURS)[number];

export const COLOUR_HEX: Record<string, string> = {
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6',
};

export function drawWinColour(d: Draw): string {
  return winningColour({
    red: d.red_count,
    green: d.green_count,
    blue: d.blue_count,
  });
}

export function drawNumber(d: Draw): number | null {
  return d.total ?? null;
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

export function analyseStreaks(draws: Draw[], historyLimit = 8) {
  const oldestFirst = [...draws].reverse();
  const streaks: { colour: ColourKey; length: number }[] = [];
  for (const d of oldestFirst) {
    const c = drawWinColour(d);
    if (c !== 'red' && c !== 'green' && c !== 'blue') continue;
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

export { colourTallies };
