import { useState } from 'react';
import { CheckCircle2, Sparkles, Zap } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useDraws, useSignals, useStrategies } from '@/lib/hooks';
import { generateDemoSignals, COLOUR_HEX } from '@/lib/analytics';
import type { ColourKey } from '@/lib/analytics';
import type { Signal } from '@/lib/types';
import { ColourDot, DemoBadge, EmptyState, PageHeader, SourceNotice } from '@/components/ui';

export default function SignalGeneration() {
  const { draws } = useDraws(240);
  const { signals, reload } = useSignals();
  const { strategies } = useStrategies();
  const [generating, setGenerating] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const proposals = draws.length > 0 ? generateDemoSignals(draws, 3) : [];

  async function saveSignal(p: (typeof proposals)[number]) {
    setGenerating(true);
    const nextPeriod = `DEMO-${Date.now()}`;
    await supabase.from('signals').insert({
      period_id: nextPeriod,
      prediction: p.prediction,
      confidence: Math.round(p.confidence),
      is_demo: true,
      status: 'pending',
    });
    await reload();
    setSaved(p.prediction);
    setGenerating(false);
    setTimeout(() => setSaved(null), 2500);
  }

  return (
    <div>
      <PageHeader
        title="Signal Generation"
        subtitle="Create research signals from current patterns"
        right={<DemoBadge label="Demo engine" />}
      />

      <div className="mb-5">
        <SourceNotice />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Sparkles className="h-4 w-4 text-blue-400" /> Proposed signals
          </h2>
          {proposals.length === 0 ? (
            <EmptyState message="No draw data yet — signals cannot be generated." />
          ) : (
            <div className="space-y-3">
              {proposals.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-ink-700/60 bg-ink-850 p-3.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className="inline-flex items-center gap-2 text-sm font-semibold capitalize"
                      style={{ color: COLOUR_HEX[p.prediction as ColourKey] }}
                    >
                      <ColourDot colour={p.prediction} className="h-3 w-3" /> {p.prediction}
                    </span>
                    <span className="font-mono text-xs text-slate-400">
                      {p.confidence.toFixed(0)}% confidence
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-700">
                    <div
                      className="h-full rounded-full bg-blue-500 transition-all duration-500"
                      style={{ width: `${p.confidence}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{p.basis}</p>
                  <button
                    className="btn-primary mt-3 w-full text-xs"
                    disabled={generating}
                    onClick={() => saveSignal(p)}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Save as tracked signal
                  </button>
                </div>
              ))}
              {saved && (
                <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Signal saved and tracked as demo.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Tracked signals</h2>
          {signals.length === 0 ? (
            <EmptyState message="Nothing tracked yet." />
          ) : (
            <div className="space-y-2">
              {signals.slice(0, 10).map((s: Signal) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-ink-700/60 bg-ink-850 px-3 py-2.5"
                >
                  <div>
                    <p className="text-sm font-medium capitalize text-white">{s.prediction}</p>
                    <p className="text-[11px] text-slate-500">
                      {s.strategy?.name ?? 'Ad-hoc'} · conf {Number(s.confidence).toFixed(0)}%
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {s.is_demo && <DemoBadge label="Demo" />}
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
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 card p-4">
        <h2 className="mb-2 font-display text-sm font-semibold text-white">Available strategies</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {strategies.map((s) => (
            <div key={s.id} className="rounded-xl border border-ink-700/60 bg-ink-850 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-white">{s.name}</p>
                {s.is_demo && <DemoBadge label="Unproven" />}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{s.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
