import { isSupabaseConfigured, supabase } from './supabase';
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
const SINGLETON_ID = '00000000-0000-0000-0000-000000000001';

export function notifyStoreUpdated() {
  window.dispatchEvent(new CustomEvent(STORE_EVENT));
}

export interface DiscordStatusResponse {
  id: string;
  webhook_configured: boolean;
  enabled: boolean;
  notify_new_signal: boolean;
  notify_win: boolean;
  notify_loss: boolean;
  notify_streak_alert: boolean;
  updated_at: string;
}

export async function fetchDraws(limit = 500): Promise<Draw[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('draws')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as Draw[]).sort((a, b) => Number(b.period_id) - Number(a.period_id));
}

export async function upsertDraws(
  incoming: Array<{
    period_id: string;
    draw_time: string | null;
    balls: number[];
    red_count: number;
    green_count: number;
    blue_count: number;
    total: number;
    origin: 'imported' | 'live';
    import_job_id?: string | null;
    source_url?: string | null;
  }>
): Promise<number> {
  if (!supabase || incoming.length === 0) return 0;
  let inserted = 0;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < incoming.length; i += 200) {
    const chunk = incoming.slice(i, i + 200).map((d) => ({
      period_id: String(d.period_id),
      game_type: '49ja',
      draw_time: d.draw_time,
      balls: d.balls,
      red_count: d.red_count,
      green_count: d.green_count,
      blue_count: d.blue_count,
      total: d.total,
      origin: d.origin,
      import_job_id: d.import_job_id ?? null,
      source_url: d.source_url ?? null,
      verified: true,
      verified_at: nowIso,
    }));

    const { data, error } = await supabase
      .from('draws')
      .upsert(chunk, { onConflict: 'period_id', ignoreDuplicates: true })
      .select('period_id');
    if (error) throw error;
    inserted += data?.length ?? 0;
  }

  notifyStoreUpdated();
  return inserted;
}

export async function fetchSignals(): Promise<Signal[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('signals')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as Signal[];
}

