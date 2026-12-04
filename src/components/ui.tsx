import type { ReactNode } from 'react';
import { AlertTriangle, FlaskConical, ShieldCheck } from 'lucide-react';
import type { Draw, Colour } from '@/lib/types';
import { COLOUR_HEX, drawWinColour, drawNumber } from '@/lib/analytics';

export function DrawBalls({ draw, size = 'md' }: { draw: Draw; size?: 'sm' | 'md' }) {
  const cls = size === 'sm' ? 'h-5 w-5 text-[9px]' : 'h-7 w-7 text-[11px]';
  if (!draw.balls || draw.balls.length === 0) {
    return draw.number !== null ? <NumberBall n={draw.number} small={size === 'sm'} /> : <span className="text-slate-600">—</span>;
  }
  return (
    <span className="inline-flex gap-1">
      {draw.balls.map((b, i) => (
        <span
          key={i}
          className={`inline-flex items-center justify-center rounded-md font-mono font-bold text-white ${cls}`}
          style={{
            backgroundColor:
              b === 49
                ? '#64748b'
                : b % 3 === 1
                  ? COLOUR_HEX.red
                  : b % 3 === 2
                    ? COLOUR_HEX.blue
                    : COLOUR_HEX.green,
          }}
        >
          {b}
        </span>
      ))}
    </span>
  );
}

export function OriginBadge({ origin }: { origin: Draw['origin'] }) {
  if (origin === 'demo') return <DemoBadge label="Demo" />;
  if (origin === 'imported') return <LiveBadge label="Imported" />;
  return <LiveBadge label="Live" />;
}

export function DemoBadge({ label = 'Demo data' }: { label?: string }) {
  return (
    <span className="badge-demo">
      <FlaskConical className="h-3 w-3" /> {label}
    </span>
  );
}

export function LiveBadge({ label = 'Verified' }: { label?: string }) {
  return (
    <span className="badge-live">
      <ShieldCheck className="h-3 w-3" /> {label}
    </span>
  );
}

export function SourceNotice() {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2.5 text-xs leading-relaxed text-amber-300/90">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        Live collector is not connected. All results and signals below are synthetic demo data
        for interface preview — they are not real 49ja results and must not be used for decisions.
      </span>
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  accent?: string;
}) {
  return (
    <div className="card p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`stat-value mt-1.5 ${accent ?? ''}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export function DrawColourPill({ draw }: { draw: Draw }) {
  const c = drawWinColour(draw);
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize"
      style={{
        backgroundColor: c in COLOUR_HEX ? `${COLOUR_HEX[c]}1f` : '#1a2438',
        color: c in COLOUR_HEX ? COLOUR_HEX[c] : '#94a3b8',
      }}
    >
      <ColourDot colour={c} className="h-2 w-2" />
      {c === 'draw' ? 'Draw' : c}
    </span>
  );
}

export function DrawTotal({ draw }: { draw: Draw }) {
  const n = drawNumber(draw);
  return n !== null ? <NumberBall n={n} small /> : <span className="text-slate-600">—</span>;
}

export function ColourDot({ colour, className = 'h-3 w-3' }: { colour: string; className?: string }) {
  return (
    <span
      className={`inline-block rounded-full ${className}`}
      style={{ backgroundColor: COLOUR_HEX[colour] ?? '#64748b' }}
    />
  );
}

export function NumberBall({ n, small = false }: { n: number; small?: boolean }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-mono font-semibold ${
        small ? 'h-6 w-6 text-[11px]' : 'h-8 w-8 text-sm'
      } text-white`}
      style={{ background: 'linear-gradient(135deg, #243252, #121a2b)', border: '1px solid #3b4d75' }}
    >
      {n}
    </span>
  );
}

export function ColourPill({ colour }: { colour: Colour }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize"
      style={{ backgroundColor: `${COLOUR_HEX[colour]}1f`, color: COLOUR_HEX[colour] }}
    >
      <ColourDot colour={colour} className="h-2 w-2" />
      {colour}
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-white md:text-2xl">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 p-8 text-center">
      <p className="text-sm text-slate-400">{message}</p>
    </div>
  );
}
