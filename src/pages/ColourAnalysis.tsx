import { useState } from 'react';
import { useDraws } from '@/lib/hooks';
import { colourCounts, colourPercentages, COLOUR_HEX, COLOURS, drawWinColour } from '@/lib/analytics';
import type { Colour } from '@/lib/types';
import { ColourDot, DemoBadge, PageHeader, SourceNotice, StatCard } from '@/components/ui';

const WINDOWS = [
  { label: 'Last 50', size: 50 },
  { label: 'Last 100', size: 100 },
  { label: 'Last 240', size: 240 },
];

export default function ColourAnalysis() {
  const { draws, loading } = useDraws(240);
  const [windowSize, setWindowSize] = useState(100);
  const [focus, setFocus] = useState<Colour>('red');

  const slice = draws.slice(0, windowSize);
  const counts = colourCounts(slice);
  const pct = colourPercentages(slice);

  // 10-round rolling share for the focused colour
  const rolling: number[] = [];
  const oldestFirst = [...slice].reverse();
  for (let i = 0; i < oldestFirst.length; i++) {
    const start = Math.max(0, i - 9);
    const win = oldestFirst.slice(start, i + 1);
    const hit = win.filter((d) => drawWinColour(d) === focus).length;
    rolling.push((hit / win.length) * 100);
  }

  const gap = (() => {
    for (let i = 0; i < slice.length; i++) {
      if (drawWinColour(slice[i]) === focus) return i;
    }
    return slice.length;
  })();

  const maxRolling = 100;
  const points = rolling
    .map((v, i) => `${(i / Math.max(1, rolling.length - 1)) * 100},${maxRolling - v}`)
    .join(' ');

  return (
    <div>
      <PageHeader
        title="Colour Analysis"
        subtitle="Red, Green and Blue frequency breakdown"
        right={<DemoBadge />}
      />

      <div className="mb-5">
        <SourceNotice />
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto">
        {WINDOWS.map((w) => (
          <button
            key={w.size}
            onClick={() => setWindowSize(w.size)}
            className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
              windowSize === w.size
                ? 'bg-blue-600 text-white'
                : 'border border-ink-600 bg-ink-800/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            {w.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3">
        {COLOURS.map((c) => (
          <StatCard
            key={c}
            label={c}
            value={`${pct[c].toFixed(1)}%`}
            sub={`${counts[c]} hits`}
            accent="capitalize"
          />
        ))}
      </div>

      <div className="mt-5 card p-4">
        <h2 className="mb-3 font-display text-sm font-semibold text-white">
          Rolling 10-round hit rate
        </h2>
        <div className="mb-3 flex gap-2">
          {COLOURS.map((c) => (
            <button
              key={c}
              onClick={() => setFocus(c)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition ${
                focus === c ? 'text-white' : 'text-slate-500 hover:text-slate-300'
              }`}
              style={focus === c ? { backgroundColor: `${COLOUR_HEX[c]}33` } : undefined}
            >
              <ColourDot colour={c} className="h-2 w-2" /> {c}
            </button>
          ))}
        </div>
        {loading ? (
          <p className="text-sm text-slate-500">Loading...</p>
        ) : rolling.length < 2 ? (
          <p className="text-sm text-slate-500">Not enough data yet.</p>
        ) : (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="h-40 w-full overflow-visible"
          >
            {[0, 25, 50, 75, 100].map((y) => (
              <line
                key={y}
                x1="0"
                x2="100"
                y1={y}
                y2={y}
                stroke="#1a2438"
                strokeWidth="0.4"
              />
            ))}
            <polyline
              points={points}
              fill="none"
              stroke={COLOUR_HEX[focus]}
              strokeWidth="1.4"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        <div className="mt-2 flex justify-between text-[10px] text-slate-600">
          <span>Oldest</span>
          <span>Now</span>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {COLOURS.map((c) => (
          <div key={c} className="card p-4">
            <div className="flex items-center gap-2">
              <ColourDot colour={c} className="h-3 w-3" />
              <p className="text-sm font-semibold capitalize text-white">{c}</p>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Current absence: <span className="font-mono font-semibold text-white">{gap === slice.length ? 'n/a' : `${gap} rounds`}</span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Window share:{' '}
              <span className="font-mono font-semibold" style={{ color: COLOUR_HEX[c] }}>
                {pct[c].toFixed(1)}%
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Expected fair share: 33.3% — deviation{' '}
              <span className={pct[c] >= 33.3 ? 'text-emerald-400' : 'text-amber-400'}>
                {pct[c] >= 33.3 ? '+' : ''}
                {(pct[c] - 33.3).toFixed(1)}pp
              </span>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
