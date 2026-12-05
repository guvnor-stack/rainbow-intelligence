import type { Draw } from './types';
import { drawWinColour, colourTallies } from './analytics';

export type StrategyKey = 'betzero' | 'rainbow' | 'hilo' | 'totalcolour' | 'bet49';
export type StakingMode = 'best' | 'flat' | 'cycle' | 'oscar';

export interface StrategyMeta {
  key: StrategyKey;
  game: string;
  name: string;
  oddsLabel: string;
  singleWinPct: number;
  cycleWinPct: number;
  cycleWindowLabel: string;
  bestStakingLabel: string;
  unitPctOfBankroll: number;
  maxCycleUnits: number;
  picksPerDraw: number;
  ruleSummary: string;
  stakingSummary: string;
}

export interface LivePickSignal {
  ready: boolean;
  pickText: string;
  reason: string;
  fallbackPrediction: 'red' | 'green' | 'blue' | 'big' | 'small';
}

export interface SimRoundLog {
  periodId: string;
  pickText: string;
  stepLabel: string;
  totalStake: number;
  won: boolean;
  pnl: number;
  balance: number;
}

export interface SimResult {
  bets: number;
  wins: number;
  losses: number;
  winRate: number;
  finalBankroll: number;
  roiPct: number;
  maxDrawdownPct: number;
  maxWinStreak: number;
  maxLossStreak: number;
  nextSignal: LivePickSignal;
  nextTotalStake: number;
  nextTicketStake: number;
  nextStepLabel: string;
  logs: SimRoundLog[];
}

export const STRATEGIES_5: StrategyMeta[] = [
  {
    key: 'betzero',
    game: 'Bet Zero',
    name: '1-Ball Exclusion Grind',
    oddsLabel: '~1.10x',
    singleWinPct: 87.76,
    cycleWinPct: 87.76,
    cycleWindowLabel: 'Single Draw (4-win Paroli burst = 59.3%)',
    bestStakingLabel: '4-Step Paroli Burst (1u → 1.1u → 1.21u → 1.33u) or Flat',
    unitPctOfBankroll: 0.015,
    maxCycleUnits: 1,
    picksPerDraw: 1,
    ruleSummary: 'Pick the coldest ball from the last 20 draws NOT to appear in the next draw.',
    stakingSummary: 'Never chase 1.10x losses (requires 11x jump). Use 4-step compounding (1u max risk) or flat 1.5%.',
  },
  {
    key: 'rainbow',
    game: 'Rainbow (2+)',
    name: '2-Draw Colour Floor (2+)',
    oddsLabel: '1.50x',
    singleWinPct: 64.92,
    cycleWinPct: 87.69,
    cycleWindowLabel: '2-Draw Capped Cycle',
    bestStakingLabel: '2-Step Capped Recovery (1u → 3u)',
    unitPctOfBankroll: 0.01,
    maxCycleUnits: 4,
    picksPerDraw: 1,
    ruleSummary: 'Target the strongest 2+ colour over the last 100 draws right after a 0–1 ball miss.',
    stakingSummary: 'Step 1: 1u (+0.5u). Step 2 if missed: 3u (+0.5u net). Hard stop after Step 2 (4u max risk).',
  },
  {
    key: 'hilo',
    game: 'HILO (Hi/Lo)',
    name: '3-Draw Streak Counter',
    oddsLabel: '2.00x',
    singleWinPct: 48.2,
    cycleWinPct: 86.1,
    cycleWindowLabel: '3-Draw Capped Cycle',
    bestStakingLabel: "Oscar's Grind or 3-Step Cap (1u → 2u → 4u)",
    unitPctOfBankroll: 0.01,
    maxCycleUnits: 7,
    picksPerDraw: 1,
    ruleSummary: 'Wait for 2 consecutive Lo/Mid (or Hi/Mid) results, then back the opposite side for max 3 draws.',
    stakingSummary: "Oscar's Grind keeps stakes flat after losses and adds +1u after wins; 3-Step Cap uses 1u → 2u → 4u.",
  },
  {
    key: 'totalcolour',
    game: 'Total Colour',
    name: 'Dual-Colour 3-Draw Coverage',
    oddsLabel: '3.80x (1.90x Net)',
    singleWinPct: 51.0,
    cycleWinPct: 88.24,
    cycleWindowLabel: '3-Draw Capped Cycle',
    bestStakingLabel: 'Weighted 3-Step (1u → 2.5u → 6u per colour)',
    unitPctOfBankroll: 0.005,
    maxCycleUnits: 19,
    picksPerDraw: 2,
    ruleSummary: 'Cover the top 2 active Winning Colours from the last 100 draws with equal stakes.',
    stakingSummary: 'Weighted 2.5x steps keep every step profitable on 1.90x net odds. Hard stop after Step 3 (19u risk).',
  },
  {
    key: 'bet49',
    game: 'Bet49 (1-Ball)',
    name: '5-Number 1-Ball Split',
    oddsLabel: '7.80x (1.56x Net/Hit)',
    singleWinPct: 49.5,
    cycleWinPct: 87.12,
    cycleWindowLabel: '3-Draw Capped Cycle',
    bestStakingLabel: 'Flat 5-Ball Split (1u/ball) or 1u → 2.5u → 6.5u',
    unitPctOfBankroll: 0.004,
    maxCycleUnits: 15,
    picksPerDraw: 5,
    ruleSummary: 'Place 5 separate 1-ball tickets on the 5 hottest numbers from the last 20 draws.',
    stakingSummary: 'Flat staking captures 2-hit spikes (+10.60u, covering 2 full misses) without 50u cycle exposure.',
  },
];

