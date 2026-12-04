/*
# 49ja Rainbow Intelligence - base schema

1. New Tables
- `strategies`: signal strategies the worker evaluates.
  - `id` (uuid, primary key), `name` (text, unique), `description` (text),
    `enabled` (bool, default true), `is_demo` (bool, default true), `created_at`.
- `draws`: every rainbow draw result captured (real or demo).
  - `id`, `period_id` (text, unique, not null), `game_type` (default 'rainbow'),
    `draw_time` (timestamptz), `number` (0-9), `colour` ('red'|'green'|'blue'),
    `is_big` (bool), `source` ('demo'|'live', default 'demo'), `source_url`,
    `verified` (bool, default false), `verified_at`, `created_at`.
- `signals`: generated signals for upcoming rounds.
  - `id`, `strategy_id` (FK strategies, SET NULL on delete), `period_id`,
    `prediction` ('red'|'green'|'blue'|'big'|'small'), `confidence` (0-100),
    `status` ('pending'|'won'|'lost'|'void', default 'pending'),
    `is_demo` (bool, default true), `created_at`.
- `strategy_stats`: per-strategy performance aggregates maintained by the analytics worker.
  - `id`, `strategy_id` (FK strategies, CASCADE), `window_name` ('7d'|'30d'|'all'),
    `total_signals`, `wins`, `losses`, `win_rate`, `updated_at`.
- `notification_settings`: Discord webhook configuration (single-tenant, one row).
  - `id`, `webhook_url`, `enabled`, `notify_new_signal`, `notify_win`, `notify_loss`,
    `notify_streak_alert`, `updated_at`.
- `bot_status`: single-row status for the background worker.
  - `id`, `status` ('online'|'offline'|'error'|'maintenance'), `last_heartbeat`,
    `version`, `notes`, `updated_at`.
- `system_logs`: structured log lines emitted by the worker or UI actions.
  - `id`, `level` ('info'|'warn'|'error'|'debug'), `source`
    ('collector'|'analyzer'|'signal-engine'|'discord'|'web'), `message`,
    `meta` (jsonb), `created_at`.
- `streaks`: current and historical colour streak monitoring rows.
  - `id`, `colour`, `length`, `started_at_period`, `last_seen_period`, `active`,
    `created_at`, `updated_at`.

2. Security
- Enable RLS on every new table.
- Single-tenant app with no sign-in: grant CRUD to `anon` + `authenticated` (the
  anon-key frontend needs full access) and `service_role` for the Python/Render
  worker.
- Policies are `TO anon, authenticated` with `USING (true)` / `WITH CHECK (true)`
  because the data is intentionally shared single-tenant (operator dashboard,
  not multi-user).

3. Notes
- No real 49ja results are seeded. `draws.source` defaults to 'demo' and only
  the collector may set 'live'. This keeps demo data clearly distinguishable
  from verified results.
- `draws.period_id` is UNIQUE so the worker can upsert idempotently.
- Indexes on `draws(draw_time)`, `draws(colour)`, `signals(status)`,
  `signals(period_id)`, `system_logs(created_at)`.
- `window_name` (not `window`) is used on strategy_stats because `window` is a
  reserved SQL keyword.
*/

CREATE TABLE IF NOT EXISTS strategies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  enabled boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS draws (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id text NOT NULL UNIQUE,
  game_type text NOT NULL DEFAULT 'rainbow',
  draw_time timestamptz NOT NULL,
  number integer NOT NULL CHECK (number >= 0 AND number <= 9),
  colour text NOT NULL,
  is_big boolean NOT NULL,
  source text NOT NULL DEFAULT 'demo' CHECK (source IN ('demo', 'live')),
  source_url text,
  verified boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_id uuid REFERENCES strategies(id) ON DELETE SET NULL,
  period_id text NOT NULL,
  prediction text NOT NULL CHECK (prediction IN ('red', 'green', 'blue', 'big', 'small')),
  confidence numeric NOT NULL CHECK (confidence >= 0 AND confidence <= 100),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'won', 'lost', 'void')),
  is_demo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS strategy_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_id uuid NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  window_name text NOT NULL DEFAULT 'all',
  total_signals integer NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  losses integer NOT NULL DEFAULT 0,
  win_rate numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notification_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_url text,
  enabled boolean NOT NULL DEFAULT false,
  notify_new_signal boolean NOT NULL DEFAULT true,
  notify_win boolean NOT NULL DEFAULT true,
  notify_loss boolean NOT NULL DEFAULT true,
  notify_streak_alert boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bot_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'offline',
  last_heartbeat timestamptz,
  version text,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS system_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  level text NOT NULL,
  source text NOT NULL,
  message text NOT NULL,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS streaks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colour text NOT NULL,
  length integer NOT NULL DEFAULT 0,
  started_at_period text NOT NULL,
  last_seen_period text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_draws_draw_time ON draws (draw_time DESC);
