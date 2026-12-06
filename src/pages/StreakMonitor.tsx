import { Flame, Timer } from 'lucide-react';
import { useDraws } from '@/lib/hooks';
import { analyseStreaks, COLOUR_HEX, drawWinColour } from '@/lib/analytics';
import { ColourDot, EmptyState, LiveBadge, PageHeader, StatCard } from '@/components/ui';

export default function StreakMonitor() {
  const { draws, loading } = useDraws(240);
  const { current, completed, longest } = analyseStreaks(draws, 10);

  return (
    <div>
      <PageHeader
        title="Streak Monitor"
        subtitle="Consecutive winning-colour run tracking on live draws"
        right={<LiveBadge label="Live Streaks" />}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard
          label="Active streak"
          value={
            current ? (
              <span className="inline-flex items-center gap-2 capitalize">
                <ColourDot colour={current.colour} /> {current.colour}
              </span>
            ) : (
              '—'
            )
          }
          sub={current ? `${current.length} consecutive round(s)` : 'No data'}
          accent="capitalize"
        />
        <StatCard
          label="Longest recent"
          value={longest ? `${longest.length}x` : '—'}
          sub={longest ? `${longest.colour} within window` : 'No data'}
        />
        <StatCard label="Alert threshold" value="4+" sub="Streaks of 4 or more flagged" />
      </div>

      {current && current.length >= 4 && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-orange-500/30 bg-orange-500/10 px-3 py-2.5 text-xs text-orange-300">
          <Flame className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Long streak detected: {current.colour} has hit {current.length} rounds in a row.
          </span>
        </div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Recent completed streaks</h2>
          {loading ? (
            <p className="text-sm text-slate-500">Loading...</p>
          ) : completed.length === 0 ? (
            <EmptyState message="No completed streaks in this window." />
          ) : (
            <div className="space-y-2">
              {completed.map((s, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl border border-ink-700/60 bg-ink-850 px-3 py-2.5"
                >
                  <span className="inline-flex items-center gap-2 text-sm font-medium capitalize text-slate-200">
                    <ColourDot colour={s.colour} /> {s.colour}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-white">
                    <Timer className="h-3.5 w-3.5 text-slate-500" /> {s.length}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Live run (newest on right)</h2>
          <div className="flex flex-wrap gap-1.5">
            {[...draws].slice(0, 40).reverse().map((d) => {
              const wc = drawWinColour(d);
              return (
                <span
                  key={d.id}
                  className="h-6 w-6 rounded-md"
                  style={{ backgroundColor: COLOUR_HEX[wc] ?? '#64748b' }}
                  title={`#${d.period_id} — ${wc}`}
                />
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Red/Green/Blue blocks show winning colour; grey blocks are tied Draw rounds.
          </p>
        </div>
      </div>
    </div>
  );
}
