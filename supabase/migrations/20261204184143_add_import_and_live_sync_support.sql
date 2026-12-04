/*
# Historical import + live sync continuity support

1. Modified Tables
- `draws`:
  - `number`, `colour`, `is_big` are now nullable (legacy single-number demo model;
    real 49ja draws have six balls and are stored in the new columns below).
  - New columns: `origin` ('demo'|'imported'|'live', default 'demo') — distinguishes
    simulated, imported historical, and newly collected live records;
    `balls` (jsonb array of the six drawn numbers), `red_count`, `green_count`,
    `blue_count` (per-draw colour tallies, ball % 3 with 49 excluded), `total`
    (sum of the six balls), `import_job_id` (link to the import job that produced
    the row), `conflict_note` (details when an incoming record disagreed with an
    existing verified row — conflicts are never silently overwritten).
2. New Tables
- `import_jobs`: one row per uploaded historical file.
  - `id`, `filename`, `file_type` (csv|xlsx|pdf), `file_size`, `storage_path`
    (original file preserved in the `import-files` storage bucket),
    `status` ('preview'|'imported'|'failed'), `total_rows`, `new_rows`,
    `duplicate_rows`, `conflict_rows`, `review_rows`, `missing_gap_count`,
    `notes`, `created_at`, `confirmed_at`.
- `import_records`: per-row audit of every imported record.
  - `id`, `job_id` (FK import_jobs, CASCADE), `draw_id` (text), `draw_time`,
    `balls` (jsonb), `red_count`, `green_count`, `blue_count`, `total`,
    `row_status` ('new'|'duplicate'|'conflict'|'review'), `conflict_detail`
    (jsonb), `created_at`.
- `draw_conflicts`: conflicts detected during live sync or imports.
  - `id`, `draw_id` (text), `existing_payload` (jsonb), `incoming_payload`
    (jsonb), `conflict_source` ('import'|'live'), `resolved` (bool, default
    false), `created_at`.
- `sync_runs`: one row per live collection run.
  - `id`, `started_at`, `finished_at`, `status` ('success'|'partial'|'error'),
    `checkpoint_before`, `checkpoint_after`, `latest_live_id`, `new_draws`,
    `duplicates_prevented`, `missing_ids` (jsonb array of missing draw ids),
    `message`, `created_at`.
- `collection_checkpoints`: single-row persistent checkpoint for continuity.
  - `id`, `historical_started` (bool), `checkpoint_draw_id` (text), 
    `checkpoint_source`, `updated_at`.
3. Security
- RLS enabled on all new tables; grants + policies `TO anon, authenticated`
  (single-tenant operator dashboard, same model as existing tables).
- `service_role` grants for the sync function/worker.
- Storage: `import-files` bucket created (private) with policies allowing
  anon/authenticated insert + select on objects under `import-files/` so
  uploaded historical files are preserved.
4. Notes
- No destructive change: only new columns/tables and NULLability relaxations.
- Existing demo rows keep working (legacy `number`/`colour` stay populated).
*/

ALTER TABLE draws
  ALTER COLUMN number DROP NOT NULL,
  ALTER COLUMN colour DROP NOT NULL,
  ALTER COLUMN is_big DROP NOT NULL;

ALTER TABLE draws ADD COLUMN IF NOT EXISTS origin text;
ALTER TABLE draws ADD COLUMN IF NOT EXISTS balls jsonb;
ALTER TABLE draws ADD COLUMN IF NOT EXISTS red_count integer;
ALTER TABLE draws ADD COLUMN IF NOT EXISTS green_count integer;
ALTER TABLE draws ADD COLUMN IF NOT EXISTS blue_count integer;
ALTER TABLE draws ADD COLUMN IF NOT EXISTS total integer;
ALTER TABLE draws ADD COLUMN IF NOT EXISTS import_job_id uuid;
ALTER TABLE draws ADD COLUMN IF NOT EXISTS conflict_note text;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'draws_origin_check') THEN
    UPDATE draws SET origin = source WHERE origin IS NULL;
    ALTER TABLE draws ADD CONSTRAINT draws_origin_check
      CHECK (origin IN ('demo', 'imported', 'live'));
  END IF;
END $$;