CREATE INDEX IF NOT EXISTS idx_draws_colour ON draws (colour);
CREATE INDEX IF NOT EXISTS idx_signals_status ON signals (status);
CREATE INDEX IF NOT EXISTS idx_signals_period ON signals (period_id);
CREATE INDEX IF NOT EXISTS idx_logs_created_at ON system_logs (created_at DESC);

ALTER TABLE strategies ENABLE ROW LEVEL SECURITY;
ALTER TABLE draws ENABLE ROW LEVEL SECURITY;
ALTER TABLE signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE strategy_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bot_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE streaks ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON strategies, draws, signals, strategy_stats,
  notification_settings, bot_status, system_logs, streaks TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON strategies, draws, signals, strategy_stats,
  notification_settings, bot_status, system_logs, streaks TO service_role;

DROP POLICY IF EXISTS "public_read_strategies" ON strategies;
CREATE POLICY "public_read_strategies" ON strategies FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_strategies" ON strategies;
CREATE POLICY "public_insert_strategies" ON strategies FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_strategies" ON strategies;
CREATE POLICY "public_update_strategies" ON strategies FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_strategies" ON strategies;
CREATE POLICY "public_delete_strategies" ON strategies FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_draws" ON draws;
CREATE POLICY "public_read_draws" ON draws FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_draws" ON draws;
CREATE POLICY "public_insert_draws" ON draws FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_draws" ON draws;
CREATE POLICY "public_update_draws" ON draws FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_draws" ON draws;
CREATE POLICY "public_delete_draws" ON draws FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_signals" ON signals;
CREATE POLICY "public_read_signals" ON signals FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_signals" ON signals;
CREATE POLICY "public_insert_signals" ON signals FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_signals" ON signals;
CREATE POLICY "public_update_signals" ON signals FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_signals" ON signals;
CREATE POLICY "public_delete_signals" ON signals FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_strategy_stats" ON strategy_stats;
CREATE POLICY "public_read_strategy_stats" ON strategy_stats FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_strategy_stats" ON strategy_stats;
CREATE POLICY "public_insert_strategy_stats" ON strategy_stats FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_strategy_stats" ON strategy_stats;
CREATE POLICY "public_update_strategy_stats" ON strategy_stats FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_strategy_stats" ON strategy_stats;
CREATE POLICY "public_delete_strategy_stats" ON strategy_stats FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_notification_settings" ON notification_settings;
CREATE POLICY "public_read_notification_settings" ON notification_settings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_notification_settings" ON notification_settings;
CREATE POLICY "public_insert_notification_settings" ON notification_settings FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_notification_settings" ON notification_settings;
CREATE POLICY "public_update_notification_settings" ON notification_settings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_notification_settings" ON notification_settings;
CREATE POLICY "public_delete_notification_settings" ON notification_settings FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_bot_status" ON bot_status;
CREATE POLICY "public_read_bot_status" ON bot_status FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_bot_status" ON bot_status;
CREATE POLICY "public_insert_bot_status" ON bot_status FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_bot_status" ON bot_status;
CREATE POLICY "public_update_bot_status" ON bot_status FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_bot_status" ON bot_status;
CREATE POLICY "public_delete_bot_status" ON bot_status FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_system_logs" ON system_logs;
CREATE POLICY "public_read_system_logs" ON system_logs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_system_logs" ON system_logs;
CREATE POLICY "public_insert_system_logs" ON system_logs FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_system_logs" ON system_logs;
CREATE POLICY "public_update_system_logs" ON system_logs FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_system_logs" ON system_logs;
CREATE POLICY "public_delete_system_logs" ON system_logs FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_streaks" ON streaks;
CREATE POLICY "public_read_streaks" ON streaks FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_streaks" ON streaks;
CREATE POLICY "public_insert_streaks" ON streaks FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_streaks" ON streaks;
CREATE POLICY "public_update_streaks" ON streaks FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_streaks" ON streaks;
CREATE POLICY "public_delete_streaks" ON streaks FOR DELETE TO anon, authenticated USING (true);
