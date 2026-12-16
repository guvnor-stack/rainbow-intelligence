import express from 'express';
import cors from 'cors';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DRAWS_FILE = path.join(DATA_DIR, 'draws.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const ALERTS_FILE = path.join(DATA_DIR, 'alerts.json');

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function validateAndNormalize(rawId, rawBalls, timestamp = null, origin = 'live') {
  const drawId = String(rawId ?? '').trim().replace(/^#/, '');
  if (!/^\d{3,16}$/.test(drawId)) return null;
  const balls = [...rawBalls].map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 49).sort((a, b) => a - b);
  if (balls.length !== 6 || new Set(balls).size !== 6) return null;

  let redCount = 0, blueCount = 0, greenCount = 0, hasGold49 = false;
  for (const b of balls) {
    if (b === 49) hasGold49 = true;
    else if (b % 3 === 1) redCount++;
    else if (b % 3 === 2) blueCount++;
    else greenCount++;
  }
  const sum = balls.reduce((a, b) => a + b, 0);
  const hml = sum <= 148 ? 'LO' : sum <= 151 ? 'MID' : 'HI';
  const max = Math.max(redCount, greenCount, blueCount);
  const leaders = [redCount === max ? 'RED' : null, greenCount === max ? 'GREEN' : null, blueCount === max ? 'BLUE' : null].filter(Boolean);
  const winningColour = leaders.length === 1 ? leaders[0] : 'DRAW';

  return { drawId, timestamp, balls, sum, hml, redCount, blueCount, greenCount, hasGold49, winningColour, origin };
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Get all stored draws (newest first)
app.get('/api/draws', (req, res) => {
  const draws = readJson(DRAWS_FILE, []);
  draws.sort((a, b) => Number(b.drawId) - Number(a.drawId));
  res.json({ draws });
});

// Sync live draws from KuroSoft 49ja feed
app.post('/api/sync', async (req, res) => {
  const limit = Number(req.query.limit || 200);
  try {
    const { data } = await axios.get(`https://kurosofthub.com/api/49ja-draws?limit=${limit}`, { timeout: 10000 });
    const feed = Array.isArray(data?.draws) ? data.draws : [];
    const existing = readJson(DRAWS_FILE, []);
    const byId = new Map(existing.map((d) => [d.drawId, d]));

    let inserted = 0;
    for (const row of feed) {
      const rawBalls = Array.isArray(row.numbers)
        ? row.numbers
        : String(row.dr || '').split(',').map((s) => parseInt(s.trim(), 10));
      const norm = validateAndNormalize(row.id, rawBalls, row.timestamp || null, 'live');
      if (norm && !byId.has(norm.drawId)) {
        byId.set(norm.drawId, norm);
        inserted++;
      }
    }

    const merged = [...byId.values()].sort((a, b) => Number(b.drawId) - Number(a.drawId));
    writeJson(DRAWS_FILE, merged);
    res.json({ ok: true, inserted, total: merged.length, draws: merged });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

// Bulk CSV/PDF/Picker Import & Gap Healing
app.post('/api/draws/import', (req, res) => {
  const incoming = Array.isArray(req.body?.draws) ? req.body.draws : [];
  const existing = readJson(DRAWS_FILE, []);
  const byId = new Map(existing.map((d) => [d.drawId, d]));
  let inserted = 0, duplicates = 0, invalid = 0;

  for (const item of incoming) {
    const norm = validateAndNormalize(item.drawId, item.balls, item.timestamp || null, item.origin || 'csv');
    if (!norm) { invalid++; continue; }
    if (byId.has(norm.drawId)) { duplicates++; continue; }
    byId.set(norm.drawId, norm);
    inserted++;
  }

  const merged = [...byId.values()].sort((a, b) => Number(b.drawId) - Number(a.drawId));
  writeJson(DRAWS_FILE, merged);
  res.json({ ok: true, inserted, duplicates, invalid, total: merged.length });
});

// Day Sessions & Alert Rules Persistence
app.get('/api/sessions', (req, res) => res.json({ sessions: readJson(SESSIONS_FILE, []) }));
app.post('/api/sessions', (req, res) => {
  writeJson(SESSIONS_FILE, req.body?.sessions || []);
  res.json({ ok: true });
});

app.get('/api/alerts', (req, res) => res.json({ alerts: readJson(ALERTS_FILE, { webhookUrl: '', enabled: false, rules: [] }) }));
app.post('/api/alerts', async (req, res) => {
  writeJson(ALERTS_FILE, req.body || {});
  res.json({ ok: true });
});

app.post('/api/alerts/test-discord', async (req, res) => {
  const url = req.body?.webhookUrl || readJson(ALERTS_FILE, {}).webhookUrl;
  if (!url) return res.status(400).json({ ok: false, error: 'Missing Discord Webhook URL' });
  try {
    await axios.post(url, {
      embeds: [{ title: '✅ 49ja Quantitative Terminal Alert Test', description: 'Live alerts connected.', color: 0x10b981 }],
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Serve Vite production build if present
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_, res) => res.sendFile(path.join(distDir, 'index.html')));
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Bet9ja 49ja Quant Server running on http://localhost:${PORT}`));
