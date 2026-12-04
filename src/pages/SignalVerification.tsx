import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useDraws, useSignals } from '@/lib/hooks';
import { signalAccuracy } from '@/lib/analytics';
import { DemoBadge, EmptyState, LiveBadge, PageHeader, SourceNotice, StatCard } from '@/components/ui';

export default function SignalVerification() {
  const { signals, reload } = useSignals();
  const { draws } = useDraws(240);
  const [busyId, setBusyId] = useState<string | null>(null);

  const accuracy = signalAccuracy(signals);

  async function resolve(id: string, status: 'won' | 'lost') {
    setBusyId(id);
    await supabase.from('signals').update({ status }).eq('id', id);
    await reload();
    setBusyId(null);
  }

  const pending = signals.filter((s) => s.status === 'pending');
  const resolved = signals.filter((s) => s.status !== 'pending');

  return (
    <div>
      <PageHeader
        title="Signal Verification"
        subtitle="Win/loss records against actual draw outcomes"
        right={<LiveBadge label="Win/loss records" />}
      />

      <div className="mb-5">
        <SourceNotice />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Win rate" value={accuracy.winRate === null ? '—' : `${accuracy.winRate.toFixed(1)}%`} />
        <StatCard label="Wins" value={accuracy.wins} accent="text-emerald-400" />
        <StatCard label="Losses" value={accuracy.losses} accent="text-red-400" />
        <StatCard label="Pending" value={accuracy.pending} />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Awaiting verification</h2>
          {pending.length === 0 ? (
            <EmptyState message="No pending signals." />
          ) : (
            <div className="space-y-2">
              {pending.slice(0, 10).map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-ink-700/60 bg-ink-850 p-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium capitalize text-white">{s.prediction}</p>
                      <p className="text-[11px] text-slate-500">{s.period_id}</p>
                    </div>
                    {s.is_demo && <DemoBadge label="Demo" />}
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      className="btn-primary flex-1 !py-2 text-xs"
                      disabled={busyId === s.id}
                      onClick={() => resolve(s.id, 'won')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Won
                    </button>
                    <button
                      className="btn-ghost flex-1 !py-2 text-xs hover:!border-red-500/40 hover:!text-red-300"
                      disabled={busyId === s.id}
                      onClick={() => resolve(s.id, 'lost')}
                    >
                      <XCircle className="h-3.5 w-3.5" /> Lost
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Verified records</h2>
          {resolved.length === 0 ? (
            <EmptyState message="No resolved signals yet." />
          ) : (
            <div className="space-y-2">
              {resolved.slice(0, 12).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-ink-700/60 bg-ink-850 px-3 py-2.5"
                >
                  <div>
                    <p className="text-sm font-medium capitalize text-white">{s.prediction}</p>
                    <p className="text-[11px] text-slate-500">{s.period_id}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {s.is_demo && <DemoBadge label="Demo" />}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        s.status === 'won'
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : 'bg-red-500/10 text-red-400'
                      }`}
                    >
                      {s.status === 'won' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <XCircle className="h-3 w-3" />
                      )}
                      {s.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            When the live collector is connected, verification happens automatically by matching
            each signal's target period against the verified draw for that period.
          </p>
        </div>
      </div>
    </div>
  );
}
