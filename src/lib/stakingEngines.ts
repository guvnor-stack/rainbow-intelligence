import { computeSlipsNeeded, snapBet9jaStake, type DrawRecord } from './bet9jaDomain';
import type { QuantStrategy, StrategySignal } from './strategiesCatalog';

export type StakingEngineId = 'flat' | 'progression' | 'compounding' | 'max_win' | 'turbo';

export interface EngineConfig {
  bankroll: number;          // Default 50,000
  baseBet: number;           // Default 100
  targetProfit: number;      // Default 100
  stopLoss: number;          // 0 = unlimited
  takeProfit: number;        // 0 = unlimited
  contiguousOnly: boolean;   // Skip non-contiguous draw jumps if true
  vaultLockPct: number;      // % of gain locked at 1.5x watermark (0 = off)
  perSlipCap: number;        // Default 1,000,000
  useSmartShield: boolean;   // Default true
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  bankroll: 50_000,
  baseBet: 100,
  targetProfit: 100,
  stopLoss: 0,
  takeProfit: 0,
  contiguousOnly: false,
  vaultLockPct: 0,
  perSlipCap: 1_000_000,
  useSmartShield: true,
};

export interface TradeRow {
  drawId: string;
  pickLabel: string;
  stake: number;
  slipsNeeded: number;
  odds: number;
  won: boolean;
  pnl: number;
  activeBank: number;
  vaultLocked: number;
  totalEquity: number;
  drawdownPct: number;
  stepNote: string;
}

export interface EngineResult {
  engineId: StakingEngineId;
  subLabel: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  finalEquity: number;
  activeBank: number;
  vaultLocked: number;
  netProfit: number;
  roiPct: number;
  maxDrawdownPct: number;
  maxLossStreak: number;
  maxStakeUsed: number;
  busted: boolean;
  nextStake: number;
  nextSlips: number;
  currentLossStreak: number;
  cumLoss: number;
  equityCurve: { idx: number; drawId: string; equity: number }[];
  ledger: TradeRow[];
}

interface SignalPair {
  drawIdx: number;
  targetDraw: DrawRecord;
  signal: StrategySignal;
  won: boolean;
}

function collectSignals(strategy: QuantStrategy, oldestFirst: DrawRecord[], contiguousOnly: boolean): SignalPair[] {
  const out: SignalPair[] = [];
  for (let i = 0; i < oldestFirst.length - 1; i++) {
    if (contiguousOnly) {
      const a = Number(oldestFirst[i].drawId);
      const b = Number(oldestFirst[i + 1].drawId);
      if (Number.isFinite(a) && Number.isFinite(b) && b - a !== 1) continue;
    }
    const signal = strategy.evaluate(oldestFirst, i);
    if (!signal.ready) continue;
    const targetDraw = oldestFirst[i + 1];
    out.push({ drawIdx: i, targetDraw, signal, won: strategy.isWin(targetDraw, signal) });
  }
  return out;
}

function smartShieldFactors(ddPct: number): { recFactor: number; profFactor: number } {
  if (ddPct <= 5) return { recFactor: 1.0, profFactor: 1.0 };
  if (ddPct <= 15) return { recFactor: 0.65, profFactor: 0.50 };
  if (ddPct <= 30) return { recFactor: 0.40, profFactor: 0.25 };
  return { recFactor: 0.20, profFactor: 0.0 };
}

