import { useMemo, useState } from 'react';
import { Award, BookOpen, Calculator, Layers, ShieldAlert, TrendingUp } from 'lucide-react';
import { computeSlipsNeeded, snapBet9jaStake, type DrawRecord } from '../lib/bet9jaDomain';
import { QUANT_STRATEGIES } from '../lib/strategiesCatalog';
import {
  type EngineConfig,
  type EngineResult,
  type LeaderboardRow,
  type StakingEngineId,
  runCompoundingEngine,
  runPresetPercentSweep,
} from '../lib/stakingEngines';
import EquityCurveChart from '../components/EquityCurveChart';
import { ThreatBadge, fmtNgn } from '../components/BallBadges';

/* ───────────────────────── 1. LEADERBOARD VIEW ───────────────────────── */
export function LeaderboardView({
  leaderboard,
  onInspectStrategy,
}: {
  leaderboard: LeaderboardRow[];
  onInspectStrategy: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-400" /> Quantitative Strategy Leaderboard
          </h2>
          <p className="text-xs text-slate-400">
            Composite score blends Flat ROI, Win %, Recovery Net Profit, Max Loss Streak &amp; DD penalties, scaled by sample reliability min(1, rounds/150).
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-3">Rank / Score</th>
                <th className="px-4 py-3">Strategy &amp; Odds</th>
                <th className="px-4 py-3">Win Rate</th>
                <th className="px-4 py-3">Flat ROI</th>
                <th className="px-4 py-3">Progression Net</th>
                <th className="px-4 py-3">Compounding</th>
                <th className="px-4 py-3">Max-Win Net</th>
                <th className="px-4 py-3">Turbo Net</th>
                <th className="px-4 py-3">₦100k Threat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {leaderboard.map((r, idx) => (
                <tr
                  key={r.strategy.id}
                  onClick={() => onInspectStrategy(r.strategy.id)}
                  className="cursor-pointer hover:bg-slate-900/60 transition"
                >
                  <td className="px-4 py-3">
                    <span className="mono-num font-bold text-amber-300">#{idx + 1}</span>
                    <div className="mono-num text-[11px] text-slate-400">Score {r.compositeScore.toFixed(1)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-white">{r.strategy.name}</div>
                    <div className="text-[11px] text-slate-400">{r.strategy.marketName} @ {r.strategy.effectiveOdds.toFixed(2)}</div>
                  </td>
                  <td className="px-4 py-3 mono-num">
                    <span className="font-bold text-white">{r.flat.winRate.toFixed(1)}%</span>
                    <div className="text-[10px] text-slate-500">{r.flat.trades} trades · {r.flat.maxLossStreak}L max</div>
                  </td>
                  <td className={`px-4 py-3 mono-num font-bold ${r.flat.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {r.flat.roiPct >= 0 ? '+' : ''}{r.flat.roiPct.toFixed(1)}%
                  </td>
                  <td className={`px-4 py-3 mono-num font-bold ${r.progression.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {r.progression.netProfit >= 0 ? '+' : ''}{fmtNgn(r.progression.netProfit)}
                    <div className="text-[10px] font-normal text-slate-500">DD {r.progression.maxDrawdownPct.toFixed(1)}%</div>
                  </td>
                  <td className={`px-4 py-3 mono-num font-bold ${r.compounding.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {r.compounding.roiPct >= 0 ? '+' : ''}{r.compounding.roiPct.toFixed(1)}%
                    <div className="text-[10px] font-normal text-amber-300">{r.compounding.chosenPct}% wallet</div>
                  </td>
                  <td className={`px-4 py-3 mono-num font-bold ${r.maxWin.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {r.maxWin.netProfit >= 0 ? '+' : ''}{fmtNgn(r.maxWin.netProfit)}
                  </td>
                  <td className={`px-4 py-3 mono-num font-bold ${r.turbo.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {r.turbo.netProfit >= 0 ? '+' : ''}{fmtNgn(r.turbo.netProfit)}
                  </td>
                  <td className="px-4 py-3">
                    <ThreatBadge level={r.threatLevel} exposure={r.normalizedMaxExposure} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── 2. STRATEGY GUIDE VIEW ───────────────────────── */
export function StrategyGuideView({
  leaderboard,
  selectedId,
  onSelectId,
  cfg,
  onOpen12PctCalc,
}: {
  leaderboard: LeaderboardRow[];
  selectedId: string;
  onSelectId: (id: string) => void;
  cfg: EngineConfig;
  onOpen12PctCalc: (id: string) => void;
}) {
  const [activeEngine, setActiveEngine] = useState<StakingEngineId>('compounding');
  const row = leaderboard.find((r) => r.strategy.id === selectedId) ?? leaderboard[0];
  if (!row) return null;

  const cards: { id: StakingEngineId; title: string; res: EngineResult }[] = [
    { id: 'flat', title: '1. Flat Stake', res: row.flat },
    { id: 'progression', title: '2. Recovery Progression', res: row.progression },
    { id: 'compounding', title: `3. Compounding (${row.compounding.chosenPct}%)`, res: row.compounding },
    { id: 'max_win', title: '4. Max-Win Optimizer', res: row.maxWin },
    { id: 'turbo', title: '5. Turbo Growth Mode', res: row.turbo },
  ];

  const currentRes = cards.find((c) => c.id === activeEngine)?.res ?? row.compounding;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-400" />
            <select
              value={row.strategy.id}
              onChange={(e) => onSelectId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#06080d] px-3 py-1.5 text-sm font-bold text-white"
            >
              {leaderboard.map((l) => (
                <option key={l.strategy.id} value={l.strategy.id}>{l.strategy.name}</option>
              ))}
            </select>
          </div>
          <p className="text-xs text-slate-400">{row.strategy.plainGuide}</p>
          <p className="text-xs text-amber-300">Example: {row.strategy.exampleTrade}</p>
        </div>
        <button
          onClick={() => onOpen12PctCalc(row.strategy.id)}
          className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shrink-0"
        >
          Open in 12% Wallet Calculator →
        </button>
      </div>

      {/* 5 Staking Style Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => {
          const active = c.id === activeEngine;
          return (
            <button
              key={c.id}
              onClick={() => setActiveEngine(c.id)}
              className={`text-left rounded-xl border p-3.5 transition ${
                active ? 'border-blue-500 bg-blue-500/10' : 'border-slate-800 bg-[#0c1018] hover:border-slate-700'
              }`}
            >
              <div className="text-[11px] font-bold text-slate-400">{c.title}</div>
              <div className="text-[10px] text-slate-500 truncate">{c.res.subLabel}</div>
              <div className={`mono-num mt-2 text-lg font-extrabold ${c.res.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {c.res.netProfit >= 0 ? '+' : ''}{fmtNgn(c.res.netProfit)}
              </div>
              <div className="mono-num mt-1 flex justify-between text-[10px] text-slate-400">
                <span>ROI {c.res.roiPct.toFixed(1)}%</span>
                <span className="text-rose-400">DD {c.res.maxDrawdownPct.toFixed(1)}%</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* D3.js Equity Curve */}
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4">
        <EquityCurveChart data={currentRes.equityCurve} startBankroll={cfg.bankroll} />
      </div>

      {/* Draw-by-Draw Ledger */}
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
        <div className="border-b border-slate-800 p-4 flex justify-between items-center">
          <h3 className="font-bold text-white text-sm">Draw-by-Draw Execution Ledger ({currentRes.subLabel})</h3>
          <span className="mono-num text-xs text-slate-400">Showing latest 120 of {currentRes.ledger.length} trades</span>
        </div>
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400 uppercase sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Draw</th>
                <th className="px-4 py-2.5">Pick &amp; Rule</th>
                <th className="px-4 py-2.5">Stake (Slips)</th>
                <th className="px-4 py-2.5">Result</th>
                <th className="px-4 py-2.5">P&amp;L</th>
                <th className="px-4 py-2.5">Total Equity</th>
                <th className="px-4 py-2.5">DD%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {currentRes.ledger.slice(0, 120).map((t, idx) => (
                <tr key={`${t.drawId}-${idx}`} className="hover:bg-slate-900/50">
                  <td className="px-4 py-2 mono-num text-slate-300">#{t.drawId}</td>
                  <td className="px-4 py-2"><span className="mono-num text-slate-200">{t.pickLabel}</span> <span className="text-[10px] text-slate-500 ml-1">({t.stepNote})</span></td>
                  <td className="px-4 py-2 mono-num">{fmtNgn(t.stake)} {t.slipsNeeded > 1 ? <span className="text-amber-300">({t.slipsNeeded}×1M)</span> : ''}</td>
                  <td className={`px-4 py-2 font-bold ${t.won ? 'text-emerald-400' : 'text-rose-400'}`}>{t.won ? 'WIN' : 'LOSS'}</td>
                  <td className={`px-4 py-2 mono-num font-bold ${t.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{t.pnl >= 0 ? '+' : ''}{fmtNgn(t.pnl)}</td>
                  <td className="px-4 py-2 mono-num text-white">{fmtNgn(t.totalEquity)}</td>
                  <td className="px-4 py-2 mono-num text-rose-400">{t.drawdownPct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── 3. CAPITAL & STAKES VIEW ───────────────────────── */
export function CapitalStakesView({ cfg }: { cfg: EngineConfig }) {
  const [odds, setOdds] = useState(1.31);
  const [base, setBase] = useState(cfg.baseBet);
  const [target, setTarget] = useState(cfg.targetProfit);
  const [shield, setShield] = useState(true);

  const steps = useMemo(() => {
    const out: { step: number; stake: number; slips: number; cumRisk: number; winProfit: number; survivalCapital: number }[] = [];
    let cumLoss = 0;
    for (let s = 1; s <= 12; s++) {
      let stake = s === 1 ? snapBet9jaStake(base) : snapBet9jaStake((cumLoss + target) / Math.max(0.15, odds - 1), true);
      if (shield && s > 1) {
        const cap = Math.min(cfg.bankroll * 0.12, cfg.bankroll * 0.10);
        stake = Math.min(stake, Math.max(50, snapBet9jaStake(cap)));
      }
      cumLoss += stake;
      const winProfit = stake * (odds - 1) - (cumLoss - stake);
      out.push({
        step: s,
        stake,
        slips: computeSlipsNeeded(stake, cfg.perSlipCap),
        cumRisk: cumLoss,
        winProfit,
        survivalCapital: cumLoss,
      });
    }
    return out;
  }, [odds, base, target, shield, cfg.bankroll, cfg.perSlipCap]);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-400" /> Recovery Progression &amp; Capital Survival Table
            </h2>
            <p className="text-xs text-slate-400">Snapped strictly to Bet9ja stake ladder (₦50, ₦75, ₦100, +₦50) with ₦1,000,000 multi-slip counts</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {[
              ['Bet Zero 2 (1.31)', 1.31],
              ['HML (1.95)', 1.95],
              ['Rainbow 2+ (2.35)', 2.35],
              ['Win Colour (2.85)', 2.85],
              ['Dragon 15 (7.50)', 7.5],
            ].map(([lbl, val]) => (
              <button
                key={String(lbl)}
                onClick={() => setOdds(Number(val))}
                className={`rounded-lg px-2.5 py-1.5 font-semibold border ${odds === val ? 'border-blue-500 bg-blue-600/20 text-blue-300' : 'border-slate-700 bg-[#06080d] text-slate-400'}`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <label className="text-slate-400">Odds <input type="number" step="0.01" value={odds} onChange={(e) => setOdds(Math.max(1.05, Number(e.target.value) || 1.31))} className="mono-num mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white" /></label>
          <label className="text-slate-400">Base Stake (₦) <input type="number" step="50" value={base} onChange={(e) => setBase(Math.max(50, Number(e.target.value) || 50))} className="mono-num mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white" /></label>
          <label className="text-slate-400">Target Profit (₦) <input type="number" step="50" value={target} onChange={(e) => setTarget(Math.max(0, Number(e.target.value) || 0))} className="mono-num mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white" /></label>
          <label className="flex items-center gap-2 pt-5 text-slate-200 cursor-pointer">
            <input type="checkbox" checked={shield} onChange={(e) => setShield(e.target.checked)} />
            Smart Shield Cap (10% Bank)
          </label>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-900 text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3">Loss Step</th>
              <th className="px-4 py-3">Stake Required</th>
              <th className="px-4 py-3">₦1M Slips</th>
              <th className="px-4 py-3">Cumulative Exposure</th>
              <th className="px-4 py-3">Net Cycle Profit if Won</th>
              <th className="px-4 py-3">vs Your {fmtNgn(cfg.bankroll)}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {steps.map((s) => (
              <tr key={s.step} className="hover:bg-slate-900/50">
                <td className="px-4 py-2.5 font-bold text-white">Step {s.step}</td>
                <td className="px-4 py-2.5 mono-num font-bold text-amber-300">{fmtNgn(s.stake)}</td>
                <td className="px-4 py-2.5 mono-num">{s.slips}</td>
                <td className="px-4 py-2.5 mono-num text-rose-400">{fmtNgn(s.cumRisk)}</td>
                <td className={`px-4 py-2.5 mono-num font-bold ${s.winProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{s.winProfit >= 0 ? '+' : ''}{fmtNgn(s.winProfit)}</td>
                <td className="px-4 py-2.5">
                  {s.cumRisk <= cfg.bankroll ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">SURVIVES</span>
                  ) : (
                    <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">EXCEEDS BANK</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ───────────────────────── 4. SNOWBALL LAB (12% RULE + SNOWBALL + MATRIX + AUDIT) ───────────────────────── */
export function SnowballLabView({
  oldestFirst,
  leaderboard,
  cfg,
  initialStrategyId,
}: {
  oldestFirst: DrawRecord[];
  leaderboard: LeaderboardRow[];
  cfg: EngineConfig;
  initialStrategyId: string;
}) {
  const [labTab, setLabTab] = useState<'wallet_calc' | 'snowball' | 'matrix' | 'audit'>('wallet_calc');
  const [stratId, setStratId] = useState(initialStrategyId || QUANT_STRATEGIES[0].id);
  const [startCap, setStartCap] = useState(cfg.bankroll);
  const [walletPct, setWalletPct] = useState(12);
  const [drawWindow, setDrawWindow] = useState(300);

  // Cycle Snowball state
  const [snowMode, setSnowMode] = useState<'trade_window' | 'daily' | 'loss_reset'>('trade_window');
  const [cycleLen, setCycleLen] = useState(10);
  const [reinvestPct, setReinvestPct] = useState(65);

  const strategy = QUANT_STRATEGIES.find((s) => s.id === stratId) ?? QUANT_STRATEGIES[0];
  const windowDraws = useMemo(() => (drawWindow > 0 ? oldestFirst.slice(-drawWindow) : oldestFirst), [oldestFirst, drawWindow]);
  const calcCfg: EngineConfig = useMemo(() => ({ ...cfg, bankroll: startCap }), [cfg, startCap]);

  const customRun = useMemo(() => runCompoundingEngine(strategy, windowDraws, calcCfg, walletPct), [strategy, windowDraws, calcCfg, walletPct]);
  const sweepRows = useMemo(() => runPresetPercentSweep(strategy, windowDraws, calcCfg), [strategy, windowDraws, calcCfg]);

  // Cycle Snowball simulation
  const snowballSim = useMemo(() => {
    const flatBase = runCompoundingEngine(strategy, windowDraws, calcCfg, strategy.isDragon ? 2 : 10);
    let bank = startCap;
    let locked = 0;
    let cycleProfit = 0;
    const curve = [{ idx: 0, drawId: 'START', equity: startCap }];
    const trades = [...flatBase.ledger].reverse(); // chronological

    trades.forEach((t, idx) => {
      const stake = snapBet9jaStake((bank * (strategy.isDragon ? 2 : 10)) / 100);
      const pnl = t.won ? stake * (t.odds - 1) : -stake;
      bank += pnl;
      cycleProfit += pnl;

      const triggerReset =
        (snowMode === 'trade_window' && (idx + 1) % cycleLen === 0) ||
        (snowMode === 'daily' && (idx + 1) % 24 === 0) ||
        (snowMode === 'loss_reset' && !t.won);

      if (triggerReset && cycleProfit > 0) {
        const keepInBank = (cycleProfit * reinvestPct) / 100;
        const moveToVault = cycleProfit - keepInBank;
        bank -= moveToVault;
        locked += moveToVault;
        cycleProfit = 0;
      } else if (triggerReset && cycleProfit < 0) {
        cycleProfit = 0;
      }
      curve.push({ idx: idx + 1, drawId: t.drawId, equity: bank + locked });
    });

    return { finalEquity: bank + locked, activeBank: bank, vaultLocked: locked, curve };
  }, [strategy, windowDraws, calcCfg, startCap, snowMode, cycleLen, reinvestPct]);

  // Pre/Post-Win Loss Audit
  const winLossAudit = useMemo(() => {
    const ledgerChron = [...customRun.ledger].reverse();
    let afterWinTotal = 0, afterWinHits = 0;
    let afterLossTotal = 0, afterLossHits = 0;
    for (let i = 1; i < ledgerChron.length; i++) {
      if (ledgerChron[i - 1].won) {
        afterWinTotal++;
        if (ledgerChron[i].won) afterWinHits++;
      } else {
        afterLossTotal++;
        if (ledgerChron[i].won) afterLossHits++;
      }
    }
    return {
      afterWinRate: afterWinTotal ? (afterWinHits / afterWinTotal) * 100 : 0,
      afterWinTotal,
      afterLossRate: afterLossTotal ? (afterLossHits / afterLossTotal) * 100 : 0,
      afterLossTotal,
    };
  }, [customRun.ledger]);

  return (
    <div className="space-y-5">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Calculator className="h-5 w-5 text-emerald-400" /> Snowball Lab &amp; Wallet % Calculator
          </h2>
          <p className="text-xs text-slate-400">Test the 12% Rule, sweep custom wallet percentages, build Snowball vaults, and inspect loss clustering</p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-[#0c1018] p-1 text-xs">
          {[
            ['wallet_calc', 'Wallet % Calculator (12% Rule)'],
            ['snowball', 'Cycle Snowball'],
            ['matrix', 'All-Strategy Matrix'],
            ['audit', 'Pre/Post-Win Loss Audit'],
          ].map(([id, lbl]) => (
            <button
              key={id}
              onClick={() => setLabTab(id as typeof labTab)}
              className={`rounded-lg px-3 py-1.5 font-semibold ${labTab === id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Strategy & Capital Bar */}
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <label className="text-slate-400">
          Strategy
          <select value={stratId} onChange={(e) => { setStratId(e.target.value); const s = QUANT_STRATEGIES.find(x => x.id === e.target.value); if (s?.isDragon) setWalletPct(2); else setWalletPct(12); }} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white">
            {QUANT_STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-slate-400">
          Starting Capital (₦)
          <input type="number" step="1000" value={startCap} onChange={(e) => setStartCap(Math.max(500, Number(e.target.value) || 500))} className="mono-num mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white" />
        </label>
        <label className="text-slate-400">
          Wallet % ({walletPct}%)
          <input type="number" min="0.05" max="50" step="0.25" value={walletPct} onChange={(e) => setWalletPct(Math.min(50, Math.max(0.05, Number(e.target.value) || 1)))} className="mono-num mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white" />
        </label>
        <label className="text-slate-400">
          Draw Window
          <select value={drawWindow} onChange={(e) => setDrawWindow(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white">
            <option value={100}>Last 100 Draws</option>
            <option value={300}>Last 300 Draws</option>
            <option value={500}>Last 500 Draws</option>
            <option value={0}>All Loaded Draws ({oldestFirst.length})</option>
          </select>
        </label>
      </div>

      {labTab === 'wallet_calc' && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {[
              ['Opening Stake', fmtNgn(snapBet9jaStake((startCap * walletPct) / 100)), 'text-white'],
              ['Next Stake', fmtNgn(customRun.nextStake), 'text-amber-300'],
              ['₦1M Slips', `${customRun.nextSlips} slip(s)`, 'text-white'],
              ['Final Equity', fmtNgn(customRun.finalEquity), 'text-emerald-400'],
              ['Net P&L', `${customRun.netProfit >= 0 ? '+' : ''}${fmtNgn(customRun.netProfit)}`, customRun.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'],
              ['ROI %', `${customRun.roiPct >= 0 ? '+' : ''}${customRun.roiPct.toFixed(1)}%`, customRun.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'],
              ['Max DD %', `${customRun.maxDrawdownPct.toFixed(1)}%`, 'text-rose-400'],
              ['Max Loss Streak', `${customRun.maxLossStreak}L`, 'text-amber-300'],
            ].map(([lbl, val, col]) => (
              <div key={String(lbl)} className="rounded-xl border border-slate-800 bg-[#0c1018] p-3">
                <div className="text-[10px] uppercase text-slate-500">{lbl}</div>
                <div className={`mono-num mt-1 text-sm font-bold ${col}`}>{val}</div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4">
            <EquityCurveChart data={customRun.equityCurve} startBankroll={startCap} />
          </div>

          {/* Preset % Comparison Table */}
          <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
            <div className="border-b border-slate-800 p-4">
              <h3 className="font-bold text-white text-sm">Preset Wallet % Sweeper (Safe vs Bust Guard)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-slate-400 uppercase">
                  <tr><th className="px-4 py-2.5">%</th><th className="px-4 py-2.5">Opening</th><th className="px-4 py-2.5">Next Stake (Slips)</th><th className="px-4 py-2.5">Final Equity</th><th className="px-4 py-2.5">ROI%</th><th className="px-4 py-2.5">Max DD</th><th className="px-4 py-2.5">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {sweepRows.map((s) => (
                    <tr key={s.pct} onClick={() => setWalletPct(s.pct)} className={`cursor-pointer hover:bg-slate-900/60 ${s.pct === walletPct ? 'bg-blue-500/10' : ''}`}>
                      <td className="px-4 py-2 mono-num font-bold text-amber-300">{s.pct}%</td>
                      <td className="px-4 py-2 mono-num">{fmtNgn(s.openingStake)}</td>
                      <td className="px-4 py-2 mono-num">{fmtNgn(s.nextStake)} ({s.slipsNeeded})</td>
                      <td className="px-4 py-2 mono-num text-white">{fmtNgn(s.finalEquity)}</td>
                      <td className={`px-4 py-2 mono-num font-bold ${s.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{s.roiPct >= 0 ? '+' : ''}{s.roiPct.toFixed(1)}%</td>
                      <td className="px-4 py-2 mono-num text-rose-400">{s.maxDrawdownPct.toFixed(1)}%</td>
                      <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${s.status === 'SAFE' ? 'bg-emerald-500/15 text-emerald-300' : s.status === 'HIGH DD' ? 'bg-amber-500/15 text-amber-300' : 'bg-rose-500/20 text-rose-300'}`}>{s.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Full Trade-by-Trade Execution Ledger */}
          <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
            <div className="border-b border-slate-800 p-4 font-bold text-sm text-white">Trade-by-Trade Execution Ledger ({walletPct}% Wallet)</div>
            <div className="max-h-72 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-slate-400 uppercase sticky top-0">
                  <tr><th className="px-4 py-2">Draw</th><th className="px-4 py-2">Pick</th><th className="px-4 py-2">Stake</th><th className="px-4 py-2">Result</th><th className="px-4 py-2">P&amp;L</th><th className="px-4 py-2">Equity</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {customRun.ledger.slice(0, 100).map((t, i) => (
                    <tr key={`${t.drawId}-${i}`}>
                      <td className="px-4 py-2 mono-num">#{t.drawId}</td>
                      <td className="px-4 py-2 mono-num">{t.pickLabel}</td>
                      <td className="px-4 py-2 mono-num">{fmtNgn(t.stake)}</td>
                      <td className={`px-4 py-2 font-bold ${t.won ? 'text-emerald-400' : 'text-rose-400'}`}>{t.won ? 'WIN' : 'LOSS'}</td>
                      <td className={`px-4 py-2 mono-num ${t.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{t.pnl >= 0 ? '+' : ''}{fmtNgn(t.pnl)}</td>
                      <td className="px-4 py-2 mono-num text-white">{fmtNgn(t.totalEquity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {labTab === 'snowball' && (
        <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-5 space-y-4">
          <div className="grid sm:grid-cols-4 gap-3 text-xs">
            <label className="text-slate-400">
              Snowball Mode
              <select value={snowMode} onChange={(e) => setSnowMode(e.target.value as typeof snowMode)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white">
                <option value="trade_window">Trade Window (Every N Trades)</option>
                <option value="daily">Daily Cycle (~24 Draws)</option>
                <option value="loss_reset">Loss Reset / Lock Gains</option>
              </select>
            </label>
            <label className="text-slate-400">
              Window Length (N)
              <input type="number" min="3" max="50" value={cycleLen} onChange={(e) => setCycleLen(Math.max(3, Number(e.target.value) || 10))} className="mono-num mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white" />
            </label>
            <label className="text-slate-400">
              Reinvest Profit ({reinvestPct}%)
              <input type="range" min="10" max="100" step="5" value={reinvestPct} onChange={(e) => setReinvestPct(Number(e.target.value))} className="mt-2.5 w-full" />
            </label>
            <div className="flex items-end">
              <button onClick={() => { setReinvestPct(strategy.isTightVault ? 75 : 55); setCycleLen(10); }} className="w-full rounded-lg bg-emerald-600/20 border border-emerald-500/40 py-2 font-bold text-emerald-300">
                ⚡ Auto-Tune Safe Split
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg bg-[#06080d] border border-slate-800 p-3">
              <span className="text-slate-400">Active Trading Bank</span>
              <div className="mono-num text-xl font-bold text-white mt-1">{fmtNgn(snowballSim.activeBank)}</div>
            </div>
            <div className="rounded-lg bg-[#06080d] border border-slate-800 p-3">
              <span className="text-slate-400">Locked Vault Profit</span>
              <div className="mono-num text-xl font-bold text-amber-300 mt-1">{fmtNgn(snowballSim.vaultLocked)}</div>
            </div>
            <div className="rounded-lg bg-[#06080d] border border-slate-800 p-3">
              <span className="text-slate-400">Combined Snowball Equity</span>
              <div className="mono-num text-xl font-bold text-emerald-400 mt-1">{fmtNgn(snowballSim.finalEquity)}</div>
            </div>
          </div>

          <EquityCurveChart data={snowballSim.curve} startBankroll={startCap} />
        </div>
      )}

      {labTab === 'matrix' && (
        <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
          <div className="border-b border-slate-800 p-4 flex items-center gap-2 font-bold text-white text-sm">
            <Layers className="h-4 w-4 text-blue-400" /> All-Strategy × 5-Engine Matrix (ROI%)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-400 uppercase">
                <tr><th className="px-4 py-3">Strategy</th><th className="px-4 py-3">1. Flat</th><th className="px-4 py-3">2. Progression</th><th className="px-4 py-3">3. Compounding</th><th className="px-4 py-3">4. Max-Win</th><th className="px-4 py-3">5. Turbo</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {leaderboard.map((r) => (
                  <tr key={r.strategy.id}>
                    <td className="px-4 py-3 font-semibold text-white">{r.strategy.name}</td>
                    {[r.flat, r.progression, r.compounding, r.maxWin, r.turbo].map((e) => (
                      <td key={e.engineId} className={`px-4 py-3 mono-num font-bold ${e.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {e.roiPct >= 0 ? '+' : ''}{e.roiPct.toFixed(1)}%
                        <div className="text-[10px] font-normal text-slate-500">DD {e.maxDrawdownPct.toFixed(1)}%</div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {labTab === 'audit' && (
        <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-5 grid sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#06080d] p-4">
            <div className="text-xs text-slate-400 flex items-center gap-1.5"><TrendingUp className="h-4 w-4 text-emerald-400" /> Post-Win Hit Rate (Next Trade After a WIN)</div>
            <div className="mono-num text-2xl font-extrabold text-emerald-400 mt-2">{winLossAudit.afterWinRate.toFixed(1)}%</div>
            <div className="text-xs text-slate-500 mt-1">Sample: {winLossAudit.afterWinTotal} trades immediately following a win</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#06080d] p-4">
            <div className="text-xs text-slate-400">Post-Loss Recovery Hit Rate (Next Trade After a LOSS)</div>
            <div className="mono-num text-2xl font-extrabold text-amber-300 mt-2">{winLossAudit.afterLossRate.toFixed(1)}%</div>
            <div className="text-xs text-slate-500 mt-1">Sample: {winLossAudit.afterLossTotal} trades immediately following a loss</div>
          </div>
        </div>
      )}
    </div>
  );
}
