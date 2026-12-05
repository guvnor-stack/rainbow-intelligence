import { useEffect, useState, useCallback } from 'react';
import { supabase } from './supabase';
import type {
  BotStatus,
  CollectionCheckpoint,
  Draw,
  DrawConflict,
  ImportJob,
  NotificationSettings,
  Signal,
  Strategy,
  SyncRun,
} from './types';

export interface KurosoftSyncResult {
  ok: boolean;
  inserted?: number;
  duplicates?: number;
  conflicts?: number;
  missingIds?: string[];
  checkpointBefore?: string | null;
  checkpointAfter?: string | null;
  latestLiveId?: string;
  error?: string;
}

export const KUROSOFT_SYNC_EVENT = 'kurosoft:synced';

const syncState: {
  syncing: boolean;
  lastResult: KurosoftSyncResult | null;
  lastSyncAt: Date | null;
  refCount: number;
  timer: ReturnType<typeof setInterval> | null;
  listeners: Set<() => void>;
} = {
  syncing: false,
  lastResult: null,
  lastSyncAt: null,
  refCount: 0,
  timer: null,
  listeners: new Set(),
};

function notifySyncListeners() {
  syncState.listeners.forEach((fn) => fn());
}

async function runKurosoftSync(limit = 30): Promise<KurosoftSyncResult | null> {
  if (syncState.syncing) return null;
  syncState.syncing = true;
  notifySyncListeners();

  try {
    const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/kurosoft-sync?limit=${limit}`;
    const res = await fetch(apiUrl, {
      headers: { Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
    });
    const body = (await res.json()) as KurosoftSyncResult;
    syncState.lastResult = body;
    syncState.lastSyncAt = new Date();
    if (body.ok && (body.inserted ?? 0) > 0) {
      window.dispatchEvent(new CustomEvent(KUROSOFT_SYNC_EVENT, { detail: body }));
    }
    return body;
  } catch (e) {
    const errBody: KurosoftSyncResult = { ok: false, error: (e as Error).message };
    syncState.lastResult = errBody;
    return errBody;
  } finally {
    syncState.syncing = false;
    notifySyncListeners();
  }
}

export function useKurosoftAutoSync(intervalMs = 10000) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const listener = () => setTick((t) => t + 1);
    syncState.listeners.add(listener);
    syncState.refCount += 1;

    if (syncState.refCount === 1) {
      runKurosoftSync(30);
      syncState.timer = setInterval(() => {
        runKurosoftSync(30);
      }, intervalMs);
    }

    return () => {
      syncState.listeners.delete(listener);
      syncState.refCount = Math.max(0, syncState.refCount - 1);
      if (syncState.refCount === 0 && syncState.timer) {
        clearInterval(syncState.timer);
        syncState.timer = null;
      }
    };
  }, [intervalMs]);

  const syncNow = useCallback((limit = 30) => runKurosoftSync(limit), []);

  return {
    syncing: syncState.syncing,
    lastResult: syncState.lastResult,
    lastSyncAt: syncState.lastSyncAt,
    syncNow,
  };
}

export function useDraws(limit = 500) {
  const [draws, setDraws] = useState<Draw[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('draws')
      .select('*')
      .neq('origin', 'demo')
      .order('period_id', { ascending: false })
      .limit(limit);
    if (err) setError(err.message);
    else {
      setDraws((data ?? []) as Draw[]);
      setError(null);
    }
    setLoading(false);
  }, [limit]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel('draws-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'draws' }, () => load())
      .subscribe();
    const onSynced = () => load();
    window.addEventListener(KUROSOFT_SYNC_EVENT, onSynced);
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener(KUROSOFT_SYNC_EVENT, onSynced);
    };
  }, [load]);

  return { draws, loading, error, reload: load };
}

export function useSignals() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('signals')
      .select('*, strategy:strategies(name)')
      .eq('is_demo', false)
      .order('created_at', { ascending: false })
      .limit(100);
    setSignals((data ?? []) as Signal[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase
      .channel('signals-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'signals' }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  return { signals, loading, reload: load };
}

export function useStrategies() {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('strategies')
        .select('*')
        .eq('is_demo', false)
        .order('created_at', { ascending: true });
      setStrategies((data ?? []) as Strategy[]);
      setLoading(false);
    })();
  }, []);

  return { strategies, loading };
}

export function useNotificationSettings() {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('notification_settings')
      .select('*')
      .limit(1)
      .maybeSingle();
    setSettings(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { settings, loading, reload: load };
}

export function useBotStatus() {
  const [status, setStatus] = useState<BotStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase.from('bot_status').select('*').limit(1).maybeSingle();
    setStatus(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const onSynced = () => load();
    window.addEventListener(KUROSOFT_SYNC_EVENT, onSynced);
    return () => window.removeEventListener(KUROSOFT_SYNC_EVENT, onSynced);
  }, [load]);

  return { status, loading };
}

export function useImportJobs() {
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('import_jobs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    setJobs((data ?? []) as ImportJob[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { jobs, loading, reload: load };
}

export function useSyncRuns() {
  const [runs, setRuns] = useState<SyncRun[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('sync_runs')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(20);
    setRuns((data ?? []) as SyncRun[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const onSynced = () => load();
    window.addEventListener(KUROSOFT_SYNC_EVENT, onSynced);
    return () => window.removeEventListener(KUROSOFT_SYNC_EVENT, onSynced);
  }, [load]);

  return { runs, loading, reload: load };
}

export function useCheckpoint() {
  const [checkpoint, setCheckpoint] = useState<CollectionCheckpoint | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('collection_checkpoints')
      .select('*')
      .limit(1)
      .maybeSingle();
    setCheckpoint(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const onSynced = () => load();
    window.addEventListener(KUROSOFT_SYNC_EVENT, onSynced);
    return () => window.removeEventListener(KUROSOFT_SYNC_EVENT, onSynced);
  }, [load]);

  return { checkpoint, loading, reload: load };
}

export function useConflicts() {
  const [conflicts, setConflicts] = useState<DrawConflict[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('draw_conflicts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    setConflicts((data ?? []) as DrawConflict[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { conflicts, loading, reload: load };
}
