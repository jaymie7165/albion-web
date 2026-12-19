// stock-history.js — historie zásob skladu pro graf na /sklad
//
// Dva zdroje dat (sloučené, snímky mají přednost):
//  1) ZPĚTNÝ PŘEPOČET z Google Sheets — z řádků [čas, typ, položka, množství, …]
//     se spočítá stav na konci každého dne (VKLAD = +, vše ostatní = −).
//     Použije se JEN když výsledek přesně sedí na sheets.getStockSummary()
//     (samokontrola po jednotlivých sekcích). Když nesedí, sekce se z přepočtu
//     vynechá a graf se plní jen ze snímků.
//  2) DENNÍ SNÍMKY (stock-history.json na trvalém Volume) — po každém zápisu
//     do skladu (touch()) a pak v pravidelném intervalu.
//
// Zapojení do server.js: viz README na konci souboru.

const fs = require('fs');
const path = require('path');

const SECTIONS = { zbrane: 'Zbraně', weed: 'Weed', drogy: 'Drogy', chemky: 'Chemky' };
const TS_RE = /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})/;
const KEEP_DAYS = 400;
const BACKFILL_TTL_MS = 10 * 60 * 1000;
const SNAPSHOT_MIN_GAP_MS = 5 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
function pragueToday() {
  // en-CA => YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return dayKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

// rows (včetně hlavičky na indexu 0) -> { byDay: {YYYY-MM-DD: {item: qty}}, final: {item: qty} }
function seriesFromRows(rows) {
  const parsed = [];
  for (let i = 1; i < (rows || []).length; i++) {
    const r = rows[i];
    if (!r || !r[0]) continue;
    const m = String(r[0]).match(TS_RE);
    if (!m) continue;
    const item = String(r[2] || '').trim();
    if (!item) continue;
    parsed.push({
      key: dayKey(+m[3], +m[2], +m[1]),
      t: new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]).getTime(),
      i, item,
      qty: parseInt(r[3]) || 0,
      plus: String(r[1] || '').toUpperCase() === 'VKLAD',
    });
  }
  parsed.sort((a, b) => a.t - b.t || a.i - b.i);
  const level = {};
  const byDay = {};
  for (let k = 0; k < parsed.length; k++) {
    const p = parsed[k];
    level[p.item] = (level[p.item] || 0) + (p.plus ? p.qty : -p.qty);
    const next = parsed[k + 1];
    if (!next || next.key !== p.key) byDay[p.key] = { ...level };
  }
  return { byDay, final: { ...level } };
}

function sameLevels(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] || 0) !== (b[k] || 0)) return false;
  return true;
}

