import type { DrawRecord, HmlTag, WinningColour } from './bet9jaDomain';

export type StrategyFamily = 'bet_zero_2' | 'winning_colour' | 'rainbow_2plus' | 'hml' | 'dragon_15';

export interface StrategySignal {
  ready: boolean;
  pickLabel: string;
  detail: string;
  targetBalls?: number[];
  targetColour?: WinningColour;
  targetHml?: HmlTag;
  effectiveOdds: number;
}

export interface QuantStrategy {
  id: string;
  name: string;
  family: StrategyFamily;
  marketName: string;
  effectiveOdds: number;
  isTightVault: boolean; // 16.5% DD cap for Bet Zero 2, 28.5% for others
  isDragon: boolean;     // Tiered Dragon 15 (max 6x) & 0.25%–12% sweep
  plainGuide: string;
  exampleTrade: string;
  evaluate: (oldestFirst: DrawRecord[], endIdx: number) => StrategySignal;
  isWin: (nextDraw: DrawRecord, signal: StrategySignal) => boolean;
}

function getColdestBalls(oldestFirst: DrawRecord[], endIdx: number, count: number, exclude49 = false): { ball: number; gap: number }[] {
  const lastSeen = new Map<number, number>();
  for (let i = 0; i <= endIdx; i++) {
    for (const b of oldestFirst[i].balls) lastSeen.set(b, i);
  }
  const list: { ball: number; gap: number }[] = [];
  for (let b = 1; b <= (exclude49 ? 48 : 49); b++) {
    const idx = lastSeen.get(b);
    const gap = idx === undefined ? endIdx + 1 : endIdx - idx;
    list.push({ ball: b, gap });
  }
  return list.sort((a, b) => b.gap - a.gap || a.ball - b.ball).slice(0, count);
}

function getHottestBalls(oldestFirst: DrawRecord[], endIdx: number, lookback: number, count: number): { ball: number; hits: number }[] {
  const start = Math.max(0, endIdx - lookback + 1);
  const freq = new Map<number, number>();
  for (let b = 1; b <= 49; b++) freq.set(b, 0);
  for (let i = start; i <= endIdx; i++) {
    for (const b of oldestFirst[i].balls) freq.set(b, (freq.get(b) || 0) + 1);
  }
  return [...freq.entries()]
    .map(([ball, hits]) => ({ ball, hits }))
    .sort((a, b) => b.hits - a.hits || a.ball - b.ball)
    .slice(0, count);
}

function getColourAbsence(oldestFirst: DrawRecord[], endIdx: number): Record<'RED' | 'GREEN' | 'BLUE', number> {
  const out = { RED: 0, GREEN: 0, BLUE: 0 };
  for (const col of ['RED', 'GREEN', 'BLUE'] as const) {
    let gap = 0;
    for (let i = endIdx; i >= 0; i--) {
      if (oldestFirst[i].winningColour === col) break;
      gap++;
    }
    out[col] = gap;
  }
  return out;
}

