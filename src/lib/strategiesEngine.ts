import type { Draw } from './types';

export type StrategyKey = string;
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
  metadata?: Record<string, unknown>;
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

export const STRATEGIES: StrategyMeta[] = [];

export function snapBet9ja(x: number): number {
  if (x <= 50) return 50;
  if (x < 62.5) return 50;
  if (x < 87.5) return 75;
  if (x < 125) return 100;
  return Math.max(100, Math.round(x / 50) * 50);
}

export function evaluateStrategyAt(
  _key: StrategyKey,
  _drawsOldestFirst: Draw[],
  _endIdx: number
): { signal: LivePickSignal; payoutMultiplier: (nextDraw: Draw) => number } {
  return {
    signal: {
      ready: false,
      pickText: 'No strategies configured yet',
      reason: 'Add your new strategies to activate live evaluation.',
    },
    payoutMultiplier: () => 0,
  };
}

export function simulateStrategy(
  _key: StrategyKey,
  _drawsNewestFirst: Draw[],
  bankrollStart: number,
  _baseTicketInput: number,
  _stakingMode: StakingMode
): SimResult {
  return {
    bets: 0,
    wins: 0,
    losses: 0,
    winRate: 0,
    finalBankroll: bankrollStart,
    roiPct: 0,
    maxDrawdownPct: 0,
    maxWinStreak: 0,
    maxLossStreak: 0,
    nextSignal: {
      ready: false,
      pickText: 'No strategies configured yet',
      reason: 'Add your new strategies to activate backtesting.',
    },
    nextTotalStake: 0,
    nextTicketStake: 0,
    nextStepLabel: '—',
    logs: [],
  };
}
