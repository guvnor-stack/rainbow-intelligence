import type {
  BotStatus,
  CollectionCheckpoint,
  Draw,
  DrawConflict,
  ImportJob,
  NotificationSettings,
  Signal,
  SyncRun,
  SystemLog,
} from './types';

export const STORE_EVENT = 'rbi:store-updated';

const KEYS = {
  draws: 'rbi_draws_v1',
  signals: 'rbi_signals_v1',
  jobs: 'rbi_jobs_v1',
  runs: 'rbi_runs_v1',
  conflicts: 'rbi_conflicts_v1',
  logs: 'rbi_logs_v1',
  checkpoint: 'rbi_checkpoint_v1',
  bot: 'rbi_bot_v1',
  notify: 'rbi_notify_v1',
};

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(STORE_EVENT));
}

export function getStoredDraws(limit = 5000): Draw[] {
  const arr = readJSON<Draw[]>(KEYS.draws, []);
  return arr.slice(0, limit);
}

export function addDrawsToStore(incoming: Draw[]): number {
  const existing = readJSON<Draw[]>(KEYS.draws, []);
  const map = new Map<string, Draw>();
  for (const d of existing) map.set(d.period_id, d);

  let inserted = 0;
  for (const d of incoming) {
    if (!map.has(d.period_id)) {
      map.set(d.period_id, d);
      inserted += 1;
    }
  }

  const merged = [...map.values()]
    .sort((a, b) => Number(b.period_id) - Number(a.period_id))
    .slice(0, 5000);
  writeJSON(KEYS.draws, merged);
  return inserted;
}

export function getStoredSignals(): Signal[] {
  return readJSON<Signal[]>(KEYS.signals, []);
}

export function saveSignalToStore(signal: Signal) {
  const all = getStoredSignals();
  writeJSON(KEYS.signals, [signal, ...all].slice(0, 200));
}

export function updateSignalStatus(id: string, status: 'won' | 'lost') {
  const all = getStoredSignals().map((s) => (s.id === id ? { ...s, status } : s));
  writeJSON(KEYS.signals, all);
}

export function getStoredImportJobs(): ImportJob[] {
  return readJSON<ImportJob[]>(KEYS.jobs, []);
}

export function addImportJob(job: ImportJob) {
  const all = getStoredImportJobs();
  writeJSON(KEYS.jobs, [job, ...all].slice(0, 50));
}

export function getStoredSyncRuns(): SyncRun[] {
  return readJSON<SyncRun[]>(KEYS.runs, []);
}

export function addSyncRun(run: SyncRun) {
  const all = getStoredSyncRuns();
  writeJSON(KEYS.runs, [run, ...all].slice(0, 25));
}

export function getStoredConflicts(): DrawConflict[] {
  return readJSON<DrawConflict[]>(KEYS.conflicts, []);
}

export function addConflicts(items: DrawConflict[]) {
  if (!items.length) return;
  const all = getStoredConflicts();
  writeJSON(KEYS.conflicts, [...items, ...all].slice(0, 50));
}

export function getStoredLogs(): SystemLog[] {
  return readJSON<SystemLog[]>(KEYS.logs, []);
}

export function addSystemLog(
  level: SystemLog['level'],
  source: SystemLog['source'],
  message: string,
  meta: Record<string, unknown> | null = null
) {
  const all = getStoredLogs();
  const entry: SystemLog = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    level,
    source,
    message,
    meta,
    created_at: new Date().toISOString(),
  };
  writeJSON(KEYS.logs, [entry, ...all].slice(0, 100));
}

export function getStoredCheckpoint(): CollectionCheckpoint | null {
  return readJSON<CollectionCheckpoint | null>(KEYS.checkpoint, null);
}

export function saveCheckpoint(cp: CollectionCheckpoint) {
  writeJSON(KEYS.checkpoint, cp);
}

export function getStoredBotStatus(): BotStatus {
  return readJSON<BotStatus>(KEYS.bot, {
    id: 'local-10s-collector',
    status: 'online',
    last_heartbeat: null,
    version: 'kurosoft-browser-10s',
    notes: 'Direct 10-second KuroSoft live feed active (no database account required).',
    updated_at: new Date().toISOString(),
  });
}

export function saveBotStatus(bot: BotStatus) {
  writeJSON(KEYS.bot, bot);
}

export function getStoredNotificationSettings(): NotificationSettings {
  return readJSON<NotificationSettings>(KEYS.notify, {
    id: 'local-notify',
    webhook_url: null,
    enabled: false,
    notify_new_signal: true,
    notify_win: true,
    notify_loss: true,
    notify_streak_alert: true,
    updated_at: new Date().toISOString(),
  });
}

export function saveNotificationSettings(settings: NotificationSettings) {
  writeJSON(KEYS.notify, settings);
}

interface FeedDraw {
  id: string;
  dr?: string;
  numbers?: number[];
  timestamp?: string | null;
}