const COLS = ['red', 'blue', 'green'] as const;

export function snapBet9ja(x: number): number {
  if (x <= 50) return 50;
  if (x < 62.5) return 50;
  if (x < 87.5) return 75;
  if (x < 125) return 100;
  return Math.max(100, Math.round(x / 50) * 50);
}

function getBalls(d: Draw): number[] {
  return Array.isArray(d.balls) ? d.balls.map(Number).filter((n) => n >= 1 && n <= 49) : [];
}

function getHiLo(d: Draw): 'Hi' | 'Mid' | 'Lo' {
  const balls = getBalls(d);
  const sum = d.total ?? balls.reduce((a, b) => a + b, 0);
  if (sum <= 148) return 'Lo';
  if (sum <= 151) return 'Mid';
  return 'Hi';
}

function getColCounts(d: Draw) {
  if (d.red_count !== null && d.green_count !== null && d.blue_count !== null) {
    return { red: d.red_count, green: d.green_count, blue: d.blue_count };
  }
  return colourTallies(getBalls(d));
}

function ballStats(drawsOldestFirst: Draw[], endIdx: number, windowSize: number) {
  const counts = new Int16Array(50);
  const lastSeen = new Int16Array(50).fill(999);
  const start = Math.max(0, endIdx - windowSize);
  for (let i = endIdx - 1; i >= start; i--) {
    const age = endIdx - 1 - i;
    for (const b of getBalls(drawsOldestFirst[i])) {
      counts[b]++;
      if (lastSeen[b] === 999) lastSeen[b] = age;
    }
  }
  return { counts, lastSeen };
}

function ballColourFallback(n: number): 'red' | 'green' | 'blue' {
  if (n % 3 === 1) return 'red';
  if (n % 3 === 2) return 'blue';
  return 'green';
}

interface EvalOutcome {
  signal: LivePickSignal;
  payoutMultiplier: (nextDraw: Draw) => number;
}

