import { useSignals, useStrategies } from '@/lib/hooks';
import { signalAccuracy } from '@/lib/analytics';
import { DemoBadge, EmptyState, PageHeader, SourceNotice, StatCard } from '@/components/ui';

export default function StrategyPerformance() {
  const { strategies } = useStrategies();
  const { signals } = useSignals();

  const perStrategy = strategies.map((st) => {
    const own = signals.filter((s) => s.strategy_id === st.id);
    const acc = signalAccuracy(own);
    return { ...st, acc };
  });

  const unassigned = signalAccuracy(signals.filter((s) => !s.strategy_id));

  return (
    <div>
      <PageHeader
        title="Strategy Performance"
        subtitle="Win-rate analytics per strategy"
        right={<DemoBadge label="No live data yet" />}
      />

      <div className="mb-5">
        <SourceNotice />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Strategies" value={strategies.length} sub="Registered" />
        <StatCard
          label="Best win rate"
          value={
            perStrategy.some((p) => p.acc.winRate !== null)
              ? `${Math.max(...perStrategy.filter((p) => p.acc.winRate !== null).map((p) => p.acc.winRate ?? 0)).toFixed(1)}%`
              : '—'
          }
        />
        <StatCard label="Signals tracked" value={signals.length} />
        <StatCard
          label="Ad-hoc win rate"
          value={unassigned.winRate === null ? '—' : `${unassigned.winRate.toFixed(1)}%`}
          sub="Signals without strategy"
        />
      </div>

      <div className="mt-5 space-y-3">
        {perStrategy.length === 0 ? (
          <EmptyState message="No strategies registered." />
        ) : (
          perStrategy.map((p) => (
            <div key={p.id} className="card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <p className="font-display text-sm font-semibold text-white">{p.name}</p>
                  {p.is_demo && <DemoBadge label="Unproven" />}
                  {!p.enabled && (
                    <span className="rounded-full bg-slate-600/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                      Disabled
                    </span>
                  )}
                </div>
                <span className="font-mono text-lg font-semibold text-white">
                  {p.acc.winRate === null ? '—' : `${p.acc.winRate.toFixed(1)}%`}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">{p.description}</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-700">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-500"
                  style={{ width: `${p.acc.winRate ?? 0}%` }}
                />
              </div>
              <div className="mt-2.5 flex gap-4 text-[11px] text-slate-500">
                <span>Signals: {p.acc.total}</span>
                <span className="text-emerald-400">Wins: {p.acc.wins}</span>
                <span className="text-red-400">Losses: {p.acc.losses}</span>
                <span>Pending: {p.acc.pending}</span>
              </div>
            </div>
          ))
        )}
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
        Win rates shown here are computed only from resolved signals. Demo signals never count
        toward a strategy's verified performance — once the live collector feeds verified results,
        each strategy must be re-proven on real data before its demo flag is cleared.
      </p>
    </div>
  );
}
