import { useCallback, useEffect, useState } from 'react';
import { Activity, Database, RefreshCw, Radio, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useCheckpoint, useConflicts, useDraws, useSyncRuns } from '@/lib/hooks';
import { StatCard, PageHeader, LiveBadge, DemoBadge } from '@/components/ui';

interface SyncResult {
  ok: boolean;
  inserted?: number;
  duplicates?: number;
  conflicts?: number;
  missingIds?: string[];
  checkpointBefore?: string | null;
  checkpointAfter?: string | null;
  latestLiveId?: string;
  error?: string;
}

export default function LiveMonitor() {
  const { draws } = useDraws(1000);
  const { runs, reload: reloadRuns } = useSyncRuns();
  const { checkpoint, reload: reloadCp } = useCheckpoint();
  const { conflicts } = useConflicts();
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);

  const imported = draws.filter((d) => d.origin === 'imported');
  const live = draws.filter((d) => d.origin === 'live');
  const demo = draws.filter((d) => d.origin === 'demo');

  const latestImported = imported[0] ?? null;
  const latestLive = live[0] ?? null;
  const lastRun = runs[0] ?? null;

  const sync = useCallback(async () => {
    setSyncing(true);
    setResult(null);
    const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/kurosoft-sync`;
    try {
      const res = await fetch(apiUrl, {
        headers: { Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
      });
      const body = (await res.json()) as SyncResult;
      setResult(body);
      await Promise.all([reloadRuns(), reloadCp()]);
    } catch (e) {
      setResult({ ok: false, error: (e as Error).message });
    }
    setSyncing(false);
  }, [reloadRuns, reloadCp]);

  // Poll the KuroSoft feed automatically every 5 minutes so the monitor
  // advances without anyone clicking — matching the "continue monitoring
  // automatically" requirement. Uses the same edge function endpoint.
  useEffect(() => {
    const t = setInterval(() => {
      if (!syncing) sync();
    }, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [sync, syncing]);

  return (
    <div>
      <PageHeader
        title="Live Monitor"
        subtitle="Continuity between imported history and the KuroSoft live feed"
        right={
          <button className="btn-primary" onClick={sync} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync now'}
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="Latest imported draw"
          value={latestImported?.period_id ?? '—'}
          sub={latestImported ? new Date(latestImported.created_at).toLocaleString() : 'No import yet'}
        />
        <StatCard
          label="Latest live draw"
          value={latestLive?.period_id ?? '—'}
          sub={latestLive ? new Date(latestLive.created_at).toLocaleString() : 'Not synced yet'}
        />
        <StatCard
          label="Checkpoint"
          value={checkpoint?.checkpoint_draw_id ?? '—'}
          sub={checkpoint?.checkpoint_source ?? 'Waiting for first sync'}
        />
        <StatCard
          label="Last sync"
          value={lastRun ? new Date(lastRun.started_at).toLocaleTimeString() : '—'}
          sub={lastRun ? lastRun.status : 'No runs yet'}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="New draws collected" value={lastRun?.new_draws ?? 0} sub="Last run" />
        <StatCard label="Duplicates prevented" value={lastRun?.duplicates_prevented ?? 0} sub="Last run" />
        <StatCard
          label="Missing draws"
          value={lastRun?.missing_ids?.length ?? 0}
          sub={lastRun?.missing_ids?.length ? (lastRun.missing_ids.slice(0, 3).join(', ') + (lastRun.missing_ids.length > 3 ? '…' : '')) : 'None'}
        />
        <StatCard label="Awaiting verification" value={conflicts.filter((c) => !c.resolved).length} sub="Open conflicts" />
      </div>

      {result && (
        <div
          className={`mt-4 flex items-start gap-2 rounded-xl border px-3 py-3 text-sm ${
            result.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-red-500/30 bg-red-500/10 text-red-300'
          }`}
        >
          {result.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>
            {result.ok
              ? `Sync ok — ${result.inserted} new, ${result.duplicates} duplicates skipped, ${result.conflicts} conflicts, checkpoint ${result.checkpointBefore ?? '∅'} → ${result.checkpointAfter}.`
              : `Sync failed: ${result.error}. Nothing was written — retry when the feed is reachable.`}
          </span>
        </div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Database className="h-4 w-4 text-blue-400" /> Dataset breakdown
          </h2>
          <div className="space-y-2 text-sm">
            {[
              { label: 'Imported historical', n: imported.length, badge: <LiveBadge label="Verified" /> },
              { label: 'Newly collected live', n: live.length, badge: <LiveBadge label="Live" /> },
              { label: 'Simulated demo', n: demo.length, badge: <DemoBadge label="Demo" /> },
            ].map((r) => (
              <div
                key={r.label}
                className="flex items-center justify-between rounded-xl border border-ink-700/60 bg-ink-850 px-3 py-2.5"
              >
                <span className="text-slate-300">{r.label}</span>
                <span className="flex items-center gap-2 font-mono font-semibold text-white">
                  {r.n} {r.badge}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            These three origins are kept strictly separate in the database. Demo rows are never
            mixed with imported or live records, and never counted toward strategy performance.
          </p>
        </div>

        <div className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Activity className="h-4 w-4 text-blue-400" /> Recent sync runs
          </h2>
          {runs.length === 0 ? (
            <p className="text-sm text-slate-500">
              No sync runs yet. Trigger one with "Sync now" once history is imported.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {runs.slice(0, 10).map((r) => (
                <div key={r.id} className="rounded-xl border border-ink-700/60 bg-ink-850 px-3 py-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <Radio
                        className={`h-3.5 w-3.5 ${
                          r.status === 'success'
                            ? 'text-emerald-400'
                            : r.status === 'partial'
                              ? 'text-amber-400'
                              : 'text-red-400'
                        }`}
                      />
                      {r.status}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {new Date(r.started_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{r.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
