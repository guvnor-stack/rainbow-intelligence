import { useDraws } from '@/lib/hooks';
import { bigSmallSplit, numberDistribution } from '@/lib/analytics';
import { DemoBadge, PageHeader, SourceNotice, StatCard } from '@/components/ui';

export default function RainbowDistribution() {
  const { draws, loading } = useDraws(240);
  const dist = numberDistribution(draws);
  const max = Math.max(...dist, 1);
  const { big, small } = bigSmallSplit(draws);
  const total = draws.length || 1;

  return (
    <div>
      <PageHeader
        title="Rainbow Distribution"
        subtitle="Number, Big/Small and pattern distribution of draws"
        right={<DemoBadge />}
      />

      <div className="mb-5">
        <SourceNotice />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Big" value={`${((big / total) * 100).toFixed(1)}%`} sub={`${big} draws`} />
        <StatCard label="Small" value={`${((small / total) * 100).toFixed(1)}%`} sub={`${small} draws`} />
        <StatCard
          label="Most drawn"
          value={loading ? '...' : dist.indexOf(max)}
          sub={`${max} occurrences`}
        />
        <StatCard
          label="Least drawn"
          value={loading ? '...' : dist.indexOf(Math.min(...dist.filter((v) => v > 0)))}
          sub={`${Math.min(...dist)} occurrences`}
        />
      </div>

      <div className="mt-5 card p-4">
        <h2 className="mb-4 font-display text-sm font-semibold text-white">Number frequency (0-9)</h2>
        <div className="flex h-48 items-end gap-1.5 md:gap-2">
          {dist.map((count, n) => (
            <div key={n} className="flex flex-1 flex-col items-center gap-1.5">
              <span className="font-mono text-[10px] text-slate-500">{count}</span>
              <div
                className="w-full rounded-t-md bg-gradient-to-t from-blue-600/70 to-blue-400 transition-all duration-500"
                style={{ height: `${(count / max) * 100}%`, minHeight: 4 }}
              />
              <span className="font-mono text-xs font-semibold text-slate-300">{n}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Big / Small split</h2>
          <div className="flex h-4 overflow-hidden rounded-full bg-ink-700">
            <div
              className="flex items-center justify-center bg-amber-500/80 text-[10px] font-bold text-black"
              style={{ width: `${(big / total) * 100}%` }}
            >
              {((big / total) * 100).toFixed(0)}%
            </div>
            <div
              className="flex items-center justify-center bg-sky-500/80 text-[10px] font-bold text-black"
              style={{ width: `${(small / total) * 100}%` }}
            >
              {((small / total) * 100).toFixed(0)}%
            </div>
          </div>
          <div className="mt-3 flex justify-between text-xs text-slate-400">
            <span>Big (5-9): {big}</span>
            <span>Small (0-4): {small}</span>
          </div>
        </div>

        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Number parity</h2>
          <div className="grid grid-cols-2 gap-3">
            {(['Even', 'Odd'] as const).map((label, i) => {
              const cnt = draws.filter((d) => d.number !== null && d.number % 2 === (i === 0 ? 0 : 1)).length;
              return (
                <div key={label} className="rounded-xl border border-ink-700/60 bg-ink-850 p-3">
                  <p className="text-[11px] text-slate-500">{label}</p>
                  <p className="mt-1 font-display text-xl font-semibold text-white">
                    {((cnt / total) * 100).toFixed(1)}%
                  </p>
                  <p className="text-[11px] text-slate-500">{cnt} draws</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
