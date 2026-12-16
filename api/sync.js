function normalizeDraw(rawId, rawBalls, timestamp = null) {
  const drawId = String(rawId ?? '').trim().replace(/^#/, '');
  if (!/^\d{3,16}$/.test(drawId)) return null;
  const balls = [...rawBalls]
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 49)
    .sort((a, b) => a - b);
  if (balls.length !== 6 || new Set(balls).size !== 6) return null;

  let redCount = 0;
  let blueCount = 0;
  let greenCount = 0;
  let hasGold49 = false;
  for (const b of balls) {
    if (b === 49) hasGold49 = true;
    else if (b % 3 === 1) redCount++;
    else if (b % 3 === 2) blueCount++;
    else greenCount++;
  }

  const sum = balls.reduce((a, b) => a + b, 0);
  const hml = sum <= 148 ? 'LO' : sum <= 151 ? 'MID' : 'HI';
  const max = Math.max(redCount, greenCount, blueCount);
  const leaders = [
    redCount === max ? 'RED' : null,
    greenCount === max ? 'GREEN' : null,
    blueCount === max ? 'BLUE' : null,
  ].filter(Boolean);
  const winningColour = leaders.length === 1 ? leaders[0] : 'DRAW';

  return {
    drawId,
    timestamp,
    balls,
    sum,
    hml,
    redCount,
    blueCount,
    greenCount,
    hasGold49,
    winningColour,
    origin: 'live',
  };
}

export default async function handler(req, res) {
  const limit = Number(req.query?.limit || 200);
  try {
    const r = await fetch(`https://kurosofthub.com/api/49ja-draws?limit=${limit}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; 49ja-quant-terminal/1.0)' },
    });
    if (!r.ok) {
      return res.status(502).json({ ok: false, error: `KuroSoft feed HTTP ${r.status}` });
    }
    const payload = await r.json();
    const feed = Array.isArray(payload?.draws) ? payload.draws : [];

    const draws = [];
    for (const row of feed) {
      const rawBalls = Array.isArray(row.numbers)
        ? row.numbers
        : String(row.dr || '')
            .split(',')
            .map((s) => parseInt(s.trim(), 10));
      const norm = normalizeDraw(row.id, rawBalls, row.timestamp || null);
      if (norm) draws.push(norm);
    }

    return res.status(200).json({ ok: true, draws });
  } catch (err) {
    return res.status(502).json({ ok: false, error: err.message });
  }
}