module.exports = function registerStockHistory({
  app, sheets, requireAuth, requireAccess, dataDir, writeJsonAtomic, getSummary, loadThresholds, logger = console,
}) {
  const FILE = path.join(dataDir, 'stock-history.json');

  // ── SNÍMKY ────────────────────────────────────────────────────────────────
  function loadSnaps() {
    try {
      const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      return d && d.days ? d : { version: 1, days: {} };
    } catch (e) {
      if (e.code !== 'ENOENT') logger.error('[STOCK HISTORY] čtení snímků selhalo:', e.message);
      return { version: 1, days: {} };
    }
  }
  let lastSnapAt = 0;
  let dirty = false;            // od posledního snímku proběhla změna skladu
  let snapRunning = null;
  async function snapshotNow() {
    if (snapRunning) return snapRunning;
    snapRunning = (async () => {
      dirty = false;
      try {
        const s = await getSummary();
        const day = {};
        for (const sec of Object.keys(SECTIONS)) {
          const src = s && s[sec] ? s[sec] : {};
          day[sec] = {};
          for (const [k, v] of Object.entries(src)) if (typeof v === 'number') day[sec][k] = v;
        }
        const store = loadSnaps();
        store.days[pragueToday()] = day;
        const keys = Object.keys(store.days).sort();
        while (keys.length > KEEP_DAYS) delete store.days[keys.shift()];
        writeJsonAtomic(FILE, store);
        lastSnapAt = Date.now();
      } catch (e) {
        logger.error('[STOCK HISTORY] snímek selhal:', e.message);
      } finally { snapRunning = null; }
    })();
    return snapRunning;
  }
  let touchTimer = null;
  function touch() {            // volat po každé změně skladu (debounce 45 s)
    dirty = true;
    if (touchTimer) return;
    touchTimer = setTimeout(() => { touchTimer = null; snapshotNow(); }, 45 * 1000);
  }
  setTimeout(snapshotNow, 25 * 1000);
  setInterval(snapshotNow, 3 * 60 * 60 * 1000);

  // ── ZPĚTNÝ PŘEPOČET ───────────────────────────────────────────────────────
  let backfill = null;          // { at, data: {sec: {byDay}|null}, status: {sec: 'ok'|'mismatch'|'error'} }
  let backfillRunning = null;
  async function getBackfill() {
    if (backfill && Date.now() - backfill.at < BACKFILL_TTL_MS) return backfill;
    if (backfillRunning) return backfillRunning;
    backfillRunning = (async () => {
      const data = {}, status = {};
      await Promise.all(Object.entries(SECTIONS).map(async ([sec, sheetName]) => {
        try {
          const [rows, summary] = await Promise.all([sheets.getRows(sheetName), sheets.getStockSummary(sheetName)]);
          const { byDay, final } = seriesFromRows(rows);
          const clean = {};
          for (const [k, v] of Object.entries(summary || {})) if (typeof v === 'number') clean[k] = v;
          if (sameLevels(final, clean)) { data[sec] = byDay; status[sec] = 'ok'; }
          else { data[sec] = null; status[sec] = 'mismatch'; logger.warn(`[STOCK HISTORY] přepočet ${sheetName} nesedí na getStockSummary — používám jen snímky`); }
        } catch (e) {
          data[sec] = null; status[sec] = 'error';
          logger.error(`[STOCK HISTORY] přepočet ${sheetName} selhal:`, e.message);
        }
      }));
      backfill = { at: Date.now(), data, status };
      return backfill;
    })().finally(() => { backfillRunning = null; });
    return backfillRunning;
  }

  // ── SESTAVENÍ ODPOVĚDI ────────────────────────────────────────────────────
  async function buildHistory(days) {
    if (dirty || Date.now() - lastSnapAt > SNAPSHOT_MIN_GAP_MS) await snapshotNow();
    const bf = await getBackfill();
    const snaps = loadSnaps().days;
    const today = pragueToday();
    const start = addDays(today, -(days - 1));

    const out = { ok: true, days, dates: [], sections: {}, status: bf.status, prahy: loadThresholds() };
    for (let d = start; d <= today; d = addDays(d, 1)) out.dates.push(d);

    for (const sec of Object.keys(SECTIONS)) {
      // známé stavy po dnech (přepočet, přepsané snímkem téhož dne)
      const known = { ...(bf.data[sec] || {}) };
      for (const [k, v] of Object.entries(snaps)) if (v && v[sec]) known[k] = v[sec];
      const knownKeys = Object.keys(known).sort();
      const firstKnown = knownKeys[0] || null;

      // stav platný na začátku okna = poslední známý před `start`
      let carry = null;
      for (const k of knownKeys) { if (k < start) carry = known[k]; else break; }

      const perDay = [];
      for (const d of out.dates) { if (known[d]) carry = known[d]; perDay.push(carry && (!firstKnown || d >= firstKnown) ? carry : null); }

      const names = new Set();
      perDay.forEach((st) => st && Object.keys(st).forEach((k) => names.add(k)));
      const items = {};
      for (const n of names) items[n] = perDay.map((st) => (st ? (st[n] || 0) : null));
      const total = perDay.map((st) => (st ? Object.values(st).reduce((a, q) => a + (q > 0 ? q : 0), 0) : null));
      out.sections[sec] = { total, items, firstKnown };
    }
    return out;
  }

  app.get('/api/sklad/history', requireAuth, requireAccess('sklad-view'), async (req, res) => {
    const days = Math.min(180, Math.max(7, parseInt(req.query.days) || 30));
    try {
      res.set('Cache-Control', 'no-store');
      res.json(await buildHistory(days));
    } catch (e) {
      logger.error('[STOCK HISTORY]', e.message);
      res.json({ ok: false, error: 'Historii se nepodařilo načíst' });
    }
  });

  return { touch, snapshotNow, _internals: { seriesFromRows, sameLevels } };
};

/* ── ZAPOJENÍ DO server.js (hotový patch: server-sklad-historie.patch) ─────────
   1) před broadcastSSE():          let stockHistory = null;
      na začátek broadcastSSE():    if (event === 'skladUpdate' && stockHistory) stockHistory.touch();
   2) buildSkladSummary() vrací i   prahy: loadThresholds()
      a hned pod ní:                stockHistory = require('./stock-history')({ app, sheets, requireAuth,
                                      requireAccess, dataDir: DATA_DIR, writeJsonAtomic,
                                      getSummary: buildSkladSummary, loadThresholds });
   3) GET /sklad předává do renderDashboard(...) i  prahy  (v try i v catch).
   ─────────────────────────────────────────────────────────────────────────── */
