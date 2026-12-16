import { Activity, Radio, Target, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDraws, useSignals, useBotStatus } from '@/lib/hooks';
import {
  colourCounts,
  colourPercentages,
  analyseStreaks,
  signalAccuracy,
  COLOUR_HEX,
} from '@/lib/analytics';
import {
  ColourDot,
  DrawBalls,
  DrawColourPill,
  LiveBadge,
  OriginBadge,
  PageHeader,
  StatCard,
} from '@/components/ui';

function RecentDrawStrip({ draws }: { draws: ReturnType<typeof useDraws>['draws'] }) {
  const recent = draws.slice(0, 14);
  return (
    <div className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold text-white">Latest live draws</h2>
        <LiveBadge label="15s Auto-Sync" />
      </div>
      {recent.length === 0 ? (
        <p className="text-xs text-slate-500">Waiting for verified draws in Supabase...</p>
      ) : (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {recent.map((d) => (
            <div
              key={d.id}
              className="flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-xl border border-ink-700/60 bg-ink-850 p-2"
            >
              <DrawBalls draw={d} size="sm" />
              <DrawColourPill draw={d} />
              <span className="font-mono text-[9px] text-slate-500">#{d.period_id.slice(-5)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Overview() {
  const { draws, loading } = useDraws(300);
  const { signals } = useSignals();
  const { status: bot } = useBotStatus();

  const counts = colourCounts(draws);
  const pct = colourPercentages(draws);
  const { current: streak } = analyseStreaks(draws);
  const accuracy = signalAccuracy(signals);

  return (
    <div>
      <PageHeader
        title="Overview"
        subtitle="Real-time research snapshot across verified 49ja draws"
        right={draws[0] ? <OriginBadge origin={draws[0].origin} /> : <LiveBadge label="Live" />}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="Draws analysed"
          value={loading ? '...' : draws.length}
          sub="Verified live & imported"
        />
        <StatCard
          label="Collector status"
          value={
            <span className="inline-flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  bot?.status === 'online' ? 'bg-emerald-500' : 'bg-amber-400'
                }`}
              />
              {bot?.status ?? 'online'}
            </span>
          }
          sub="Supabase Sync"
        />
        <StatCard
          label="Signal win rate"
          value={accuracy.winRate === null ? '—' : `${accuracy.winRate.toFixed(1)}%`}
          sub={`${accuracy.resolved} resolved`}
        />
        <StatCard
          label="Active streak"
          value={
            streak ? (
              <span className="inline-flex items-center gap-2 capitalize">
                <ColourDot colour={streak.colour} /> {streak.colour}
              </span>
            ) : (
              '—'
            )
          }
          sub={streak ? `${streak.length} round(s)` : 'No data'}
        />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <RecentDrawStrip draws={draws} />

        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Colour balance</h2>
          <div className="space-y-3">
            {(['red', 'green', 'blue'] as const).map((c) => (
              <div key={c}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 capitalize text-slate-300">
                    <ColourDot colour={c} /> {c}
                  </span>
                  <span className="font-mono text-slate-400">
                    {counts[c]} · {pct[c].toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-ink-700">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct[c]}%`, backgroundColor: COLOUR_HEX[c] }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Latest live signals</h2>
            <Link to="/strategies" className="text-xs font-semibold text-blue-400 hover:text-blue-300">
              Open Strategies →
            </Link>
          </div>
          {signals.length === 0 ? (
            <p className="text-sm text-slate-500">
              No tracked signals yet. Configure your strategies to generate live signals.
            </p>
          ) : (
            <div className="space-y-2">
              {signals.slice(0, 4).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-ink-700/60 bg-ink-850 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <Target className="h-4 w-4 text-blue-400" />
                    <div>
                      <p className="text-sm font-medium capitalize text-white">{s.prediction}</p>
                      <p className="text-[11px] text-slate-500">#{s.period_id}</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      s.status === 'won'
                        ? 'bg-emerald-500/10 text-emerald-400'
                        : s.status === 'lost'
                          ? 'bg-red-500/10 text-red-400'
                          : 'bg-slate-500/10 text-slate-400'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Activity className="h-4 w-4 text-blue-400" /> System snapshot
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-ink-700/60 bg-ink-850 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Radio className="h-3.5 w-3.5" /> Collector
              </p>
              <p className="mt-1 text-sm font-semibold capitalize text-slate-200">
                {bot?.status ?? 'online'}
              </p>
            </div>
            <div className="rounded-xl border border-ink-700/60 bg-ink-850 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <TrendingUp className="h-3.5 w-3.5" /> Signals
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-200">{accuracy.total} tracked</p>
            </div>
            <div className="col-span-2 rounded-xl border border-ink-700/60 bg-ink-850 p-3">
              <p className="text-[11px] text-slate-500">Database Status</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {bot?.notes ?? 'Supabase live persistence active.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