export async function createSignal(payload: {
  strategy_id: string | null;
  period_id: string;
  prediction: string;
  confidence: number;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('signals').insert({
    strategy_id: payload.strategy_id,
    period_id: payload.period_id,
    prediction: payload.prediction,
    confidence: payload.confidence,
    status: 'pending',
    metadata: payload.metadata ?? {},
  });
  if (error) throw error;
  notifyStoreUpdated();
}

export async function resolveSignal(id: string, status: 'won' | 'lost'): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('signals')
    .update({ status, resolved_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
  notifyStoreUpdated();
}

export async function fetchImportJobs(): Promise<ImportJob[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('import_jobs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as ImportJob[];
}

export async function createImportJob(job: {
  filename: string;
  file_type: 'csv' | 'xlsx' | 'pdf';
  file_size: number;
  total_rows: number;
  new_rows: number;
  duplicate_rows: number;
  conflict_rows: number;
  review_rows: number;
  missing_gap_count: number;
}): Promise<string | null> {
  if (!supabase) return null;
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('import_jobs')
    .insert({
      ...job,
      status: 'imported',
      confirmed_at: nowIso,
    })
    .select('id')
    .single();
  if (error) throw error;
  notifyStoreUpdated();
  return data?.id ?? null;
}

export async function fetchSyncRuns(): Promise<SyncRun[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('sync_runs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(25);
  if (error) throw error;
  return (data ?? []) as SyncRun[];
}

export async function fetchCheckpoint(): Promise<CollectionCheckpoint | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('collection_checkpoints')
    .select('*')
    .eq('id', SINGLETON_ID)
    .maybeSingle();
  if (error) throw error;
  return (data as CollectionCheckpoint) ?? null;
}

export async function updateCheckpoint(drawId: string, source: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('collection_checkpoints').upsert({
    id: SINGLETON_ID,
    historical_started: true,
    checkpoint_draw_id: drawId,
    checkpoint_source: source,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  notifyStoreUpdated();
}

export async function fetchConflicts(): Promise<DrawConflict[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('draw_conflicts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as DrawConflict[];
}

export async function fetchBotStatus(): Promise<BotStatus> {
  const fallback: BotStatus = {
    id: SINGLETON_ID,
    status: isSupabaseConfigured ? 'online' : 'offline',
    last_heartbeat: null,
    version: 'kurosoft-sync-2.0',
    notes: isSupabaseConfigured
      ? 'Connected to Supabase.'
      : 'Supabase not configured yet (add VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY).',
    updated_at: new Date().toISOString(),
  };
  if (!supabase) return fallback;
  const { data } = await supabase
    .from('bot_status')
    .select('*')
    .eq('id', SINGLETON_ID)
    .maybeSingle();
  return (data as BotStatus) ?? fallback;
}

export async function fetchLogs(): Promise<SystemLog[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('system_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as SystemLog[];
}

export async function addSystemLog(
  level: SystemLog['level'],
  source: SystemLog['source'],
  message: string,
  meta: Record<string, unknown> | null = null
): Promise<void> {
  if (!supabase) return;
  await supabase.from('system_logs').insert({ level, source, message, meta });
  notifyStoreUpdated();
}

export async function fetchDiscordSettings(): Promise<DiscordStatusResponse> {
  const fallback: DiscordStatusResponse = {
    id: SINGLETON_ID,
    webhook_configured: false,
    enabled: false,
    notify_new_signal: true,
    notify_win: true,
    notify_loss: true,
    notify_streak_alert: true,
    updated_at: new Date().toISOString(),
  };
  if (!supabase) return fallback;
  const { data, error } = await supabase.functions.invoke('discord-alert', {
    body: { action: 'status' },
  });
  if (error || !data?.ok || !data?.settings) return fallback;
  return data.settings as DiscordStatusResponse;
}

export async function saveDiscordSettings(
  payload: Partial<NotificationSettings> & { webhook_url?: string | null }
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured.' };
  const { data, error } = await supabase.functions.invoke('discord-alert', {
    body: { action: 'save', ...payload },
  });
  if (error) return { ok: false, error: error.message };
  if (!data?.ok) return { ok: false, error: data?.error ?? 'Failed to save Discord settings.' };
  notifyStoreUpdated();
  return { ok: true };
}

export async function testDiscordWebhook(webhookUrl?: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured.' };
  const { data, error } = await supabase.functions.invoke('discord-alert', {
    body: { action: 'test', webhook_url: webhookUrl || undefined },
  });
  if (error) return { ok: false, error: error.message };
  if (!data?.ok) return { ok: false, error: data?.error ?? 'Failed to send test alert.' };
  return { ok: true };
}

interface FeedDraw {
  id: string;
  dr?: string;
  numbers?: number[];
  timestamp?: string | null;
}

async function fetchDirectFeedFallback(limit: number): Promise<{ draws: FeedDraw[]; latestId?: string }> {
  const url = `https://kurosofthub.com/api/49ja-draws?limit=${limit}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Feed HTTP ${res.status}`);
  const data = await res.json();
  if (!data || !Array.isArray(data.draws) || data.draws.length === 0) {
    throw new Error('Feed returned no draws');
  }
  return data;
}

export async function syncKurosoftLive(limit = 50) {
  if (!supabase) {
    return { ok: false, error: 'Supabase environment variables are not set.' };
  }

  // 1. Primary path: server-side Edge Function (also auto-verifies signals & fires Discord)
  try {
    const { data, error } = await supabase.functions.invoke('kurosoft-sync', {
      method: 'POST',
    });
    if (!error && data?.ok) {
      notifyStoreUpdated();
      return data;
    }
  } catch {
    // Fall back to direct fetch -> Supabase save below if Edge Function isn't deployed yet
  }

  // 2. Fallback path: fetch JSON directly and save permanently into Supabase
  try {
    const cpBefore = (await fetchCheckpoint())?.checkpoint_draw_id ?? null;
    const payload = await fetchDirectFeedFallback(limit);

    const parsed = [];
    for (const row of payload.draws) {
      const id = String(row.id ?? '').trim();
      if (!/^\d{4,12}$/.test(id)) continue;
      const rawBalls = Array.isArray(row.numbers)
        ? row.numbers.map(Number)
        : String(row.dr ?? '').split(',').map((s) => parseInt(s.trim(), 10));
      const balls = rawBalls.filter((n) => Number.isInteger(n) && n >= 1 && n <= 49).slice(0, 6);
      if (balls.length !== 6 || new Set(balls).size !== 6) continue;

      let red = 0, green = 0, blue = 0;
      for (const n of balls) {
        if (n === 49) continue;
        if (n % 3 === 1) red++;
        else if (n % 3 === 2) blue++;
        else green++;
      }
      const ts = row.timestamp ? new Date(row.timestamp) : null;
      parsed.push({
        period_id: id,
        draw_time: ts && !Number.isNaN(ts.getTime()) ? ts.toISOString() : null,
        balls,
        red_count: red,
        green_count: green,
        blue_count: blue,
        total: balls.reduce((a, b) => a + b, 0),
        origin: 'live' as const,
        source_url: 'https://kurosofthub.com/api/49ja-draws',
      });
    }

    const inserted = await upsertDraws(parsed);
    const latestLiveId = payload.latestId
      ? String(payload.latestId)
      : parsed[0]?.period_id ?? cpBefore ?? '';

    if (latestLiveId) {
      await updateCheckpoint(latestLiveId, 'kurosoft-feed-direct');
    }

    await supabase.from('bot_status').upsert({
      id: SINGLETON_ID,
      status: 'online',
      last_heartbeat: new Date().toISOString(),
      version: 'kurosoft-direct-2.0',
      notes: 'Saving live draws directly into Supabase.',
      updated_at: new Date().toISOString(),
    });

    notifyStoreUpdated();
    return {
      ok: true,
      inserted,
      duplicates: Math.max(0, parsed.length - inserted),
      conflicts: 0,
      missingIds: [] as string[],
      checkpointBefore: cpBefore,
      checkpointAfter: latestLiveId,
      latestLiveId,
    };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
