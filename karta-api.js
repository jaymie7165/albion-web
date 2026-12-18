// POST /api/bot/karta — bot pošle tabulku, web vrátí obrázky (base64), každý pro jednu zprávu.
const { vykresliStranky } = require('./karta');

module.exports = function (app) {
  app.post('/api/bot/karta', require('express').json({ limit: '1mb' }), async (req, res) => {
    const key = req.headers['x-bot-key'];
    if (!key || key !== process.env.BOT_API_KEY) return res.status(401).json({ ok: false, error: 'Neautorizováno' });
    try {
      const t = req.body || {};
      if (!t.title || !Array.isArray(t.sekce)) return res.status(400).json({ ok: false, error: 'Chybí title nebo sekce' });
      const stranky = await vykresliStranky(t);
      res.json({ ok: true, images: stranky.map(b => b.toString('base64')) });
    } catch (e) {
      console.error('[KARTA API]', e.message);
      res.status(500).json({ ok: false, error: e.message });
    }
  });
};
