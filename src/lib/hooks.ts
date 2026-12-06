import { useEffect, useState, useCallback } from 'react';
import {
  STORE_EVENT,
  getStoredBotStatus,
  getStoredCheckpoint,
  getStoredConflicts,
  getStoredDraws,
  getStoredImportJobs,
  getStoredLogs,
  getStoredNotificationSettings,
  getStoredSignals,
  getStoredSyncRuns,
  syncKurosoftLive,
} from './localStore';
import { STRATEGIES_5 } from './strategiesEngine';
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

async function runSync(limit = 30): Promise<KurosoftSyncResult | null> {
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

export function useKurosoftAutoSync(intervalMs = 10000) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const listener = () => setTick((t) => t + 1);
    syncState.listeners.add(listener);
    syncState.refCount += 1;

    if (syncState.refCount === 1) {
      runSync(50);
      syncState.timer = setInterval(() => {
        runSync(30);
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

  const syncNow = useCallback((limit = 30) => runSync(limit), []);

  return {
    syncing: syncState.syncing,
    lastResult: syncState.lastResult,
    lastSyncAt: syncState.lastSyncAt,
    syncNow,
  };
}

function useStoreSubscription(reloadFn: () => void) {
  useEffect(() => {
    reloadFn();
    window.addEventListener(STORE_EVENT, reloadFn);
    return () => window.removeEventListener(STORE_EVENT, reloadFn);
  }, [reloadFn]);
}

export function useDraws(limit = 500) {
  const [draws, setDraws] = useState<Draw[]>(() => getStoredDraws(limit));
  const load = useCallback(() => setDraws(getStoredDraws(limit)), [limit]);
  useStoreSubscription(load);
  return { draws, loading: false, error: null as string | null, reload: load };
}

export function useSignals() {
  const [signals, setSignals] = useState<Signal[]>(() => getStoredSignals());
  const load = useCallback(() => setSignals(getStoredSignals()), []);
  useStoreSubscription(load);
  return { signals, loading: false, reload: load };
}

export function useStrategies() {
  const strategies: Strategy[] = STRATEGIES_5.map((s) => ({
    id: s.key,
    name: `${s.game}: ${s.name}`,
    description: s.ruleSummary,
    enabled: true,
    is_demo: false,
    created_at: '',
  }));
  return { strategies, loading: false };
}

export function useNotificationSettings() {
  const [settings, setSettings] = useState<NotificationSettings>(() => getStoredNotificationSettings());
  const load = useCallback(() => setSettings(getStoredNotificationSettings()), []);
  useStoreSubscription(load);
  return { settings, loading: false, reload: load };
}

export function useBotStatus() {
  const [status, setStatus] = useState<BotStatus>(() => getStoredBotStatus());
  const load = useCallback(() => setStatus(getStoredBotStatus()), []);
  useStoreSubscription(load);
  return { status, loading: false };
}

export function useImportJobs() {
  const [jobs, setJobs] = useState<ImportJob[]>(() => getStoredImportJobs());
  const load = useCallback(() => setJobs(getStoredImportJobs()), []);
  useStoreSubscription(load);
  return { jobs, loading: false, reload: load };
}

export function useSyncRuns() {
  const [runs, setRuns] = useState<SyncRun[]>(() => getStoredSyncRuns());
  const load = useCallback(() => setRuns(getStoredSyncRuns()), []);
  useStoreSubscription(load);
  return { runs, loading: false, reload: load };
}

export function useCheckpoint() {
  const [checkpoint, setCheckpoint] = useState<CollectionCheckpoint | null>(() => getStoredCheckpoint());
  const load = useCallback(() => setCheckpoint(getStoredCheckpoint()), []);
  useStoreSubscription(load);
  return { checkpoint, loading: false, reload: load };
}

export function useConflicts() {
  const [conflicts, setConflicts] = useState<DrawConflict[]>(() => getStoredConflicts());
  const load = useCallback(() => setConflicts(getStoredConflicts()), []);
  useStoreSubscription(load);
  return { conflicts, loading: false, reload: load };
}

export function useSystemLogs() {
  const [logs, setLogs] = useState<SystemLog[]>(() => getStoredLogs());
  const load = useCallback(() => setLogs(getStoredLogs()), []);
  useStoreSubscription(load);
  return { logs, loading: false, reload: load };
}
