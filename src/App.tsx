import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, ShieldAlert, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { normalizeAndValidateDraw, type DrawRecord } from './lib/bet9jaDomain';
import { QUANT_STRATEGIES } from './lib/strategiesCatalog';
import { DEFAULT_ENGINE_CONFIG, buildLeaderboard, type EngineConfig } from './lib/stakingEngines';
import { loadDrawsFromIndexedDb, saveDrawsToIndexedDb } from './lib/storageBackup';
import {
  DaySessionView,
  LivePicksView,
  LivePnlGoalView,
  type DaySessionRecord,
} from './pages/PlayAndSessionHub';
import {
  CapitalStakesView,
  LeaderboardView,
  SnowballLabView,
  StrategyGuideView,
} from './pages/AnalysisHub';
import {
  AlertsView,
  BeginnerGuideView,
  DrawHistoryView,
  MissedDrawsView,
  type AlertConfig,
} from './pages/ArchiveHub';

type HubId = 'play' | 'session' | 'analysis' | 'archive';
type ViewId =
  | 'live_picks'
  | 'live_pnl'
  | 'day_session'
  | 'leaderboard'
  | 'strategy_guide'
  | 'capital_stakes'
  | 'snowball_lab'
  | 'missed_draws'
  | 'draw_history'
  | 'alerts'
  | 'beginner_guide';

const SESSIONS_STORAGE_KEY = '49ja_sessions_v1';
const ALERTS_STORAGE_KEY = '49ja_alerts_v1';

// Direct literal import.meta.env references (required by Vite on Vercel)
const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const HAS_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

const HUBS: { id: HubId; label: string; views: { id: ViewId; label: string }[] }[] = [
  {
    id: 'play',
    label: '1. Play Hub',
    views: [
      { id: 'live_picks', label: 'Live Picks' },
      { id: 'live_pnl', label: 'Live P&L & Goal' },
    ],
  },
  {
    id: 'session',
    label: '2. Day Session',
    views: [{ id: 'day_session', label: 'Day Session' }],
  },
  {
    id: 'analysis',
    label: '3. Analysis Hub',
    views: [
      { id: 'leaderboard', label: 'Leaderboard' },
      { id: 'strategy_guide', label: 'Strategy Guide' },
      { id: 'capital_stakes', label: 'Capital & Stakes' },
      { id: 'snowball_lab', label: 'Snowball Lab' },
    ],
  },
  {
    id: 'archive',
    label: '4. Archive Hub',
    views: [
      { id: 'missed_draws', label: 'Missed Draws' },
      { id: 'draw_history', label: 'Draw History' },
      { id: 'alerts', label: 'Alerts' },
      { id: 'beginner_guide', label: 'Beginner Guide' },
    ],
  },
];

async function tryFetchJson(url: string, options?: RequestInit) {
  try {
    const res = await fetch(url, options);
    if (!res.ok) return { __httpError: res.status };
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return { __httpError: 'not-json' };
    return await res.json();
  } catch (e) {
    return { __httpError: (e as Error).message };
  }
}

async function fetchDrawsFromSupabase(maxRows = 10000): Promise<{ draws: DrawRecord[]; err?: string }> {
  if (!HAS_SUPABASE) return { draws: [], err: 'Supabase env missing' };
  const byId = new Map<string, DrawRecord>();

  const liveRes = await tryFetchJson(
    `${SUPABASE_URL}/rest/v1/draws?select=period_id,draw_time,balls,origin&origin=eq.live&order=created_at.desc&limit=500`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
  );
  if (Array.isArray(liveRes)) {
    for (const r of liveRes) {
      const check = normalizeAndValidateDraw(r.period_id, r.balls || [], r.draw_time || null, 'live');
      if (check.ok) byId.set(check.draw.drawId, check.draw);
    }
  } else if (liveRes?.__httpError) {
    return { draws: [], err: `Supa HTTP ${liveRes.__httpError}` };
  }

  const pageSize = 1000;
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const rows = await tryFetchJson(
      `${SUPABASE_URL}/rest/v1/draws?select=period_id,draw_time,balls,origin&order=created_at.desc&limit=${pageSize}&offset=${offset}`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
    );
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const r of rows) {
      const origin: DrawRecord['origin'] = r.origin === 'imported' ? 'csv' : 'live';
      const check = normalizeAndValidateDraw(r.period_id, r.balls || [], r.draw_time || null, origin);
      if (check.ok && !byId.has(check.draw.drawId)) byId.set(check.draw.drawId, check.draw);
    }
    if (rows.length < pageSize) break;
  }

  return { draws: [...byId.values()].sort((a, b) => Number(b.drawId) - Number(a.drawId)) };
}