function simulateCustomRule(
  strategy: QuantStrategy,
  pairs: SignalPair[],
  cfg: EngineConfig,
  engineId: StakingEngineId,
  subLabel: string,
  stakeSelector: (ctx: {
    activeBank: number;
    peakEquity: number;
    ddPct: number;
    lossStreak: number;
    winStreak: number;
    cumLoss: number;
    lastWon: boolean | null;
    recentWins: number[]; // last 20 trades (1/0)
    stepIdx: number;
    oscarProfit: number;
    odds: number;
  }) => { stake: number; stepNote: string; nextStepIdx?: number; nextOscarProfit?: number }
): EngineResult {
  let activeBank = cfg.bankroll;
  let vaultLocked = 0;
  let watermark = cfg.bankroll * 1.5;
  let peakEquity = cfg.bankroll;
  let maxDrawdownPct = 0;
  let wins = 0;
  let losses = 0;
  let lossStreak = 0;
  let winStreak = 0;
  let maxLossStreak = 0;
  let cumLoss = 0;
  let maxStakeUsed = 0;
  let busted = false;
  let lastWon: boolean | null = null;
  let stepIdx = 0;
  let oscarProfit = 0;
  const recentWins: number[] = [];

  const ledger: TradeRow[] = [];
  const equityCurve: { idx: number; drawId: string; equity: number }[] = [
    { idx: 0, drawId: pairs[0]?.targetDraw.drawId ?? 'START', equity: cfg.bankroll },
  ];

  for (let i = 0; i < pairs.length; i++) {
    const totalNow = activeBank + vaultLocked;
    if (cfg.stopLoss > 0 && totalNow <= cfg.bankroll - cfg.stopLoss) break;
    if (cfg.takeProfit > 0 && totalNow >= cfg.bankroll + cfg.takeProfit) break;
    if (activeBank < 50) {
      busted = true;
      break;
    }

    const p = pairs[i];
    const ddPct = peakEquity > 0 ? Math.max(0, ((peakEquity - totalNow) / peakEquity) * 100) : 0;

    const sel = stakeSelector({
      activeBank,
      peakEquity,
      ddPct,
      lossStreak,
      winStreak,
      cumLoss,
      lastWon,
      recentWins,
      stepIdx,
      oscarProfit,
      odds: p.signal.effectiveOdds,
    });

    if (sel.nextStepIdx !== undefined) stepIdx = sel.nextStepIdx;
    if (sel.nextOscarProfit !== undefined) oscarProfit = sel.nextOscarProfit;

    let stake = snapBet9jaStake(sel.stake);
    if (stake > activeBank) {
      stake = Math.floor(activeBank / 50) * 50;
      if (stake < 50) {
        busted = true;
        break;
      }
    }

    maxStakeUsed = Math.max(maxStakeUsed, stake);
    const slipsNeeded = computeSlipsNeeded(stake, cfg.perSlipCap);
    const pnl = p.won ? stake * (p.signal.effectiveOdds - 1) : -stake;
    activeBank += pnl;

    if (p.won) {
      wins++;
      winStreak++;
      lossStreak = 0;
      cumLoss = 0;
      recentWins.push(1);
    } else {
      losses++;
      lossStreak++;
      winStreak = 0;
      cumLoss += stake;
      maxLossStreak = Math.max(maxLossStreak, lossStreak);
      recentWins.push(0);
    }
    if (recentWins.length > 20) recentWins.shift();
    lastWon = p.won;

    // Profit Vault Locking at 1.5x watermark
    if (cfg.vaultLockPct > 0 && activeBank >= watermark) {
      const gain = activeBank - cfg.bankroll;
      if (gain > 0) {
        const lockAmt = (gain * cfg.vaultLockPct) / 100;
        activeBank -= lockAmt;
        vaultLocked += lockAmt;
        watermark = activeBank * 1.5;
      }
    }

    const totalAfter = activeBank + vaultLocked;
    peakEquity = Math.max(peakEquity, totalAfter);
    const ddAfter = peakEquity > 0 ? ((peakEquity - totalAfter) / peakEquity) * 100 : 0;
    maxDrawdownPct = Math.max(maxDrawdownPct, ddAfter);

    equityCurve.push({ idx: i + 1, drawId: p.targetDraw.drawId, equity: totalAfter });
    ledger.push({
      drawId: p.targetDraw.drawId,
      pickLabel: p.signal.pickLabel,
      stake,
      slipsNeeded,
      odds: p.signal.effectiveOdds,
      won: p.won,
      pnl,
      activeBank,
      vaultLocked,
      totalEquity: totalAfter,
      drawdownPct: ddAfter,
      stepNote: sel.stepNote,
    });
  }

  // Compute Next Stake preview for upcoming live draw
  const totalEnd = activeBank + vaultLocked;
  const endDd = peakEquity > 0 ? Math.max(0, ((peakEquity - totalEnd) / peakEquity) * 100) : 0;
  const nextSel = stakeSelector({
    activeBank,
    peakEquity,
    ddPct: endDd,
    lossStreak,
    winStreak,
    cumLoss,
    lastWon,
    recentWins,
    stepIdx,
    oscarProfit,
    odds: strategy.effectiveOdds,
  });
  const nextStake = activeBank >= 50 ? Math.min(Math.floor(activeBank / 50) * 50, snapBet9jaStake(nextSel.stake)) : 0;

  return {
    engineId,
    subLabel,
    trades: wins + losses,
    wins,
    losses,
    winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0,
    finalEquity: totalEnd,
    activeBank,
    vaultLocked,
    netProfit: totalEnd - cfg.bankroll,
    roiPct: cfg.bankroll > 0 ? ((totalEnd - cfg.bankroll) / cfg.bankroll) * 100 : 0,
    maxDrawdownPct,
    maxLossStreak,
    maxStakeUsed,
    busted,
    nextStake,
    nextSlips: computeSlipsNeeded(nextStake, cfg.perSlipCap),
    currentLossStreak: lossStreak,
    cumLoss,
    equityCurve,
    ledger: ledger.reverse(), // newest first for UI tables
  };
}

