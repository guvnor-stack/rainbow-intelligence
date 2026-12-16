import { getBallColour, type WinningColour } from '../lib/bet9jaDomain';

export function fmtNgn(n: number, decimals = 0): string {
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString('en-NG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${n < 0 ? '-' : ''}₦${formatted}`;
}

export function BallBadge({ ball, size = 'md' }: { ball: number; size?: 'sm' | 'md' }) {
  const col = getBallColour(ball);
  const cls =
    col === 'GOLD'
      ? 'bg-amber-500/25 text-amber-300 border-amber-400/60'
      : col === 'RED'
        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
        : col === 'BLUE'
          ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  const dim = size === 'sm' ? 'h-6 w-6 text-[11px]' : 'h-7 w-7 text-xs';

  return (
    <span className={`mono-num inline-flex items-center justify-center rounded-md border font-bold ${cls} ${dim}`}>
      {ball}
    </span>
  );
}

export function DrawBallsRow({ balls, size = 'sm' }: { balls: number[]; size?: 'sm' | 'md' }) {
  return (
    <div className="inline-flex flex-wrap gap-1">
      {balls.map((b, i) => (
        <BallBadge key={`${b}-${i}`} ball={b} size={size} />
      ))}
    </div>
  );
}

export function WinColourBadge({ colour }: { colour: WinningColour }) {
  const cls =
    colour === 'RED'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : colour === 'GREEN'
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
        : colour === 'BLUE'
          ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
          : 'bg-slate-700/40 text-slate-300 border-slate-600';
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${cls}`}>
      {colour}
    </span>
  );
}

export function ThreatBadge({ level, exposure }: { level: 'SAFE' | 'WATCH' | 'DANGER'; exposure?: number }) {
  const cls =
    level === 'SAFE'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : level === 'WATCH'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
        : 'bg-rose-500/20 text-rose-300 border-rose-500/50';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${cls}`}>
      {level}
      {exposure !== undefined ? ` (${fmtNgn(exposure)})` : ''}
    </span>
  );
}