export function evaluateStrategyAt(
  key: StrategyKey,
  drawsOldestFirst: Draw[],
  endIdx: number
): EvalOutcome {
  if (endIdx < 20) {
    return {
      signal: {
        ready: false,
        pickText: 'Need 20+ verified draws',
        reason: `Have ${endIdx} draws`,
        fallbackPrediction: 'red',
      },
      payoutMultiplier: () => 0,
    };
  }

  const latest = drawsOldestFirst[endIdx - 1];
  const prev = drawsOldestFirst[endIdx - 2];

  if (key === 'betzero') {
    const { counts, lastSeen } = ballStats(drawsOldestFirst, endIdx, 20);
    const list = Array.from({ length: 49 }, (_, i) => i + 1).map((n) => ({
      n,
      c: counts[n],
      age: lastSeen[n],
    }));
    list.sort((a, b) => a.c - b.c || b.age - a.age || a.n - b.n);
    const target = list[0].n;
    return {
      signal: {
        ready: true,
        pickText: `Bet Zero: #${target} NOT drawn`,
        reason: `Ball #${target} hit ${list[0].c}x in last 20 draws`,
        fallbackPrediction: ballColourFallback(target),
      },
      payoutMultiplier: (d) => (!getBalls(d).includes(target) ? 1.1 : 0),
    };
  }

  if (key === 'rainbow') {
    const start = Math.max(0, endIdx - 100);
    const rbCounts: Record<'red' | 'blue' | 'green', number> = { red: 0, blue: 0, green: 0 };
    for (let i = start; i < endIdx; i++) {
      const cc = getColCounts(drawsOldestFirst[i]);
      if (cc.red >= 2) rbCounts.red++;
      if (cc.blue >= 2) rbCounts.blue++;
      if (cc.green >= 2) rbCounts.green++;
    }
    const topCol = [...COLS].sort((a, b) => rbCounts[b] - rbCounts[a])[0];
    const latestCount = getColCounts(latest)[topCol];
    if (latestCount >= 2) {
      return {
        signal: {
          ready: false,
          pickText: `Wait (${topCol.toUpperCase()} 2+ just hit)`,
          reason: `Latest #${latest.period_id} had ${latestCount} ${topCol} balls; wait for 0–1 miss.`,
          fallbackPrediction: topCol,
        },
        payoutMultiplier: () => 0,
      };
    }
    return {
      signal: {
        ready: true,
        pickText: `Rainbow 2+ ${topCol.toUpperCase()}`,
        reason: `${topCol.toUpperCase()} 2+ hit ${rbCounts[topCol]}x in last 100 draws; latest had ${latestCount}.`,
        fallbackPrediction: topCol,
      },
      payoutMultiplier: (d) => (getColCounts(d)[topCol] >= 2 ? 1.5 : 0),
    };
  }

  if (key === 'hilo') {
    const h1 = getHiLo(latest);
    const h2 = getHiLo(prev);
    let target: 'Hi' | 'Lo' | null = null;
    if (h1 !== 'Hi' && h2 !== 'Hi' && (h1 === 'Lo' || h2 === 'Lo')) target = 'Hi';
    else if (h1 !== 'Lo' && h2 !== 'Lo' && (h1 === 'Hi' || h2 === 'Hi')) target = 'Lo';

    if (!target) {
      return {
        signal: {
          ready: false,
          pickText: 'Standby (Waiting for 2-draw streak)',
          reason: `Last 2 draws were ${h2} → ${h1}.`,
          fallbackPrediction: 'big',
        },
        payoutMultiplier: () => 0,
      };
    }
    return {
      signal: {
        ready: true,
        pickText: `HILO: ${target.toUpperCase()}`,
        reason: `Triggered after 2 non-${target} draws (${h2} → ${h1}).`,
        fallbackPrediction: target === 'Hi' ? 'big' : 'small',
      },
      payoutMultiplier: (d) => (getHiLo(d) === target ? 2.0 : 0),
    };
  }

  if (key === 'totalcolour') {
    const start = Math.max(0, endIdx - 100);
    const wc: Record<'red' | 'blue' | 'green', number> = { red: 0, blue: 0, green: 0 };
    for (let i = start; i < endIdx; i++) {
      const w = drawWinColour(drawsOldestFirst[i]);
      if (w === 'red' || w === 'blue' || w === 'green') wc[w]++;
    }
    const sorted = [...COLS].sort((a, b) => wc[b] - wc[a]);
    const c1 = sorted[0];
    const c2 = sorted[1];
    return {
      signal: {
        ready: true,
        pickText: `Total Colour: ${c1.toUpperCase()} + ${c2.toUpperCase()}`,
        reason: `Top 2 colours in last 100 draws (${c1}: ${wc[c1]}, ${c2}: ${wc[c2]}).`,
        fallbackPrediction: c1,
      },
      payoutMultiplier: (d) => {
        const w = drawWinColour(d);
        return w === c1 || w === c2 ? 3.8 / 2 : 0;
      },
    };
  }

  const { counts } = ballStats(drawsOldestFirst, endIdx, 20);
  const ranked = Array.from({ length: 49 }, (_, i) => i + 1)
    .map((n) => ({ n, c: counts[n] }))
    .sort((a, b) => b.c - a.c || a.n - b.n);
  const hot5 = ranked.slice(0, 5).map((x) => x.n).sort((a, b) => a - b);
  return {
    signal: {
      ready: true,
      pickText: `Bet49 1-Ball Split: [${hot5.join(', ')}]`,
      reason: 'Top 5 hottest balls from last 20 draws.',
      fallbackPrediction: ballColourFallback(hot5[0]),
    },
    payoutMultiplier: (d) => {
      const balls = getBalls(d);
      const hits = balls.filter((b) => hot5.includes(b)).length;
      return hits * (7.8 / 5);
    },
  };
}