// ENGINE 1: Flat Stake
export function runFlatEngine(strategy: QuantStrategy, oldestFirst: DrawRecord[], cfg: EngineConfig): EngineResult {
  const pairs = collectSignals(strategy, oldestFirst, cfg.contiguousOnly);
  const flatStake = snapBet9jaStake(cfg.baseBet);
  return simulateCustomRule(strategy, pairs, cfg, 'flat', `Flat ₦${flatStake}`, () => ({
    stake: flatStake,
    stepNote: 'Flat',
  }));
}

// ENGINE 2: Recovery Progression (Smart Shield / Uncapped / Tiered Dragon 15)
export function runProgressionEngine(strategy: QuantStrategy, oldestFirst: DrawRecord[], cfg: EngineConfig): EngineResult {
  const pairs = collectSignals(strategy, oldestFirst, cfg.contiguousOnly);
  const label = strategy.isDragon
    ? 'Tiered Dragon 15 (Max 6x)'
    : cfg.useSmartShield
      ? 'Smart Shield Progression'
      : 'Uncapped Recovery';

  return simulateCustomRule(strategy, pairs, cfg, 'progression', label, ({ activeBank, ddPct, cumLoss, lossStreak, odds }) => {
    if (cumLoss <= 0) return { stake: snapBet9jaStake(cfg.baseBet), stepNote: 'Step 1 (Base)' };

    if (strategy.isDragon) {
      const mult = Math.min(6, 1 + Math.floor(lossStreak / 2));
      return { stake: snapBet9jaStake(cfg.baseBet * mult, true), stepNote: `Dragon ${mult}x` };
    }

    const factors = cfg.useSmartShield ? smartShieldFactors(ddPct) : { recFactor: 1, profFactor: 1 };
    const needed = (cumLoss * factors.recFactor + cfg.targetProfit * factors.profFactor) / Math.max(0.15, odds - 1);
    let stake = snapBet9jaStake(needed, true);

    if (cfg.useSmartShield) {
      const shieldCap = Math.min(activeBank * 0.12, cfg.bankroll * 0.10);
      stake = Math.max(50, Math.min(stake, snapBet9jaStake(shieldCap)));
    }
    return { stake, stepNote: `Rec Step ${lossStreak + 1}` };
  });
}

