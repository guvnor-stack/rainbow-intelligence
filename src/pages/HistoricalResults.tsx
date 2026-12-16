import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useDraws } from '@/lib/hooks';
import { DrawBalls, DrawColourPill, EmptyState, LiveBadge, OriginBadge, PageHeader } from '@/components/ui';
import { COLOURS, drawWinColour } from '@/lib/analytics';
import type { Colour } from '@/lib/types';

export default function HistoricalResults() {
  const { draws, loading, error } = useDraws(5000);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | Colour>('all');

  const filtered = useMemo(() => {
    return draws.filter((d) => {
      if (filter !== 'all' && !drawWinColour(d).includes(filter)) return false;
      if (query && !d.period_id.toLowerCase().includes(query.toLowerCase())) return false;
      return true;
    });
  }, [draws, filter, query]);

  function exportCsv() {
    if (filtered.length === 0) return;
    const header = 'draw_id,draw_time,b1,b2,b3,b4,b5,b6,sum,win_colour,origin';
    const rows = filtered.map((d) => {
      const b = d.balls ?? [];
      return [
        d.period_id,
        d.draw_time ?? '',
        b[0] ?? '',
        b[1] ?? '',
        b[2] ?? '',
        b[3] ?? '',
        b[4] ?? '',
        b[5] ?? '',
        d.total ?? '',
        drawWinColour(d),
        d.origin,
      ].join(',');
    });
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `49ja_draws_${filtered.length}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <PageHeader
        title="Historical Results"
        subtitle="Every verified draw in Supabase, newest first"
        right={
          <div className="flex items-center gap-2">
            <LiveBadge label={`${draws.length} saved draws`} />
            <button
              className="btn-ghost !py-2 text-xs"
              onClick={exportCsv}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" /> Save CSV
            </button>
          </div>
        }
      />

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
        <EmptyState message="Loading draws from Supabase..." />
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
                  <th className="px-4 py-3 font-medium">Balls</th>
                  <th className="px-4 py-3 font-medium">Win Colour</th>
                  <th className="px-4 py-3 font-medium">Sum</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 150).map((d) => {
                  const sum = d.total;
                  return (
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
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-300">
                        {`${sum} (${sum <= 148 ? 'Lo' : sum <= 151 ? 'Mid' : 'Hi'})`}
                      </td>
                      <td className="px-4 py-2.5">
                        <OriginBadge origin={d.origin} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
