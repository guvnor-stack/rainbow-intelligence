import { Activity, Database, RefreshCw, Radio, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useCheckpoint, useConflicts, useDraws, useKurosoftAutoSync, useSyncRuns } from '@/lib/hooks';
import { StatCard, PageHeader, LiveBadge } from '@/components/ui';

export default function LiveMonitor() {
  const { draws, reload: reloadDraws } = useDraws(1000);
  const { runs, reload: reloadRuns } = useSyncRuns();
  const { checkpoint, reload: reloadCp } = useCheckpoint();
  const { conflicts } = useConflicts();
  const { syncing, lastResult, syncNow } = useKurosoftAutoSync(10000);

  const imported = draws.filter((d) => d.origin === 'imported');
  const live = draws.filter((d) => d.origin === 'live');
  const latestImported = imported[0] ?? null;
  const latestLive = live[0] ?? null;
  const lastRun = runs[0] ?? null;

  async function handleFullSync() {
    await syncNow(500);
    await Promise.all([reloadDraws(), reloadRuns(), reloadCp()]);
  }

  return (
    <div>
      <PageHeader
        title="Live Monitor"
        subtitle="Automatic 10-second extraction from the KuroSoft 49ja live feed"
        right={
          <button className="btn-primary" onClick={handleFullSync} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Full Sync (500)'}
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
          sub={latestLive ? new Date(latestLive.created_at).toLocaleString() : 'Waiting for draw'}
        />
        <StatCard
          label="Checkpoint"
          value={checkpoint?.checkpoint_draw_id ?? '—'}
          sub={checkpoint?.checkpoint_source ?? 'kurosoft-feed (10s)'}
        />
        <StatCard
          label="Polling cadence"
          value="10 sec"
          sub={lastRun ? `Last logged: ${new Date(lastRun.started_at).toLocaleTimeString()}` : 'Active'}
          accent="text-emerald-400"
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Last poll new" value={lastResult?.inserted ?? lastRun?.new_draws ?? 0} sub="Latest check" />
        <StatCard label="Duplicates skipped" value={lastResult?.duplicates ?? lastRun?.duplicates_prevented ?? 0} sub="Latest check" />
        <StatCard
          label="Missing draws"
          value={lastResult?.missingIds?.length ?? lastRun?.missing_ids?.length ?? 0}
          sub={lastRun?.missing_ids?.length ? lastRun.missing_ids.slice(0, 3).join(', ') : 'None'}
        />
        <StatCard label="Conflicts" value={conflicts.filter((c) => !c.resolved).length} sub="Open conflicts" />
      </div>

      {lastResult && (
        <div
          className={`mt-4 flex items-start gap-2 rounded-xl border px-3 py-3 text-sm ${
            lastResult.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-red-500/30 bg-red-500/10 text-red-300'
          }`}
        >
          {lastResult.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>
            {lastResult.ok
              ? `10s poll ok — ${lastResult.inserted} new, ${lastResult.duplicates} duplicates skipped, ${lastResult.conflicts} conflicts, checkpoint ${lastResult.checkpointBefore ?? '∅'} → ${lastResult.checkpointAfter}.`
              : `Sync failed: ${lastResult.error}. Retrying automatically in 10 seconds.`}
          </span>
        </div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Database className="h-4 w-4 text-blue-400" /> Verified dataset breakdown
          </h2>
          <div className="space-y-2 text-sm">
            {[
              { label: 'Imported historical', n: imported.length, badge: <LiveBadge label="Verified" /> },
              { label: 'Newly collected live', n: live.length, badge: <LiveBadge label="Live" /> },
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
            All demo records are excluded. Only verified imported history and live KuroSoft draws are stored and analysed.
          </p>
        </div>

        <div className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Activity className="h-4 w-4 text-blue-400" /> Recent sync events
          </h2>
          {runs.length === 0 ? (
            <p className="text-sm text-slate-500">
              Sync events are logged whenever new draws arrive or on Full Sync.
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