// ENGINE 3: Compounding (% of Wallet) with DD Guard Sweep
export function runCompoundingEngine(
  strategy: QuantStrategy,
  oldestFirst: DrawRecord[],
  cfg: EngineConfig,
  fixedPct?: number
): EngineResult & { chosenPct: number } {
  const pairs = collectSignals(strategy, oldestFirst, cfg.contiguousOnly);
  const ddCap = strategy.isTightVault ? 16.5 : 28.5;

  const grid = fixedPct !== undefined
    ? [fixedPct]
    : strategy.isDragon
      ? [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8, 10, 12]
      : strategy.isTightVault
        ? [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]
        : [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22];

  let best: (EngineResult & { chosenPct: number }) | null = null;
  let fallback: (EngineResult & { chosenPct: number }) | null = null;

  for (const pct of grid) {
    const res = simulateCustomRule(strategy, pairs, cfg, 'compounding', `${pct}% of Wallet`, ({ activeBank }) => ({
      stake: snapBet9jaStake((activeBank * pct) / 100),
      stepNote: `${pct}% Wallet`,
    }));
    const candidate = { ...res, chosenPct: pct };
    if (!fallback || candidate.finalEquity > fallback.finalEquity) fallback = candidate;
    if (!candidate.busted && candidate.maxDrawdownPct <= ddCap) {
      if (!best || candidate.roiPct > best.roiPct) best = candidate;
    }
  }
  return best ?? fallback!;
}

// ENGINE 4: Max-Win Optimizer (Evaluates 8 bounded curves inside DD cap)
export function runMaxWinOptimizer(strategy: QuantStrategy, oldestFirst: DrawRecord[], cfg: EngineConfig): EngineResult {
  const pairs = collectSignals(strategy, oldestFirst, cfg.contiguousOnly);
  const ddCap = strategy.isTightVault ? 16.5 : 28.5;
  const basePct = strategy.isDragon ? 1.5 : strategy.isTightVault ? 10 : 5;

  const variants: { name: string; fn: Parameters<typeof simulateCustomRule>[5] }[] = [
    {
      name: 'Smart Bounce',
      fn: ({ activeBank, ddPct, lossStreak }) => {
        const mult = ddPct > 12 ? 0.6 : lossStreak === 1 ? 1.4 : lossStreak >= 2 ? 0.8 : 1.0;
        return { stake: Math.min(activeBank * 0.14, ((activeBank * basePct) / 100) * mult), stepNote: 'Smart Bounce' };
      },
    },
    {
      name: 'Win-Streak Booster',
      fn: ({ activeBank, winStreak }) => {
        const mult = 1 + Math.min(4, winStreak) * 0.35;
        return { stake: ((activeBank * basePct) / 100) * mult, stepNote: `WinBoost x${mult.toFixed(2)}` };
      },
    },
    {
      name: '1-3-2-6 Win Ladder',
      fn: ({ activeBank, lastWon, stepIdx }) => {
        const seq = [1, 3, 2, 6];
        const idx = lastWon ? (stepIdx + 1) % seq.length : 0;
        const unit = (activeBank * (basePct * 0.5)) / 100;
        return { stake: unit * seq[idx], stepNote: `1-3-2-6 [${seq[idx]}u]`, nextStepIdx: idx };
      },
    },
    {
      name: '1-2-3-5 Win Ladder',
      fn: ({ activeBank, lastWon, stepIdx }) => {
        const seq = [1, 2, 3, 5];
        const idx = lastWon ? (stepIdx + 1) % seq.length : 0;
        const unit = (activeBank * (basePct * 0.5)) / 100;
        return { stake: unit * seq[idx], stepNote: `1-2-3-5 [${seq[idx]}u]`, nextStepIdx: idx };
      },
    },
    {
      name: 'House-Money Cushion',
      fn: ({ activeBank }) => {
        const house = Math.max(0, activeBank - cfg.bankroll);
        return { stake: ((cfg.bankroll * basePct) / 100) + house * 0.12, stepNote: 'House Cushion' };
      },
    },
    {
      name: "Oscar's Grind",
      fn: ({ activeBank, lastWon, oscarProfit, stepIdx }) => {
        const unit = Math.max(50, snapBet9jaStake((activeBank * 2) / 100));
        let nextProf = lastWon === null ? 0 : oscarProfit + (lastWon ? stepIdx * unit : -stepIdx * unit);
        let nextUnits = 1;
        if (nextProf >= unit) { nextProf = 0; nextUnits = 1; }
        else if (lastWon) nextUnits = Math.min(4, (stepIdx || 1) + 1);
        else nextUnits = stepIdx || 1;
        return { stake: unit * nextUnits, stepNote: `Oscar ${nextUnits}u`, nextStepIdx: nextUnits, nextOscarProfit: nextProf };
      },
    },
    {
      name: 'Drawdown Ratchet',
      fn: ({ activeBank, ddPct }) => {
        const scale = ddPct < 3 ? 1.3 : ddPct < 10 ? 1.0 : 0.5;
        return { stake: ((activeBank * basePct) / 100) * scale, stepNote: `Ratchet ${scale}x` };
      },
    },
    {
      name: 'Regime Adapt',
      fn: ({ activeBank, recentWins }) => {
        const wr = recentWins.length >= 5 ? recentWins.reduce((a, b) => a + b, 0) / recentWins.length : 0.5;
        const mult = wr > 0.65 ? 1.4 : wr < 0.40 ? 0.6 : 1.0;
        return { stake: ((activeBank * basePct) / 100) * mult, stepNote: `Regime ${mult}x` };
      },
    },
  ];

  let best: EngineResult | null = null;
  let fallback: EngineResult | null = null;
  for (const v of variants) {
    const res = simulateCustomRule(strategy, pairs, cfg, 'max_win', v.name, v.fn);
    if (!fallback || res.netProfit > fallback.netProfit) fallback = res;
    if (!res.busted && res.maxDrawdownPct <= ddCap && res.netProfit > 0) {
      if (!best || res.netProfit > best.netProfit) best = res;
    }
  }
  return best ?? fallback!;
}

