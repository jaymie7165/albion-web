// audit-api.js — rollback v Auditu (jen Founder/Council = requireAccess('audit'))
//
//  POST /api/audit/rollback-row           vrátí řádek z Google Sheets PROTIZÁPISEM
//  GET  /api/audit/journal                změny dat (diff) ze souboru audit-journal.jsonl
//  POST /api/audit/journal/:id/rollback   vrátí změnu dat z journalu
//
// Řádky v Sheets se nikdy nemažou: vrácení přidá nový řádek s opačným typem
// (VKLAD↔VÝBĚR, PŘÍJEM↔VÝDAJ), stejnou položkou/množstvím a značkou ve sloupci J
// ("ROLLBACK:<klíč původního řádku>"). Historie zůstane úplná a statistiky se vyrovnají.

const { ROLLBACKABLE_SHEETS: SHEETS, MARK_COL, rowKey } = require('./audit-events');   // Reserve Fond záměrně ne (má vlastní stav v JSON)
const FLIP = { 'VKLAD': 'VÝBĚR', 'VÝBĚR': 'VKLAD', 'PŘÍJEM': 'VÝDAJ', 'VÝDAJ': 'PŘÍJEM' };

module.exports = function registerAuditApi({ app, requireAuth, requireAccess, sheets, journal, broadcastSSE, logger = console }) {
  const busy = new Set();   // ochrana proti dvojkliku / dvěma adminům najednou

  app.post('/api/audit/rollback-row', requireAuth, requireAccess('audit'), async (req, res) => {
    const sheet = String((req.body && req.body.sheet) || '');
    const row = parseInt(req.body && req.body.row, 10);
    const expect = (req.body && req.body.key) || '';
    if (!SHEETS.has(sheet) || !(row >= 1)) return res.json({ ok: false, error: 'Tento záznam nelze vrátit' });
    const lock = sheet + '#' + expect;
    if (busy.has(lock)) return res.json({ ok: false, error: 'Vrácení už probíhá' });
    busy.add(lock);
    try {
      const rows = await sheets.getRows(sheet, { noCache: true });
      const r = rows[row - 1];
      if (!r || rowKey(r) !== expect) return res.json({ ok: false, error: 'Záznam se mezitím změnil (řádky se posunuly). Obnov stránku a zkus to znovu.' });
      const typ = String(r[1] || '').toUpperCase();
      if (!FLIP[typ]) return res.json({ ok: false, error: 'Tento typ záznamu nelze vrátit' });
      if (String(r[MARK_COL] || '').startsWith('ROLLBACK:')) return res.json({ ok: false, error: 'Záznam o vrácení nelze vracet znovu — proveď nový zápis ručně' });
      if (rows.some((x) => String(x[MARK_COL] || '') === 'ROLLBACK:' + expect)) return res.json({ ok: false, error: 'Tento záznam už byl vrácen' });

      const qty = parseInt(r[3]) || 0;
      if (sheet !== 'Účetnictví' && typ === 'VKLAD') {      // vrácení vkladu = odebrání ze skladu → nesmí jít do mínusu
        const stav = await sheets.getStockSummary(sheet);
        const cur = stav[String(r[2] || '')] || 0;
        if (cur < qty) return res.json({ ok: false, error: `Nelze vrátit: ve skladu je jen ${cur} ks položky „${r[2]}“ a vracený vklad byl ${qty} ks.` });
      }

      const nr = r.slice();
      while (nr.length <= MARK_COL) nr.push('');
      nr[0] = sheets.timestamp();
      nr[1] = FLIP[typ];
      if (sheet === 'Účetnictví') nr[4] = `↩ Vrácení zápisu${r[4] ? ' — ' + r[4] : ''}`.slice(0, 300);
      nr[MARK_COL] = 'ROLLBACK:' + expect;
      await sheets.appendRow(sheet, nr);

      const actor = req.session.icName || 'neznámý';
      if (journal) journal.recordManual({
        label: `Rollback záznamu (${sheet})`, actor, level: req.session.accessLevel, route: 'POST /api/audit/rollback-row',
        summary: `${actor} vrátil záznam: ${typ} · ${r[2] || ''} · ${r[3] || ''} (řádek ${row}, původně ${r[0]})`,
        extra: { sheet, row, key: expect },
      });
      broadcastSSE(sheet === 'Účetnictví' ? 'ucetUpdate' : 'skladUpdate', { action: 'rollback' });
      res.json({ ok: true });
    } catch (e) {
      logger.error('[AUDIT ROLLBACK]', e.message);
      res.json({ ok: false, error: 'Vrácení se nepodařilo: ' + e.message });
    } finally { busy.delete(lock); }
  });

  app.get('/api/audit/journal', requireAuth, requireAccess('audit'), (req, res) => {
    if (!journal) return res.json({ ok: false, error: 'Žurnál není zapnutý' });
    const limit = Math.min(200, Math.max(10, parseInt(req.query.limit) || 60));
    const offset = Math.max(0, parseInt(req.query.offset) || 0);
    const file = String(req.query.file || '');
    const { total, entries } = journal.list({ limit, offset, file });
    const files = Object.entries(journal.TRACKED).map(([f, label]) => ({ file: f, label }));
    res.json({ ok: true, total, limit, offset, entries, files });
  });

  app.post('/api/audit/journal/:id/rollback', requireAuth, requireAccess('audit'), (req, res) => {
    if (!journal) return res.json({ ok: false, error: 'Žurnál není zapnutý' });
    const r = journal.rollback(String(req.params.id), req.session.icName || 'neznámý', req.session.accessLevel);
    res.json(r);
  });
};

module.exports._t = { FLIP };
