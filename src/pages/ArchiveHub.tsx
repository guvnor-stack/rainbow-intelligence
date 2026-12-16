import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Grid,
  Search,
  Send,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  detectSequentialGaps,
  getBallColour,
  normalizeAndValidateDraw,
  type DrawRecord,
} from '../lib/bet9jaDomain';
import { QUANT_STRATEGIES } from '../lib/strategiesCatalog';
import { type EngineConfig, type LeaderboardRow } from '../lib/stakingEngines';
import {
  exportDrawsCsv,
  exportDrawsPdfReport,
  parseCsvDraws,
  parsePdfDraws,
} from '../lib/storageBackup';
import { DrawBallsRow, WinColourBadge, fmtNgn } from '../components/BallBadges';

/* ───────────────────────── 1. MISSED DRAWS VIEW ───────────────────────── */
export function MissedDrawsView({
  oldestFirst,
  cfg,
}: {
  oldestFirst: DrawRecord[];
  cfg: EngineConfig;
}) {
  const [lookback, setLookback] = useState(30);
  const [stratId, setStratId] = useState('ALL');

  const missedEvents = useMemo(() => {
    const startIdx = Math.max(0, oldestFirst.length - lookback - 1);
    const events: {
      drawId: string;
      balls: number[];
      winCol: DrawRecord['winningColour'];
      strategyName: string;
      pickLabel: string;
      won: boolean;
      flatPnl: number;
    }[] = [];

    const targets = stratId === 'ALL' ? QUANT_STRATEGIES : QUANT_STRATEGIES.filter((s) => s.id === stratId);
    for (let i = startIdx; i < oldestFirst.length - 1; i++) {
      const nextDraw = oldestFirst[i + 1];
      for (const st of targets) {
        const sig = st.evaluate(oldestFirst, i);
        if (!sig.ready) continue;
        const won = st.isWin(nextDraw, sig);
        const flatPnl = won ? cfg.baseBet * (sig.effectiveOdds - 1) : -cfg.baseBet;
        events.push({
          drawId: nextDraw.drawId,
          balls: nextDraw.balls,
          winCol: nextDraw.winningColour,
          strategyName: st.name,
          pickLabel: sig.pickLabel,
          won,
          flatPnl,
        });
      }
    }
    return events.reverse();
  }, [oldestFirst, lookback, stratId, cfg.baseBet]);

  const netMissed = missedEvents.reduce((a, b) => a + b.flatPnl, 0);
  const wins = missedEvents.filter((e) => e.won).length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Clock className="h-5 w-5 text-amber-400" /> Missed Draws Catch-Up Simulator
          </h2>
          <p className="text-xs text-slate-400">
            Review every BET signal and outcome that occurred while you were offline ({wins}W / {missedEvents.length - wins}L · Flat Net: <strong className={netMissed >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{netMissed >= 0 ? '+' : ''}{fmtNgn(netMissed)}</strong>)
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <select value={stratId} onChange={(e) => setStratId(e.target.value)} className="rounded-lg border border-slate-700 bg-[#06080d] px-3 py-1.5 text-white">
            <option value="ALL">All Strategies</option>
            {QUANT_STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={lookback} onChange={(e) => setLookback(Number(e.target.value))} className="rounded-lg border border-slate-700 bg-[#06080d] px-3 py-1.5 text-white">
            <option value={20}>Last 20 Draws</option>
            <option value={50}>Last 50 Draws</option>
            <option value={100}>Last 100 Draws</option>
            <option value={250}>Last 250 Draws</option>
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400 uppercase sticky top-0">
              <tr><th className="px-4 py-3">Draw ID</th><th className="px-4 py-3">Drawn Balls</th><th className="px-4 py-3">Strategy</th><th className="px-4 py-3">Signal Pick</th><th className="px-4 py-3">Outcome</th><th className="px-4 py-3">Flat P&amp;L</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {missedEvents.map((e, i) => (
                <tr key={`${e.drawId}-${e.strategyName}-${i}`} className="hover:bg-slate-900/50">
                  <td className="px-4 py-2.5 mono-num text-slate-300">#{e.drawId}</td>
                  <td className="px-4 py-2.5"><DrawBallsRow balls={e.balls} /></td>
                  <td className="px-4 py-2.5 text-slate-200">{e.strategyName}</td>
                  <td className="px-4 py-2.5 mono-num text-amber-300">{e.pickLabel}</td>
                  <td className={`px-4 py-2.5 font-bold ${e.won ? 'text-emerald-400' : 'text-rose-400'}`}>{e.won ? 'WON' : 'LOST'}</td>
                  <td className={`px-4 py-2.5 mono-num font-bold ${e.flatPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{e.flatPnl >= 0 ? '+' : ''}{fmtNgn(e.flatPnl)}</td>
                </tr>
              ))}
              {missedEvents.length === 0 && (
                <tr><td colSpan={6} className="p-8 text-center text-slate-500">No signals triggered in this lookback window.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── 2. DRAW HISTORY, 10x10 COLLECTOR & GAP HEALING ───────────────────────── */
export function DrawHistoryView({
  draws,
  onImportDraws,
}: {
  draws: DrawRecord[];
  onImportDraws: (incoming: DrawRecord[]) => Promise<{ inserted: number; duplicates: number; invalid: number }>;
}) {
  const [query, setQuery] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);

  // Visual 10x10 / 49-Ball Picker & Manual Entry state
  const [entryDrawId, setEntryDrawId] = useState('');
  const [pickedBalls, setPickedBalls] = useState<number[]>([]);
  const [manualText, setManualText] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const gapAudit = useMemo(() => detectSequentialGaps(draws), [draws]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return draws.slice(0, 200);
    return draws.filter((d) => d.drawId.includes(q) || d.balls.join(',').includes(q)).slice(0, 200);
  }, [draws, query]);

  async function handleFileUpload(file: File) {
    setStatusMsg(`Reading ${file.name}...`);
    try {
      const lower = file.name.toLowerCase();
      const parsed = lower.endsWith('.pdf')
        ? await parsePdfDraws(file)
        : parseCsvDraws(await file.text());

      if (parsed.valid.length === 0) {
        setStatusMsg(`⚠️ No valid 6-ball draws found in ${file.name} (${parsed.invalidRows} invalid rows).`);
        return;
      }
      const res = await onImportDraws(parsed.valid);
      setStatusMsg(`✅ Imported ${res.inserted} new draws from ${file.name} (${res.duplicates} duplicates skipped, ${parsed.invalidRows + res.invalid} invalid).`);
    } catch (err) {
      setStatusMsg(`❌ Import error: ${(err as Error).message}`);
    }
  }

  function toggleBall(b: number) {
    setPickedBalls((prev) => {
      if (prev.includes(b)) return prev.filter((x) => x !== b);
      if (prev.length >= 6) return prev;
      return [...prev, b].sort((a, c) => a - c);
    });
  }

  async function savePickedDraw() {
    const balls = manualText.trim()
      ? manualText.split(/[,\s-]+/).map((x) => parseInt(x.trim(), 10)).filter(Number.isFinite)
      : pickedBalls;
    const check = normalizeAndValidateDraw(entryDrawId, balls, new Date().toISOString(), manualText.trim() ? 'manual' : 'picker');
    if (!check.ok) {
      setStatusMsg(`❌ ${check.errors.join(', ')}`);
      return;
    }
    const res = await onImportDraws([check.draw]);
    setStatusMsg(res.inserted > 0 ? `✅ Saved Draw #${check.draw.drawId}!` : `ℹ️ Draw #${check.draw.drawId} already exists.`);
    setPickedBalls([]);
    setManualText('');
    setEntryDrawId('');
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Verified Draw History ({draws.length.toLocaleString()} Draws)</h2>
          <p className="text-xs text-slate-400">
            Continuity: <span className="mono-num text-emerald-400 font-bold">{gapAudit.continuityPct.toFixed(1)}%</span> · Range #{gapAudit.minId ?? '—'} → #{gapAudit.maxId ?? '—'} · Missing Gaps: <span className="mono-num text-amber-300 font-bold">{gapAudit.gapCount}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <input ref={fileRef} type="file" accept=".csv,.txt,.pdf" className="hidden" onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])} />
          <button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-3 py-2 font-semibold text-white">
            <Upload className="h-3.5 w-3.5" /> Import CSV / PDF
          </button>
          <button onClick={() => setShowPicker(!showPicker)} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 font-semibold text-emerald-300">
            <Grid className="h-3.5 w-3.5" /> {showPicker ? 'Hide Ball Collector' : 'Ball Collector / Heal Gap'}
          </button>
          <button onClick={() => exportDrawsCsv(draws)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 font-semibold text-slate-200 hover:bg-slate-700">
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button onClick={() => exportDrawsPdfReport(draws)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 font-semibold text-slate-200 hover:bg-slate-700">
            <FileText className="h-3.5 w-3.5" /> PDF Report
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-200">{statusMsg}</div>
      )}

      {/* Missing Gaps Banner */}
      {gapAudit.gapCount > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs space-y-2">
          <div className="flex items-center gap-2 font-bold text-amber-300">
            <Wrench className="h-4 w-4" /> {gapAudit.gapCount} Missing Sequential Draw ID(s) Detected — Click any ID to heal:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {gapAudit.missingIds.slice(0, 24).map((id) => (
              <button
                key={id}
                onClick={() => { setEntryDrawId(id); setShowPicker(true); }}
                className="mono-num rounded bg-amber-500/20 hover:bg-amber-500/40 px-2 py-0.5 text-amber-200 border border-amber-500/40"
              >
                #{id}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Visual Ball Collector & Manual Entry */}
      {showPicker && (
        <div className="rounded-xl border border-emerald-500/30 bg-[#0c1018] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold text-white text-sm">Visual 49ja Ball-Collector &amp; Manual Entry</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                placeholder="Draw ID (e.g. 52104)"
                value={entryDrawId}
                onChange={(e) => setEntryDrawId(e.target.value)}
                className="mono-num w-36 rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white"
              />
              <input
                type="text"
                placeholder="Or type 6 balls: 4,11,19,27,33,49"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                className="mono-num w-56 rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1.5 text-white"
              />
              <button onClick={savePickedDraw} className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-1.5 font-bold text-white">
                Save Draw ({manualText ? 'Text' : `${pickedBalls.length}/6`})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 sm:grid-cols-10 gap-1.5">
            {Array.from({ length: 49 }, (_, i) => i + 1).map((b) => {
              const selected = pickedBalls.includes(b);
              const col = getBallColour(b);
              const baseCol =
                col === 'GOLD'
                  ? 'border-amber-500/50 text-amber-300'
                  : col === 'RED'
                    ? 'border-rose-500/40 text-rose-300'
                    : col === 'BLUE'
                      ? 'border-blue-500/40 text-blue-300'
                      : 'border-emerald-500/40 text-emerald-300';
              return (
                <button
                  key={b}
                  onClick={() => toggleBall(b)}
                  className={`mono-num rounded-lg border py-2 text-xs font-bold transition ${
                    selected
                      ? 'bg-white text-slate-950 border-white scale-105'
                      : `bg-[#06080d] hover:bg-slate-800 ${baseCol}`
                  }`}
                >
                  {b}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Table */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          type="text"
          placeholder="Search Draw ID or ball number..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full rounded-xl border border-slate-800 bg-[#0c1018] pl-9 pr-4 py-2.5 text-xs text-white"
        />
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0c1018] overflow-hidden">
        <div className="max-h-[500px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400 uppercase sticky top-0">
              <tr><th className="px-4 py-3">Draw ID</th><th className="px-4 py-3">Balls (Sorted 1–49)</th><th className="px-4 py-3">Sum / HML</th><th className="px-4 py-3">R / G / B</th><th className="px-4 py-3">Win Colour</th><th className="px-4 py-3">Origin</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filtered.map((d) => (
                <tr key={d.drawId} className="hover:bg-slate-900/50">
                  <td className="px-4 py-2.5 mono-num text-slate-300">#{d.drawId}</td>
                  <td className="px-4 py-2.5"><DrawBallsRow balls={d.balls} /></td>
                  <td className="px-4 py-2.5 mono-num">{d.sum} ({d.hml})</td>
                  <td className="px-4 py-2.5 mono-num text-slate-400">{d.redCount}/{d.greenCount}/{d.blueCount}{d.hasGold49 ? ' ★49' : ''}</td>
                  <td className="px-4 py-2.5"><WinColourBadge colour={d.winningColour} /></td>
                  <td className="px-4 py-2.5 uppercase text-[10px] text-slate-500">{d.origin}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── 3. ALERTS VIEW ───────────────────────── */
export interface AlertConfig {
  webhookUrl: string;
  enabled: boolean;
  alertOnBetTrigger: boolean;
  alertOnStreak4: boolean;
  alertOnThreat100k: boolean;
}

export function AlertsView({
  alertConfig,
  onSaveAlerts,
  leaderboard,
}: {
  alertConfig: AlertConfig;
  onSaveAlerts: (next: AlertConfig) => Promise<void>;
  leaderboard: LeaderboardRow[];
}) {
  const [cfg, setCfg] = useState<AlertConfig>(alertConfig);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    await onSaveAlerts(cfg);
    setMsg('✅ Alert rules saved!');
    setTimeout(() => setMsg(null), 3000);
  }

  async function testDiscord() {
    try {
      const res = await fetch('/api/alerts/test-discord', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookUrl: cfg.webhookUrl }),
      });
      const data = await res.json();
      setMsg(data.ok ? '✅ Test alert delivered to Discord!' : `❌ ${data.error}`);
    } catch (e) {
      setMsg(`❌ ${(e as Error).message}`);
    }
  }

  const dangerRows = leaderboard.filter((r) => r.threatLevel !== 'SAFE');

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-5 space-y-4">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Bell className="h-5 w-5 text-blue-400" /> Discord &amp; Risk Alert Rules
        </h2>
        <label className="block text-xs text-slate-400">
          Discord Webhook URL
          <input
            type="password"
            placeholder="https://discord.com/api/webhooks/..."
            value={cfg.webhookUrl}
            onChange={(e) => setCfg({ ...cfg, webhookUrl: e.target.value })}
            className="mono-num mt-1 w-full rounded-lg border border-slate-700 bg-[#06080d] px-3 py-2 text-white"
          />
        </label>

        <div className="space-y-2.5 text-xs text-slate-200">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
            Enable Automated Notifications
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={cfg.alertOnBetTrigger} onChange={(e) => setCfg({ ...cfg, alertOnBetTrigger: e.target.checked })} />
            Alert on Active BET Triggers (New Signal Ready)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={cfg.alertOnStreak4} onChange={(e) => setCfg({ ...cfg, alertOnStreak4: e.target.checked })} />
            Alert on 4+ Colour / HML Streaks
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={cfg.alertOnThreat100k} onChange={(e) => setCfg({ ...cfg, alertOnThreat100k: e.target.checked })} />
            Alert when Recovery Threat Exceeds ₦100,000
          </label>
        </div>

        {msg && <div className="text-xs text-emerald-300">{msg}</div>}

        <div className="flex gap-2 pt-2">
          <button onClick={save} className="rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-bold text-white">
            Save Alert Rules
          </button>
          <button onClick={testDiscord} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700">
            <Send className="h-3.5 w-3.5" /> Send Test Discord Alert
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-5 space-y-3">
        <h3 className="font-bold text-white text-sm flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400" /> Active Exposure Warnings (&gt;₦100k Monitor)
        </h3>
        {dangerRows.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-emerald-400 pt-2">
            <CheckCircle2 className="h-4 w-4" /> All strategies currently within SAFE exposure limits!
          </div>
        ) : (
          <div className="space-y-2">
            {dangerRows.map((r) => (
              <div key={r.strategy.id} className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs">
                <div className="font-bold text-rose-300">{r.strategy.name} — {r.threatLevel}</div>
                <div className="text-slate-300 mt-0.5">
                  Normalized worst-case / active exposure at ₦100 base: <strong className="mono-num">{fmtNgn(r.normalizedMaxExposure)}</strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── 4. BEGINNER GUIDE VIEW ───────────────────────── */
export function BeginnerGuideView() {
  const sections = [
    {
      title: '1. Bet9ja 49ja Colour Pools & Gold 49 Rule',
      body: 'Balls 1–48 divide evenly into 16 balls per colour: n % 3 === 1 is RED (1, 4, 7... 46), n % 3 === 2 is BLUE (2, 5, 8... 47), and n % 3 === 0 is GREEN (3, 6, 9... 48). Ball 49 is strictly GOLD and NEVER counts toward Red, Green, or Blue. Winning Colour goes to whichever of Red/Green/Blue has the strictly unique highest ball count; ties result in DRAW.',
    },
    {
      title: '2. Sum Ranges (HML) & Bet9ja Stake Ladder',
      body: 'The 6 sorted balls sum between 21 and 279: LO is ≤ 148, MID is 149–151, and HI is ≥ 152. Bet9ja minimum stake is ₦50, with valid single-ticket stakes at ₦50, ₦75, ₦100, and ₦50 increments above ₦100 (₦150, ₦200...). Whenever a calculated stake exceeds ₦1,000,000, the terminal displays slipsNeeded = Math.ceil(stake / 1,000,000) so you know how many ₦1M slips to submit.',
    },
    {
      title: '3. The 5 Quantitative Staking Engines',
      body: '(1) Flat Stake keeps constant risk. (2) Recovery Progression uses Smart Shield drawdown tiers (reducing recovery pace as DD grows and capping at min(12% live, 10% start)) or Tiered Dragon 15 (max 6x). (3) Compounding (% of Wallet) sweeps safe percentages under 16.5% DD (Bet Zero 2) or 28.5% DD (others) with optional 1.5x Profit Vault Locking. (4) Max-Win Optimizer tests 8 bounded systems (Smart Bounce, Win-Streak, 1-3-2-6, Oscar\'s Grind, etc.). (5) Turbo Growth targets maximum velocity expansion.',
    },
    {
      title: '4. Safe Session Habits & >₦100k Threat Alert',
      body: 'Always run a Day Session with an auto-stop Profit Target, verify dataset continuity via Draw History Gap Healing before backtesting, and heed any WATCH/DANGER badge if normalized recovery exposure threatens >₦100,000.',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-[#0c1018] p-5">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-emerald-400" /> 49ja Quantitative Terminal — Beginner Manual
        </h2>
        <p className="text-xs text-slate-400 mt-1">Everything you need to know about Bet9ja 49ja rules, staking math, and risk control.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {sections.map((s) => (
          <div key={s.title} className="rounded-xl border border-slate-800 bg-[#0c1018] p-5 space-y-2">
            <h3 className="font-bold text-amber-300 text-sm">{s.title}</h3>
            <p className="text-xs leading-relaxed text-slate-300">{s.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
