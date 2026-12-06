export default async function handler(req, res) {
  const limit = Math.min(Math.max(Number(req.query?.limit || 30), 10), 500);
  try {
    const upstream = await fetch(`https://kurosofthub.com/api/49ja-draws?limit=${limit}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; rainbow-intelligence/2.0)' },
    });
    const text = await upstream.text();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');
    res.status(upstream.status).send(text);
  } catch (err) {
    res.status(502).json({ error: err?.message || 'Failed to reach KuroSoft feed' });
  }
}