export function simulateStrategy5(
  key: StrategyKey,
  drawsNewestFirst: Draw[],
  bankrollStart: number,
  baseTicketInput: number,
  stakingMode: StakingMode
): SimResult {
  const meta = STRATEGIES_5.find((s) => s.key === key)!;
  const sixBallChrono = [...drawsNewestFirst]
    .filter((d) => getBalls(d).length === 6)
    .reverse();

  const baseTicket = snapBet9ja(Math.max(50, baseTicketInput));
  let bankroll = Math.max(500, bankrollStart);
  let peak = bankroll;
  let maxDD = 0;

  let bets = 0;
  let wins = 0;
  let losses = 0;
  let curW = 0;
  let curL = 0;
  let maxW = 0;
  let maxL = 0;
  let oscUnit = 1;
  let oscPnl = 0;

  const logs: SimRoundLog[] = [];

  function computeTicketStake(curBank: number): { ticket: number; label: string } {
    if (stakingMode === 'flat' || (stakingMode === 'best' && key === 'bet49')) {
      return { ticket: baseTicket, label: 'Flat' };
    }
    if (stakingMode === 'oscar' || (stakingMode === 'best' && key === 'hilo')) {
      const tick = Math.min(snapBet9ja(baseTicket * oscUnit), Math.max(50, Math.floor(curBank / meta.picksPerDraw)));
      return { ticket: tick, label: `Oscar ${oscUnit}u` };
    }
    if (key === 'betzero') {
      const step = curW % 4;
      const mult = Math.pow(1.1, step);
      return {
        ticket: snapBet9ja(baseTicket * mult),
        label: `Paroli ${step + 1}/4`,
      };
    }
    const ladder =
      key === 'rainbow'
        ? [1, 3]
        : key === 'hilo'
          ? [1, 2, 4]
          : key === 'totalcolour'
            ? [1, 2.5, 6]
            : [1, 2.5, 6.5];
    const stepIdx = curL % ladder.length;
    const rawTick = baseTicket * ladder[stepIdx];
    const maxAfford = Math.floor(curBank / meta.picksPerDraw / 50) * 50;
    const ticket = maxAfford >= 50 ? Math.min(maxAfford, snapBet9ja(rawTick)) : 0;
    return {
      ticket,
      label: `Step ${stepIdx + 1}/${ladder.length} (${ladder[stepIdx]}x)`,
    };
  }

  for (let i = 0; i < sixBallChrono.length; i++) {
    const draw = sixBallChrono[i];
    const { signal, payoutMultiplier } = evaluateStrategyAt(key, sixBallChrono, i);
    if (!signal.ready) continue;

    const { ticket, label } = computeTicketStake(bankroll);
    const totalStake = ticket * meta.picksPerDraw;
    if (ticket < 50 || totalStake > bankroll) continue;

    bets++;
    bankroll -= totalStake;
    const mult = payoutMultiplier(draw);
    const payout = totalStake * mult;
    bankroll += payout;
    const pnl = payout - totalStake;
    const won = pnl > 0;

    if (won) {
      wins++;
      curW++;
      curL = 0;
      maxW = Math.max(maxW, curW);
      oscPnl += pnl;
      if (oscPnl >= baseTicket * 0.8) {
        oscUnit = 1;
        oscPnl = 0;
      } else {
        oscUnit = Math.min(4, oscUnit + 1);
      }
    } else {
      losses++;
      curL++;
      curW = 0;
      maxL = Math.max(maxL, curL);
      oscPnl += pnl;
    }

    if (bankroll > peak) peak = bankroll;
    const dd = peak > 0 ? ((peak - bankroll) / peak) * 100 : 0;
    if (dd > maxDD) maxDD = dd;

    logs.push({
      periodId: draw.period_id,
      pickText: signal.pickText,
      stepLabel: label,
      totalStake,
      won,
      pnl,
      balance: bankroll,
    });
  }

  const nextEval = evaluateStrategyAt(key, sixBallChrono, sixBallChrono.length);
  const nextStake = computeTicketStake(bankroll);
  const nextTotalStake = nextEval.signal.ready ? nextStake.ticket * meta.picksPerDraw : 0;

  return {
    bets,
    wins,
    losses,
    winRate: bets > 0 ? (wins / bets) * 100 : 0,
    finalBankroll: bankroll,
    roiPct: ((bankroll - bankrollStart) / bankrollStart) * 100,
    maxDrawdownPct: maxDD,
    maxWinStreak: maxW,
    maxLossStreak: maxL,
    nextSignal: nextEval.signal,
    nextTotalStake,
    nextTicketStake: nextEval.signal.ready ? nextStake.ticket : 0,
    nextStepLabel: nextStake.label,
    logs: [...logs].reverse(),
  };
}
