// mapa-api.js — interaktivní mapa GTA V: body (piny), kresby a kalibrace souřadnic
//
// Data: DATA_DIR/map-data.json  (sledováno v Auditu => jde vrátit přes "Změny dat")
// Všechny pozice se ukládají v PIXELECH obrázku mapy (public/maps/gta5.jpg), takže body
// zůstanou na správném místě i kdyby se změnila kalibrace herních souřadnic.
//
// Oprávnění:
//   číst:   každý přihlášený mimo Legál (Legál brání scopeGate); "jen vedení" vidí level ≤ 2
//   přidat: každý přihlášený mimo Legál
//   upravit/smazat bod nebo kresbu: autor nebo Founder/Council
//   kalibrace: jen Founder/Council

const fs = require('fs');
const path = require('path');

const CATS = ['nemovitost', 'garaz', 'obchod', 'nebezpeci', 'sraz', 'poi', 'vlastni'];
const MAX_PINS = 1500, MAX_SHAPES = 600, MAX_POINTS = 400;

// Výchozí (odhadnutá) kalibrace: px = s·gx + bx,  py = by − s·gy.  Doladí se v nástroji Kalibrace.
const DEFAULT_CALIBRATION = {
  s: 0.2064, bx: 829.12, by: 1739.58, approx: true, anchors: [], imageW: 1896, imageH: 2576,
};

const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;

