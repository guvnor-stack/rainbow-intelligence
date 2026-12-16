import { useEffect, useMemo, useState } from 'react';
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
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default function App() {
  const [draws, setDraws] = useState<DrawRecord[]>([]);
  const [cfg, setCfg] = useState<EngineConfig>(DEFAULT_ENGINE_CONFIG);
  const [showAdvancedCfg, setShowAdvancedCfg] = useState(false);

  const [activeHub, setActiveHub] = useState<HubId>('play');
  const [activeView, setActiveView] = useState<ViewId>('live_picks');
  const [selectedStrategyId, setSelectedStrategyId] = useState(QUANT_STRATEGIES[0].id);

  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string>('Ready');
  const [sessions, setSessions] = useState<DaySessionRecord[]>([]);
  const [alertCfg, setAlertCfg] = useState<AlertConfig>({
    webhookUrl: '',
    enabled: false,
    alertOnBetTrigger: true,
    alertOnStreak4: true,
    alertOnThreat100k: true,
  });

  // Load saved Draws (IndexedDB), Day Sessions & Discord Alerts (localStorage), plus optional Express API
  useEffect(() => {
    (async () => {
      const savedSess = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (savedSess) {
        try {
          setSessions(JSON.parse(savedSess));
        } catch {}
      }

      const savedAlerts = localStorage.getItem(ALERTS_STORAGE_KEY);
      if (savedAlerts) {
        try {
          setAlertCfg((prev) => ({ ...prev, ...JSON.parse(savedAlerts) }));
        } catch {}
      }

      const idbBackup = await loadDrawsFromIndexedDb();
      if (idbBackup.length) {
        setDraws(idbBackup);
        setSyncNote(`Loaded ${idbBackup.length.toLocaleString()} saved draws`);
      }

      const dData = await tryFetchJson('/api/draws');
      if (dData?.draws?.length) {
        setDraws(dData.draws);
        await saveDrawsToIndexedDb(dData.draws);
      }

      const sData = await tryFetchJson('/api/sessions');
      if (Array.isArray(sData?.sessions) && sData.sessions.length) {
        setSessions(sData.sessions);
      }

      const aData = await tryFetchJson('/api/alerts');
      if (aData?.alerts) {
        setAlertCfg((prev) => ({ ...prev, ...aData.alerts }));
      }
    })();
  }, []);

  async function notifyDiscordIfEnabled(mergedDraws: DrawRecord[]) {
    if (!alertCfg.enabled || !alertCfg.webhookUrl || !alertCfg.alertOnBetTrigger) return;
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
        webhookUrl: alertCfg.webhookUrl,
        title: `⚡ Active 49ja Signals for Draw #${nextDraw}`,
        description: activeLines.join('\n'),
        color: 0x3b82f6,
      }),
    });
  }

  async function handleSyncLive() {
    setSyncing(true);
    try {
      // 1. Try optional local Express server first
      const apiRes = await tryFetchJson('/api/sync?limit=200', { method: 'POST' });
      if (apiRes?.ok && Array.isArray(apiRes.draws)) {
        setDraws(apiRes.draws);
        await saveDrawsToIndexedDb(apiRes.draws);
        setSyncNote(`Synced +${apiRes.inserted} new (${apiRes.total.toLocaleString()} total)`);
        await notifyDiscordIfEnabled(apiRes.draws);
        return;
      }

      // 2. Vercel / Browser Direct Live Sync from KuroSoft
      const direct = await fetch('https://kurosofthub.com/api/49ja-draws?limit=200', { cache: 'no-store' });
      if (!direct.ok) throw new Error(`Feed HTTP ${direct.status}`);
      const payload = await direct.json();

      const byId = new Map(draws.map((d) => [d.drawId, d]));
      let added = 0;
      for (const row of payload.draws || []) {
        const rawBalls = Array.isArray(row.numbers)
          ? row.numbers
          : String(row.dr || '').split(',').map((x: string) => parseInt(x.trim(), 10));
        const check = normalizeAndValidateDraw(row.id, rawBalls, row.timestamp || null, 'live');
        if (check.ok && !byId.has(check.draw.drawId)) {
          byId.set(check.draw.drawId, check.draw);
          added++;
        }
      }

      const merged = [...byId.values()].sort((a, b) => Number(b.drawId) - Number(a.drawId));
      setDraws(merged);
      await saveDrawsToIndexedDb(merged);
      setSyncNote(`Synced +${added} new (${merged.length.toLocaleString()} total)`);
      if (added > 0) await notifyDiscordIfEnabled(merged);
    } catch (err) {
      setSyncNote(`Sync error: ${(err as Error).message}`);
    } finally {
      setSyncing(false);
    }
  }

  async function handleImportDraws(incoming: DrawRecord[]) {
    const byId = new Map(draws.map((d) => [d.drawId, d]));
    let insertedLocal = 0;
    for (const d of incoming) {
      if (!byId.has(d.drawId)) {
        byId.set(d.drawId, d);
        insertedLocal++;
      }
    }
    const merged = [...byId.values()].sort((a, b) => Number(b.drawId) - Number(a.drawId));
    setDraws(merged);
    await saveDrawsToIndexedDb(merged);
    setSyncNote(`Saved ${merged.length.toLocaleString()} draws`);

    const apiOut = await tryFetchJson('/api/draws/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draws: incoming }),
    });
    return apiOut ?? { inserted: insertedLocal, duplicates: incoming.length - insertedLocal, invalid: 0 };
  }

  async function handleSaveSessions(next: DaySessionRecord[]) {
    setSessions(next);
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(next));
    await tryFetchJson('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessions: next }),
    });
  }

  async function handleSaveAlerts(next: AlertConfig) {
    setAlertCfg(next);
    localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(next));
    await tryFetchJson('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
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
                <p className="text-[11px] text-slate-400 mono-num">{draws.length.toLocaleString()} draws · {syncNote}</p>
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
                {syncing ? 'Syncing...' : 'Sync Live Draws'}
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