async function saveDrawsToSupabase(incoming: DrawRecord[]): Promise<void> {
  if (!HAS_SUPABASE || incoming.length === 0) return;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < incoming.length; i += 300) {
    const chunk = incoming.slice(i, i + 300).map((d) => ({
      period_id: d.drawId,
      game_type: '49ja',
      draw_time: d.timestamp,
      balls: d.balls,
      red_count: d.redCount,
      green_count: d.greenCount,
      blue_count: d.blueCount,
      total: d.sum,
      origin: d.origin === 'live' ? 'live' : 'imported',
      verified: true,
      verified_at: nowIso,
    }));

    try {
      await fetch(`${SUPABASE_URL}/rest/v1/draws?on_conflict=period_id`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=ignore-duplicates,return=minimal',
        },
        body: JSON.stringify(chunk),
      });
    } catch {}
  }
}

export default function App() {
  const [draws, setDraws] = useState<DrawRecord[]>([]);
  const drawsRef = useRef<DrawRecord[]>([]);
  drawsRef.current = draws;

  const [cfg, setCfg] = useState<EngineConfig>(DEFAULT_ENGINE_CONFIG);
  const [showAdvancedCfg, setShowAdvancedCfg] = useState(false);

  const [activeHub, setActiveHub] = useState<HubId>('play');
  const [activeView, setActiveView] = useState<ViewId>('live_picks');
  const [selectedStrategyId, setSelectedStrategyId] = useState(QUANT_STRATEGIES[0].id);

  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [syncNote, setSyncNote] = useState<string>(HAS_SUPABASE ? 'Connecting Supabase + 15s Live...' : '15s Live (No Supabase Keys)...');
  const [lastSyncTime, setLastSyncTime] = useState<string>('');

  const [sessions, setSessions] = useState<DaySessionRecord[]>([]);
  const [alertCfg, setAlertCfg] = useState<AlertConfig>({
    webhookUrl: '',
    enabled: false,
    alertOnBetTrigger: true,
    alertOnStreak4: true,
    alertOnThreat100k: true,
  });

  const notifyDiscordIfEnabled = useCallback(async (mergedDraws: DrawRecord[], currentAlerts: AlertConfig) => {
    if (!currentAlerts.enabled || !currentAlerts.webhookUrl || !currentAlerts.alertOnBetTrigger) return;
    if (mergedDraws.length < 16) return;

    const chrono = [...mergedDraws].reverse();
    const endIdx = chrono.length - 1;
    const activeLines: string[] = [];

    for (const st of QUANT_STRATEGIES) {
      const sig = st.evaluate(chrono, endIdx);
      if (sig.ready) activeLines.push(`• **${st.name}**: \`${sig.pickLabel}\` @ ${sig.effectiveOdds.toFixed(2)}`);
    }
    if (activeLines.length === 0) return;

    const nextDraw = /^\d+$/.test(mergedDraws[0].drawId) ? Number(mergedDraws[0].drawId) + 1 : 'NEXT';
    await tryFetchJson('/api/alerts/test-discord', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webhookUrl: currentAlerts.webhookUrl,
        title: `⚡ Active 49ja Signals for Draw #${nextDraw}`,
        description: activeLines.join('\n'),
        color: 0x3b82f6,
      }),
    });
  }, []);

  const alertCfgRef = useRef(alertCfg);
  alertCfgRef.current = alertCfg;

  const handleSyncLive = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);

    try {
      const currentDraws = drawsRef.current;
      const byId = new Map(currentDraws.map((d) => [d.drawId, d]));
      let newlyAdded: DrawRecord[] = [];
      let syncedSource = '';
      const diag: string[] = [];

      // 1. Try existing Supabase Edge Function (kurosoft-sync)
      if (HAS_SUPABASE) {
        const edgeRes = await tryFetchJson(`${SUPABASE_URL}/functions/v1/kurosoft-sync`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
            'Content-Type': 'application/json',
          },
        });
        if (edgeRes?.ok) {
          const fresh = await fetchDrawsFromSupabase(10000);
          for (const d of fresh.draws) {
            if (!byId.has(d.drawId)) newlyAdded.push(d);
            byId.set(d.drawId, d);
          }
          syncedSource = 'Supabase Live';
        } else {
          diag.push(`Edge:${edgeRes?.error || edgeRes?.__httpError || 'fail'}`);
        }
      }

      // 2. Try Vercel Serverless Proxy (/api/sync)
      if (!syncedSource) {
        const apiRes = await tryFetchJson('/api/sync?limit=200', { method: 'GET' });
        if (apiRes?.ok && Array.isArray(apiRes.draws) && apiRes.draws.length > 0) {
          for (const row of apiRes.draws as DrawRecord[]) {
            if (!byId.has(row.drawId)) {
              byId.set(row.drawId, row);
              newlyAdded.push(row);
            }
          }
          syncedSource = 'Vercel Feed';
        } else {
          diag.push(`VercelAPI:${apiRes?.error || apiRes?.__httpError || 'empty'}`);
        }
      }

      // 3. Fallback: Direct KuroSoft fetch
      if (!syncedSource) {
        const direct = await fetch('https://kurosofthub.com/api/49ja-draws?limit=200', { cache: 'no-store' });
        if (!direct.ok) throw new Error(`Feed HTTP ${direct.status} (${diag.join(', ')})`);
        const payload = await direct.json();
        const list = Array.isArray(payload.draws) ? payload.draws : [];
        if (list.length === 0) throw new Error(`0 draws in feed (${diag.join(', ')})`);

        for (const row of list) {
          const rawBalls = Array.isArray(row.numbers)
            ? row.numbers
            : String(row.dr || '').split(',').map((x: string) => parseInt(x.trim(), 10));
          const check = normalizeAndValidateDraw(row.id, rawBalls, row.timestamp || null, 'live');
          if (check.ok && !byId.has(check.draw.drawId)) {
            byId.set(check.draw.drawId, check.draw);
            newlyAdded.push(check.draw);
          }
        }
        syncedSource = 'Direct Feed';
      }

      const merged = [...byId.values()].sort((a, b) => Number(b.drawId) - Number(a.drawId));
      setDraws(merged);
      await saveDrawsToIndexedDb(merged);
      if (newlyAdded.length > 0 && syncedSource !== 'Supabase Live') {
        await saveDrawsToSupabase(newlyAdded);
      }

      setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setSyncNote(
        newlyAdded.length > 0
          ? `15s Live (${syncedSource}) · +${newlyAdded.length} new`
          : `15s Live (${syncedSource}) · Up to date`
      );

      if (newlyAdded.length > 0) {
        await notifyDiscordIfEnabled(merged, alertCfgRef.current);
      }
    } catch (err) {
      setSyncNote(`Sync issue: ${(err as Error).message}`);
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [notifyDiscordIfEnabled]);

  useEffect(() => {
    (async () => {
      const savedSess = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (savedSess) {
        try { setSessions(JSON.parse(savedSess)); } catch {}
      }
      const savedAlerts = localStorage.getItem(ALERTS_STORAGE_KEY);
      if (savedAlerts) {
        try { setAlertCfg((prev) => ({ ...prev, ...JSON.parse(savedAlerts) })); } catch {}
      }

      const idbBackup = await loadDrawsFromIndexedDb();
      if (idbBackup.length > 0) {
        setDraws(idbBackup);
        drawsRef.current = idbBackup;
      }

      if (HAS_SUPABASE) {
        const supa = await fetchDrawsFromSupabase(10000);
        if (supa.draws.length > 0) {
          const map = new Map(idbBackup.map((d) => [d.drawId, d]));
          for (const d of supa.draws) map.set(d.drawId, d);
          const merged = [...map.values()].sort((a, b) => Number(b.drawId) - Number(a.drawId));
          setDraws(merged);
          drawsRef.current = merged;
          await saveDrawsToIndexedDb(merged);
          setSyncNote(`Loaded ${merged.length.toLocaleString()} draws from Supabase`);
        } else if (supa.err) {
          setSyncNote(`Supabase: ${supa.err}`);
        }
      }

      await handleSyncLive();
    })();

    const timer = setInterval(() => {
      handleSyncLive();
    }, 15000);

    return () => clearInterval(timer);
  }, [handleSyncLive]);

  async function handleImportDraws(incoming: DrawRecord[]) {
    const byId = new Map(draws.map((d) => [d.drawId, d]));
    const newlyAdded: DrawRecord[] = [];
    for (const d of incoming) {
      if (!byId.has(d.drawId)) {
        byId.set(d.drawId, d);
        newlyAdded.push(d);
      }
    }
    const merged = [...byId.values()].sort((a, b) => Number(b.drawId) - Number(a.drawId));
    setDraws(merged);
    await saveDrawsToIndexedDb(merged);
    if (newlyAdded.length > 0) await saveDrawsToSupabase(newlyAdded);
    setSyncNote(`Saved ${merged.length.toLocaleString()} draws`);

    return {
      inserted: newlyAdded.length,
      duplicates: incoming.length - newlyAdded.length,
      invalid: 0,
    };
  }

  async function handleSaveSessions(next: DaySessionRecord[]) {
    setSessions(next);
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(next));
  }

  async function handleSaveAlerts(next: AlertConfig) {
    setAlertCfg(next);
    localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(next));
  }

  const oldestFirst = useMemo(() => [...draws].reverse(), [draws]);
  const leaderboard = useMemo(() => buildLeaderboard(QUANT_STRATEGIES, oldestFirst, cfg), [oldestFirst, cfg]);

  const globalHealth = useMemo(() => {
    if (leaderboard.some((r) => r.threatLevel === 'DANGER')) return 'DANGER';
    if (leaderboard.some((r) => r.threatLevel === 'WATCH')) return 'WATCH';
    return 'SAFE';
  }, [leaderboard]);

  function selectHub(hubId: HubId) {
    setActiveHub(hubId);
    const hub = HUBS.find((h) => h.id === hubId);
    if (hub) setActiveView(hub.views[0].id);
  }

  return (
    <div className="min-h-screen bg-[#06080d] text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#0c1018]/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 via-emerald-500 to-blue-500 font-extrabold text-white shadow-lg">
                49
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-white">Bet9ja 49ja Quantitative Terminal</h1>
                <p className="text-[11px] text-slate-400 mono-num flex items-center gap-1.5">
                  <span className={`inline-block h-2 w-2 rounded-full ${syncing ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'}`} />
                  {draws.length.toLocaleString()} draws · {syncNote}{lastSyncTime ? ` · ${lastSyncTime}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1 text-slate-400">
                Bank ₦
                <input
                  type="number"
                  step="1000"
                  value={cfg.bankroll}
                  onChange={(e) => setCfg({ ...cfg, bankroll: Math.max(500, Number(e.target.value) || 500) })}
                  className="mono-num w-20 bg-transparent font-bold text-white outline-none"
                />
              </label>
              <label className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1 text-slate-400">
                Base ₦
                <input
                  type="number"
                  step="50"
                  value={cfg.baseBet}
                  onChange={(e) => setCfg({ ...cfg, baseBet: Math.max(50, Number(e.target.value) || 50) })}
                  className="mono-num w-14 bg-transparent font-bold text-white outline-none"
                />
              </label>
              <label className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#06080d] px-2.5 py-1 text-slate-400">
                Target ₦
                <input
                  type="number"
                  step="50"
                  value={cfg.targetProfit}
                  onChange={(e) => setCfg({ ...cfg, targetProfit: Math.max(0, Number(e.target.value) || 0) })}
                  className="mono-num w-14 bg-transparent font-bold text-white outline-none"
                />
              </label>

              <button
                onClick={() => setShowAdvancedCfg(!showAdvancedCfg)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Rules
              </button>

              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-bold ${
                  globalHealth === 'SAFE'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : globalHealth === 'WATCH'
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-rose-500/50 bg-rose-500/20 text-rose-300'
                }`}
              >
                {globalHealth === 'SAFE' ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                Health: {globalHealth}
              </span>

              <button
                onClick={handleSyncLive}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 font-bold text-white transition disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : 'Sync Now'}
              </button>
            </div>
          </div>

          {showAdvancedCfg && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 rounded-xl border border-slate-800 bg-[#06080d] p-3 text-xs">
              <label className="text-slate-400">Stop Loss (0=off) <input type="number" value={cfg.stopLoss} onChange={(e) => setCfg({ ...cfg, stopLoss: Math.max(0, Number(e.target.value) || 0) })} className="mono-num mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" /></label>
              <label className="text-slate-400">Take Profit (0=off) <input type="number" value={cfg.takeProfit} onChange={(e) => setCfg({ ...cfg, takeProfit: Math.max(0, Number(e.target.value) || 0) })} className="mono-num mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" /></label>
              <label className="text-slate-400">Vault Lock % (1.5x) <input type="number" min="0" max="100" value={cfg.vaultLockPct} onChange={(e) => setCfg({ ...cfg, vaultLockPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} className="mono-num mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" /></label>
              <label className="text-slate-400">Per-Slip Cap (₦) <input type="number" step="50000" value={cfg.perSlipCap} onChange={(e) => setCfg({ ...cfg, perSlipCap: Math.max(1000, Number(e.target.value) || 1000000) })} className="mono-num mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" /></label>
              <label className="flex items-center gap-2 pt-4 text-slate-200 cursor-pointer"><input type="checkbox" checked={cfg.useSmartShield} onChange={(e) => setCfg({ ...cfg, useSmartShield: e.target.checked })} /> Smart Shield</label>
              <label className="flex items-center gap-2 pt-4 text-slate-200 cursor-pointer"><input type="checkbox" checked={cfg.contiguousOnly} onChange={(e) => setCfg({ ...cfg, contiguousOnly: e.target.checked })} /> Contiguous Only</label>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {HUBS.map((hub) => (
                <button
                  key={hub.id}
                  onClick={() => selectHub(hub.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    activeHub === hub.id
                      ? 'bg-blue-600 text-white shadow'
                      : 'border border-slate-800 bg-[#06080d] text-slate-400 hover:text-white'
                  }`}
                >
                  {hub.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg border border-slate-800 bg-[#06080d] p-1">
              {HUBS.find((h) => h.id === activeHub)?.views.map((v) => (
                <button
                  key={v.id}
                  onClick={() => setActiveView(v.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    activeView === v.id ? 'bg-slate-800 text-emerald-400' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {activeView === 'live_picks' && (
          <LivePicksView
            draws={draws}
            oldestFirst={oldestFirst}
            leaderboard={leaderboard}
            cfg={cfg}
            onSelectStrategy={(id) => {
              setSelectedStrategyId(id);
              setActiveHub('analysis');
              setActiveView('strategy_guide');
            }}
          />
        )}
        {activeView === 'live_pnl' && <LivePnlGoalView leaderboard={leaderboard} cfg={cfg} />}
        {activeView === 'day_session' && (
          <DaySessionView
            draws={draws}
            oldestFirst={oldestFirst}
            sessions={sessions}
            onSaveSessions={handleSaveSessions}
            cfg={cfg}
          />
        )}
        {activeView === 'leaderboard' && (
          <LeaderboardView
            leaderboard={leaderboard}
            onInspectStrategy={(id) => {
              setSelectedStrategyId(id);
              setActiveView('strategy_guide');
            }}
          />
        )}
        {activeView === 'strategy_guide' && (
          <StrategyGuideView
            leaderboard={leaderboard}
            selectedId={selectedStrategyId}
            onSelectId={setSelectedStrategyId}
            cfg={cfg}
            onOpen12PctCalc={(id) => {
              setSelectedStrategyId(id);
              setActiveView('snowball_lab');
            }}
          />
        )}
        {activeView === 'capital_stakes' && <CapitalStakesView cfg={cfg} />}
        {activeView === 'snowball_lab' && (
          <SnowballLabView
            oldestFirst={oldestFirst}
            leaderboard={leaderboard}
            cfg={cfg}
            initialStrategyId={selectedStrategyId}
          />
        )}
        {activeView === 'missed_draws' && <MissedDrawsView oldestFirst={oldestFirst} cfg={cfg} />}
        {activeView === 'draw_history' && <DrawHistoryView draws={draws} onImportDraws={handleImportDraws} />}
        {activeView === 'alerts' && (
          <AlertsView alertConfig={alertCfg} onSaveAlerts={handleSaveAlerts} leaderboard={leaderboard} />
        )}
        {activeView === 'beginner_guide' && <BeginnerGuideView />}
      </main>
    </div>
  );
}