ALTER TABLE draws ALTER COLUMN origin SET DEFAULT 'demo';

CREATE INDEX IF NOT EXISTS idx_draws_origin ON draws (origin);
CREATE INDEX IF NOT EXISTS idx_draws_import_job ON draws (import_job_id);

CREATE TABLE IF NOT EXISTS import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filename text NOT NULL,
  file_type text NOT NULL CHECK (file_type IN ('csv', 'xlsx', 'pdf')),
  file_size integer,
  storage_path text,
  status text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview', 'imported', 'failed')),
  total_rows integer NOT NULL DEFAULT 0,
  new_rows integer NOT NULL DEFAULT 0,
  duplicate_rows integer NOT NULL DEFAULT 0,
  conflict_rows integer NOT NULL DEFAULT 0,
  review_rows integer NOT NULL DEFAULT 0,
  missing_gap_count integer NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);

CREATE TABLE IF NOT EXISTS import_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
  draw_id text NOT NULL,
  draw_time timestamptz,
  balls jsonb,
  red_count integer,
  green_count integer,
  blue_count integer,
  total integer,
  row_status text NOT NULL CHECK (row_status IN ('new', 'duplicate', 'conflict', 'review')),
  conflict_detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS draw_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draw_id text NOT NULL,
  existing_payload jsonb,
  incoming_payload jsonb,
  conflict_source text NOT NULL DEFAULT 'live' CHECK (conflict_source IN ('import', 'live')),
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'partial', 'error')),
  checkpoint_before text,
  checkpoint_after text,
  latest_live_id text,
  new_draws integer NOT NULL DEFAULT 0,
  duplicates_prevented integer NOT NULL DEFAULT 0,
  missing_ids jsonb,
  message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS collection_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  historical_started boolean NOT NULL DEFAULT false,
  checkpoint_draw_id text,
  checkpoint_source text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_import_records_job ON import_records (job_id);
CREATE INDEX IF NOT EXISTS idx_sync_runs_started ON sync_runs (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_conflicts_draw ON draw_conflicts (draw_id);

ALTER TABLE import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE draw_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE collection_checkpoints ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON import_jobs, import_records, draw_conflicts,
  sync_runs, collection_checkpoints TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON draws TO service_role;

DROP POLICY IF EXISTS "public_read_import_jobs" ON import_jobs;
CREATE POLICY "public_read_import_jobs" ON import_jobs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_write_import_jobs" ON import_jobs;
CREATE POLICY "public_write_import_jobs" ON import_jobs FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_import_jobs" ON import_jobs;
CREATE POLICY "public_update_import_jobs" ON import_jobs FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_import_records" ON import_records;
CREATE POLICY "public_read_import_records" ON import_records FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_write_import_records" ON import_records;
CREATE POLICY "public_write_import_records" ON import_records FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_draw_conflicts" ON draw_conflicts;
CREATE POLICY "public_read_draw_conflicts" ON draw_conflicts FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_write_draw_conflicts" ON draw_conflicts;
CREATE POLICY "public_write_draw_conflicts" ON draw_conflicts FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_draw_conflicts" ON draw_conflicts;
CREATE POLICY "public_update_draw_conflicts" ON draw_conflicts FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_sync_runs" ON sync_runs;
CREATE POLICY "public_read_sync_runs" ON sync_runs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_write_sync_runs" ON sync_runs;
CREATE POLICY "public_write_sync_runs" ON sync_runs FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_sync_runs" ON sync_runs;
CREATE POLICY "public_update_sync_runs" ON sync_runs FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_checkpoints" ON collection_checkpoints;
CREATE POLICY "public_read_checkpoints" ON collection_checkpoints FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_write_checkpoints" ON collection_checkpoints;
CREATE POLICY "public_write_checkpoints" ON collection_checkpoints FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_checkpoints" ON collection_checkpoints;
CREATE POLICY "public_update_checkpoints" ON collection_checkpoints FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

INSERT INTO storage.buckets (id, name, public)
VALUES ('import-files', 'import-files', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "import_files_upload" ON storage.objects;
CREATE POLICY "import_files_upload" ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (bucket_id = 'import-files');

DROP POLICY IF EXISTS "import_files_read" ON storage.objects;
CREATE POLICY "import_files_read" ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'import-files');
