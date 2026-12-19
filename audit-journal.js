// audit-journal.js — žurnál změn dat (diff) + rollback pro Founder/Council
//
// Jak to funguje:
//  • utils.writeJsonAtomic() volá před každým zápisem háček. Tenhle modul si v něm
//    přečte předchozí obsah souboru, spočítá rozdíl (diff) proti novému obsahu a
//    připíše záznam do audit-journal.jsonl (kdo, kdy, která routa, co se změnilo).
//  • Sleduje se jen whitelist souborů níže (u souborů s hesly/soukromými poznámkami
//    se nic neukládá).
//  • Rollback aplikuje změnu obráceně. Provede se jen tehdy, když se data na dotčených
//    místech od té doby nezměnila (jinak vrátí seznam konfliktů — vrať nejdřív
//    novější změnu).
//
// Pozn.: vrací se jen data v JSON souborech. Fyzicky smazané obrázky se nevrací a
// příspěvky už odeslané na Discord se nemažou.

const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();

// soubor -> název sekce v Auditu
const TRACKED = {
  'garage.json': 'Garáž',
  'nemovitosti.json': 'Nemovitosti',
  'bazar.json': 'Bazar',
  'cenik.json': 'Ceník',
  'katalog.json': 'Katalog položek',
  'thresholds.json': 'Prahy nízkých zásob',
  'departments.json': 'Oddělení členů',
  'scopes.json': 'Scope členů',
  'rodokmen.json': 'Rodokmen',
  'relationships.json': 'Vztahy',
  'mentoring.json': 'Mentoring',
  'skupiny.json': 'Skupiny',
  'gallery.json': 'Galerie',
  'dossiers.json': 'Osobní spisy',
  'reserve-fund-config.json': 'Reserve Fund — nastavení',
  'map-data.json': 'Mapa',
};

const MAX_VALUE_CHARS = 20000;   // větší hodnoty se neukládají celé => změna nejde vrátit
const MAX_OPS = 300;
const ROTATE_BYTES = 8 * 1024 * 1024;
const SECRET_KEY = /pass|hash|token|secret/i;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => k in b && deepEqual(a[k], b[k]));
}

// ── DIFF ──────────────────────────────────────────────────────────────────────
// Pole objektů s unikátním `id` se porovnává podle id (ne podle pozice), takže přidání
// záznamu nevyrobí lavinu falešných změn. Ostatní pole se berou jako celek.
function idArray(arr) {
  if (!Array.isArray(arr) || !arr.length) return false;
  if (!arr.every((x) => isObj(x) && typeof x.id === 'string')) return false;
  return new Set(arr.map((x) => x.id)).size === arr.length;
}

function diffNode(a, b, p, ops) {
  if (deepEqual(a, b)) return;
  if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in b)) ops.push({ p: [...p, k], op: 'remove', old: a[k] });
      else if (!(k in a)) ops.push({ p: [...p, k], op: 'add', new: b[k] });
      else diffNode(a[k], b[k], [...p, k], ops);
    }
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && (idArray(a) || !a.length) && (idArray(b) || !b.length)) {
    const am = new Map(a.map((x, i) => [x.id, { x, i }]));
    const bm = new Map(b.map((x, i) => [x.id, { x, i }]));
    for (const [id, { x, i }] of am) if (!bm.has(id)) ops.push({ p: [...p, { id, hint: hintOf(x) }], op: 'remove', old: x, idx: i });
    for (const [id, { x, i }] of bm) {
      if (!am.has(id)) ops.push({ p: [...p, { id, hint: hintOf(x) }], op: 'add', new: x, idx: i });
      else diffNode(am.get(id).x, x, [...p, { id, hint: hintOf(x) }], ops);
    }
    return;
  }
  ops.push({ p, op: 'replace', old: a, new: b });
}

function hintOf(x) {
  if (!isObj(x)) return '';
  return String(x.nazev || x.name || x.title || x.jmeno || x.label || x.spz || '').slice(0, 60);
}
function pathLabel(p) {
  if (!p.length) return '(celý soubor)';
  return p.map((s) => (typeof s === 'string' ? s : `[${s.hint || s.id}]`)).join(' › ');
}

function redact(v, key) {
  if (key && SECRET_KEY.test(key)) return '[skryto]';
  return v;
}

