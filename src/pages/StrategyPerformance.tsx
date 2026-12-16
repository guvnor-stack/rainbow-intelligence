import { useMemo, useState } from 'react';
import { LineChart, ShieldAlert, Trophy } from 'lucide-react';
import { useDraws, useSignals } from '@/lib/hooks';
import { signalAccuracy } from '@/lib/analytics';
import {
  STRATEGIES,
  simulateStrategy,
  type StakingMode,
  type StrategyKey,
} from '@/lib/strategiesEngine';
import { EmptyState, LiveBadge, PageHeader, StatCard } from '@/components/ui';

function fmtN(n: number) {
  return `₦${Math.round(n).toLocaleString('en-NG')}`;
}

export default function StrategyPerformance() {
  const { draws, loading } = useDraws(1000);
  const { signals } = useSignals();

  const [bankroll, setBankroll] = useState(50000);
  const [baseBet, setBaseBet] = useState(100);
  const [stakingMode, setStakingMode] = useState<StakingMode>('best');
  const [selectedKey, setSelectedKey] = useState<StrategyKey>(STRATEGIES[0]?.key ?? '');

  const results = useMemo(() => {
    return STRATEGIES.map((meta) => ({
      meta,
      sim: simulateStrategy(meta.key, draws, bankroll, baseBet, stakingMode),
    }));
  }, [draws, bankroll, baseBet, stakingMode]);

  const activeEntry = results.find((r) => r.meta.key === selectedKey) ?? results[0] ?? null;
  const acc = signalAccuracy(signals);

  return (
    <div>
      <PageHeader
        title="Strategies & Staking Engine"
        subtitle="Backtest strategies and staking plans across verified draws saved in Supabase"
        right={<LiveBadge label={`${draws.length} verified draws`} />}
      />

      <div className="card mb-5 grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Bankroll (₦)
          </label>
          <input
            type="number"
            min={500}
            step={500}
            className="input-dark"
            value={bankroll}
            onChange={(e) => setBankroll(Math.max(500, Number(e.target.value) || 500))}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Base Stake / Ticket (₦50+)
          </label>
          <input
            type="number"
            min={50}
            step={50}
            className="input-dark"
            value={baseBet}
            onChange={(e) => setBaseBet(Math.max(50, Number(e.target.value) || 50))}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Staking Approach
          </label>
          <select
            className="input-dark"
            value={stakingMode}
            onChange={(e) => setStakingMode(e.target.value as StakingMode)}
          >
            <option value="best">Best Fit per Strategy</option>
            <option value="cycle">Capped Cycle Progression</option>
            <option value="oscar">Oscar&apos;s Grind (Conservative)</option>
            <option value="flat">Flat Staking (Lowest Bleed)</option>
          </select>
        </div>
      </div>

      {!activeEntry ? (
        <EmptyState message="All previous strategies have been removed. Send your new strategies prompt next and they will appear here with full backtesting and staking!" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard
              label="Selected Strategy"
              value={activeEntry.meta.game}
              sub={activeEntry.meta.oddsLabel}
            />
            <StatCard
              label="Simulated Win Rate"
              value={loading ? '...' : `${activeEntry.sim.winRate.toFixed(1)}%`}
              sub={`${activeEntry.sim.wins}W / ${activeEntry.sim.losses}L`}
              accent="text-emerald-400"
            />
            <StatCard
              label="Simulated Balance"
              value={fmtN(activeEntry.sim.finalBankroll)}
              sub={`ROI: ${activeEntry.sim.roiPct >= 0 ? '+' : ''}${activeEntry.sim.roiPct.toFixed(1)}% · Max DD ${activeEntry.sim.maxDrawdownPct.toFixed(1)}%`}
              accent={activeEntry.sim.roiPct >= 0 ? 'text-emerald-400' : 'text-amber-400'}
            />
            <StatCard
              label="Live Signals Tracked"
              value={acc.winRate === null ? '—' : `${acc.winRate.toFixed(1)}%`}
              sub={`${acc.resolved} resolved · ${acc.pending} pending`}
            />
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {results.map(({ meta, sim }) => {
              const isSelected = meta.key === selectedKey;
              const recUnit = Math.max(50, Math.round((bankroll * meta.unitPctOfBankroll) / 50) * 50);
              const maxCycleRisk = recUnit * meta.maxCycleUnits;
              return (
                <div
                  key={meta.key}
                  onClick={() => setSelectedKey(meta.key)}
                  className={`card cursor-pointer p-4 transition ${
                    isSelected ? '!border-blue-500/70 ring-1 ring-blue-500/40' : 'hover:border-ink-600'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
                        {meta.cycleWinPct}% Target
                      </span>
                      <span className="text-xs font-semibold text-blue-400">{meta.game}</span>
                    </div>
                    <span className="font-mono text-xs text-slate-400">{meta.oddsLabel}</span>
                  </div>

                  <h3 className="mt-2 font-display text-base font-semibold text-white">{meta.name}</h3>
                  <p className="mt-1 text-xs text-slate-400">{meta.ruleSummary}</p>

                  <div className="mt-3 rounded-xl border border-ink-700/80 bg-ink-950/60 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Next Draw Signal
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          sim.nextSignal.ready
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-slate-700/50 text-slate-400'
                        }`}
                      >
                        {sim.nextSignal.ready ? `BET NOW · ${sim.nextStepLabel}` : 'WAIT'}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs font-semibold text-amber-300">
                      {sim.nextSignal.pickText}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{sim.nextSignal.reason}</p>
                    {sim.nextSignal.ready && (
                      <p className="mt-1.5 text-xs font-semibold text-emerald-400">
                        Suggested Stake: {fmtN(sim.nextTotalStake)}
                        {meta.picksPerDraw > 1
                          ? ` (${fmtN(sim.nextTicketStake)} × ${meta.picksPerDraw} tickets)`
                          : ''}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 space-y-1 text-[11px] text-slate-300">
                    <p>
                      <b className="text-white">Best Staking:</b> {meta.bestStakingLabel}
                    </p>
                    <p className="text-slate-400">{meta.stakingSummary}</p>
                    <p className="pt-1 font-mono text-slate-400">
                      Rec. 1u: <b className="text-white">{fmtN(recUnit)}</b> · Max Cycle Risk:{' '}
                      <b className="text-amber-400">{fmtN(maxCycleRisk)}</b> · Backtest:{' '}
                      <b className={sim.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {sim.roiPct >= 0 ? '+' : ''}
                        {sim.roiPct.toFixed(1)}%
                      </b>{' '}
                      ({sim.wins}W/{sim.losses}L)
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
                <LineChart className="h-4 w-4 text-blue-400" />
                Backtest Ledger — {activeEntry.meta.game}: {activeEntry.meta.name}
              </h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                Max Streaks: {activeEntry.sim.maxWinStreak}W / {activeEntry.sim.maxLossStreak}L
              </span>
            </div>

            {activeEntry.sim.logs.length === 0 ? (
              <EmptyState message="Need at least 20 verified 6-ball draws in Supabase to backtest this strategy." />
            ) : (
              <div className="max-h-80 overflow-x-auto overflow-y-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-ink-700/60 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-2">Period</th>
                      <th className="px-3 py-2">Pick &amp; Step</th>
                      <th className="px-3 py-2">Stake</th>
                      <th className="px-3 py-2">Result</th>
                      <th className="px-3 py-2">P/L</th>
                      <th className="px-3 py-2">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeEntry.sim.logs.slice(0, 100).map((r) => (
                      <tr key={r.periodId} className="border-b border-ink-800/60 last:border-0">
                        <td className="px-3 py-2 font-mono text-slate-300">#{r.periodId}</td>
                        <td className="px-3 py-2">
                          <span className="text-slate-200">{r.pickText}</span>
                          <span className="ml-2 text-[10px] text-blue-400">{r.stepLabel}</span>
                        </td>
                        <td className="px-3 py-2 font-mono">{fmtN(r.totalStake)}</td>
                        <td className={`px-3 py-2 font-bold ${r.won ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {r.won ? 'WIN' : 'LOSS'}
                        </td>
                        <td className={`px-3 py-2 font-mono ${r.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {r.pnl >= 0 ? '+' : ''}
                          {fmtN(r.pnl)}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-200">{fmtN(r.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-3 text-xs leading-relaxed text-amber-300/90">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <b>Staking &amp; House Edge Notice:</b> 49ja draws are independent RNG events with a house edge on every market.
          Always obey risk caps and never stake funds you cannot afford to lose.
        </span>
      </div>
    </div>
  );
}