export const QUANT_STRATEGIES: QuantStrategy[] = [
  {
    id: 'bz2_cold_duo',
    name: 'Bet Zero 2 · Coldest Duo Shield',
    family: 'bet_zero_2',
    marketName: 'No Draw (2 Balls)',
    effectiveOdds: 1.31,
    isTightVault: true,
    isDragon: false,
    plainGuide: 'Tracks the 2 numbers absent the longest across 49ja balls. When both have missed 12+ rounds, bets neither appears on the next draw (~76.5% theoretical hit rate).',
    exampleTrade: 'If #14 (missed 18 draws) and #37 (missed 15 draws) qualify, place Bet Zero on [14, 37] at 1.31 odds.',
    evaluate(oldestFirst, endIdx) {
      if (endIdx < 15) return { ready: false, pickLabel: 'WAIT', detail: 'Need 15+ draws', effectiveOdds: 1.31 };
      const cold = getColdestBalls(oldestFirst, endIdx, 2);
      const ready = cold[0].gap >= 12 && cold[1].gap >= 10;
      return {
        ready,
        pickLabel: ready ? `ZERO [${cold[0].ball}, ${cold[1].ball}]` : `WATCH [${cold[0].ball}(${cold[0].gap}), ${cold[1].ball}(${cold[1].gap})]`,
        detail: `Coldest duo gaps: #${cold[0].ball} (${cold[0].gap}r), #${cold[1].ball} (${cold[1].gap}r)`,
        targetBalls: [cold[0].ball, cold[1].ball],
        effectiveOdds: 1.31,
      };
    },
    isWin: (next, sig) => (sig.targetBalls ?? []).every((b) => !next.balls.includes(b)),
  },
  {
    id: 'bz2_repeat_fade',
    name: 'Bet Zero 2 · Double-Hit Cooldown',
    family: 'bet_zero_2',
    marketName: 'No Draw (2 Balls)',
    effectiveOdds: 1.31,
    isTightVault: true,
    isDragon: false,
    plainGuide: 'Finds any 2 balls that appeared in BOTH of the last 2 consecutive draws (back-to-back repeats) and fades them to cool off on the next draw.',
    exampleTrade: 'If balls 9 and 28 appeared in draws #1001 and #1002, bet Zero on [9, 28] for draw #1003.',
    evaluate(oldestFirst, endIdx) {
      if (endIdx < 3) return { ready: false, pickLabel: 'WAIT', detail: 'Need 3+ draws', effectiveOdds: 1.31 };
      const prev2 = new Set(oldestFirst[endIdx - 1].balls);
      const repeats = oldestFirst[endIdx].balls.filter((b) => prev2.has(b));
      const hot = getHottestBalls(oldestFirst, endIdx, 12, 2).map((x) => x.ball);
      const picks = repeats.length >= 2 ? repeats.slice(0, 2) : hot;
      const ready = repeats.length >= 1;
      return {
        ready,
        pickLabel: ready ? `ZERO [${picks[0]}, ${picks[1]}]` : 'WAIT (No repeat pair)',
        detail: repeats.length ? `Back-to-back repeat(s): ${repeats.join(', ')}` : 'Waiting for back-to-back repeat balls',
        targetBalls: picks.slice(0, 2),
        effectiveOdds: 1.31,
      };
    },
    isWin: (next, sig) => (sig.targetBalls ?? []).every((b) => !next.balls.includes(b)),
  },
  {
    id: 'wc_absence_snap',
    name: 'Winning Colour · Absence Reversion (4+)',
    family: 'winning_colour',
    marketName: 'Winning Colour',
    effectiveOdds: 2.85,
    isTightVault: false,
    isDragon: false,
    plainGuide: 'Monitors Red, Green, and Blue win absences (ignoring Gold 49). When any colour fails to win for 4+ consecutive rounds, bets that colour to snap back.',
    exampleTrade: 'If Blue has not won in 5 consecutive draws, stake Blue Winning Colour @ 2.85.',
    evaluate(oldestFirst, endIdx) {
      if (endIdx < 6) return { ready: false, pickLabel: 'WAIT', detail: 'Need 6+ draws', effectiveOdds: 2.85 };
      const abs = getColourAbsence(oldestFirst, endIdx);
      const top = (Object.entries(abs) as [('RED' | 'GREEN' | 'BLUE'), number][]).sort((a, b) => b[1] - a[1])[0];
      const ready = top[1] >= 4;
      return {
        ready,
        pickLabel: ready ? `${top[0]} WIN` : `WATCH ${top[0]} (${top[1]}r absent)`,
        detail: `Absences — R:${abs.RED} G:${abs.GREEN} B:${abs.BLUE}`,
        targetColour: top[0],
        effectiveOdds: 2.85,
      };
    },
    isWin: (next, sig) => next.winningColour === sig.targetColour,
  },
  {
    id: 'rb2_colour_cluster',
    name: 'Rainbow 2+ · Under-Represented Colour',
    family: 'rainbow_2plus',
    marketName: 'Rainbow 2+ Balls',
    effectiveOdds: 2.35,
    isTightVault: false,
    isDragon: false,
    plainGuide: 'Checks the last 5 draws for which colour averaged fewest balls (excluding Gold 49). Triggers when that colour had <=1 ball in each of the last 2 draws.',
    exampleTrade: 'If Green had 0 or 1 ball in the last 2 draws, bet Green 2+ Balls @ 2.35.',
    evaluate(oldestFirst, endIdx) {
      if (endIdx < 5) return { ready: false, pickLabel: 'WAIT', detail: 'Need 5+ draws', effectiveOdds: 2.35 };
      const d1 = oldestFirst[endIdx];
      const d2 = oldestFirst[endIdx - 1];
      const candidates: { col: 'RED' | 'GREEN' | 'BLUE'; sum: number }[] = [
        { col: 'RED', sum: d1.redCount + d2.redCount },
        { col: 'GREEN', sum: d1.greenCount + d2.greenCount },
        { col: 'BLUE', sum: d1.blueCount + d2.blueCount },
      ].sort((a, b) => a.sum - b.sum);
      const pick = candidates[0];
      const ready = pick.sum <= 2;
      return {
        ready,
        pickLabel: ready ? `${pick.col} 2+` : `WATCH ${pick.col} 2+ (2d sum: ${pick.sum})`,
        detail: `2-draw ball count — R:${d1.redCount + d2.redCount}, G:${d1.greenCount + d2.greenCount}, B:${d1.blueCount + d2.blueCount}`,
        targetColour: pick.col,
        effectiveOdds: 2.35,
      };
    },
    isWin: (next, sig) => {
      if (sig.targetColour === 'RED') return next.redCount >= 2;
      if (sig.targetColour === 'GREEN') return next.greenCount >= 2;
      return next.blueCount >= 2;
    },
  },
  {
    id: 'hml_streak_reversion',
    name: 'Hi / Lo Sum · 3-Streak Reversion',
    family: 'hml',
    marketName: 'Total Sum Hi / Lo',
    effectiveOdds: 1.95,
    isTightVault: false,
    isDragon: false,
    plainGuide: 'Tracks consecutive HI (>=152) or LO (<=148) results. After 3+ consecutive draws on one side, bets the opposite side (LO or HI).',
    exampleTrade: 'After 3 HI sums in a row (168, 174, 159), bet LO (<=148) @ 1.95.',
    evaluate(oldestFirst, endIdx) {
      if (endIdx < 4) return { ready: false, pickLabel: 'WAIT', detail: 'Need 4+ draws', effectiveOdds: 1.95 };
      const last = oldestFirst[endIdx].hml;
      if (last === 'MID') return { ready: false, pickLabel: 'WAIT (MID sum)', detail: 'Last draw landed MID (149-151)', effectiveOdds: 1.95 };
      let streak = 0;
      for (let i = endIdx; i >= 0; i--) {
        if (oldestFirst[i].hml === last) streak++;
        else break;
      }
      const target: HmlTag = last === 'HI' ? 'LO' : 'HI';
      const ready = streak >= 3;
      return {
        ready,
        pickLabel: ready ? `BET ${target}` : `WATCH ${last} x${streak}`,
        detail: `Current ${last} streak: ${streak} round(s)`,
        targetHml: target,
        effectiveOdds: 1.95,
      };
    },
    isWin: (next, sig) => next.hml === sig.targetHml,
  },
  {
    id: 'dragon_15_sniper',
    name: 'Dragon 15 · Single-Ball Sniper',
    family: 'dragon_15',
    marketName: 'Ball in Draw (Single Pick)',
    effectiveOdds: 7.50,
    isTightVault: false,
    isDragon: true,
    plainGuide: 'High-odds (7.50) single-ball sniper targeting the hottest 15-draw momentum ball after a brief 3-round cool-down. Uses Tiered Dragon 15 recovery (max 6x cap).',
    exampleTrade: 'If #23 hit 4+ times in last 15 draws and missed the last 3 draws, bet #23 to hit @ 7.50.',
    evaluate(oldestFirst, endIdx) {
      if (endIdx < 16) return { ready: false, pickLabel: 'WAIT', detail: 'Need 16+ draws', effectiveOdds: 7.50 };
      const hot = getHottestBalls(oldestFirst, endIdx, 15, 5);
      const recent3 = new Set([
        ...oldestFirst[endIdx].balls,
        ...oldestFirst[endIdx - 1].balls,
        ...oldestFirst[endIdx - 2].balls,
      ]);
      const candidate = hot.find((h) => h.hits >= 3 && !recent3.has(h.ball)) || hot[0];
      const ready = candidate.hits >= 3 && !recent3.has(candidate.ball);
      return {
        ready,
        pickLabel: ready ? `BALL #${candidate.ball}` : `WATCH #${candidate.ball} (${candidate.hits} hits/15r)`,
        detail: `Top 15-round frequency: #${candidate.ball} (${candidate.hits} hits)`,
        targetBalls: [candidate.ball],
        effectiveOdds: 7.50,
      };
    },
    isWin: (next, sig) => (sig.targetBalls ?? []).some((b) => next.balls.includes(b)),
  },
];
