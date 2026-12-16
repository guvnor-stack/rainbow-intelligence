export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const {
    webhookUrl,
    title = '✅ 49ja Terminal Connected!',
    description = 'Your Bet9ja 49ja Discord alerts are working on Vercel.',
    color = 0x10b981,
  } = req.body || {};

  if (!webhookUrl) {
    return res.status(400).json({ ok: false, error: 'Please paste your Discord Webhook URL first' });
  }

  try {
    const r = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: '49ja Quant Terminal',
        embeds: [
          {
            title,
            description,
            color,
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });

    if (!r.ok) {
      return res.status(400).json({ ok: false, error: `Discord returned error ${r.status}` });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
