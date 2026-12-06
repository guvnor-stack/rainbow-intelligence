import { useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { useDraws, useSignals } from '@/lib/hooks';
import { addSystemLog, updateSignalStatus } from '@/lib/localStore';
import { colourTallies, drawWinColour, signalAccuracy } from '@/lib/analytics';
import type { Draw } from '@/lib/types';
import { EmptyState, LiveBadge, PageHeader, StatCard } from '@/components/ui';

function evaluateSignalOutcome(prediction: string, draw: Draw): 'won' | 'lost' | null {
  const balls = Array.isArray(draw.balls) ? draw.balls.map(Number) : [];
  if (balls.length !== 6) return null;

  const sum = draw.total ?? balls.reduce((a, b) => a + b, 0);
  const cc =
    draw.red_count !== null && draw.green_count !== null && draw.blue_count !== null
      ? { red: draw.red_count, green: draw.green_count, blue: draw.blue_count }
      : colourTallies(balls);
  const winCol = drawWinColour(draw).toLowerCase();
  const p = prediction.trim();

  const bzMatch = p.match(/#(\d{1,2})\s+NOT\s+drawn/i);
  if (bzMatch) {
    const num = parseInt(bzMatch[1], 10);
    return !balls.includes(num) ? 'won' : 'lost';
  }

  const rbMatch = p.match(/Rainbow\s+2\+\s+(RED|BLUE|GREEN)/i);
  if (rbMatch) {
    const col = rbMatch[1].toLowerCase() as 'red' | 'blue' | 'green';
    return cc[col] >= 2 ? 'won' : 'lost';
  }

  const hiloMatch = p.match(/HILO:\s+(HI|LO)/i);
  if (hiloMatch) {
    const side = hiloMatch[1].toUpperCase();
    return side === 'HI' ? (sum >= 152 ? 'won' : 'lost') : sum <= 148 ? 'won' : 'lost';
  }

  const tcMatch = p.match(/Total Colour:\s+(RED|BLUE|GREEN)\s*\+\s*(RED|BLUE|GREEN)/i);
  if (tcMatch) {
    const c1 = tcMatch[1].toLowerCase();
    const c2 = tcMatch[2].toLowerCase();
    return winCol === c1 || winCol === c2 ? 'won' : 'lost';
  }

  const b49Match = p.match(/Bet49.*\[([\d,\s]+)\]/i);
  if (b49Match) {
    const picks = b49Match[1]
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));
    return balls.some((b) => picks.includes(b)) ? 'won' : 'lost';
  }

  const low = p.toLowerCase();
  if (low === 'red' || low === 'green' || low === 'blue') return winCol === low ? 'won' : 'lost';
  if (low === 'big') return sum >= 152 ? 'won' : 'lost';
  if (low === 'small') return sum <= 148 ? 'won' : 'lost';
  return null;
}

export default function SignalVerification() {
  const { draws } = useDraws(500);
  const { signals, reload } = useSignals();
  const [autoMsg, setAutoMsg] = useState<string | null>(null);

  const accuracy = signalAccuracy(signals);

  function resolve(id: string, status: 'won' | 'lost') {
    updateSignalStatus(id, status);
    reload();
  }

  function autoVerifyAll() {
    const drawMap = new Map<string, Draw>();
    for (const d of draws) drawMap.set(String(d.period_id), d);

    let updated = 0;
    for (const s of signals.filter((x) => x.status === 'pending')) {
      const matched = drawMap.get(String(s.period_id));
      if (!matched) continue;
      const outcome = evaluateSignalOutcome(String(s.prediction), matched);
      if (!outcome) continue;
      updateSignalStatus(s.id, outcome);
      updated += 1;
    }

    if (updated > 0) {
      addSystemLog('info', 'analyzer', `Auto-verified ${updated} pending signal(s) against live draws.`);
    }
    reload();
    setAutoMsg(
      updated > 0
        ? `Auto-verified ${updated} signal(s) against live draws.`
        : 'No pending signals matched a completed draw ID yet.'
    );
  }

  const pending = signals.filter((s) => s.status === 'pending');
  const resolved = signals.filter((s) => s.status !== 'pending');

  return (
    <div>
      <PageHeader
        title="Signal Verification"
        subtitle="Verified win/loss records against live KuroSoft outcomes"
        right={
          <div className="flex items-center gap-2">
            <LiveBadge label="Verified Records" />
            <button
              className="btn-primary !py-2 text-xs"
              disabled={pending.length === 0}
              onClick={autoVerifyAll}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Auto-Verify
            </button>
          </div>
        }
      />

      {autoMsg && (
        <p className="mb-4 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-300">
          {autoMsg}
        </p>
      )}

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
              {pending.slice(0, 12).map((s) => (
                <div key={s.id} className="rounded-xl border border-ink-700/60 bg-ink-850 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-white">{s.prediction}</p>
                    <p className="font-mono text-[11px] text-slate-500">#{s.period_id}</p>
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      className="btn-primary flex-1 !py-2 text-xs"
                      onClick={() => resolve(s.id, 'won')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Won
                    </button>
                    <button
                      className="btn-ghost flex-1 !py-2 text-xs hover:!border-red-500/40 hover:!text-red-300"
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
                    <p className="text-sm font-medium text-white">{s.prediction}</p>
                    <p className="text-[11px] text-slate-500">#{s.period_id}</p>
                  </div>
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
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
