import { useMemo, useState } from 'react';
import { Activity, Flame, Play, Plus, ShieldAlert, Square, Target, Zap } from 'lucide-react';
import {
  computeSlipsNeeded,
  detectSequentialGaps,
  snapBet9jaStake,
  type DrawRecord,
} from '../lib/bet9jaDomain';
import { QUANT_STRATEGIES } from '../lib/strategiesCatalog';
import { type EngineConfig, type LeaderboardRow, type StakingEngineId } from '../lib/stakingEngines';
import { BallBadge, DrawBallsRow, ThreatBadge, WinColourBadge, fmtNgn } from '../components/BallBadges';

/* ───────────────────────── 1. PLAY HUB: LIVE PICKS ───────────────────────── */
export function LivePicksView({
  draws,
  oldestFirst,
  leaderboard,
  cfg,
  onSelectStrategy,
}: {
  draws: DrawRecord[];
  oldestFirst: DrawRecord[];
  leaderboard: LeaderboardRow[];
  cfg: EngineConfig;
  onSelectStrategy: (strategyId: string) => void;
}) {
  const [subTab, setSubTab] = useState<'signals' | 'compounding' | 'pulse' | 'recent'>('signals');
  const latestDraw = draws[0] ?? null;
  const nextDrawId = latestDraw && /^\d+$/.test(latestDraw.drawId) ? String(Number(latestDraw.drawId) + 1) : 'NEXT';

  const liveEvaluations = useMemo(() => {
    const endIdx = oldestFirst.length - 1;
    return leaderboard.map((row) => {
      const sig = endIdx >= 0 ? row.strategy.evaluate(oldestFirst, endIdx) : {
        ready: false,
        pickLabel: 'WAIT',
        detail: 'No draws loaded yet',
        effectiveOdds: row.strategy.effectiveOdds,
      };
      return { row, sig };
    });
  }, [leaderboard, oldestFirst]);

  const activeBets = liveEvaluations.filter((x) => x.sig.ready);
  const watchers = liveEvaluations.filter((x) => !x.sig.ready);

  // 49ja Pulse (Hot/Cold balls + Streaks + Gold 49 count in last 50)
  const pulse = useMemo(() => {
    const recent50 = draws.slice(0, 50);
    const freq = Array.from({ length: 50 }, (_, i) => ({ ball: i, count: 0 }));
    let gold49Hits = 0;
    for (const d of recent50) {
      if (d.hasGold49) gold49Hits++;
      for (const b of d.balls) freq[b].count++;
    }
    const ranked = freq.slice(1).sort((a, b) => b.count - a.count || a.ball - b.ball);

    let colStreakLen = 0;
    const topCol = draws[0]?.winningColour;
    for (const d of draws) {
      if (d.winningColour === topCol) colStreakLen++;
      else break;
    }
    let hmlStreakLen = 0;
    const topHml = draws[0]?.hml;
    for (const d of draws) {
      if (d.hml === topHml) hmlStreakLen++;
      else break;
    }

    return {
      hot: ranked.slice(0, 8),
      cold: [...ranked].reverse().slice(0, 8),
      gold49Hits,
      colStreak: topCol ? `${topCol} ×${colStreakLen}` : '—',
      hmlStreak: topHml ? `${topHml} ×${hmlStreakLen}` : '—',
    };
  }, [draws]);

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Live Picks for Draw #{nextDrawId}</h2>
          <p className="text-xs text-slate-400">
            {activeBets.length} Active BET signal(s) · {watchers.length} Near-Trigger Watchers
          </p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-[#0c1018] p-1 text-xs">
          {[
            ['signals', 'Active Signals & Watchers'],
            ['compounding', 'Quick Compounding Plan'],
            ['pulse', '49ja Pulse'],
            ['recent', 'Recent Live Draws'],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSubTab(id as typeof subTab)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                subTab === id ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'signals' && (
        <div className="space-y-4">
          {activeBets.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-8 text-center text-sm text-slate-400">
              No strategies are firing a confirmed BET on Draw #{nextDrawId} right now. Check the Watchers below.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {activeBets.map(({ row, sig }) => {
                const recStake = row.progression.nextStake;
                const slips = computeSlipsNeeded(recStake, cfg.perSlipCap);
                return (
                  <div key={row.strategy.id} className="rounded-xl border border-emerald-500/40 bg-[#0c1018] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                          <Zap className="h-3 w-3" /> BET NOW · #{nextDrawId}
                        </span>
                        <h3 className="mt-1.5 font-bold text-white">{row.strategy.name}</h3>
                        <p className="text-xs text-slate-400">{row.strategy.marketName} @ <span className="mono-num text-amber-300">{sig.effectiveOdds.toFixed(2)}</span></p>
                      </div>
                      <ThreatBadge level={row.threatLevel} />
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-[#06080d] p-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] uppercase text-slate-500">Exact Pick to Stake</div>
                        <div className="mono-num text-base font-extrabold text-amber-300">{sig.pickLabel}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{sig.detail}</div>
                      </div>
                      {sig.targetBalls && <DrawBallsRow balls={sig.targetBalls} size="md" />}
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded-lg bg-slate-900/70 p-2">
                        <div className="text-[10px] text-slate-500">Recovery Step</div>
                        <div className="mono-num font-bold text-white">
                          Step {row.progression.currentLossStreak + 1}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/70 p-2">
                        <div className="text-[10px] text-slate-500">Next Stake</div>
                        <div className="mono-num font-bold text-emerald-400">{fmtNgn(recStake)}</div>
                      </div>
                      <div className="rounded-lg bg-slate-900/70 p-2">
                        <div className="text-[10px] text-slate-500">Slips Needed</div>
                        <div className="mono-num font-bold text-white">
                          {slips} slip{slips > 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => onSelectStrategy(row.strategy.id)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-800/80 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      Open Strategy Deep-Dive →
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Watchers */}
          <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Near-Trigger Watchers (WAIT)</h3>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {watchers.map(({ row, sig }) => (
                <div key={row.strategy.id} className="rounded-lg border border-slate-800 bg-[#06080d] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-200">{row.strategy.name}</span>
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">WAIT</span>
                  </div>
                  <div className="mono-num mt-1 text-slate-300">{sig.pickLabel}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{sig.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'compounding' && (
        <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
          <div className="border-b border-slate-800 p-4">
            <h3 className="font-bold text-white">Quick Compounding Plan (Live Wallet % Stakes)</h3>
            <p className="text-xs text-slate-400">Optimal safe % within DD guard (16.5% Bet Zero 2 / 28.5% others) & ₦1,000,000 slip splits</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-400 uppercase">
                <tr>
                  <th className="px-4 py-3">Strategy</th>
                  <th className="px-4 py-3">Chosen %</th>
                  <th className="px-4 py-3">Live Bank</th>
                  <th className="px-4 py-3">Next Stake</th>
                  <th className="px-4 py-3">₦1M Slips</th>
                  <th className="px-4 py-3">Max DD</th>
                  <th className="px-4 py-3">Sim ROI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {leaderboard.map((r) => (
                  <tr key={r.strategy.id} className="hover:bg-slate-900/50">
                    <td className="px-4 py-3 font-semibold text-white">{r.strategy.name}</td>
                    <td className="px-4 py-3 mono-num text-amber-300 font-bold">{r.compounding.chosenPct}%</td>
                    <td className="px-4 py-3 mono-num">{fmtNgn(r.compounding.activeBank)}</td>
                    <td className="px-4 py-3 mono-num font-bold text-emerald-400">{fmtNgn(r.compounding.nextStake)}</td>
                    <td className="px-4 py-3 mono-num">{r.compounding.nextSlips}</td>
                    <td className="px-4 py-3 mono-num text-rose-400">{r.compounding.maxDrawdownPct.toFixed(1)}%</td>
                    <td className={`px-4 py-3 mono-num font-bold ${r.compounding.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {r.compounding.roiPct >= 0 ? '+' : ''}{r.compounding.roiPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'pulse' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 space-y-3">
            <h3 className="font-bold text-white flex items-center gap-2"><Flame className="h-4 w-4 text-amber-400" /> Hot Balls (Last 50 Draws)</h3>
            <div className="flex flex-wrap gap-2">
              {pulse.hot.map((h) => (
                <div key={h.ball} className="flex flex-col items-center gap-1 rounded-lg border border-slate-800 bg-[#06080d] p-2">
                  <BallBadge ball={h.ball} />
                  <span className="mono-num text-[10px] text-slate-400">{h.count}×</span>
                </div>
              ))}
            </div>
            <h3 className="pt-2 font-bold text-white">Coldest Balls (Last 50 Draws)</h3>
            <div className="flex flex-wrap gap-2">
              {pulse.cold.map((c) => (
                <div key={c.ball} className="flex flex-col items-center gap-1 rounded-lg border border-slate-800 bg-[#06080d] p-2">
                  <BallBadge ball={c.ball} />
                  <span className="mono-num text-[10px] text-slate-400">{c.count}×</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 space-y-3">
            <h3 className="font-bold text-white flex items-center gap-2"><Activity className="h-4 w-4 text-emerald-400" /> Live Market Streaks & Gold 49</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#06080d] p-3">
                <div className="text-slate-400">Winning Colour Streak</div>
                <div className="mono-num mt-1 text-lg font-bold text-white">{pulse.colStreak}</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#06080d] p-3">
                <div className="text-slate-400">HML Streak</div>
                <div className="mono-num mt-1 text-lg font-bold text-white">{pulse.hmlStreak}</div>
              </div>
              <div className="col-span-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                <div className="text-amber-300 font-semibold">Gold Ball #49 Tracker (Last 50)</div>
                <div className="mono-num mt-1 text-sm text-amber-200">
                  Appeared {pulse.gold49Hits} times ({((pulse.gold49Hits / Math.max(1, Math.min(50, draws.length))) * 100).toFixed(1)}%) — strictly excluded from Red/Green/Blue counts.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'recent' && (
        <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-400 uppercase">
                <tr>
                  <th className="px-4 py-3">Draw ID</th>
                  <th className="px-4 py-3">6 Sorted Balls</th>
                  <th className="px-4 py-3">Sum / HML</th>
                  <th className="px-4 py-3">R / G / B</th>
                  <th className="px-4 py-3">Winner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {draws.slice(0, 30).map((d) => (
                  <tr key={d.drawId} className="hover:bg-slate-900/50">
                    <td className="px-4 py-2.5 mono-num text-slate-300">#{d.drawId}</td>
                    <td className="px-4 py-2.5"><DrawBallsRow balls={d.balls} /></td>
                    <td className="px-4 py-2.5 mono-num">{d.sum} <span className="text-slate-400">({d.hml})</span></td>
                    <td className="px-4 py-2.5 mono-num text-slate-400">{d.redCount}/{d.greenCount}/{d.blueCount}{d.hasGold49 ? ' ★49' : ''}</td>
                    <td className="px-4 py-2.5"><WinColourBadge colour={d.winningColour} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── 2. PLAY HUB: LIVE P&L & GOAL ───────────────────────── */
export function LivePnlGoalView({
  leaderboard,
  cfg,
}: {
  leaderboard: LeaderboardRow[];
  cfg: EngineConfig;
}) {
  const [dailyGoal, setDailyGoal] = useState(5000);
  const [selectedStyle, setSelectedStyle] = useState<StakingEngineId>('compounding');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0c1018] p-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Target className="h-5 w-5 text-emerald-400" /> Live P&L vs. Session Goal
          </h2>
          <p className="text-xs text-slate-400">Real-time profit & drawdown tracking across all 5 staking styles</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="text-slate-400">
            Session Goal (₦):
            <input
              type="number"
              value={dailyGoal}
              onChange={(e) => setDailyGoal(Math.max(100, Number(e.target.value) || 100))}
              className="mono-num ml-2 w-28 rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white"
            />
          </label>
          <select
            value={selectedStyle}
            onChange={(e) => setSelectedStyle(e.target.value as StakingEngineId)}
            className="rounded-lg border border-slate-700 bg-[#06080d] px-3 py-1.5 text-white"
          >
            <option value="flat">1. Flat Stake</option>
            <option value="progression">2. Recovery Progression</option>
            <option value="compounding">3. Compounding (% Wallet)</option>
            <option value="max_win">4. Max-Win Optimizer</option>
            <option value="turbo">5. Turbo Growth Mode</option>
          </select>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {leaderboard.map((row) => {
          const eng =
            selectedStyle === 'flat'
              ? row.flat
              : selectedStyle === 'progression'
                ? row.progression
                : selectedStyle === 'compounding'
                  ? row.compounding
                  : selectedStyle === 'max_win'
                    ? row.maxWin
                    : row.turbo;

          const progressPct = Math.max(0, Math.min(100, (eng.netProfit / dailyGoal) * 100));
          return (
            <div key={row.strategy.id} className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-white text-sm">{row.strategy.name}</h3>
                  <p className="text-[11px] text-slate-400">{eng.subLabel}</p>
                </div>
                <ThreatBadge level={row.threatLevel} />
              </div>

              <div className="flex items-baseline justify-between">
                <span className={`mono-num text-xl font-extrabold ${eng.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {eng.netProfit >= 0 ? '+' : ''}{fmtNgn(eng.netProfit)}
                </span>
                <span className="mono-num text-xs text-slate-400">
                  Equity: {fmtNgn(eng.finalEquity)}
                </span>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Goal Progress ({fmtNgn(dailyGoal)})</span>
                  <span className="mono-num">{progressPct.toFixed(0)}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-all ${eng.netProfit >= dailyGoal ? 'bg-emerald-400' : 'bg-blue-500'}`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] pt-1">
                <div className="rounded bg-[#06080d] p-2">
                  <span className="text-slate-500 block">Win Rate</span>
                  <span className="mono-num font-bold text-white">{eng.winRate.toFixed(1)}%</span>
                </div>
                <div className="rounded bg-[#06080d] p-2">
                  <span className="text-slate-500 block">Max DD</span>
                  <span className="mono-num font-bold text-rose-400">{eng.maxDrawdownPct.toFixed(1)}%</span>
                </div>
                <div className="rounded bg-[#06080d] p-2">
                  <span className="text-slate-500 block">Next Bet</span>
                  <span className="mono-num font-bold text-emerald-400">{fmtNgn(eng.nextStake)}</span>
                </div>
              </div>
              {cfg.vaultLockPct > 0 && eng.vaultLocked > 0 && (
                <div className="text-[11px] text-amber-300">Vault Locked: {fmtNgn(eng.vaultLocked)}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────────────── 3. DAY SESSION HUB ───────────────────────── */
export interface SessionTrade {
  id: string;
  drawId: string;
  strategyName: string;
  pickLabel: string;
  stake: number;
  odds: number;
  won: boolean;
  pnl: number;
  time: string;
}

export interface DaySessionRecord {
  id: string;
  name: string;
  status: 'LIVE' | 'ARCHIVED';
  startBank: number;
  profitTarget: number;
  autoStop: boolean;
  strategyFilter: string;
  stakingMode: StakingEngineId;
  trades: SessionTrade[];
  createdAt: string;
}

export function DaySessionView({
  draws,
  oldestFirst,
  sessions,
  onSaveSessions,
  cfg,
}: {
  draws: DrawRecord[];
  oldestFirst: DrawRecord[];
  sessions: DaySessionRecord[];
  onSaveSessions: (next: DaySessionRecord[]) => void;
  cfg: EngineConfig;
}) {
  const [targetInput, setTargetInput] = useState(5000);
  const [autoStop, setAutoStop] = useState(true);
  const [stratFilter, setStratFilter] = useState('ALL');
  const [stakingMode, setStakingMode] = useState<StakingEngineId>('progression');

  const activeSession = sessions.find((s) => s.status === 'LIVE') ?? null;
  const gapAudit = useMemo(() => detectSequentialGaps(draws.slice(0, 500)), [draws]);

  function startSession() {
    const newSess: DaySessionRecord = {
      id: String(Date.now()),
      name: `Session ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      status: 'LIVE',
      startBank: cfg.bankroll,
      profitTarget: targetInput,
      autoStop,
      strategyFilter: stratFilter,
      stakingMode,
      trades: [],
      createdAt: new Date().toISOString(),
    };
    const archivedPrev = sessions.map((s) => ({ ...s, status: 'ARCHIVED' as const }));
    onSaveSessions([newSess, ...archivedPrev]);
  }

  function archiveActive() {
    onSaveSessions(sessions.map((s) => (s.status === 'LIVE' ? { ...s, status: 'ARCHIVED' } : s)));
  }

  function logLatestSignalOutcome(strategyId: string) {
    if (!activeSession || oldestFirst.length < 2) return;
    const strat = QUANT_STRATEGIES.find((s) => s.id === strategyId);
    if (!strat) return;
    const sig = strat.evaluate(oldestFirst, oldestFirst.length - 2);
    const targetDraw = oldestFirst[oldestFirst.length - 1];
    const stake = snapBet9jaStake(cfg.baseBet);
    const won = strat.isWin(targetDraw, sig);
    const pnl = won ? stake * (sig.effectiveOdds - 1) : -stake;

    const trade: SessionTrade = {
      id: String(Date.now()),
      drawId: targetDraw.drawId,
      strategyName: strat.name,
      pickLabel: sig.pickLabel,
      stake,
      odds: sig.effectiveOdds,
      won,
      pnl,
      time: new Date().toLocaleTimeString(),
    };

    const currentPnl = activeSession.trades.reduce((a, b) => a + b.pnl, 0) + pnl;
    const hitTarget = activeSession.autoStop && currentPnl >= activeSession.profitTarget;

    onSaveSessions(
      sessions.map((s) =>
        s.id === activeSession.id
          ? { ...s, trades: [trade, ...s.trades], status: hitTarget ? 'ARCHIVED' : 'LIVE' }
          : s
      )
    );
  }

  const activePnl = activeSession ? activeSession.trades.reduce((a, b) => a + b.pnl, 0) : 0;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Session Launcher */}
        <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 space-y-3">
          <h2 className="font-bold text-white">Day Session Manager</h2>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="text-slate-400">
              Profit Target (₦)
              <input
                type="number"
                value={targetInput}
                onChange={(e) => setTargetInput(Math.max(100, Number(e.target.value) || 100))}
                className="mono-num mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white"
              />
            </label>
            <label className="text-slate-400">
              Staking Mode
              <select
                value={stakingMode}
                onChange={(e) => setStakingMode(e.target.value as StakingEngineId)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2 py-1.5 text-white"
              >
                <option value="flat">Flat</option>
                <option value="progression">Progression</option>
                <option value="compounding">Compounding</option>
                <option value="max_win">Max-Win</option>
                <option value="turbo">Turbo</option>
              </select>
            </label>
          </div>

          <label className="block text-xs text-slate-400">
            Strategy Filter
            <select
              value={stratFilter}
              onChange={(e) => setStratFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white"
            >
              <option value="ALL">All Strategies</option>
              {QUANT_STRATEGIES.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={autoStop} onChange={(e) => setAutoStop(e.target.checked)} />
            Auto-stop & archive session when profit target hits
          </label>

          <div className="flex gap-2 pt-1">
            <button onClick={startSession} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 py-2 text-xs font-bold text-white">
              <Play className="h-3.5 w-3.5" /> Start New Session
            </button>
            {activeSession && (
              <button onClick={archiveActive} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300">
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
            )}
          </div>
        </div>

        {/* Active Session Status */}
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-[#0c1018] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-white">{activeSession ? activeSession.name : 'No Active Live Session'}</h3>
              <p className="text-xs text-slate-400">
                Sequential Draw Continuity (Last 500): <span className="mono-num text-emerald-400">{gapAudit.continuityPct.toFixed(1)}%</span> ({gapAudit.gapCount} missing gap(s))
              </p>
            </div>
            {activeSession && (
              <div className="text-right">
                <div className={`mono-num text-xl font-extrabold ${activePnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {activePnl >= 0 ? '+' : ''}{fmtNgn(activePnl)}
                </div>
                <div className="text-[11px] text-slate-400">Target: {fmtNgn(activeSession.profitTarget)}</div>
              </div>
            )}
          </div>

          {activeSession ? (
            <>
              <div className="flex flex-wrap gap-2 pt-1">
                {QUANT_STRATEGIES.filter((s) => activeSession.strategyFilter === 'ALL' || s.id === activeSession.strategyFilter).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => logLatestSignalOutcome(s.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <Plus className="h-3 w-3 text-emerald-400" /> Record Latest ({s.name.split('·')[0].trim()})
                  </button>
                ))}
              </div>
              <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-800 bg-[#06080d]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 uppercase">
                    <tr><th className="px-3 py-2">Draw</th><th className="px-3 py-2">Strategy</th><th className="px-3 py-2">Pick</th><th className="px-3 py-2">Stake</th><th className="px-3 py-2">P&L</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {activeSession.trades.map((t) => (
                      <tr key={t.id}>
                        <td className="px-3 py-2 mono-num">#{t.drawId}</td>
                        <td className="px-3 py-2">{t.strategyName}</td>
                        <td className="px-3 py-2 mono-num">{t.pickLabel}</td>
                        <td className="px-3 py-2 mono-num">{fmtNgn(t.stake)}</td>
                        <td className={`px-3 py-2 mono-num font-bold ${t.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{t.pnl >= 0 ? '+' : ''}{fmtNgn(t.pnl)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-[#06080d] p-6 text-center text-xs text-slate-500">
              Start a session on the left to record live trades against incoming draws and enforce auto-stop profit discipline.
            </div>
          )}
        </div>
      </div>

      {/* Archived Sessions */}
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4">
        <h3 className="mb-3 font-bold text-white text-sm flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-400" /> Archived Sessions ({sessions.filter((s) => s.status === 'ARCHIVED').length})
        </h3>
        <div className="grid gap-3 md:grid-cols-3">
          {sessions.filter((s) => s.status === 'ARCHIVED').slice(0, 6).map((s) => {
            const net = s.trades.reduce((a, b) => a + b.pnl, 0);
            return (
              <div key={s.id} className="rounded-lg border border-slate-800 bg-[#06080d] p-3 text-xs">
                <div className="font-semibold text-slate-200">{s.name}</div>
                <div className="text-slate-500 mt-0.5">{s.trades.length} trades · Mode: {s.stakingMode}</div>
                <div className={`mono-num mt-1.5 text-sm font-bold ${net >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {net >= 0 ? '+' : ''}{fmtNgn(net)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
