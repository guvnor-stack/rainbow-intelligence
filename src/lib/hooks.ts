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

export function useDraws(limit = 240) {
  const [draws, setDraws] = useState<Draw[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('draws')
      .select('*')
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
    return () => {
      supabase.removeChannel(channel);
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

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('bot_status').select('*').limit(1).maybeSingle();
      setStatus(data);
      setLoading(false);
    })();
  }, []);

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
