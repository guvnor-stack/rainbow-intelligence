import { useEffect, useState, useCallback } from 'react';
import {
  STORE_EVENT,
  fetchBotStatus,
  fetchCheckpoint,
  fetchConflicts,
  fetchDiscordSettings,
  fetchDraws,
  fetchImportJobs,
  fetchLogs,
  fetchSignals,
  fetchSyncRuns,
  syncKurosoftLive,
  type DiscordStatusResponse,
} from './db';
import { STRATEGIES } from './strategiesEngine';
import type {
  BotStatus,
  CollectionCheckpoint,
  Draw,
  DrawConflict,
  ImportJob,
  Signal,
  Strategy,
  SyncRun,
  SystemLog,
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

async function runSync(limit = 50): Promise<KurosoftSyncResult | null> {
  if (syncState.syncing) return null;
  syncState.syncing = true;
  notifySyncListeners();

  const body = await syncKurosoftLive(limit);
  syncState.lastResult = body;
  syncState.lastSyncAt = new Date();
  syncState.syncing = false;
  notifySyncListeners();
  return body;
}

export function useKurosoftAutoSync(intervalMs = 15000) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const listener = () => setTick((t) => t + 1);
    syncState.listeners.add(listener);
    syncState.refCount += 1;

    if (syncState.refCount === 1) {
      runSync(50);
      syncState.timer = setInterval(() => {
        runSync(50);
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

  const syncNow = useCallback((limit = 50) => runSync(limit), []);

  return {
    syncing: syncState.syncing,
    lastResult: syncState.lastResult,
    lastSyncAt: syncState.lastSyncAt,
    syncNow,
  };
}

function useAsyncStore<T>(fetcher: () => Promise<T>, initialValue: T) {
  const [data, setData] = useState<T>(initialValue);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetcher();
      setData(res);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [fetcher]);

  useEffect(() => {
    load();
    const onUpdate = () => {
      load();
    };
    window.addEventListener(STORE_EVENT, onUpdate);
    return () => window.removeEventListener(STORE_EVENT, onUpdate);
  }, [load]);

  return { data, loading, error, reload: load };
}

export function useDraws(limit = 500) {
  const fetcher = useCallback(() => fetchDraws(limit), [limit]);
  const { data, loading, error, reload } = useAsyncStore<Draw[]>(fetcher, []);
  return { draws: data, loading, error, reload };
}

export function useSignals() {
  const { data, loading, reload } = useAsyncStore<Signal[]>(fetchSignals, []);
  return { signals: data, loading, reload };
}

export function useStrategies() {
  const strategies: Strategy[] = STRATEGIES.map((s) => ({
    id: s.key,
    name: `${s.game}: ${s.name}`,
    description: s.ruleSummary,
    enabled: true,
    created_at: '',
  }));
  return { strategies, loading: false };
}

export function useNotificationSettings() {
  const { data, loading, reload } = useAsyncStore<DiscordStatusResponse | null>(fetchDiscordSettings, null);
  return { settings: data, loading, reload };
}

export function useBotStatus() {
  const { data, loading, reload } = useAsyncStore<BotStatus | null>(fetchBotStatus, null);
  return { status: data, loading, reload };
}

export function useImportJobs() {
  const { data, loading, reload } = useAsyncStore<ImportJob[]>(fetchImportJobs, []);
  return { jobs: data, loading, reload };
}

export function useSyncRuns() {
  const { data, loading, reload } = useAsyncStore<SyncRun[]>(fetchSyncRuns, []);
  return { runs: data, loading, reload };
}

export function useCheckpoint() {
  const { data, loading, reload } = useAsyncStore<CollectionCheckpoint | null>(fetchCheckpoint, null);
  return { checkpoint: data, loading, reload };
}

export function useConflicts() {
  const { data, loading, reload } = useAsyncStore<DrawConflict[]>(fetchConflicts, []);
  return { conflicts: data, loading, reload };
}

export function useSystemLogs() {
  const { data, loading, reload } = useAsyncStore<SystemLog[]>(fetchLogs, []);
  return { logs: data, loading, reload };
}