function trimOps(ops) {
  let nr = false;
  const out = ops.map((o) => {
    const last = o.p[o.p.length - 1];
    const key = typeof last === 'string' ? last : null;
    const r = { op: o.op, p: o.p, path: pathLabel(o.p) };
    if (o.idx !== undefined) r.idx = o.idx;
    for (const f of ['old', 'new']) {
      if (!(f in o)) continue;
      const s = JSON.stringify(o[f]);
      if (s !== undefined && s.length > MAX_VALUE_CHARS) { r[f] = { __big: true, size: s.length }; nr = true; }
      else r[f] = redact(o[f], key);
      if (key && SECRET_KEY.test(key)) nr = true;
    }
    return r;
  });
  return { ops: out, nr };
}

// ── POUŽITÍ OBRÁCENÉ ZMĚNY ────────────────────────────────────────────────────
function nav(node, segs) {
  let cur = node;
  for (const s of segs) {
    if (cur === undefined || cur === null) return undefined;
    if (typeof s === 'string') cur = isObj(cur) ? cur[s] : undefined;
    else cur = Array.isArray(cur) ? cur.find((x) => x && x.id === s.id) : undefined;
  }
  return cur;
}

function applyInverse(root, ops) {
  let data = clone(root);
  const conflicts = [];
  const conflict = (o, reason) => conflicts.push({ path: o.path || pathLabel(o.p), reason });

  for (const o of [...ops].reverse()) {
    const segs = o.p;
    if (!segs.length) {   // celý soubor
      if (o.op === 'replace' && deepEqual(data, o.new)) data = clone(o.old);
      else conflict(o, 'změněno');
      continue;
    }
    const parent = nav(data, segs.slice(0, -1));
    const last = segs[segs.length - 1];
    if (parent === undefined || parent === null || typeof parent !== 'object') { conflict(o, 'rodič už neexistuje'); continue; }
    const arr = Array.isArray(parent);
    const idx = arr && typeof last !== 'string' ? parent.findIndex((x) => x && x.id === last.id) : -1;
    const cur = arr ? (idx >= 0 ? parent[idx] : undefined) : parent[last];
    const exists = arr ? idx >= 0 : Object.prototype.hasOwnProperty.call(parent, last);

    if (o.op === 'replace') {
      if (!exists || !deepEqual(cur, o.new)) { conflict(o, exists ? 'změněno' : 'chybí'); continue; }
      if (arr) parent[idx] = clone(o.old); else parent[last] = clone(o.old);
    } else if (o.op === 'add') {          // vrácení přidání = odebrání
      if (!exists || !deepEqual(cur, o.new)) { conflict(o, exists ? 'změněno' : 'chybí'); continue; }
      if (arr) parent.splice(idx, 1); else delete parent[last];
    } else if (o.op === 'remove') {       // vrácení odebrání = přidání zpět
      if (exists) { conflict(o, 'už existuje'); continue; }
      if (arr) parent.splice(Math.min(Math.max(o.idx || 0, 0), parent.length), 0, clone(o.old));
      else parent[last] = clone(o.old);
    }
  }
  return { data, conflicts };
}

