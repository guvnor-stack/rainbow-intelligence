// KuroSoft 49ja live sync. Fetches real draws from the official KuroSoft feed
// (https://kurosofthub.com/api/49ja-draws), upserts only missing draw IDs after
// the persisted checkpoint, records conflicts instead of overwriting, and logs
// every run for the Live Monitor panel.
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

const FEED_URL = 'https://kurosofthub.com/api/49ja-draws?limit=500';
const CHECKPOINT_ID = '00000000-0000-0000-0000-000000000001';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface FeedDraw {
  id: string;
  dr?: string;
  numbers?: number[];
  timestamp?: string | null;
}

interface NormalisedDraw {
  draw_id: string;
  draw_time: string | null;
  balls: number[];
  red: number;
  green: number;
  blue: number;
  total: number;
  win: 'red' | 'green' | 'blue' | 'draw';
}

function normalise(row: FeedDraw): NormalisedDraw | null {
  const id = String(row.id ?? '').trim();
  if (!/^\d{4,12}$/.test(id)) return null;
  const balls = Array.isArray(row.numbers)
    ? row.numbers.map(Number)
    : String(row.dr ?? '').split(',').map((s) => parseInt(s.trim(), 10));
  const valid = balls.filter((n) => Number.isInteger(n) && n >= 1 && n <= 49).slice(0, 6);
  if (valid.length !== 6) return null;
  let red = 0;
  let green = 0;
  let blue = 0;
  for (const n of valid) {
    if (n === 49) continue;
    if (n % 3 === 1) red += 1;
    else if (n % 3 === 2) blue += 1;
    else green += 1;
  }
  const max = Math.max(red, green, blue);
  const winners = [
    red === max && red > 0 ? 'red' : null,
    green === max && green > 0 ? 'green' : null,
    blue === max && blue > 0 ? 'blue' : null,
  ].filter(Boolean);
  const ts = row.timestamp ? new Date(row.timestamp) : null;
  return {
    draw_id: id,
    draw_time: ts && !Number.isNaN(ts.getTime()) ? ts.toISOString() : null,
    balls: valid,
    red,
    green,
    blue,
    total: valid.reduce((a, b) => a + b, 0),
    win: winners.length === 1 ? (winners[0] as NormalisedDraw['win']) : 'draw',
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // 1. Load persistent checkpoint
    const { data: cp } = await supabase
      .from('collection_checkpoints')
      .select('*')
      .eq('id', CHECKPOINT_ID)
      .maybeSingle();
    const checkpointId = cp?.checkpoint_draw_id ?? null;

    // 2. Fetch the real feed
    const res = await fetch(FEED_URL, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; rainbow-intelligence/1.0)' },
    });
    if (!res.ok) {
      await supabase.from('sync_runs').insert({
        status: 'error',
        checkpoint_before: checkpointId,
        message: `Feed request failed with HTTP ${res.status}`,
      });
      return json({ ok: false, error: `Feed returned HTTP ${res.status}` }, 502);
    }
    const payload = await res.json();
    const feedDraws: FeedDraw[] = Array.isArray(payload.draws) ? payload.draws : [];
    if (!Array.isArray(feedDraws) || feedDraws.length === 0) {
      await supabase.from('sync_runs').insert({
        status: 'error',
        checkpoint_before: checkpointId,
        message: 'Feed returned no draws',
      });
      return json({ ok: false, error: 'Feed returned no draws' }, 502);
    }

    const latestLiveId = payload.latestId
      ? String(payload.latestId)
      : feedDraws.reduce((m, d) => (parseInt(d.id, 10) > parseInt(m.id || '0', 10) ? d : m), feedDraws[0]).id;

    const normalised = feedDraws.map(normalise).filter((d): d is NormalisedDraw => d !== null);

    // 3. Look up which IDs already exist
    const ids = normalised.map((d) => d.draw_id);
    const existing = new Set<string>();
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { data: rows } = await supabase
        .from('draws')
        .select('period_id, balls, red_count, green_count, blue_count')
        .in('period_id', chunk);
      for (const r of rows ?? []) existing.add(r.period_id);
    }

    // 4. Partition: new inserts vs duplicates vs conflicts
    const inserts: Record<string, unknown>[] = [];
    let duplicates = 0;
    const conflictRows: Record<string, unknown>[] = [];
    const seen = new Set<string>();

    for (const d of normalised) {
      if (!existing.has(d.draw_id)) {
        if (seen.has(d.draw_id)) continue;
        seen.add(d.draw_id);
        inserts.push({
          period_id: d.draw_id,
          draw_time: d.draw_time,
          balls: d.balls,
          red_count: d.red,
          green_count: d.green,
          blue_count: d.blue,
          total: d.total,
          origin: 'live',
          source: 'live',
          verified: true,
          verified_at: new Date().toISOString(),
          source_url: FEED_URL,
        });
        continue;
      }
      duplicates += 1;
      // Record a conflict only if the existing verified row disagrees.
      const { data: existingRow } = await supabase
        .from('draws')
        .select('balls, red_count, green_count, blue_count, verified')
        .eq('period_id', d.draw_id)
        .maybeSingle();
      if (
        existingRow &&
        existingRow.verified &&
        (JSON.stringify(existingRow.balls) !== JSON.stringify(d.balls) ||
          existingRow.red_count !== d.red ||
          existingRow.green_count !== d.green ||
          existingRow.blue_count !== d.blue)
      ) {
        conflictRows.push({
          draw_id: d.draw_id,
          existing_payload: existingRow,
          incoming_payload: d,
          conflict_source: 'live',
        });
      }
    }

    // 5. Insert only missing draws (idempotent)
    let inserted = 0;
    for (let i = 0; i < inserts.length; i += 100) {
      const chunk = inserts.slice(i, i + 100);
      const { error: insErr, data: insData } = await supabase
        .from('draws')
        .upsert(chunk, { onConflict: 'period_id', ignoreDuplicates: true })
        .select('period_id');
      if (insErr) throw insErr;
      inserted += insData?.length ?? 0;
    }

    if (conflictRows.length > 0) {
      await supabase.from('draw_conflicts').insert(conflictRows);
    }

    // 6. Gap detection between the checkpoint and the feed's latest ID
    const missingIds: string[] = [];
    if (checkpointId && /^\d+$/.test(checkpointId) && /^\d+$/.test(latestLiveId)) {
      const from = parseInt(checkpointId, 10) + 1;
      const to = parseInt(latestLiveId, 10);
      if (to > from) {
        const present = new Set([...existing, ...inserts.map((r) => r.period_id as string)]);
        for (let i = from; i <= to && missingIds.length < 200; i++) {
          if (!present.has(String(i))) missingIds.push(String(i));
        }
      }
    }

    // 7. Update checkpoint to the newest inserted/live draw
    const newCheckpoint = checkpointId && /^\d+$/.test(checkpointId) && /^\d+$/.test(latestLiveId)
      ? (parseInt(latestLiveId, 10) > parseInt(checkpointId, 10) ? latestLiveId : checkpointId)
      : latestLiveId;
    if (cp) {
      await supabase
        .from('collection_checkpoints')
        .update({
          checkpoint_draw_id: newCheckpoint,
          checkpoint_source: 'kurosoft-feed',
          historical_started: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', CHECKPOINT_ID);
    } else {
      await supabase.from('collection_checkpoints').upsert({
        id: CHECKPOINT_ID,
        checkpoint_draw_id: newCheckpoint,
        checkpoint_source: 'kurosoft-feed',
        historical_started: true,
      });
    }

    // 8. Log the run
    const runStatus = missingIds.length > 0 ? 'partial' : 'success';
    await supabase.from('sync_runs').insert({
      status: runStatus,
      checkpoint_before: checkpointId,
      checkpoint_after: newCheckpoint,
      latest_live_id: latestLiveId,
      new_draws: inserted,
      duplicates_prevented: duplicates,
      missing_ids: missingIds,
      message:
        `Synced from KuroSoft feed. ${inserted} new draw(s) stored, ${duplicates} duplicate(s) skipped` +
        (conflictRows.length > 0 ? `, ${conflictRows.length} conflict(s) recorded` : '') +
        (missingIds.length > 0 ? `, ${missingIds.length} missing ID(s) flagged for resume` : '') +
        '.',
    });

    await supabase.from('bot_status').update({
      status: 'online',
      last_heartbeat: new Date().toISOString(),
      version: 'kurosoft-sync-1.0',
      notes: 'Connected to KuroSoft 49ja live feed.',
    }).eq('id', '00000000-0000-0000-0000-000000000001');

    return json({
      ok: true,
      inserted,
      duplicates,
      conflicts: conflictRows.length,
      missingIds,
      checkpointBefore: checkpointId,
      checkpointAfter: newCheckpoint,
      latestLiveId,
    });
  } catch (err) {
    return json({ ok: false, error: (err as Error).message }, 500);
  }
});
