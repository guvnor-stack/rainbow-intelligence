import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useDraws } from '@/lib/hooks';
import { ColourDot, DemoBadge, DrawBalls, DrawColourPill, EmptyState, LiveBadge, PageHeader, SourceNotice } from '@/components/ui';
import { COLOURS, drawWinColour } from '@/lib/analytics';
import type { Colour } from '@/lib/types';

export default function HistoricalResults() {
  const { draws, loading, error } = useDraws(300);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | Colour>('all');

  const filtered = useMemo(() => {
    return draws.filter((d) => {
      if (filter !== 'all' && !drawWinColour(d).includes(filter)) return false;
      if (query && !d.period_id.toLowerCase().includes(query.toLowerCase())) return false;
      return true;
    });
  }, [draws, filter, query]);

  return (
    <div>
      <PageHeader
        title="Historical Results"
        subtitle="Every captured draw, newest first"
        right={<DemoBadge label={`${draws.length} demo rows`} />}
      />

      <div className="mb-5">
        <SourceNotice />
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            className="input-dark pl-9"
            placeholder="Search period ID..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-2 overflow-x-auto">
          {(['all', ...COLOURS] as const).map((c) => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold capitalize transition ${
                filter === c
                  ? 'bg-blue-600 text-white'
                  : 'border border-ink-600 bg-ink-800/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          Could not load results: {error}
        </p>
      )}

      {loading ? (
        <EmptyState message="Loading draws..." />
      ) : filtered.length === 0 ? (
        <EmptyState message="No draws match your filters." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-ink-700/60 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3 font-medium">Period</th>
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Number</th>
                  <th className="px-4 py-3 font-medium">Colour</th>
                  <th className="px-4 py-3 font-medium">Side</th>
                  <th className="px-4 py-3 font-medium">Data</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 120).map((d) => (
                  <tr
                    key={d.id}
                    className="border-b border-ink-800/60 transition last:border-0 hover:bg-ink-800/40"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-300">{d.period_id}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-400">
                      {d.draw_time
                        ? new Date(d.draw_time).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <DrawBalls draw={d} size="sm" />
                    </td>
                    <td className="px-4 py-2.5">
                      <DrawColourPill draw={d} />
                    </td>
                    <td className="px-4 py-2.5 text-xs capitalize text-slate-400">
                      {d.is_big ? 'Big' : 'Small'}
                    </td>
                    <td className="px-4 py-2.5">{d.verified ? <LiveBadge /> : <DemoBadge label="Demo" />}</td>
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