// ENGINE 5: Turbo Growth Mode (Aggressive High-Velocity Equity Expansion)
export function runTurboEngine(strategy: QuantStrategy, oldestFirst: DrawRecord[], cfg: EngineConfig): EngineResult {
  const pairs = collectSignals(strategy, oldestFirst, cfg.contiguousOnly);
  const highPct = strategy.isDragon ? 4 : strategy.isTightVault ? 18 : 12;

  const variants: { name: string; fn: Parameters<typeof simulateCustomRule>[5] }[] = [
    {
      name: 'Turbo Equity Rebound',
      fn: ({ activeBank, lossStreak }) => {
        const mult = lossStreak === 1 ? 1.8 : lossStreak === 0 ? 1.2 : 0.7;
        return { stake: ((activeBank * highPct) / 100) * mult, stepNote: 'Turbo Rebound' };
      },
    },
    {
      name: 'Peak-Blitz Ratchet',
      fn: ({ activeBank, winStreak }) => {
        const mult = 1 + Math.min(5, winStreak) * 0.5;
        return { stake: ((activeBank * highPct) / 100) * mult, stepNote: `Blitz x${mult.toFixed(1)}` };
      },
    },
    {
      name: '3-Gear Regime Turbo',
      fn: ({ activeBank, recentWins }) => {
        const wr = recentWins.length >= 4 ? recentWins.reduce((a, b) => a + b, 0) / recentWins.length : 0.5;
        const pct = wr >= 0.70 ? highPct * 1.5 : wr >= 0.50 ? highPct : highPct * 0.5;
        return { stake: (activeBank * pct) / 100, stepNote: `Gear ${pct.toFixed(1)}%` };
      },
    },
  ];

  let best: EngineResult | null = null;
  for (const v of variants) {
    const res = simulateCustomRule(strategy, pairs, cfg, 'turbo', v.name, v.fn);
    if (!best || res.finalEquity > best.finalEquity) best = res;
  }
  return best!;
}

