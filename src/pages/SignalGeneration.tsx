import { useState } from 'react';
import { CheckCircle2, Sparkles, Zap } from 'lucide-react';
import { useDraws, useSignals } from '@/lib/hooks';
import { addSystemLog, createSignal } from '@/lib/db';
import { STRATEGIES, simulateStrategy, type LivePickSignal } from '@/lib/strategiesEngine';
import type { Signal } from '@/lib/types';
import { EmptyState, LiveBadge, PageHeader } from '@/components/ui';

export default function SignalGeneration() {
  const { draws } = useDraws(300);
  const { signals, reload } = useSignals();
  const [saved, setSaved] = useState<string | null>(null);

  const latestPeriod = draws[0]?.period_id;
  const nextPeriod =
    latestPeriod && /^\d+$/.test(latestPeriod)
      ? String(Number(latestPeriod) + 1)
      : `NEXT-${Date.now()}`;

  const proposals =
    STRATEGIES.length > 0 && draws.length >= 20
      ? STRATEGIES.map((meta) => ({
          meta,
          sim: simulateStrategy(meta.key, draws, 50000, 100, 'best'),
        }))
      : [];

  async function saveSignal(metaKey: string, metaName: string, sig: LivePickSignal, confidence: number) {
    const fullLabel = `${metaName}: ${sig.pickText}`;
    await createSignal({
      strategy_id: metaKey,
      period_id: nextPeriod,
      prediction: fullLabel,
      confidence: Math.round(confidence),
      metadata: sig.metadata ?? {},
    });
    await addSystemLog('info', 'signal-engine', `Tracked signal for #${nextPeriod}: ${fullLabel}`);
    await reload();
    setSaved(fullLabel);
    setTimeout(() => setSaved(null), 2500);
  }

  return (
    <div>
      <PageHeader
        title="Signal Generation"
        subtitle={`Live next-draw signals for #${nextPeriod}`}
        right={<LiveBadge label="Supabase Engine" />}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Sparkles className="h-4 w-4 text-blue-400" /> Live Strategy Proposals
          </h2>
          {STRATEGIES.length === 0 ? (
            <EmptyState message="All previous strategies have been removed. Add your new strategies to generate live signals here." />
          ) : proposals.length === 0 ? (
            <EmptyState message="Need at least 20 verified draws in Supabase to generate signals." />
          ) : (
            <div className="space-y-3">
              {proposals.map(({ meta, sim }) => (
                <div key={meta.key} className="rounded-xl border border-ink-700/60 bg-ink-850 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-blue-400">
                      {meta.game} — {meta.name}
                    </span>
                    <span className="font-mono text-xs text-emerald-400">
                      {meta.cycleWinPct}% target
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-semibold text-amber-300">
                    {sim.nextSignal.pickText}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{sim.nextSignal.reason}</p>
                  <button
                    className="btn-primary mt-3 w-full text-xs"
                    disabled={!sim.nextSignal.ready}
                    onClick={() => saveSignal(meta.key, meta.game, sim.nextSignal, meta.cycleWinPct)}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    {sim.nextSignal.ready ? `Track for #${nextPeriod}` : 'Waiting for Trigger'}
                  </button>
                </div>
              ))}
              {saved && (
                <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Tracked live signal: {saved}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Tracked live signals</h2>
          {signals.length === 0 ? (
            <EmptyState message="No live signals tracked yet." />
          ) : (
            <div className="space-y-2">
              {signals.slice(0, 12).map((s: Signal) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-ink-700/60 bg-ink-850 px-3 py-2.5"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-xs font-semibold text-white">{s.prediction}</p>
                    <p className="text-[11px] text-slate-500">
                      #{s.period_id} · target {Number(s.confidence).toFixed(0)}%
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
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
      </div>
    </div>
  );
}