module.exports = function registerMapApi({ app, requireAuth, dataDir, writeJsonAtomic, broadcastSSE, sanitizeText, logger = console }) {
  const FILE = path.join(dataDir, 'map-data.json');

  function load() {
    try {
      const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      return {
        version: 1,
        calibration: d.calibration || { ...DEFAULT_CALIBRATION },
        pins: Array.isArray(d.pins) ? d.pins : [],
        shapes: Array.isArray(d.shapes) ? d.shapes : [],
      };
    } catch (e) {
      if (e.code !== 'ENOENT') logger.error('[MAP] čtení selhalo:', e.message);
      return { version: 1, calibration: { ...DEFAULT_CALIBRATION }, pins: [], shapes: [] };
    }
  }
  function save(d) { writeJsonAtomic(FILE, d); }

  const level = (req) => req.session.accessLevel || 3;
  const me = (req) => req.session.icName;
  const canSee = (req, it) => it.viditelnost !== 'vedeni' || level(req) <= 2;
  const canEdit = (req, it) => level(req) === 1 || it.pridal === me(req);
  const color = (c) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : null);
  const vis = (req, v) => (v === 'vedeni' && level(req) <= 2 ? 'vedeni' : 'vsichni');
  const newId = (p) => `${p}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

  function bounds(cal) { return { w: (cal && cal.imageW) || 1896, h: (cal && cal.imageH) || 2576 }; }

  function cleanRef(ref) {
    if (!ref || typeof ref !== 'object') return null;
    if (ref.type !== 'nemovitost' || typeof ref.id !== 'string' || ref.id.length > 80) return null;
    return { type: 'nemovitost', id: ref.id };
  }

  app.get('/api/map', requireAuth, (req, res) => {
    const d = load();
    res.json({
      ok: true,
      me: me(req), level: level(req),
      calibration: d.calibration,
      pins: d.pins.filter((p) => canSee(req, p)),
      shapes: d.shapes.filter((s) => canSee(req, s)),
    });
  });

  // ── BODY ───────────────────────────────────────────────────────────────────
  function readPin(req, b, cal) {
    const nazev = sanitizeText(b.nazev, 80);
    if (!nazev) return { error: 'Vyplň název bodu (max 80 znaků)' };
    const popis = b.popis ? sanitizeText(b.popis, 600) : '';
    if (b.popis && !popis) return { error: 'Popis je příliš dlouhý (max 600 znaků)' };
    const { w, h } = bounds(cal);
    if (!num(b.x, 0, w) || !num(b.y, 0, h)) return { error: 'Bod leží mimo mapu' };
    const kat = CATS.includes(b.kat) ? b.kat : 'poi';
    return { value: { nazev, popis, kat, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, barva: color(b.barva), viditelnost: vis(req, b.viditelnost), ref: cleanRef(b.ref) } };
  }

  app.post('/api/map/pins', requireAuth, (req, res) => {
    const d = load();
    if (d.pins.length >= MAX_PINS) return res.json({ ok: false, error: 'Mapa už má maximum bodů' });
    const r = readPin(req, req.body || {}, d.calibration);
    if (r.error) return res.json({ ok: false, error: r.error });
    const pin = { id: newId('pin'), ...r.value, pridal: me(req), createdAt: Date.now() };
    d.pins.push(pin);
    save(d);
    broadcastSSE('mapUpdate', { action: 'pin-add' });
    res.json({ ok: true, pin });
  });

  app.put('/api/map/pins/:id', requireAuth, (req, res) => {
    const d = load();
    const pin = d.pins.find((p) => p.id === req.params.id);
    if (!pin || !canSee(req, pin)) return res.json({ ok: false, error: 'Bod nenalezen' });
    if (!canEdit(req, pin)) return res.status(403).json({ ok: false, error: 'Bod smí upravit autor nebo Founder/Council' });
    const b = req.body || {};
    // částečná úprava (např. jen přesun): chybějící pole se doplní ze stávajícího bodu
    const merged = { nazev: pin.nazev, popis: pin.popis, kat: pin.kat, x: pin.x, y: pin.y, barva: pin.barva, viditelnost: pin.viditelnost, ref: pin.ref, ...b };
    const r = readPin(req, merged, d.calibration);
    if (r.error) return res.json({ ok: false, error: r.error });
    Object.assign(pin, r.value, { updatedAt: Date.now(), upravil: me(req) });
    save(d);
    broadcastSSE('mapUpdate', { action: 'pin-edit' });
    res.json({ ok: true, pin });
  });

  app.delete('/api/map/pins/:id', requireAuth, (req, res) => {
    const d = load();
    const pin = d.pins.find((p) => p.id === req.params.id);
    if (!pin || !canSee(req, pin)) return res.json({ ok: false, error: 'Bod nenalezen' });
    if (!canEdit(req, pin)) return res.status(403).json({ ok: false, error: 'Bod smí smazat autor nebo Founder/Council' });
    d.pins = d.pins.filter((p) => p.id !== pin.id);
    save(d);
    broadcastSSE('mapUpdate', { action: 'pin-del' });
    res.json({ ok: true });
  });

  // ── KRESBY (čára, polygon, kruh) ──────────────────────────────────────────
  function readShape(req, b, cal, existing) {
    const nazev = sanitizeText(b.nazev, 80);
    if (!nazev) return { error: 'Vyplň název (max 80 znaků)' };
    const popis = b.popis ? sanitizeText(b.popis, 600) : '';
    if (b.popis && !popis) return { error: 'Popis je příliš dlouhý (max 600 znaků)' };
    const typ = existing ? existing.typ : b.typ;
    if (!['line', 'polygon', 'circle'].includes(typ)) return { error: 'Neznámý typ kresby' };
    const { w, h } = bounds(cal);
    let body = existing ? existing.body : null, r = existing ? existing.r : null;
    if (!existing) {
      if (!Array.isArray(b.body) || b.body.length > MAX_POINTS) return { error: 'Neplatná kresba' };
      body = b.body.map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [NaN, NaN]));
      if (!body.every((p) => num(p[0], -w * 0.2, w * 1.2) && num(p[1], -h * 0.2, h * 1.2))) return { error: 'Kresba leží mimo mapu' };
      body = body.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
      if (typ === 'line' && body.length < 2) return { error: 'Čára potřebuje alespoň 2 body' };
      if (typ === 'polygon' && body.length < 3) return { error: 'Polygon potřebuje alespoň 3 body' };
      if (typ === 'circle') {
        if (body.length !== 1 || !num(Number(b.r), 1, Math.max(w, h))) return { error: 'Neplatný kruh' };
        r = Math.round(Number(b.r) * 10) / 10;
      }
    }
    return { value: { typ, body, r, nazev, popis, barva: color(b.barva) || '#e3b04b', viditelnost: vis(req, b.viditelnost) } };
  }

  app.post('/api/map/shapes', requireAuth, (req, res) => {
    const d = load();
    if (d.shapes.length >= MAX_SHAPES) return res.json({ ok: false, error: 'Mapa už má maximum kreseb' });
    const r = readShape(req, req.body || {}, d.calibration, null);
    if (r.error) return res.json({ ok: false, error: r.error });
    const shape = { id: newId('shp'), ...r.value, pridal: me(req), createdAt: Date.now() };
    d.shapes.push(shape);
    save(d);
    broadcastSSE('mapUpdate', { action: 'shape-add' });
    res.json({ ok: true, shape });
  });

  app.put('/api/map/shapes/:id', requireAuth, (req, res) => {     // jen popisky/barva/viditelnost (tvar se překreslí)
    const d = load();
    const shape = d.shapes.find((s) => s.id === req.params.id);
    if (!shape || !canSee(req, shape)) return res.json({ ok: false, error: 'Kresba nenalezena' });
    if (!canEdit(req, shape)) return res.status(403).json({ ok: false, error: 'Kresbu smí upravit autor nebo Founder/Council' });
    const merged = { nazev: shape.nazev, popis: shape.popis, barva: shape.barva, viditelnost: shape.viditelnost, ...(req.body || {}) };
    const r = readShape(req, merged, d.calibration, shape);
    if (r.error) return res.json({ ok: false, error: r.error });
    Object.assign(shape, r.value, { updatedAt: Date.now(), upravil: me(req) });
    save(d);
    broadcastSSE('mapUpdate', { action: 'shape-edit' });
    res.json({ ok: true, shape });
  });

  app.delete('/api/map/shapes/:id', requireAuth, (req, res) => {
    const d = load();
    const shape = d.shapes.find((s) => s.id === req.params.id);
    if (!shape || !canSee(req, shape)) return res.json({ ok: false, error: 'Kresba nenalezena' });
    if (!canEdit(req, shape)) return res.status(403).json({ ok: false, error: 'Kresbu smí smazat autor nebo Founder/Council' });
    d.shapes = d.shapes.filter((s) => s.id !== shape.id);
    save(d);
    broadcastSSE('mapUpdate', { action: 'shape-del' });
    res.json({ ok: true });
  });

  // ── KALIBRACE (Founder/Council) ────────────────────────────────────────────
  app.put('/api/map/calibration', requireAuth, (req, res) => {
    if (level(req) !== 1) return res.status(403).json({ ok: false, error: 'Kalibraci smí měnit jen Founder/Council' });
    const b = req.body || {};
    if (!num(b.s, 0.001, 10) || !num(b.bx, -1e6, 1e6) || !num(b.by, -1e6, 1e6)) return res.json({ ok: false, error: 'Neplatná kalibrace' });
    const anchors = (Array.isArray(b.anchors) ? b.anchors : []).slice(0, 20).map((a) => ({ px: +a.px, py: +a.py, gx: +a.gx, gy: +a.gy }))
      .filter((a) => [a.px, a.py, a.gx, a.gy].every(isFinite));
    const d = load();
    d.calibration = {
      s: b.s, bx: b.bx, by: b.by, approx: false, anchors,
      imageW: num(b.imageW, 100, 60000) ? b.imageW : bounds(d.calibration).w,
      imageH: num(b.imageH, 100, 60000) ? b.imageH : bounds(d.calibration).h,
      rms: num(b.rms, 0, 1e6) ? b.rms : null, upravil: me(req), updatedAt: Date.now(),
    };
    save(d);
    broadcastSSE('mapUpdate', { action: 'calibration' });
    res.json({ ok: true, calibration: d.calibration });
  });

  return { DEFAULT_CALIBRATION };
};

module.exports.DEFAULT_CALIBRATION = DEFAULT_CALIBRATION;