// Wallet % Compounding Sweeper (2%–25% or 0.25%–12% for Dragon)
export function runPresetPercentSweep(strategy: QuantStrategy, oldestFirst: DrawRecord[], cfg: EngineConfig) {
  const presets = strategy.isDragon
    ? [0.25, 0.5, 1, 2, 3, 4, 6, 8, 10, 12]
    : [2, 4, 6, 8, 10, 12, 15, 18, 20, 25];
  const ddGuard = strategy.isTightVault ? 16.5 : 28.5;

  return presets.map((pct) => {
    const res = runCompoundingEngine(strategy, oldestFirst, cfg, pct);
    const safe = !res.busted && res.maxDrawdownPct <= ddGuard;
    return {
      pct,
      openingStake: snapBet9jaStake((cfg.bankroll * pct) / 100),
      nextStake: res.nextStake,
      slipsNeeded: res.nextSlips,
      finalEquity: res.finalEquity,
      netProfit: res.netProfit,
      roiPct: res.roiPct,
      maxDrawdownPct: res.maxDrawdownPct,
      maxLossStreak: res.maxLossStreak,
      status: res.busted ? 'BUSTED' : safe ? 'SAFE' : 'HIGH DD',
    };
  });
}

// Composite Leaderboard & >₦100k Threat Gauge
export interface LeaderboardRow {
  strategy: QuantStrategy;
  flat: EngineResult;
  progression: EngineResult;
  compounding: EngineResult & { chosenPct: number };
  maxWin: EngineResult;
  turbo: EngineResult;
  compositeScore: number;
  normalizedMaxExposure: number;
  threatLevel: 'SAFE' | 'WATCH' | 'DANGER';
}

export function buildLeaderboard(strategies: QuantStrategy[], oldestFirst: DrawRecord[], cfg: EngineConfig): LeaderboardRow[] {
  const rows: LeaderboardRow[] = strategies.map((strategy) => {
    const flat = runFlatEngine(strategy, oldestFirst, cfg);
    const progression = runProgressionEngine(strategy, oldestFirst, cfg);
    const compounding = runCompoundingEngine(strategy, oldestFirst, cfg);
    const maxWin = runMaxWinOptimizer(strategy, oldestFirst, cfg);
    const turbo = runTurboEngine(strategy, oldestFirst, cfg);

    // Sample reliability factor min(1, roundsPlayed / 150)
    const reliability = Math.min(1, flat.trades / 150);
    const rawScore =
      (flat.roiPct * 1.4) +
      (flat.winRate * 0.45) +
      ((progression.netProfit / Math.max(1, cfg.bankroll)) * 35) -
      (flat.maxLossStreak * 3.5) -
      (progression.maxDrawdownPct * 0.8);
    const compositeScore = Math.max(0, rawScore * reliability);

    // Normalized >₦100k Threat Alert at ₦100 base bet
    const normCfg: EngineConfig = { ...cfg, baseBet: 100, targetProfit: 100, useSmartShield: false };
    const rawProg = runProgressionEngine(strategy, oldestFirst, normCfg);
    const normalizedMaxExposure = Math.max(rawProg.maxStakeUsed, progression.nextStake);

    let threatLevel: 'SAFE' | 'WATCH' | 'DANGER' = 'SAFE';
    if (normalizedMaxExposure > 100_000) threatLevel = 'DANGER';
    else if (normalizedMaxExposure > 40_000 || progression.currentLossStreak >= 3) threatLevel = 'WATCH';

    return {
      strategy,
      flat,
      progression,
      compounding,
      maxWin,
      turbo,
      compositeScore,
      normalizedMaxExposure,
      threatLevel,
    };
  });

  return rows.sort((a, b) => b.compositeScore - a.compositeScore);
}
