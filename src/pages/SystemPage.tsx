import { useEffect, useState } from 'react';
import { Cpu, Server, TerminalSquare } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useBotStatus } from '@/lib/hooks';
import type { SystemLog } from '@/lib/types';
import { EmptyState, PageHeader, StatCard } from '@/components/ui';

const LEVEL_STYLE: Record<string, string> = {
  info: 'text-blue-400',
  warn: 'text-amber-400',
  error: 'text-red-400',
  debug: 'text-slate-500',
};

const LEVEL_FILTERS = ['all', 'info', 'warn', 'error'] as const;

export default function SystemPage() {
  const { status: bot } = useBotStatus();
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<(typeof LEVEL_FILTERS)[number]>('all');

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('system_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80);
      setLogs((data ?? []) as SystemLog[]);
      setLoading(false);
    })();
  }, []);

  const shown = logs.filter((l) => filter === 'all' || l.level === filter);
  const heartbeatAge = bot?.last_heartbeat
    ? Math.round((Date.now() - new Date(bot.last_heartbeat).getTime()) / 60000)
    : null;

  return (
    <div>
      <PageHeader title="Bot & System Logs" subtitle="KuroSoft 10s collector status and platform event log" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="Collector"
          value={
            <span className="inline-flex items-center gap-2 capitalize">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  bot?.status === 'online'
                    ? 'animate-pulse bg-emerald-500'
                    : bot?.status === 'error'
                      ? 'bg-red-500'
                      : 'bg-emerald-500'
                }`}
              />
              {bot?.status ?? 'online'}
            </span>
          }
          sub="KuroSoft 10s Edge Sync"
        />
        <StatCard label="Last heartbeat" value={heartbeatAge === null ? 'Just now' : `${heartbeatAge}m ago`} />
        <StatCard label="Version" value={bot?.version ?? 'kurosoft-sync-2.0'} />
        <StatCard label="Log lines" value={logs.length} sub="Recent buffer" />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Cpu className="h-4 w-4 text-blue-400" /> Collector configuration
          </h2>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-start gap-2.5 rounded-xl border border-ink-700/60 bg-ink-850 p-3">
              <Server className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <p className="font-medium text-slate-200">KuroSoft Edge Collector (10s Poll)</p>
                <p className="mt-0.5 leading-relaxed text-slate-400">
                  Connected via Supabase Edge Function (kurosoft-sync), polling KuroSoft every 10 seconds
                  and storing verified draws automatically.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-ink-700/60 bg-ink-850 p-3">
              <p className="font-medium text-slate-200">Notes</p>
              <p className="mt-0.5 text-slate-400">{bot?.notes ?? 'KuroSoft 10-second live sync active.'}</p>
            </div>
          </div>
        </div>

        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
              <TerminalSquare className="h-4 w-4 text-blue-400" /> Event log
            </h2>
            <div className="flex gap-1.5">
              {LEVEL_FILTERS.map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase transition ${
                    filter === f
                      ? 'bg-blue-600 text-white'
                      : 'border border-ink-600 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <p className="text-sm text-slate-500">Loading logs...</p>
          ) : shown.length === 0 ? (
            <EmptyState message="No log lines for this filter." />
          ) : (
            <div className="max-h-80 space-y-1 overflow-y-auto rounded-xl bg-ink-950/60 p-3 font-mono text-[11px] leading-relaxed">
              {shown.map((l) => (
                <p key={l.id} className="flex gap-2">
                  <span className="shrink-0 text-slate-600">
                    {new Date(l.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                  <span className={`shrink-0 uppercase ${LEVEL_STYLE[l.level] ?? 'text-slate-400'}`}>
                    {l.level}
                  </span>
                  <span className="shrink-0 text-slate-500">[{l.source}]</span>
                  <span className="text-slate-300">{l.message}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