async function fetchKurosoftJson(limit: number): Promise<{ draws: FeedDraw[]; latestId?: string }> {
  const direct = `https://kurosofthub.com/api/49ja-draws?limit=${limit}`;
  const endpoints = [
    `/api/49ja-draws?limit=${limit}`,
    direct,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(direct)}`,
  ];

  let lastErr = 'Unable to reach KuroSoft feed';
  for (const url of endpoints) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      const data = await res.json();
      if (data && Array.isArray(data.draws) && data.draws.length > 0) {
        return data;
      }
    } catch (e) {
      lastErr = (e as Error).message;
    }
  }
  throw new Error(lastErr);
}

export async function syncKurosoftLive(limit = 30) {
  const nowIso = new Date().toISOString();
  const cpBefore = getStoredCheckpoint()?.checkpoint_draw_id ?? null;

  try {
    const payload = await fetchKurosoftJson(limit);
    const existingDraws = getStoredDraws(5000);
    const existingMap = new Map<string, Draw>();
    for (const d of existingDraws) existingMap.set(d.period_id, d);

    const newDraws: Draw[] = [];
    const conflicts: DrawConflict[] = [];
    let duplicates = 0;

    for (const row of payload.draws) {
      const id = String(row.id ?? '').trim();
      if (!/^\d{4,12}$/.test(id)) continue;
      const rawBalls = Array.isArray(row.numbers)
        ? row.numbers.map(Number)
        : String(row.dr ?? '').split(',').map((s) => parseInt(s.trim(), 10));
      const balls = rawBalls.filter((n) => Number.isInteger(n) && n >= 1 && n <= 49).slice(0, 6);
      if (balls.length !== 6) continue;

      let red = 0, green = 0, blue = 0;
      for (const n of balls) {
        if (n === 49) continue;
        if (n % 3 === 1) red++;
        else if (n % 3 === 2) blue++;
        else green++;
      }
      const total = balls.reduce((a, b) => a + b, 0);
      const ts = row.timestamp ? new Date(row.timestamp) : null;
      const drawTime = ts && !Number.isNaN(ts.getTime()) ? ts.toISOString() : null;

      const ex = existingMap.get(id);
      if (!ex) {
        newDraws.push({
          id: `live-${id}`,
          period_id: id,
          game_type: '49ja',
          draw_time: drawTime,
          number: null,
          colour: null,
          is_big: total >= 152,
          source: 'live',
          origin: 'live',
          balls,
          red_count: red,
          green_count: green,
          blue_count: blue,
          total,
          import_job_id: null,
          conflict_note: null,
          source_url: 'https://kurosofthub.com/api/49ja-draws',
          verified: true,
          verified_at: nowIso,
          created_at: nowIso,
        });
      } else {
        duplicates++;
        if (JSON.stringify(ex.balls) !== JSON.stringify(balls)) {
          conflicts.push({
            id: `conf-${id}-${Date.now()}`,
            draw_id: id,
            existing_payload: { balls: ex.balls },
            incoming_payload: { balls },
            conflict_source: 'live',
            resolved: false,
            created_at: nowIso,
          });
        }
      }
    }

    const inserted = newDraws.length > 0 ? addDrawsToStore(newDraws) : 0;
    if (conflicts.length > 0) addConflicts(conflicts);

    const latestLiveId = payload.latestId
      ? String(payload.latestId)
      : payload.draws.reduce((m, d) => (Number(d.id) > Number(m.id || 0) ? d : m), payload.draws[0]).id;

    const newCp =
      cpBefore && /^\d+$/.test(cpBefore) && /^\d+$/.test(latestLiveId)
        ? Number(latestLiveId) > Number(cpBefore)
          ? latestLiveId
          : cpBefore
        : latestLiveId;

    saveCheckpoint({
      id: 'local-cp',
      historical_started: true,
      checkpoint_draw_id: newCp,
      checkpoint_source: 'kurosoft-feed',
      updated_at: nowIso,
    });

    saveBotStatus({
      id: 'local-10s-collector',
      status: 'online',
      last_heartbeat: nowIso,
      version: 'kurosoft-browser-10s',
      notes: 'Connected to KuroSoft 49ja live feed (10-second polling).',
      updated_at: nowIso,
    });

    if (inserted > 0 || conflicts.length > 0 || limit > 30) {
      const msg = `Synced from KuroSoft feed: ${inserted} new draw(s) stored, ${duplicates} duplicate(s) skipped.`;
      addSyncRun({
        id: `run-${Date.now()}`,
        started_at: nowIso,
        finished_at: new Date().toISOString(),
        status: 'success',
        checkpoint_before: cpBefore,
        checkpoint_after: newCp,
        latest_live_id: latestLiveId,
        new_draws: inserted,
        duplicates_prevented: duplicates,
        missing_ids: [],
        message: msg,
        created_at: nowIso,
      });
      addSystemLog('info', 'collector', msg);
    }

    return {
      ok: true,
      inserted,
      duplicates,
      conflicts: conflicts.length,
      missingIds: [] as string[],
      checkpointBefore: cpBefore,
      checkpointAfter: newCp,
      latestLiveId,
    };
  } catch (err) {
    const errMsg = (err as Error).message;
    saveBotStatus({
      id: 'local-10s-collector',
      status: 'error',
      last_heartbeat: nowIso,
      version: 'kurosoft-browser-10s',
      notes: `Retrying KuroSoft feed every 10s (${errMsg}). You can also upload any CSV in Import History.`,
      updated_at: nowIso,
    });
    return { ok: false, error: errMsg };
  }
}
