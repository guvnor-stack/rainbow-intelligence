export type Colour = 'red' | 'green' | 'blue';
export type Prediction = Colour | 'big' | 'small';
export type SignalStatus = 'pending' | 'won' | 'lost' | 'void';
export type LogLevel = 'info' | 'warn' | 'error' | 'debug';
export type LogSource = 'collector' | 'analyzer' | 'signal-engine' | 'discord' | 'web';
export type DataSource = 'demo' | 'live';
export type DrawOrigin = 'demo' | 'imported' | 'live';

export interface Draw {
  id: string;
  period_id: string;
  game_type: string;
  draw_time: string | null;
  number: number | null;
  colour: string | null;
  is_big: boolean | null;
  source: DataSource;
  origin: DrawOrigin;
  balls: number[] | null;
  red_count: number | null;
  green_count: number | null;
  blue_count: number | null;
  total: number | null;
  import_job_id: string | null;
  conflict_note: string | null;
  source_url: string | null;
  verified: boolean;
  verified_at: string | null;
  created_at: string;
}

export interface ImportJob {
  id: string;
  filename: string;
  file_type: 'csv' | 'xlsx' | 'pdf';
  file_size: number | null;
  storage_path: string | null;
  status: 'preview' | 'imported' | 'failed';
  total_rows: number;
  new_rows: number;
  duplicate_rows: number;
  conflict_rows: number;
  review_rows: number;
  missing_gap_count: number;
  notes: string | null;
  created_at: string;
  confirmed_at: string | null;
}

export interface SyncRun {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: 'success' | 'partial' | 'error';
  checkpoint_before: string | null;
  checkpoint_after: string | null;
  latest_live_id: string | null;
  new_draws: number;
  duplicates_prevented: number;
  missing_ids: string[] | null;
  message: string | null;
  created_at: string;
}

export interface CollectionCheckpoint {
  id: string;
  historical_started: boolean;
  checkpoint_draw_id: string | null;
  checkpoint_source: string | null;
  updated_at: string;
}

export interface DrawConflict {
  id: string;
  draw_id: string;
  existing_payload: Record<string, unknown> | null;
  incoming_payload: Record<string, unknown> | null;
  conflict_source: 'import' | 'live';
  resolved: boolean;
  created_at: string;
}

export interface Strategy {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  is_demo: boolean;
  created_at: string;
}

export interface Signal {
  id: string;
  strategy_id: string | null;
  period_id: string;
  prediction: Prediction;
  confidence: number;
  status: SignalStatus;
  is_demo: boolean;
  created_at: string;
  strategy?: { name: string } | null;
}

export interface StrategyStat {
  id: string;
  strategy_id: string;
  window_name: '7d' | '30d' | 'all';
  total_signals: number;
  wins: number;
  losses: number;
  win_rate: number;
  updated_at: string;
}

export interface NotificationSettings {
  id: string;
  webhook_url: string | null;
  enabled: boolean;
  notify_new_signal: boolean;
  notify_win: boolean;
  notify_loss: boolean;
  notify_streak_alert: boolean;
  updated_at: string;
}

export interface BotStatus {
  id: string;
  status: 'online' | 'offline' | 'error' | 'maintenance';
  last_heartbeat: string | null;
  version: string | null;
  notes: string | null;
  updated_at: string;
}

export interface SystemLog {
  id: string;
  level: LogLevel;
  source: LogSource;
  message: string;
  meta: Record<string, unknown> | null;
  created_at: string;
}

export interface Streak {
  id: string;
  colour: Colour;
  length: number;
  started_at_period: string;
  last_seen_period: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}