// ── MODUL ─────────────────────────────────────────────────────────────────────
function create({ dataDir, utils, onRollback, logger = console }) {
  const JOURNAL = path.join(dataDir, 'audit-journal.jsonl');
  const newId = () => `j_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

  function append(entry) {
    try {
      try { if (fs.statSync(JOURNAL).size > ROTATE_BYTES) fs.renameSync(JOURNAL, JOURNAL + '.1'); } catch { /* neexistuje */ }
      fs.appendFileSync(JOURNAL, JSON.stringify(entry) + '\n');
    } catch (e) { logger.error('[JOURNAL] zápis selhal:', e.message); }
  }

  function readAll() {
    let txt = '';
    try { txt = fs.readFileSync(JOURNAL, 'utf8'); } catch { return []; }
    const out = [];
    for (const line of txt.split('\n')) {
      if (!line) continue;
      try { out.push(JSON.parse(line)); } catch { /* poškozený řádek přeskočíme */ }
    }
    return out;
  }

  function hook(filePath, nextRaw) {
    const base = path.basename(filePath);
    const label = TRACKED[base];
    if (!label || path.resolve(path.dirname(filePath)) !== path.resolve(dataDir)) return;
    const ctx = als.getStore() || {};
    if (ctx.skipJournal) return;

    const next = clone(nextRaw);
    let prev;
    try { prev = JSON.parse(fs.readFileSync(filePath, 'utf8')); }
    catch { prev = Array.isArray(next) ? [] : (isObj(next) ? {} : null); }

    const raw = [];
    diffNode(prev, next, [], raw);
    if (!raw.length) return;

    const truncated = raw.length > MAX_OPS;
    const { ops, nr } = trimOps(raw.slice(0, MAX_OPS));
    append({
      id: newId(), ts: new Date().toISOString(), kind: 'json', file: base, label,
      actor: ctx.actor || 'systém', level: ctx.level || null, route: ctx.route || 'systém (na pozadí)',
      rollbackOf: ctx.rollbackOf || null,
      ops, opsTotal: raw.length, nr: nr || truncated, truncated,
    });
  }

  utils.setBeforeWriteHook(hook);

  function list({ limit = 100, offset = 0, file = '' } = {}) {
    const all = readAll();
    const rolled = new Set(all.filter((e) => e.rollbackOf).map((e) => e.rollbackOf));
    let rows = all.reverse();
    if (file) rows = rows.filter((e) => e.file === file);
    const total = rows.length;
    const page = rows.slice(offset, offset + limit).map((e) => ({ ...e, rolledBack: rolled.has(e.id) }));
    return { total, entries: page };
  }

  function rollback(id, actor, level = 1) {
    const all = readAll();
    const e = all.find((x) => x.id === id);
    if (!e) return { ok: false, error: 'Záznam nenalezen' };
    if (e.kind !== 'json') return { ok: false, error: 'Tento záznam nejde vrátit z journalu' };
    if (e.nr) return { ok: false, error: 'Tuto změnu nelze automaticky vrátit (příliš velká nebo obsahuje skrytá data)' };
    if (all.some((x) => x.rollbackOf === id)) return { ok: false, error: 'Tato změna už byla vrácena' };
    if (!TRACKED[e.file]) return { ok: false, error: 'Soubor už není sledovaný' };

    const file = path.join(dataDir, e.file);
    let current;
    try { current = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { return { ok: false, error: 'Soubor s daty se nepodařilo načíst' }; }

    const { data, conflicts } = applyInverse(current, e.ops);
    if (conflicts.length) {
      return {
        ok: false, conflicts,
        error: 'Data se na dotčených místech od té doby změnila. Vrať nejdřív novější změny (nebo uprav data ručně).',
      };
    }
    als.run({ actor, level, route: `ROLLBACK ${id}`, rollbackOf: id }, () => utils.writeJsonAtomic(file, data));
    try { if (onRollback) onRollback(e.file); } catch (err) { logger.error('[JOURNAL] onRollback:', err.message); }
    return { ok: true, file: e.file, label: e.label };
  }

  // Ruční záznam (např. rollback řádku v Google Sheets) — jen pro přehled, nevrací se z journalu.
  function recordManual({ label, summary, actor, level, route, extra }) {
    append({
      id: newId(), ts: new Date().toISOString(), kind: 'manual', file: 'sheets', label,
      actor, level: level || null, route: route || '', summary, ops: [], opsTotal: 0, nr: true, extra: extra || null,
    });
  }

  function middleware() {
    return (req, res, next) => {
      const s = req.session || {};
      const bot = !!(req.headers && req.headers['x-bot-key']);
      als.run({
        actor: s.icName || (bot ? 'bot' : 'nepřihlášený'),
        level: s.accessLevel || null,
        route: `${req.method} ${req.path}`.slice(0, 120),
      }, next);
    };
  }

  // Provede fn() tak, aby se zápisy v ní NEzapsaly do žurnálu (např. uložení ID Discord příspěvku).
  function quiet(fn) {
    const store = als.getStore() || {};
    return als.run({ ...store, skipJournal: true }, fn);
  }

  return { list, rollback, recordManual, middleware, quiet, TRACKED, _t: { diffNode, applyInverse, trimOps } };
}

module.exports = { create, TRACKED, _t: { diffNode, applyInverse, deepEqual, trimOps } };
