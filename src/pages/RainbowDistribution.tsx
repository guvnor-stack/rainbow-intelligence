import { useDraws } from '@/lib/hooks';
import { LiveBadge, PageHeader, StatCard } from '@/components/ui';

export default function RainbowDistribution() {
  const { draws, loading } = useDraws(240);

  const ballFreq = Array(50).fill(0);
  let hi = 0;
  let mid = 0;
  let lo = 0;
  let evenBalls = 0;
  let oddBalls = 0;

  for (const d of draws) {
    const balls = d.balls ?? [];
    const sum = d.total ?? balls.reduce((a, b) => a + b, 0);
    if (sum >= 152) hi++;
    else if (sum >= 149) mid++;
    else lo++;

    for (const b of balls) {
      if (b >= 1 && b <= 49) ballFreq[b]++;
      if (b % 2 === 0) evenBalls++;
      else oddBalls++;
    }
  }

  const maxFreq = Math.max(...ballFreq.slice(1), 1);
  const nonZero = ballFreq.slice(1).filter((v) => v > 0);
  const minFreq = nonZero.length ? Math.min(...nonZero) : 0;
  const hottest = ballFreq.slice(1).indexOf(maxFreq) + 1;
  const coldest = nonZero.length ? ballFreq.slice(1).indexOf(minFreq) + 1 : 0;
  const totalDraws = draws.length || 1;
  const totalBalls = evenBalls + oddBalls || 1;

  return (
    <div>
      <PageHeader
        title="Rainbow Distribution"
        subtitle="Ball frequency (1–49), Hi/Mid/Lo and Even/Odd split across verified draws"
        right={<LiveBadge label="Live & Verified" />}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Hi (152+)" value={`${((hi / totalDraws) * 100).toFixed(1)}%`} sub={`${hi} draws`} />
        <StatCard label="Lo (≤148)" value={`${((lo / totalDraws) * 100).toFixed(1)}%`} sub={`${lo} draws (Mid: ${mid})`} />
        <StatCard label="Hottest ball" value={loading || !draws.length ? '—' : `#${hottest}`} sub={`${maxFreq} hits`} />
        <StatCard label="Coldest ball" value={loading || !draws.length ? '—' : `#${coldest}`} sub={`${minFreq} hits`} />
      </div>

      <div className="mt-5 card p-4">
        <h2 className="mb-4 font-display text-sm font-semibold text-white">Ball frequency (1–49)</h2>
        <div className="flex h-44 items-end gap-0.5 overflow-x-auto pb-1">
          {ballFreq.slice(1).map((count, idx) => {
            const n = idx + 1;
            const bg =
              n === 49
                ? 'bg-amber-400'
                : n % 3 === 1
                  ? 'bg-red-500'
                  : n % 3 === 2
                    ? 'bg-blue-500'
                    : 'bg-emerald-500';
            return (
              <div key={n} className="flex min-w-[14px] flex-1 flex-col items-center gap-1">
                <span className="font-mono text-[8px] text-slate-500">{count}</span>
                <div className={`w-full rounded-t ${bg}`} style={{ height: `${(count / maxFreq) * 100}%`, minHeight: 3 }} />
                <span className="font-mono text-[9px] text-slate-400">{n}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Hi / Lo split</h2>
          <div className="flex h-4 overflow-hidden rounded-full bg-ink-700">
            <div
              className="flex items-center justify-center bg-amber-500/80 text-[10px] font-bold text-black"
              style={{ width: `${(hi / totalDraws) * 100}%` }}
            >
              {((hi / totalDraws) * 100).toFixed(0)}%
            </div>
            <div
              className="flex items-center justify-center bg-sky-500/80 text-[10px] font-bold text-black"
              style={{ width: `${(lo / totalDraws) * 100}%` }}
            >
              {((lo / totalDraws) * 100).toFixed(0)}%
            </div>
          </div>
          <div className="mt-3 flex justify-between text-xs text-slate-400">
            <span>Hi (152–279): {hi}</span>
            <span>Mid (149–151): {mid}</span>
            <span>Lo (21–148): {lo}</span>
          </div>
        </div>

        <div className="card p-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Ball parity (Even / Odd)</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-ink-700/60 bg-ink-850 p-3">
              <p className="text-[11px] text-slate-500">Even balls</p>
              <p className="mt-1 font-display text-xl font-semibold text-white">
                {((evenBalls / totalBalls) * 100).toFixed(1)}%
              </p>
              <p className="text-[11px] text-slate-500">{evenBalls} balls</p>
            </div>
            <div className="rounded-xl border border-ink-700/60 bg-ink-850 p-3">
              <p className="text-[11px] text-slate-500">Odd balls</p>
              <p className="mt-1 font-display text-xl font-semibold text-white">
                {((oddBalls / totalBalls) * 100).toFixed(1)}%
              </p>
              <p className="text-[11px] text-slate-500">{oddBalls} balls</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
