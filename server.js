// server.js — Albion Web Dashboard v2
require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt  = require('bcryptjs');
const axios   = require('axios');
const path    = require('path');
const fs      = require('fs');

const db      = require('./db');
const sheets  = require('./sheets');
const { escapeHtml, writeJsonAtomic, buildNameMap, normalizeName } = require('./utils');
const { ACHIEVEMENTS } = require('./achievements');

const discord = require('./discord');
const { requireAuth } = require('./middleware/auth');
const { levelFromRoleIds, ROLE_ID_TO_KEY, describeRoles, requireAccess, canAccess, isAssociateOnly, DEPARTMENTS, canManageCenik, canAccessSkladTab } = require('./roles');

const { CONFIG, WEED_PLANT, METH_RECIPE, CHEMKY_CENY } = require('./constants');
const { makeStore } = require('./content-store');
const { renderHome } = require('./views/home');
const { renderDashboard } = require('./views/sklad');
const { renderNastenska } = require('./views/nastenska');
const { renderKodex } = require('./views/kodex');
const { renderAudit } = require('./views/audit');
const { renderStatistiky } = require('./views/statistiky');
const { renderLore } = require('./views/lore');
const { renderHierarchy } = require('./views/hierarchy');
const { renderPrehled } = require('./views/prehled');
const { renderVyznamenani } = require('./views/vyznamenani');
const { renderAuditMe } = require('./views/audit-me');
const { renderInformace } = require('./views/informace');
const { renderDenik } = require('./views/denik');
const { renderGaraz } = require('./views/garaz');
const { renderNemovitosti } = require('./views/nemovitosti');
const { renderWeedSazeni } = require('./views/weed-sazeni');
const { renderBlackbook } = require('./views/blackbook');
const { renderProfitCentrum } = require('./views/profit-centrum');
const { renderAuth } = require('./views/auth');
const { renderLeaderboard } = require('./views/leaderboard');
const { renderCard } = require('./views/card');
const { renderGallery } = require('./views/gallery');
const { renderAlbion } = require('./views/albion');
const { renderSpisy } = require('./views/spis');
const { renderBazar } = require('./views/bazar');
const { renderMentoring } = require('./views/mentoring');
const { renderRodokmen } = require('./views/rodokmen');
const { renderWhiteboard } = require('./views/whiteboard');

const app  = express();
const PORT = process.env.PORT || process.env.WEB_PORT || 3000;
app.set('trust proxy', 1); // Railway běží appku za reverse proxy — potřebujeme správně detekovat https pro veřejné URL (např. fotky vozů pro Discord embed)

app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: true, limit: '30mb' }));
app.use(express.static(path.join(__dirname, 'public')));
// Logo is served from public/logo.png via express.static above

// ── TRVALÉ ÚLOŽIŠTĚ ──────────────────────────────────────────────────────────
const DATA_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) { try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { console.error('[DATA_DIR]', e.message); } }
console.log(`[STORAGE] Trvalá data se ukládají do: ${DATA_DIR}${process.env.RAILWAY_VOLUME_MOUNT_PATH ? ' (Railway Volume)' : ' (lokální složka — NEPŘETRVÁ na Railway bez Volume!)'}`);

const SESSIONS_DIR = path.join(DATA_DIR, 'sessions');
if (!fs.existsSync(SESSIONS_DIR)) { try { fs.mkdirSync(SESSIONS_DIR, { recursive: true }); } catch (e) { console.error('[SESSIONS]', e.message); } }

// ── ODSTRANĚNÍ ČLENŮ Z WEBU ──────────────────────────────────────────────────
// Smazaný člen zmizí ze VŠECH seznamů a nemůže se přihlásit, ale záznamy (historie ve Sheets, statistiky)
// zůstávají. Dělá se to „vrstvou“ nad db.js (vyřazení podle deleted-users.json), takže to nezávisí na tom,
// zda db.js umí mazat. Člen jde kdykoli obnovit; když se sám znovu zaregistruje, jeho starý záznam se obnoví.
const DELETED_USERS_FILE = path.join(DATA_DIR, 'deleted-users.json');
let DELETED_CACHE = null;
function loadDeleted() {
  if (!DELETED_CACHE) { try { DELETED_CACHE = JSON.parse(fs.readFileSync(DELETED_USERS_FILE, 'utf8')) || {}; } catch { DELETED_CACHE = {}; } }
  return DELETED_CACHE;
}
function saveDeleted(m) { DELETED_CACHE = m; try { writeJsonAtomic(DELETED_USERS_FILE, m); } catch (e) { console.error('[DELETED USERS]', e.message); } }
function isDeletedUserId(id) { return !!loadDeleted()[String(id)]; }
function isDeletedUser(row) {
  if (!row || typeof row !== 'object') return false;
  const m = loadDeleted(), keys = Object.keys(m);
  if (!keys.length) return false;
  if (row.id !== undefined) return !!m[String(row.id)];
  if (row.ic_name) { const n = String(row.ic_name).toLowerCase(); return keys.some(k => String(m[k].icName || '').toLowerCase() === n); }
  return false;
}
(function installDeletedUsersFilter() {
  try {
    const _prepare = db.prepare;
    db.prepare = function (sql) {
      const st = _prepare.call(db, sql);
      const norm = String(sql).replace(/\s+/g, ' ').trim().toUpperCase();
      if (!(norm.startsWith('SELECT') && norm.includes('FROM USERS'))) return st;
      return new Proxy(st, {
        get(target, prop) {
          if (prop === 'get') return (...a) => { const r = target.get(...a); return isDeletedUser(r) ? undefined : r; };
          if (prop === 'all') return (...a) => { const r = target.all(...a); return Array.isArray(r) ? r.filter(u => !isDeletedUser(u)) : r; };
          const v = Reflect.get(target, prop, target);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
    };
    if (typeof db.findByIcName === 'function') {
      const _find = db.findByIcName;
      db.findByIcName = function (...a) { const u = _find.apply(db, a); return isDeletedUser(u) ? null : u; };
    }
  } catch (e) { console.error('[DELETED USERS] vrstvu se nepodařilo nainstalovat:', e.message); }
})();
function softDeleteUser(u, by) {
  const m = { ...loadDeleted() };
  m[String(u.id)] = { id: u.id, icName: u.ic_name || '', discordId: u.discord_id || '', discordUsername: u.discord_username || '', deletedAt: new Date().toISOString(), deletedBy: by || '' };
  saveDeleted(m);
  try { const sc = { ...loadScopes() }; if (sc[String(u.id)]) { delete sc[String(u.id)]; saveScopes(sc); } } catch (e) {}
  try { const dep = loadDepartmentsMap(); if (dep[String(u.id)]) { delete dep[String(u.id)]; saveDepartmentsMap(dep); } } catch (e) {}
}

// ── NEVYŘÍZENÉ AKCE MEMBERŮ — žlutý weed / vklady do kufru ──────────────────
// db.js je jen jednoduchý JSON shim nad users.json (žádné reálné SQL), takže
// tohle je vlastní malé JSON úložiště ve stejném stylu — ukládá se do
// TRVALÉHO Railway Volume (DATA_DIR), aby seznam přežil redeploy.
const NEVYRIZENE_FILE = path.join(DATA_DIR, 'nevyrizene-akce.json');
function loadNevyrizeneAkce() {
  try { return JSON.parse(fs.readFileSync(NEVYRIZENE_FILE, 'utf8')); } catch { return []; }
}
function saveNevyrizeneAkce(list) { writeJsonAtomic(NEVYRIZENE_FILE, list); }
function flagNevyrizeno(typ, uzivatel, popis, cas) {
  try {
    const list = loadNevyrizeneAkce();
    const nextId = list.reduce((max, r) => Math.max(max, r.id || 0), 0) + 1;
    list.unshift({ id: nextId, typ, uzivatel, popis, cas, vyrizeno: false, vyrizil: null, vyrizeno_cas: null });
    saveNevyrizeneAkce(list);
  } catch (e) { console.error('[NEVYRIZENE]', e.message); }
}
const FileStore = require('session-file-store')(session);

if (!process.env.SESSION_SECRET) {
  console.error('[FATAL] SESSION_SECRET není nastaven v prostředí — appka se z bezpečnostních důvodů nespustí s výchozím tajemstvím zabudovaným v kódu. Nastav SESSION_SECRET (Railway → Variables) a restartuj.');
  process.exit(1);
}

app.use(session({
  store: new FileStore({ path: SESSIONS_DIR, ttl: 30 * 24 * 60 * 60, retries: 1, logFn: () => {} }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    maxAge: 30 * 24 * 60 * 60 * 1000,
    secure: !!process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    httpOnly: true,
  },
}));

app.use(requireDiscordMember);
app.use(applyViewAs);
app.use(applyScope);
app.use(scopeGate);
// Vzhled podle sekce: Caledonia (legal) / Obsidian (illegal)
app.use((req, res, next) => {
  const send = res.send.bind(res);
  res.send = body => send(typeof body === 'string' && req.session?.userId
    ? body.replace(/<body(?=[\s>])/, `<body data-scope="${req.session.scope === 'illegal' ? 'illegal' : 'legal'}"`) : body);
  next();
});
// Volá se při každém požadavku, ať cenu dostanou i odrůdy přidané přes katalog
const nastavCenyWeedu = () => CONFIG.weedOdrudy.forEach(o => { CONFIG.weedCeny[o] = { vyroba: 100, ...CONFIG.weedCeny[o], prodej: 150 }; });
app.use((req, res, next) => { nastavCenyWeedu(); next(); });
METH_RECIPE.yieldPerBatch = 32;
const PEVNE_CENY = [['Extáze — sáček', '800$'], ['Metamfetamin — sáček', '1200$']];
function sPevnymiCenami(cenik) {
  const c = JSON.parse(JSON.stringify(cenik));
  const sekce = (c.categories || []).find(x => x.id === 'vyroba');
  if (sekce) PEVNE_CENY.forEach(([label, cena]) => {
    const r = sekce.rows.find(x => x.label === label);
    if (r) r.cena = cena; else sekce.rows.push({ label, cena });
  });
  return c;
}

const kodexStore = makeStore(DATA_DIR, 'content-kodex.json', []);
const loreStore  = makeStore(DATA_DIR, 'content-lore.json', []);
const hierStore  = makeStore(DATA_DIR, 'content-hierarchy.json', []);
const informaceStore = makeStore(DATA_DIR, 'content-informace.json', []);

app.get('/api/content/:key', requireAuth, (req, res) => {
  const stores = { kodex: kodexStore, lore: loreStore, hierarchy: hierStore, informace: informaceStore };
  const store = stores[req.params.key];
  if (!store) return res.status(404).json({ ok: false });
  res.json({ ok: true, data: store.load() });
});

app.post('/api/content/:key', requireAuth, requireAccess('audit'), (req, res) => {
  const stores = { kodex: kodexStore, lore: loreStore, hierarchy: hierStore, informace: informaceStore };
  const store = stores[req.params.key];
  if (!store) return res.status(404).json({ ok: false });
  if (!Array.isArray(req.body.data)) return res.json({ ok: false, error: 'Neplatná data (očekává se seznam)' });
  store.save(req.body.data);
  res.json({ ok: true });
});

// ── SEZÓNNÍ VZHLED ──
const SEASON_FILE = path.join(DATA_DIR, 'season.json');
function loadSeason() { try { return JSON.parse(fs.readFileSync(SEASON_FILE, 'utf8')).season || 'none'; } catch { return 'none'; } }
function saveSeason(season) { try { writeJsonAtomic(SEASON_FILE, { season }); } catch(e){} }

app.get('/api/season', requireAuth, (req, res) => res.json({ ok: true, season: loadSeason() }));
app.post('/api/season', requireAuth, requireAccess('audit'), (req, res) => {
  const allowed = ['none','vanoce','halloween','novy-rok'];
  const season = (req.body.season || 'none').toString();
  if (!allowed.includes(season)) return res.json({ ok: false, error: 'Neplatný motiv' });
  saveSeason(season);
  broadcastSSE('seasonChange', { season });
  res.json({ ok: true });
});

// ── ODDĚLENÍ SENIOR MEMBERŮ (Head of Weapons/Narcotics/Members/Financials) ──
// Nezávislé na Discord rolích (viz roles.js DEPARTMENTS) — ruční přiřazení
// na webu, Founder/Council. Klíčováno podle user.id, ukládáno do stejného
// TRVALÉHO Volume jako ostatní JSON úložiště v appce.
const DEPARTMENTS_FILE = path.join(DATA_DIR, 'departments.json');
function loadDepartmentsMap() { try { return JSON.parse(fs.readFileSync(DEPARTMENTS_FILE, 'utf8')) || {}; } catch { return {}; } }
function saveDepartmentsMap(map) { try { writeJsonAtomic(DEPARTMENTS_FILE, map); } catch (e) { console.error('[DEPARTMENTS]', e.message); } }
function getDepartmentForUser(userId) { return loadDepartmentsMap()[String(userId)] || null; }

app.get('/api/admin/departments', requireAuth, requireFounderCouncil, (req, res) => {
  const map = loadDepartmentsMap();
  const seniorMembers = db.prepare('SELECT * FROM users').all()
    .filter(u => (u.access_level || 3) === 2)
    .map(u => ({ id: u.id, icName: u.ic_name, discordUsername: u.discord_username, department: map[String(u.id)] || null }))
    .sort((a, b) => (a.icName || '').localeCompare(b.icName || '', 'cs'));
  const options = Object.entries(DEPARTMENTS).map(([key, d]) => ({ key, label: d.label }));
  res.json({ ok: true, seniorMembers, options });
});

app.post('/api/admin/departments', requireAuth, requireFounderCouncil, (req, res) => {
  const userId = parseInt(req.body.userId);
  const department = (req.body.department || '').toString().trim() || null;
  if (!Number.isInteger(userId)) return res.json({ ok: false, error: 'Neplatné ID člena' });
  if (department && !DEPARTMENTS[department]) return res.json({ ok: false, error: 'Neplatné oddělení' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return res.json({ ok: false, error: 'Člen nenalezen' });
  const map = loadDepartmentsMap();
  if (department) map[String(userId)] = department; else delete map[String(userId)];
  saveDepartmentsMap(map);
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════
// PŘÍDĚL „LEGÁL / NELEGÁL“ (ručně na webu, Founder/Council)
// ══════════════════════════════════════════════════════════════════════
// Legál vidí jen: Deník, VEŘEJNÉ nemovitosti, VEŘEJNÉ vozy, Rodokmen (+ svůj Profil) a web má olivový vzhled „Caledonia“.
// Nelegál vidí celý web podle své hodnosti, má obsidiánový vzhled „Obsidian“ a záložku Whiteboard.
// Nepřiřazení: Founder/Council = Nelegál (aby se nikdy nezamkli), ostatní = DEFAULT_SCOPE (výchozí „legal“,
// jde změnit proměnnou prostředí DEFAULT_SCOPE=illegal).
const SCOPES_FILE = path.join(DATA_DIR, 'scopes.json');
let SCOPES_CACHE = null;
function loadScopes() {
  if (SCOPES_CACHE) return SCOPES_CACHE;
  try { SCOPES_CACHE = JSON.parse(fs.readFileSync(SCOPES_FILE, 'utf8')) || {}; } catch { SCOPES_CACHE = {}; }
  return SCOPES_CACHE;
}
function saveScopes(map) { SCOPES_CACHE = map; try { writeJsonAtomic(SCOPES_FILE, map); } catch (e) { console.error('[SCOPES]', e.message); } }
const DEFAULT_SCOPE = (process.env.DEFAULT_SCOPE || 'legal') === 'illegal' ? 'illegal' : 'legal';
function explicitScope(userId) { const v = loadScopes()[String(userId)]; return v === 'legal' || v === 'illegal' ? v : null; }
function scopeFor(userId, realLevel) { return explicitScope(userId) || (realLevel === 1 ? 'illegal' : DEFAULT_SCOPE); }

function applyScope(req, res, next) {
  if (req.session && req.session.userId) {
    const real = req.session.realAccessLevel ?? req.session.accessLevel ?? 3;
    req.session.scope = (real === 1 && req.session.viewAsScope) ? req.session.viewAsScope : scopeFor(req.session.userId, real);
  }
  next();
}

// Co smí vidět / volat Legál. Founder/Council (skutečná úroveň 1) bránou prochází vždy, aby šel Legál/Nelegál kdykoli změnit.
const LEGAL_PAGES = new Set(['/', '/home', '/denik', '/garaz', '/nemovitosti', '/rodokmen', '/profil', '/logout', '/odvod', '/firma']);
const LEGAL_PREFIX = ['/garage-uploads/', '/nemovitosti-uploads/', '/rodokmen-uploads/', '/card-uploads/', '/gallery-uploads/'];
function legalAllowed(req) {
  const p = req.path, m = req.method;
  if (LEGAL_PAGES.has(p)) return true;
  if (LEGAL_PREFIX.some(x => p.startsWith(x))) return true;
  if (p.startsWith('/api/notes') || p.startsWith('/api/reserve-fund') || p === '/api/firma') return true;                                   // Deník
  if (p === '/api/events' || p === '/api/online-members' || p === '/api/search' || p === '/api/ic-names' || p === '/api/season' || p === '/api/evelyn/brief') return m === 'GET';
  if (p === '/api/garage' || p === '/api/nemovitosti' || p === '/api/rodokmen') return m === 'GET';
  if (p.startsWith('/api/me/')) return p !== '/api/me/history' && p !== '/api/me/export';
  if (p === '/api/health') return true;
  if (m === 'POST' && (p === '/api/view-as' || p === '/api/admin/view-as-scope')) return true;   // aby šel náhled Legál ukončit
  return false;
}
function scopeGate(req, res, next) {
  if (!req.session || !req.session.userId) return next();
  if ((req.session.realAccessLevel ?? req.session.accessLevel ?? 3) === 1 && req.session.viewAsScope !== 'legal') return next();
  if (req.session.scope !== 'legal') return next();
  if (legalAllowed(req)) return next();
  if (req.path.startsWith('/api/')) return res.status(403).json({ ok: false, error: 'Tuto sekci nemáš k dispozici' });
  return res.redirect('/home');
}
function requireWhiteboard(req, res, next) {
  const real = req.session.realAccessLevel ?? req.session.accessLevel ?? 3;
  if (real === 1 || req.session.scope === 'illegal') return next();
  if (req.path.startsWith('/api/')) return res.status(403).json({ ok: false, error: 'Whiteboard je jen pro Nelegál' });
  return res.redirect('/home');
}

function renderLegalHome(req) {
  const { baseStyles } = require('./styles');
  const { renderNav } = require('./nav');
  const tiles = [
    ['/odvod', 'Odvod', 'Týdenní příspěvek na rodinný účet.'],
    ['/firma', 'Leopolds', 'Finance rodinné firmy.'],
    ['/denik', 'Deník', 'Tvůj osobní poznámkový blok.'],
    ['/garaz', 'Garáž', 'Veřejné vozy rodiny.'],
    ['/nemovitosti', 'Nemovitosti', 'Veřejné nemovitosti rodiny.'],
    ['/rodokmen', 'Rodokmen', 'Rodina Sinclair &amp; Vass — kdo je kdo.'],
  ];
  return `<!DOCTYPE html><html lang="cs"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Caledonia — Domů</title>
  ${baseStyles()}
  </head><body>
  ${renderNav(req, 'home')}
  <main>
    <div class="salon-hero"><div>Caledonia · VassClair</div>
      <h1>Vítejte zpět, ${escapeHtml((req.session.icName || '').split(' ')[0] || 'člene')}.</h1>
      <p>„Rodina drží pohromadě, i když svět padá.“</p></div>
    ${require('./styles').rodinnyPrehled(tiles)}
  </main>
  </body></html>`;
}

// ── Admin: příděl Legál/Nelegál + veřejné vozy ──
app.get('/api/admin/scopes', requireAuth, requireFounderCouncil, (req, res) => {
  const users = db.prepare('SELECT * FROM users').all();
  const members = users.map(u => ({ id: u.id, icName: u.ic_name, level: u.access_level || 3, scope: scopeFor(u.id, u.access_level || 3), assigned: !!explicitScope(u.id) }))
    .sort((a, b) => (a.icName || '').localeCompare(b.icName || '', 'cs'));
  const cars = loadGarage().map(c => ({ id: c.id, spz: c.spz, nazev: c.nazev, verejne: !!c.verejne }));
  res.json({ ok: true, members, cars, defaultScope: DEFAULT_SCOPE, viewAsScope: req.session.viewAsScope || null });
});
app.post('/api/admin/scopes', requireAuth, requireFounderCouncil, (req, res) => {
  const userId = parseInt(req.body.userId);
  const scope = (req.body.scope || '').toString();
  if (!Number.isInteger(userId) || !db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) return res.json({ ok: false, error: 'Člen nenalezen' });
  const map = { ...loadScopes() };
  if (scope === 'legal' || scope === 'illegal') map[String(userId)] = scope;
  else if (scope === '') delete map[String(userId)];
  else return res.json({ ok: false, error: 'Neplatný příděl' });
  saveScopes(map);
  res.json({ ok: true });
});
app.post('/api/admin/scopes-bulk', requireAuth, requireFounderCouncil, (req, res) => {
  const scope = (req.body.scope || '').toString();
  if (scope !== 'legal' && scope !== 'illegal') return res.json({ ok: false, error: 'Neplatný příděl' });
  const onlyUnassigned = req.body.onlyUnassigned !== false;
  const map = { ...loadScopes() };
  let n = 0;
  db.prepare('SELECT * FROM users').all().forEach(u => {
    if (onlyUnassigned && map[String(u.id)]) return;
    if ((u.access_level || 3) === 1) return; // vedení nechat být
    map[String(u.id)] = scope; n++;
  });
  saveScopes(map);
  res.json({ ok: true, changed: n });
});
app.post('/api/admin/garage-public', requireAuth, requireFounderCouncil, (req, res) => {
  const cars = loadGarage();
  const car = cars.find(c => c.id === (req.body.id || '').toString());
  if (!car) return res.json({ ok: false, error: 'Vůz nenalezen' });
  car.verejne = !!req.body.verejne;
  saveGarage(cars);
  res.json({ ok: true });
});
app.post('/api/admin/view-as-scope', requireAuth, requireFounderCouncil, (req, res) => {
  const v = (req.body.scope || '').toString();
  req.session.viewAsScope = (v === 'legal' || v === 'illegal') ? v : null;
  res.json({ ok: true, viewAsScope: req.session.viewAsScope });
});

// ══════════════════════════════════════════════════════════════════════
// DENÍK — osobní poznámkový blok každého člena
// ══════════════════════════════════════════════════════════════════════
// Ostatní členové organizace k tomu nemají přístup vůbec. Founder/Council
// PŘÍSTUP MÁ, a tohle je o tom jediné poctivé řešení: stránka to sama
// otevřeně píše členovi rovnou v UI (views/denik.js), žádná skrytá logika.
const NOTES_FILE = path.join(DATA_DIR, 'personal-notes.json');
function loadNotesStore() { try { return JSON.parse(fs.readFileSync(NOTES_FILE, 'utf8')) || {}; } catch { return {}; } }
function saveNotesStore(map) { try { writeJsonAtomic(NOTES_FILE, map); } catch (e) { console.error('[DENIK]', e.message); } }
function genNoteId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

app.get('/api/notes/mine', requireAuth, (req, res) => {
  const store = loadNotesStore();
  const mine = (store[String(req.session.userId)] || []).slice().reverse();
  res.json({ ok: true, notes: mine });
});

app.post('/api/notes', requireAuth, (req, res) => {
  const text = (req.body.text || '').toString().trim().slice(0, 5000);
  if (!text) return res.json({ ok: false, error: 'Záznam je prázdný' });
  const store = loadNotesStore();
  const uid = String(req.session.userId);
  if (!store[uid]) store[uid] = [];
  const entry = { id: genNoteId(), text, createdAt: new Date().toISOString() };
  store[uid].push(entry);
  saveNotesStore(store);
  res.json({ ok: true, entry });
});

app.delete('/api/notes/:id', requireAuth, (req, res) => {
  const store = loadNotesStore();
  const uid = String(req.session.userId);
  const list = store[uid] || [];
  const next = list.filter(e => e.id !== req.params.id);
  if (next.length === list.length) return res.json({ ok: false, error: 'Záznam nenalezen' });
  store[uid] = next;
  saveNotesStore(store);
  res.json({ ok: true });
});

// Founder/Council dohled — POCTIVĚ, žádné utajení. views/denik.js na tohle
// upozorňuje přímo v rozhraní (banner), takže se nejedná o skrytý přístup.
app.get('/api/admin/notes', requireAuth, requireFounderCouncil, (req, res) => {
  const store = loadNotesStore();
  const users = db.prepare('SELECT * FROM users').all();
  const members = users
    .filter(u => (store[String(u.id)] || []).length)
    .map(u => ({ id: u.id, icName: u.ic_name, count: store[String(u.id)].length }))
    .sort((a, b) => (a.icName || '').localeCompare(b.icName || '', 'cs'));
  res.json({ ok: true, members });
});

app.get('/api/admin/notes/:userId', requireAuth, requireFounderCouncil, (req, res) => {
  const store = loadNotesStore();
  const notes = (store[String(req.params.userId)] || []).slice().reverse();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.userId);
  res.json({ ok: true, notes, icName: user ? user.ic_name : null });
});

// ── GALERIE ORGANIZACE ──
const GALLERY_FILE = path.join(DATA_DIR, 'gallery.json');
const GALLERY_UPLOADS_DIR = path.join(DATA_DIR, 'gallery-uploads');
if (!fs.existsSync(GALLERY_UPLOADS_DIR)) { try { fs.mkdirSync(GALLERY_UPLOADS_DIR, { recursive: true }); } catch(e){ console.error('[GALLERY]', e.message); } }
function loadGallery() { try { return JSON.parse(fs.readFileSync(GALLERY_FILE, 'utf8')) || []; } catch { return []; } }
function saveGallery(items) { try { writeJsonAtomic(GALLERY_FILE, items); } catch(e){ console.error('[GALLERY]', e.message); } }

app.get('/gallery-uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  res.sendFile(path.join(GALLERY_UPLOADS_DIR, safeName), (err) => { if (err) res.status(404).end(); });
});

app.get('/garage-uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  res.sendFile(path.join(DATA_DIR, 'garage-uploads', safeName), (err) => {
    if (err) res.status(404).end();
  });
});


// ── ÚLOŽIŠTĚ ODPOČTŮ PĚSTOVÁNÍ (sdílené pro všechny uživatele) ─────────────────
const WEED_TIMERS_FILE = path.join(DATA_DIR, 'weed-timers.json');

function loadWeedTimers() {
  try {
    if (!fs.existsSync(WEED_TIMERS_FILE)) return [];
    return JSON.parse(fs.readFileSync(WEED_TIMERS_FILE, 'utf8')) || [];
  } catch { return []; }
}
function saveWeedTimers(timers) {
  try { writeJsonAtomic(WEED_TIMERS_FILE, timers); } catch (e) { console.error('[WEED-TIMERS]', e.message); }
}

// ── GARÁŽ — vozový park organizace (sdílené pro všechny uživatele) ────────────
const GARAGE_FILE = path.join(DATA_DIR, 'garage.json');
const GARAGE_UPLOADS_DIR = path.join(DATA_DIR, 'garage-uploads');
if (!fs.existsSync(GARAGE_UPLOADS_DIR)) { try { fs.mkdirSync(GARAGE_UPLOADS_DIR, { recursive: true }); } catch (e) { console.error('[GARAGE]', e.message); } }

function loadGarage() {
  try {
    if (!fs.existsSync(GARAGE_FILE)) return [];
    return JSON.parse(fs.readFileSync(GARAGE_FILE, 'utf8')) || [];
  } catch { return []; }
}
function saveGarage(cars) {
  try { writeJsonAtomic(GARAGE_FILE, cars); } catch (e) { console.error('[GARAGE]', e.message); }
}

// ── OSOBNÍ SPISY ČLENŮ ──
const DOSSIERS_FILE = path.join(DATA_DIR, 'dossiers.json');
function loadDossiers() { try { const d = JSON.parse(fs.readFileSync(DOSSIERS_FILE, 'utf8')); return Array.isArray(d) ? d : []; } catch { return []; } }
function saveDossiers(d) { try { writeJsonAtomic(DOSSIERS_FILE, d); } catch (e) { console.error('[DOSSIERS]', e.message); } }

app.get('/api/spis', requireAuth, requireAccess('spis'), (req, res) => {
  res.json({ ok: true, entries: loadDossiers() });
});

app.post('/api/spis', requireAuth, requireAccess('spis'), (req, res) => {
  const jmeno = sanitizeText(req.body.jmeno, 80);
  if (!jmeno) return res.json({ ok: false, error: 'Vyplň jméno' });
  const kategorie = req.body.kategorie === 'externi' ? 'externi' : 'interni';
  const entry = {
    id: `spis_${Date.now()}_${Math.floor(Math.random()*1e6)}`,
    jmeno, kategorie,
    pozice: sanitizeText(req.body.pozice, 100) || '',
    kontakt: sanitizeText(req.body.kontakt, 120) || '',
    rizika: sanitizeText(req.body.rizika, 2000) || '',
    historie: sanitizeText(req.body.historie, 2000) || '',
    poznamky: sanitizeText(req.body.poznamky, 5000) || '',
    vytvoril: req.session.icName, vytvorenoAt: new Date().toISOString(),
    upravil: null, upravenoAt: null,
  };
  const list = loadDossiers();
  list.push(entry);
  saveDossiers(list);
  res.json({ ok: true, entry });
});

app.put('/api/spis/:id', requireAuth, requireAccess('spis'), (req, res) => {
  const list = loadDossiers();
  const entry = list.find(e => e.id === req.params.id);
  if (!entry) return res.json({ ok: false, error: 'Spis nenalezen' });
  const jmeno = sanitizeText(req.body.jmeno, 80);
  if (!jmeno) return res.json({ ok: false, error: 'Vyplň jméno' });
  entry.jmeno = jmeno;
  entry.kategorie = req.body.kategorie === 'externi' ? 'externi' : 'interni';
  entry.pozice = sanitizeText(req.body.pozice, 100) || '';
  entry.kontakt = sanitizeText(req.body.kontakt, 120) || '';
  entry.rizika = sanitizeText(req.body.rizika, 2000) || '';
  entry.historie = sanitizeText(req.body.historie, 2000) || '';
  entry.poznamky = sanitizeText(req.body.poznamky, 5000) || '';
  entry.upravil = req.session.icName;
  entry.upravenoAt = new Date().toISOString();
  saveDossiers(list);
  res.json({ ok: true, entry });
});

app.delete('/api/spis/:id', requireAuth, requireAccess('spis'), (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Mazat spisy smí jen Founder/Council/GenK' });
  let list = loadDossiers();
  const before = list.length;
  list = list.filter(e => e.id !== req.params.id);
  if (list.length === before) return res.json({ ok: false, error: 'Spis nenalezen' });
  saveDossiers(list);
  res.json({ ok: true });
});

// ── VZTAHY MEZI ČLENY ──
const RELATIONSHIPS_FILE = path.join(DATA_DIR, 'relationships.json');
function loadRelationships() {
  try {
    const list = JSON.parse(fs.readFileSync(RELATIONSHIPS_FILE, 'utf8')) || [];
    // Starší záznamy bez ID nešly smazat (DELETE /api/vztahy/undefined) — doplníme je.
    let changed = false;
    list.forEach((v, i) => { if (!v.id) { v.id = `vz_legacy_${i}_${Math.floor(Math.random()*1e6)}`; changed = true; } });
    if (changed) { try { writeJsonAtomic(RELATIONSHIPS_FILE, list); } catch (e) {} }
    return list;
  } catch { return []; }
}
function saveRelationships(r) { try { writeJsonAtomic(RELATIONSHIPS_FILE, r); } catch (e) { console.error('[VZTAHY]', e.message); } }
// rodic = "A je rodič B" (směrový), partner/sourozenec/rodina = bez směru, mentor = A mentoruje B
// stryc = "A je strýc/teta B", kmotr = "A je kmotr B", znamy = rodinný známý
const VZTAH_TYPY = ['mentor', 'rodina', 'spojenec', 'rival', 'rodic', 'partner', 'sourozenec', 'stryc', 'kmotr', 'znamy'];

app.get('/api/vztahy', requireAuth, (req, res) => res.json({ ok: true, vztahy: loadRelationships() }));
app.post('/api/vztahy', requireAuth, requireAccess('spis'), (req, res) => {
  const a = sanitizeText(req.body.a, 80), b = sanitizeText(req.body.b, 80);
  const typ = (req.body.typ || '').toString();
  const note = req.body.note ? sanitizeText(req.body.note, 200) : '';
  if (!a || !b) return res.json({ ok: false, error: 'Vyplň obě jména' });
  if (!VZTAH_TYPY.includes(typ)) return res.json({ ok: false, error: 'Neplatný typ vztahu' });
  const list = loadRelationships();
  list.push({ id: `vz_${Date.now()}_${Math.floor(Math.random()*1e6)}`, a, b, typ, note: note || '', createdBy: req.session.icName, createdAt: Date.now() });
  saveRelationships(list);
  res.json({ ok: true });
});
app.delete('/api/vztahy/:id', requireAuth, requireAccess('spis'), (req, res) => {
  let list = loadRelationships();
  const before = list.length;
  list = list.filter(v => v.id !== req.params.id);
  if (list.length === before) return res.json({ ok: false, error: 'Vztah nenalezen' });
  saveRelationships(list);
  res.json({ ok: true });
});

// ── CONTINENTAL LEDGER ──
const CONTINENTAL_FILE = path.join(DATA_DIR, 'continental.json');
function loadContinental() { try { return JSON.parse(fs.readFileSync(CONTINENTAL_FILE, 'utf8')) || []; } catch { return []; } }
function saveContinental(d) { try { writeJsonAtomic(CONTINENTAL_FILE, d); } catch (e) { console.error('[CONTINENTAL]', e.message); } }

app.get('/api/continental', requireAuth, requireAccess('blackbook'), (req, res) => {
  res.json({ ok: true, entries: loadContinental().sort((a,b) => (b.createdAt||0)-(a.createdAt||0)) });
});
app.post('/api/continental', requireAuth, requireAccess('blackbook'), (req, res) => {
  const smer = (req.body.smer || '').toString();
  const osoba = sanitizeText(req.body.osoba, 80);
  const duvod = sanitizeText(req.body.duvod, 300);
  const hodnota = parseFloat(req.body.hodnota);
  const valuta = (req.body.valuta || 'USD').toString().toUpperCase();
  const splatnost = req.body.splatnost ? sanitizeText(req.body.splatnost, 40) : null;

  if (!['dluzi_nam', 'dluzime'].includes(smer)) return res.json({ ok: false, error: 'Neplatný směr dluhu' });
  if (!osoba) return res.json({ ok: false, error: 'Vyplň jméno osoby/frakce' });
  if (!duvod) return res.json({ ok: false, error: 'Vyplň za co je dluh' });
  if (!isAmount(hodnota, 50_000_000)) return res.json({ ok: false, error: 'Neplatná hodnota dluhu' });
  if (!inEnum(valuta, VALUTY)) return res.json({ ok: false, error: 'Neplatná valuta' });

  const list = loadContinental();
  const entry = {
    id: `cont_${Date.now()}_${Math.floor(Math.random()*1e6)}`,
    smer, osoba, duvod, hodnota, valuta, splatnost,
    settled: false, settledAt: null, settledBy: null,
    createdBy: req.session.icName, createdAt: Date.now(),
    createdAtText: sheets.timestamp ? sheets.timestamp() : new Date().toLocaleString('cs-CZ'),
  };
  list.push(entry);
  saveContinental(list);
  broadcastSSE('continentalUpdate', { action: 'add' });
  res.json({ ok: true, entry });
});
app.post('/api/continental/:id/splatit', requireAuth, requireAccess('blackbook'), (req, res) => {
  const list = loadContinental();
  const entry = list.find(e => e.id === req.params.id);
  if (!entry) return res.json({ ok: false, error: 'Záznam nenalezen' });
  entry.settled = true;
  entry.settledAt = Date.now();
  entry.settledBy = req.session.icName;
  saveContinental(list);
  broadcastSSE('continentalUpdate', { action: 'settle' });
  res.json({ ok: true });
});
app.delete('/api/continental/:id', requireAuth, requireAccess('blackbook'), (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Mazat záznamy smí jen Founder/Council' });
  let list = loadContinental();
  const before = list.length;
  list = list.filter(e => e.id !== req.params.id);
  if (list.length === before) return res.json({ ok: false, error: 'Záznam nenalezen' });
  saveContinental(list);
  broadcastSSE('continentalUpdate', { action: 'remove' });
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════
// BAZAR
// ══════════════════════════════════════════════════════════════════════
const BAZAR_FILE = path.join(DATA_DIR, 'bazar.json');
const BAZAR_UPLOADS_DIR = path.join(DATA_DIR, 'bazar-uploads');
if (!fs.existsSync(BAZAR_UPLOADS_DIR)) { try { fs.mkdirSync(BAZAR_UPLOADS_DIR, { recursive: true }); } catch (e) { console.error('[BAZAR]', e.message); } }
function loadBazar() { try { const d = JSON.parse(fs.readFileSync(BAZAR_FILE, 'utf8')); return Array.isArray(d) ? d : []; } catch { return []; } }
function saveBazar(d) { try { writeJsonAtomic(BAZAR_FILE, d); } catch (e) { console.error('[BAZAR]', e.message); } }

app.get('/bazar-uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  res.sendFile(path.join(BAZAR_UPLOADS_DIR, safeName), (err) => { if (err) res.status(404).end(); });
});

async function saveBazarImage(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!match) return null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  let buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 8 * 1024 * 1024) return null;
  const filename = `bz_${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`;
  try {
    buffer = await addWatermark(buffer);
    fs.writeFileSync(path.join(BAZAR_UPLOADS_DIR, filename), buffer);
    return `/bazar-uploads/${filename}`;
  } catch (e) { console.error('[BAZAR IMG]', e.message); return null; }
}

app.get('/api/bazar', requireAuth, (req, res) => {
  res.json({ ok: true, items: loadBazar().sort((a,b) => (b.createdAt||0)-(a.createdAt||0)) });
});

app.post('/api/bazar', requireAuth, async (req, res) => {
  const nazev = sanitizeText(req.body.nazev, 100);
  const popis = req.body.popis ? sanitizeText(req.body.popis, 800) : '';
  const cena = parseFloat(req.body.cena);
  if (!nazev) return res.json({ ok: false, error: 'Vyplň název položky' });
  if (!isAmount(cena, 50_000_000)) return res.json({ ok: false, error: 'Neplatná cena' });
  const imagePath = await saveBazarImage(req.body.image);
  const list = loadBazar();
  const item = {
    id: `bz_${Date.now()}_${Math.floor(Math.random()*1e6)}`,
    nazev, popis: popis || '', cena, image: imagePath,
    prodavajici: req.session.icName,
    zajemci: [], vybranyZajemce: null,
    potvrdilProdavajici: false, potvrdilKupujici: false,
    prodano: false, dohodnutaCena: null, kupec: null,
    createdAt: Date.now(),
  };
  list.push(item);
  saveBazar(list);
  broadcastSSE('bazarUpdate', { action: 'add' });
  const imageUrl = imagePath ? `${req.protocol}://${req.get('host')}${imagePath}` : null;
  discord.notifyBazarNove(item, imageUrl).catch(e => console.error('[DISCORD BAZAR]', e.message));
  res.json({ ok: true, item });
});

app.post('/api/bazar/:id/zajem', requireAuth, (req, res) => {
  const list = loadBazar();
  const item = list.find(i => i.id === req.params.id);
  if (!item) return res.json({ ok: false, error: 'Nabídka nenalezena' });
  if (item.prodano) return res.json({ ok: false, error: 'Položka je už prodaná' });
  if (item.prodavajici === req.session.icName) return res.json({ ok: false, error: 'Nemůžeš projevit zájem o vlastní nabídku' });
  const nabidka = parseFloat(req.body.nabidka);
  if (!isAmount(nabidka, 50_000_000)) return res.json({ ok: false, error: 'Neplatná částka nabídky' });
  item.zajemci = (item.zajemci || []).filter(z => z.jmeno !== req.session.icName);
  item.zajemci.push({ jmeno: req.session.icName, nabidka, at: Date.now() });
  saveBazar(list);
  broadcastSSE('bazarUpdate', { action: 'zajem' });
  try {
    const seller = db.findByIcName(item.prodavajici);
    if (seller && seller.discord_id) {
      discord.notifyBazarZajem(item, req.session.icName, nabidka, seller.discord_id).catch(() => {});
    }
  } catch (e) {}
  res.json({ ok: true, item });
});

app.post('/api/bazar/:id/vyber', requireAuth, (req, res) => {
  const list = loadBazar();
  const item = list.find(i => i.id === req.params.id);
  if (!item) return res.json({ ok: false, error: 'Nabídka nenalezena' });
  if (item.prodavajici !== req.session.icName) return res.status(403).json({ ok: false, error: 'Jen prodávající může vybrat zájemce' });
  const jmeno = (req.body.jmeno || '').toString();
  const existuje = (item.zajemci || []).some(z => z.jmeno === jmeno);
  if (!existuje) return res.json({ ok: false, error: 'Zájemce nenalezen' });
  item.vybranyZajemce = jmeno;
  item.potvrdilProdavajici = false;
  item.potvrdilKupujici = false;
  saveBazar(list);
  broadcastSSE('bazarUpdate', { action: 'vyber' });
  res.json({ ok: true, item });
});

app.post('/api/bazar/:id/potvrdit', requireAuth, async (req, res) => {
  const list = loadBazar();
  const item = list.find(i => i.id === req.params.id);
  if (!item) return res.json({ ok: false, error: 'Nabídka nenalezena' });
  if (item.prodano) return res.json({ ok: false, error: 'Obchod je už uzavřen' });
  if (!item.vybranyZajemce) return res.json({ ok: false, error: 'Prodávající zatím nevybral zájemce' });

  const isProdavajici = item.prodavajici === req.session.icName;
  const isKupujici = item.vybranyZajemce === req.session.icName;
  if (!isProdavajici && !isKupujici) return res.status(403).json({ ok: false, error: 'Potvrdit obchod smí jen prodávající nebo vybraný zájemce' });

  if (isProdavajici) item.potvrdilProdavajici = true;
  if (isKupujici) item.potvrdilKupujici = true;

  if (item.potvrdilProdavajici && item.potvrdilKupujici) {
    item.prodano = true;
    item.kupec = item.vybranyZajemce;
    const zaj = (item.zajemci || []).find(z => z.jmeno === item.vybranyZajemce);
    item.dohodnutaCena = zaj ? zaj.nabidka : item.cena;
    item.prodanoAt = Date.now();
    discord.notifyBazarProdano(item, item.kupec).catch(e => console.error('[DISCORD BAZAR]', e.message));
  }

  saveBazar(list);
  broadcastSSE('bazarUpdate', { action: 'potvrzeno' });
  res.json({ ok: true, item });
});

app.delete('/api/bazar/:id', requireAuth, (req, res) => {
  const list = loadBazar();
  const item = list.find(i => i.id === req.params.id);
  if (!item) return res.json({ ok: false, error: 'Nabídka nenalezena' });
  if (item.prodavajici !== req.session.icName && req.session.accessLevel !== 1) {
    return res.status(403).json({ ok: false, error: 'Nabídku smí stáhnout jen prodávající nebo vedení' });
  }
  const filtered = list.filter(i => i.id !== req.params.id);
  saveBazar(filtered);
  if (item.image && item.image.startsWith('/bazar-uploads/')) {
    fs.unlink(path.join(BAZAR_UPLOADS_DIR, path.basename(item.image)), () => {});
  }
  broadcastSSE('bazarUpdate', { action: 'remove' });
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════
// MENTORSKÝ PROGRAM
// ══════════════════════════════════════════════════════════════════════
const MENTORING_FILE = path.join(DATA_DIR, 'mentoring.json');
function loadMentoring() { try { const d = JSON.parse(fs.readFileSync(MENTORING_FILE, 'utf8')); return Array.isArray(d) ? d : []; } catch { return []; } }
function saveMentoring(d) { try { writeJsonAtomic(MENTORING_FILE, d); } catch (e) { console.error('[MENTORING]', e.message); } }
function requireMentoringManage(req, res, next) {
  if ((req.session.accessLevel || 3) > 2) return res.status(403).json({ ok: false, error: 'Zakládat a upravovat mentorské programy smí od hodnosti Senior Member výš' });
  next();
}

app.get('/api/mentoring', requireAuth, (req, res) => {
  res.json({ ok: true, programs: loadMentoring().sort((a,b) => (b.vytvorenoAt ? new Date(b.vytvorenoAt) : 0) - (a.vytvorenoAt ? new Date(a.vytvorenoAt) : 0)) });
});

app.post('/api/mentoring', requireAuth, requireMentoringManage, (req, res) => {
  const mentor = sanitizeText(req.body.mentor, 80);
  const chranenec = sanitizeText(req.body.chranenec, 80);
  const cil = req.body.cil ? sanitizeText(req.body.cil, 600) : '';
  if (!mentor || !chranenec) return res.json({ ok: false, error: 'Vyplň mentora i chráněnce' });
  const checkpoints = Array.isArray(req.body.checkpoints) ? req.body.checkpoints
    .map(c => ({ id: `cp_${Date.now()}_${Math.floor(Math.random()*1e6)}`, text: sanitizeText(c.text, 200), termin: c.termin ? sanitizeText(c.termin, 40) : '', hotovo: false, hotovoAt: null }))
    .filter(c => c.text) : [];
  const program = {
    id: `ment_${Date.now()}_${Math.floor(Math.random()*1e6)}`,
    mentor, chranenec, cil: cil || '', status: 'aktivni',
    checkpoints, hodnoceni: null,
    vytvoril: req.session.icName, vytvorenoAt: new Date().toISOString(),
  };
  const list = loadMentoring();
  list.push(program);
  saveMentoring(list);
  broadcastSSE('mentoringUpdate', { action: 'add' });
  res.json({ ok: true, program });
});

app.put('/api/mentoring/:id/checkpoint/:cpId', requireAuth, requireMentoringManage, (req, res) => {
  const list = loadMentoring();
  const program = list.find(p => p.id === req.params.id);
  if (!program) return res.json({ ok: false, error: 'Program nenalezen' });
  if (program.status !== 'aktivni') return res.json({ ok: false, error: 'Program už není aktivní' });
  const cp = (program.checkpoints || []).find(c => c.id === req.params.cpId);
  if (!cp) return res.json({ ok: false, error: 'Checkpoint nenalezen' });
  cp.hotovo = !!req.body.hotovo;
  cp.hotovoAt = cp.hotovo ? new Date().toISOString() : null;
  saveMentoring(list);
  broadcastSSE('mentoringUpdate', { action: 'checkpoint' });
  res.json({ ok: true, program });
});

app.post('/api/mentoring/:id/hodnoceni', requireAuth, requireMentoringManage, (req, res) => {
  const list = loadMentoring();
  const program = list.find(p => p.id === req.params.id);
  if (!program) return res.json({ ok: false, error: 'Program nenalezen' });
  const znamka = parseInt(req.body.znamka);
  if (![1,2,3,4,5].includes(znamka)) return res.json({ ok: false, error: 'Neplatná známka (1–5)' });
  program.hodnoceni = {
    znamka, text: sanitizeText(req.body.text, 1000) || '',
    hodnotil: req.session.icName, hodnocenoAt: new Date().toISOString(),
  };
  program.status = 'dokoncen';
  saveMentoring(list);
  broadcastSSE('mentoringUpdate', { action: 'hodnoceni' });
  res.json({ ok: true, program });
});

app.delete('/api/mentoring/:id', requireAuth, requireMentoringManage, (req, res) => {
  const list = loadMentoring();
  const program = list.find(p => p.id === req.params.id);
  if (!program) return res.json({ ok: false, error: 'Program nenalezen' });
  program.status = 'zruseny';
  saveMentoring(list);
  broadcastSSE('mentoringUpdate', { action: 'zruseno' });
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════
// RODOKMEN — osoby (jméno, datum narození, lore, fotka) + vazby mezi nimi
// ══════════════════════════════════════════════════════════════════════
// Samostatné úložiště (rodokmen.json v trvalém Volume). Osoby mají vlastní ID,
// vazby se odkazují na ID osob (ne na jména), takže přejmenování nic nerozbije.
// Při úplně prvním načtení se rodinné vazby převezmou ze starých "Vztahů mezi
// členy" (relationships.json), aby se nic z dosavadní práce neztratilo.
// Čtení vidí každý přihlášený, úpravy jen Founder/Council.
const RODOKMEN_FILE = path.join(DATA_DIR, 'rodokmen.json');
const RODOKMEN_UPLOADS_DIR = path.join(DATA_DIR, 'rodokmen-uploads');
if (!fs.existsSync(RODOKMEN_UPLOADS_DIR)) { try { fs.mkdirSync(RODOKMEN_UPLOADS_DIR, { recursive: true }); } catch (e) { console.error('[RODOKMEN]', e.message); } }
const RODOKMEN_TYPY = ['rodic', 'partner', 'sourozenec', 'stryc', 'kmotr', 'znamy'];

function rodokmenId(prefix) { return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`; }
function seedRodokmenFromVztahy() {
  const persons = [], relations = [], byName = {};
  const person = (name) => {
    const k = (name || '').toString().trim().toLowerCase();
    if (!k) return null;
    if (!byName[k]) {
      byName[k] = { id: rodokmenId('os'), jmeno: name.toString().trim(), titul: '', pohlavi: '', narozeni: '', umrti: '', lore: '', foto: null, clen: '', createdAt: Date.now() };
      persons.push(byName[k]);
    }
    return byName[k];
  };
  try {
    loadRelationships().filter(v => RODOKMEN_TYPY.includes(v.typ)).forEach(v => {
      const a = person(v.a), b = person(v.b);
      if (a && b && a.id !== b.id) relations.push({ id: rodokmenId('vz'), a: a.id, b: b.id, typ: v.typ });
    });
  } catch (e) { console.error('[RODOKMEN SEED]', e.message); }
  return { persons, relations, events: [] };
}
function loadRodokmen() {
  try {
    if (!fs.existsSync(RODOKMEN_FILE)) { const seed = seedRodokmenFromVztahy(); writeJsonAtomic(RODOKMEN_FILE, seed); return seed; }
    const d = JSON.parse(fs.readFileSync(RODOKMEN_FILE, 'utf8')) || {};
    return { persons: Array.isArray(d.persons) ? d.persons : [], relations: Array.isArray(d.relations) ? d.relations : [], events: Array.isArray(d.events) ? d.events : [] };
  } catch { return { persons: [], relations: [] }; }
}
function saveRodokmen(d) { try { writeJsonAtomic(RODOKMEN_FILE, d); } catch (e) { console.error('[RODOKMEN]', e.message); } }
function requireRodokmenEdit(req, res, next) {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Rodokmen smí upravovat jen Founder/Council' });
  next();
}
function optText(v, max) { const t = (v == null ? '' : v).toString().trim(); return t.length <= max ? t : null; }
function optDate(v) { const t = (v == null ? '' : v).toString().trim(); if (!t) return ''; return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null; }

// ── Významné události rodiny (svatba, narození, rozchod…) ──
function readRodokmenEvent(body, d) {
  const nazev = sanitizeText(body.nazev, 100);
  if (!nazev) return { error: 'Vyplň název události (max 100 znaků)' };
  const datum = optDate(body.datum);
  if (!datum) return { error: 'Vyplň platné datum události' };
  const popis = optText(body.popis, 600);
  if (popis === null) return { error: 'Popis je příliš dlouhý (max 600 znaků)' };
  const osoby = (Array.isArray(body.osoby) ? body.osoby : []).map(x => x.toString()).filter(id => d.persons.some(p => p.id === id)).slice(0, 12);
  return { value: { nazev, datum, popis, osoby } };
}
app.post('/api/rodokmen/udalosti', requireAuth, requireRodokmenEdit, (req, res) => {
  const d = loadRodokmen();
  const r = readRodokmenEvent(req.body, d);
  if (r.error) return res.json({ ok: false, error: r.error });
  const ev = { id: rodokmenId('ud'), ...r.value, createdBy: req.session.icName, createdAt: Date.now() };
  d.events.push(ev); saveRodokmen(d);
  res.json({ ok: true, event: ev });
});
app.put('/api/rodokmen/udalosti/:id', requireAuth, requireRodokmenEdit, (req, res) => {
  const d = loadRodokmen();
  const ev = d.events.find(e => e.id === req.params.id);
  if (!ev) return res.json({ ok: false, error: 'Událost nenalezena' });
  const r = readRodokmenEvent(req.body, d);
  if (r.error) return res.json({ ok: false, error: r.error });
  Object.assign(ev, r.value); saveRodokmen(d);
  res.json({ ok: true, event: ev });
});
app.delete('/api/rodokmen/udalosti/:id', requireAuth, requireRodokmenEdit, (req, res) => {
  const d = loadRodokmen();
  const before = d.events.length;
  d.events = d.events.filter(e => e.id !== req.params.id);
  if (d.events.length === before) return res.json({ ok: false, error: 'Událost nenalezena' });
  saveRodokmen(d);
  res.json({ ok: true });
});

// ── Export rodokmenu na Discord (obrázek vyrenderovaný v prohlížeči) ──
// Posílá se přímo přes Discord API (bot token), kanál CHANNEL_RODOKMEN, jinak CHANNEL_FOTOALBUM.
// Smí Senior Member a výš. Zmínky (@everyone, role) jsou v odeslané zprávě vypnuté.
app.post('/api/rodokmen/export-discord', requireAuth, async (req, res) => {
  if ((req.session.accessLevel || 3) > 2) return res.status(403).json({ ok: false, error: 'Odeslat rodokmen na Discord smí Senior Member a výš' });
  const channel = process.env.CHANNEL_RODOKMEN || process.env.CHANNEL_FOTOALBUM;
  if (!channel || !process.env.DISCORD_TOKEN) return res.json({ ok: false, error: 'Chybí nastavení Discordu (CHANNEL_RODOKMEN nebo CHANNEL_FOTOALBUM a DISCORD_TOKEN na Railway).' });
  if (typeof FormData === 'undefined' || typeof Blob === 'undefined') return res.json({ ok: false, error: 'Server nemá FormData (potřeba Node 18+).' });
  const m = (req.body.image || '').toString().match(/^data:image\/(png|jpe?g);base64,(.+)$/);
  if (!m) return res.json({ ok: false, error: 'Neplatný obrázek' });
  const ext = m[1] === 'png' ? 'png' : 'jpg';
  const buffer = Buffer.from(m[2], 'base64');
  if (buffer.length > 7.8 * 1024 * 1024) return res.json({ ok: false, error: 'Obrázek je pro Discord příliš velký (max ~8 MB) — zvol nižší rozlišení nebo menší pohled.' });
  const note = optText(req.body.caption, 300) || '';
  const content = `🌳 **Rodokmen Obsidianu** — odeslal/a ${req.session.icName}${note ? '\n' + note : ''}`;
  try {
    const form = new FormData();
    form.append('payload_json', JSON.stringify({ content, allowed_mentions: { parse: [] } }));
    form.append('files[0]', new Blob([buffer], { type: ext === 'png' ? 'image/png' : 'image/jpeg' }), `rodokmen-obsidian.${ext}`);
    const r = await fetch(`https://discord.com/api/v10/channels/${channel}/messages`, { method: 'POST', headers: { Authorization: `Bot ${process.env.DISCORD_TOKEN}` }, body: form });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      console.error('[RODOKMEN DISCORD]', r.status, t.slice(0, 300));
      return res.json({ ok: false, error: `Discord odmítl odeslání (${r.status}). Zkontroluj, že bot v kanálu smí psát a posílat soubory.` });
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('[RODOKMEN DISCORD]', e.message);
    res.json({ ok: false, error: 'Odeslání na Discord se nepovedlo.' });
  }
});


app.get('/rodokmen-uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  res.sendFile(path.join(RODOKMEN_UPLOADS_DIR, safeName), (err) => { if (err) res.status(404).end(); });
});

function saveRodokmenImage(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!match) return null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 6 * 1024 * 1024) return null;
  const filename = `rod_${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`;
  try { fs.writeFileSync(path.join(RODOKMEN_UPLOADS_DIR, filename), buffer); return `/rodokmen-uploads/${filename}`; }
  catch (e) { console.error('[RODOKMEN IMG]', e.message); return null; }
}
function deleteRodokmenImage(p) {
  if (p && typeof p === 'string' && p.startsWith('/rodokmen-uploads/')) fs.unlink(path.join(RODOKMEN_UPLOADS_DIR, path.basename(p)), () => {});
}

app.get('/api/rodokmen', requireAuth, (req, res) => {
  const d = loadRodokmen();
  res.json({ ok: true, persons: d.persons, relations: d.relations, events: d.events, canEdit: req.session.accessLevel === 1 });
});

function readRodokmenPerson(body) {
  const jmeno = sanitizeText(body.jmeno, 80);
  if (!jmeno) return { error: 'Vyplň jméno (max 80 znaků)' };
  const titul = optText(body.titul, 60), clen = optText(body.clen, 80), lore = optText(body.lore, 2500);
  const narozeni = optDate(body.narozeni), umrti = optDate(body.umrti);
  const pohlavi = ['m', 'z'].includes(body.pohlavi) ? body.pohlavi : '';
  if (titul === null) return { error: 'Titul / role je příliš dlouhá (max 60 znaků)' };
  if (clen === null) return { error: 'Propojené jméno je příliš dlouhé' };
  if (lore === null) return { error: 'Představení je příliš dlouhé (max 2500 znaků)' };
  if (narozeni === null || umrti === null) return { error: 'Neplatné datum' };
  const ls = body.ls === true || body.ls === 'true' || body.ls === 1;
  return { value: { jmeno, titul, pohlavi, narozeni, umrti, lore, clen, ls } };
}

app.post('/api/rodokmen/osoby', requireAuth, requireRodokmenEdit, (req, res) => {
  const r = readRodokmenPerson(req.body);
  if (r.error) return res.json({ ok: false, error: r.error });
  const d = loadRodokmen();
  const person = { id: rodokmenId('os'), ...r.value, foto: req.body.foto ? saveRodokmenImage(req.body.foto) : null, createdAt: Date.now(), createdBy: req.session.icName };
  d.persons.push(person);
  saveRodokmen(d);
  res.json({ ok: true, person });
});

app.put('/api/rodokmen/osoby/:id', requireAuth, requireRodokmenEdit, (req, res) => {
  const d = loadRodokmen();
  const person = d.persons.find(p => p.id === req.params.id);
  if (!person) return res.json({ ok: false, error: 'Osoba nenalezena' });
  const r = readRodokmenPerson(req.body);
  if (r.error) return res.json({ ok: false, error: r.error });
  Object.assign(person, r.value);
  if (req.body.foto === '') { deleteRodokmenImage(person.foto); person.foto = null; }
  else if (req.body.foto) {
    const np = saveRodokmenImage(req.body.foto);
    if (np) { deleteRodokmenImage(person.foto); person.foto = np; }
  }
  person.updatedAt = Date.now(); person.updatedBy = req.session.icName;
  saveRodokmen(d);
  res.json({ ok: true, person });
});

app.delete('/api/rodokmen/osoby/:id', requireAuth, requireRodokmenEdit, (req, res) => {
  const d = loadRodokmen();
  const person = d.persons.find(p => p.id === req.params.id);
  if (!person) return res.json({ ok: false, error: 'Osoba nenalezena' });
  deleteRodokmenImage(person.foto);
  d.persons = d.persons.filter(p => p.id !== person.id);
  d.relations = d.relations.filter(v => v.a !== person.id && v.b !== person.id);
  d.events.forEach(e => { e.osoby = (e.osoby || []).filter(id => id !== person.id); });
  saveRodokmen(d);
  res.json({ ok: true });
});

app.post('/api/rodokmen/vazby', requireAuth, requireRodokmenEdit, (req, res) => {
  const d = loadRodokmen();
  const a = (req.body.a || '').toString(), b = (req.body.b || '').toString(), typ = (req.body.typ || '').toString();
  if (!RODOKMEN_TYPY.includes(typ)) return res.json({ ok: false, error: 'Neplatný typ vazby' });
  if (a === b) return res.json({ ok: false, error: 'Osoby musí být různé' });
  if (!d.persons.some(p => p.id === a) || !d.persons.some(p => p.id === b)) return res.json({ ok: false, error: 'Osoba nenalezena' });
  const symetric = typ === 'partner' || typ === 'sourozenec' || typ === 'znamy';
  if (d.relations.some(v => v.typ === typ && ((v.a === a && v.b === b) || (symetric && v.a === b && v.b === a)))) {
    return res.json({ ok: true, duplicate: true });
  }
  if (typ === 'rodic') {
    // rodič nesmí být potomkem svého dítěte (zacyklení stromu)
    const seen = new Set(); const stack = [a];
    while (stack.length) {
      const cur = stack.pop();
      if (cur === b) return res.json({ ok: false, error: 'Tahle vazba by vytvořila smyčku (rodič by byl svým vlastním potomkem)' });
      d.relations.filter(v => v.typ === 'rodic' && v.b === cur).forEach(v => { if (!seen.has(v.a)) { seen.add(v.a); stack.push(v.a); } });
    }
  }
  const rel = { id: rodokmenId('vz'), a, b, typ, createdBy: req.session.icName, createdAt: Date.now() };
  d.relations.push(rel);
  saveRodokmen(d);
  res.json({ ok: true, relation: rel });
});

app.delete('/api/rodokmen/vazby/:id', requireAuth, requireRodokmenEdit, (req, res) => {
  const d = loadRodokmen();
  const before = d.relations.length;
  d.relations = d.relations.filter(v => v.id !== req.params.id);
  if (d.relations.length === before) return res.json({ ok: false, error: 'Vazba nenalezena' });
  saveRodokmen(d);
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════
// WHITEBOARD — interaktivní bílá tabule pro plánování akcí (jen Nelegál)
// ══════════════════════════════════════════════════════════════════════
// Index tabulí je ve whiteboards.json, objekty každé tabule v samostatném wb-<id>.json (ve Volume).
// Klient posílá jen změněné objekty; server je slučuje podle časové značky `u` (novější vyhrává),
// smazané objekty drží jako „náhrobky“ {del:true}. Každý objekt má `v` = verze tabule při posledním zápisu,
// takže ostatní klienti si přes /changes?since=… stáhnou jen to, co se změnilo (polling, žádné SSE).
const WB_INDEX_FILE = path.join(DATA_DIR, 'whiteboards.json');
const WB_UPLOADS_DIR = path.join(DATA_DIR, 'whiteboard-uploads');
if (!fs.existsSync(WB_UPLOADS_DIR)) { try { fs.mkdirSync(WB_UPLOADS_DIR, { recursive: true }); } catch (e) { console.error('[WHITEBOARD]', e.message); } }
const WB_MAX_OBJECTS = 6000;
const WB_TOMBSTONE_MS = 30 * 24 * 3600 * 1000;
function wbId(prefix) { return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`; }
function wbSafeId(id) { return /^[a-z0-9_]{3,60}$/i.test(id || '') ? id : null; }
function loadWbIndex() { try { const d = JSON.parse(fs.readFileSync(WB_INDEX_FILE, 'utf8')); return Array.isArray(d.boards) ? d : { boards: [] }; } catch { return { boards: [] }; } }
function saveWbIndex(d) { try { writeJsonAtomic(WB_INDEX_FILE, d); } catch (e) { console.error('[WHITEBOARD]', e.message); } }
function wbFile(id) { return path.join(DATA_DIR, `wb-${id}.json`); }
function loadWbBoard(id) { try { const d = JSON.parse(fs.readFileSync(wbFile(id), 'utf8')); return { version: d.version || 0, objects: Array.isArray(d.objects) ? d.objects : [] }; } catch { return { version: 0, objects: [] }; } }
function saveWbBoard(id, d) { try { writeJsonAtomic(wbFile(id), d); } catch (e) { console.error('[WHITEBOARD]', e.message); } }

app.get('/whiteboard-uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  res.sendFile(path.join(WB_UPLOADS_DIR, safeName), (err) => { if (err) res.status(404).end(); });
});

app.get('/api/whiteboard/boards', requireAuth, requireWhiteboard, (req, res) => {
  res.json({ ok: true, boards: loadWbIndex().boards.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) });
});
app.post('/api/whiteboard/boards', requireAuth, requireWhiteboard, (req, res) => {
  const name = sanitizeText(req.body.name, 80) || 'Nová tabule';
  const idx = loadWbIndex();
  const board = { id: wbId('wb'), name, createdBy: req.session.icName, createdAt: Date.now(), updatedAt: Date.now(), updatedBy: req.session.icName };
  idx.boards.push(board);
  saveWbIndex(idx);
  saveWbBoard(board.id, { version: 0, objects: [] });
  res.json({ ok: true, board });
});
app.put('/api/whiteboard/boards/:id', requireAuth, requireWhiteboard, (req, res) => {
  const idx = loadWbIndex();
  const b = idx.boards.find(x => x.id === req.params.id);
  if (!b) return res.json({ ok: false, error: 'Tabule nenalezena' });
  const name = sanitizeText(req.body.name, 80);
  if (!name) return res.json({ ok: false, error: 'Vyplň název' });
  b.name = name; saveWbIndex(idx);
  res.json({ ok: true, board: b });
});
app.delete('/api/whiteboard/boards/:id', requireAuth, requireWhiteboard, (req, res) => {
  const idx = loadWbIndex();
  const b = idx.boards.find(x => x.id === req.params.id);
  if (!b) return res.json({ ok: false, error: 'Tabule nenalezena' });
  if (b.createdBy !== req.session.icName && (req.session.realAccessLevel ?? req.session.accessLevel ?? 3) > 2) {
    return res.status(403).json({ ok: false, error: 'Tabuli smí smazat jen její autor nebo vedení' });
  }
  idx.boards = idx.boards.filter(x => x.id !== b.id); saveWbIndex(idx);
  const data = loadWbBoard(b.id);
  data.objects.forEach(o => { if (o.src && o.src.startsWith('/whiteboard-uploads/')) fs.unlink(path.join(WB_UPLOADS_DIR, path.basename(o.src)), () => {}); });
  fs.unlink(wbFile(b.id), () => {});
  res.json({ ok: true });
});
app.get('/api/whiteboard/boards/:id', requireAuth, requireWhiteboard, (req, res) => {
  const b = loadWbIndex().boards.find(x => x.id === req.params.id);
  if (!b || !wbSafeId(b.id)) return res.json({ ok: false, error: 'Tabule nenalezena' });
  const d = loadWbBoard(b.id);
  res.json({ ok: true, board: b, version: d.version, objects: d.objects.filter(o => !o.del) });
});
app.get('/api/whiteboard/boards/:id/changes', requireAuth, requireWhiteboard, (req, res) => {
  const b = loadWbIndex().boards.find(x => x.id === req.params.id);
  if (!b) return res.json({ ok: false, error: 'Tabule nenalezena' });
  const since = parseInt(req.query.since) || 0;
  const d = loadWbBoard(b.id);
  res.json({ ok: true, version: d.version, changes: d.objects.filter(o => (o.v || 0) > since), meta: { name: b.name, updatedBy: b.updatedBy, updatedAt: b.updatedAt } });
});
app.post('/api/whiteboard/boards/:id/save', requireAuth, requireWhiteboard, (req, res) => {
  const idx = loadWbIndex();
  const b = idx.boards.find(x => x.id === req.params.id);
  if (!b) return res.json({ ok: false, error: 'Tabule nenalezena' });
  const incoming = Array.isArray(req.body.objects) ? req.body.objects.slice(0, 1500) : [];
  const baseVersion = parseInt(req.body.baseVersion) || 0;
  const d = loadWbBoard(b.id);
  const map = new Map(d.objects.map(o => [o.id, o]));
  const version = d.version + 1;
  const now = Date.now();
  let wrote = 0;
  for (const raw of incoming) {
    const id = wbSafeId(raw && raw.id);
    if (!id || typeof raw.t !== 'string') continue;
    const cur = map.get(id);
    const u = Number(raw.u) || now;
    if (cur && (cur.u || 0) > u) continue;                        // na serveru je novější verze
    if (!cur && map.size >= WB_MAX_OBJECTS) continue;
    const o = { id, t: raw.t.slice(0, 12), u, v: version, by: req.session.icName };
    if (raw.del) o.del = true;
    else {
      ['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2', 'sw', 'fs', 'z', 'rot'].forEach(k => { if (typeof raw[k] === 'number' && isFinite(raw[k])) o[k] = raw[k]; });
      ['c', 'fill', 'txt'].forEach(k => { if (typeof raw[k] === 'string') o[k] = raw[k].slice(0, k === 'txt' ? 2000 : 40); });
      if (typeof raw.src === 'string' && raw.src.startsWith('/whiteboard-uploads/')) o.src = raw.src;
      if (Array.isArray(raw.pts)) o.pts = raw.pts.slice(0, 6000).map(n => Number(n)).filter(n => isFinite(n));
    }
    map.set(id, o); wrote++;
  }
  let objects = [...map.values()].filter(o => !(o.del && now - (o.u || 0) > WB_TOMBSTONE_MS));
  saveWbBoard(b.id, { version, objects });
  b.updatedAt = now; b.updatedBy = req.session.icName; saveWbIndex(idx);
  res.json({ ok: true, version, wrote, changes: objects.filter(o => (o.v || 0) > baseVersion && o.v !== version) });
});
app.post('/api/whiteboard/upload', requireAuth, requireWhiteboard, (req, res) => {
  const m = (req.body.image || '').toString().match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!m) return res.json({ ok: false, error: 'Neplatný obrázek' });
  const buffer = Buffer.from(m[2], 'base64');
  if (buffer.length > 6 * 1024 * 1024) return res.json({ ok: false, error: 'Obrázek je příliš velký (max 6 MB)' });
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const filename = `wb_${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`;
  try { fs.writeFileSync(path.join(WB_UPLOADS_DIR, filename), buffer); res.json({ ok: true, url: `/whiteboard-uploads/${filename}` }); }
  catch (e) { console.error('[WHITEBOARD IMG]', e.message); res.json({ ok: false, error: 'Obrázek se nepodařilo uložit' }); }
});
app.get('/whiteboard', requireAuth, requireWhiteboard, (req, res) => res.send(renderWhiteboard(req)));

// ── SKLAD — CENÍK ──
const CENIK_FILE = path.join(DATA_DIR, 'cenik.json');
const CENIK_DEFAULT = {
  categories: [
    {
      id: 'vykupni', label: 'Cayo Perico — výkupní ceny',
      rows: [
        { label: 'Rozbitá láhev', cena: '80$' },
        { label: 'Boxer', cena: '100$' },
        { label: 'Nůž', cena: '150-200$' },
        { label: 'Klenoty', cena: '80$' },
        { label: 'Zlatá mince', cena: '100$' },
        { label: 'Náhrdelník', cena: '120$' },
        { label: 'Hodinky', cena: '150$' },
        { label: 'Zlatý prsten', cena: '200$' },
        { label: 'Korály', cena: '85$' },
        { label: 'Kůže', cena: '45$' },
        { label: 'Maso', cena: '20$' },
        { label: 'Ryby', cena: '22$' },
      ],
    },
    {
      id: 'sazeni', label: 'Sázení',
      rows: [
        { label: 'Jedna kytka (bez květináče, nůžek a sáčků)', cena: '505$' },
        { label: 'Pytlík na prodej (firemní účet)', cena: '150$' },
        { label: 'Hnojivo', cena: '25$' },
        { label: 'Konev s vodou', cena: '20$' },
        { label: 'Kvalitní hnojivo', cena: '50$ (x4 — 200$)' },
        { label: 'Výživná voda', cena: '40$ (x4 — 160$)' },
        { label: 'Květináč', cena: '30$' },
        { label: 'Nůžky', cena: '20$' },
        { label: 'Sáček', cena: '2$' },
        { label: 'Semínko', cena: '80$' },
      ],
    },
    {
      id: 'vyroba', label: 'Výroba — doporučené prodejní ceny',
      rows: [
        { label: 'Metamfetamin — sáček', cena: '1100$' },
      ],
    },
    {
      id: 'zbrane', label: 'Nelegální zbraně a vesty — Cayo Perico',
      rows: [
        { label: 'Taktická vesta', cena: '24 000 ₱' },
        { label: 'Plátová vesta', cena: '12 000 ₱' },
        { label: 'Podkošilová vesta', cena: '6 000 ₱' },
        { label: 'Assault Rifle MK2', cena: '300 000 ₱' },
        { label: 'Assault Rifle', cena: '290 000 ₱' },
        { label: 'Special Carbine', cena: '260 000 ₱' },
        { label: 'Bullpup Rifle', cena: '250 000 ₱' },
        { label: 'Bullpup Rifle MK2', cena: '230 000 ₱' },
        { label: 'Compact Rifle', cena: '140 000 ₱' },
        { label: 'SMG MK2', cena: '110 000 ₱' },
        { label: 'Assault SMG', cena: '90 000 ₱' },
        { label: 'Micro SMG', cena: '70 000 ₱' },
        { label: 'Double Barrel Shotgun', cena: '60 000 ₱' },
        { label: 'Machine Pistol', cena: '60 000 ₱' },
        { label: 'Mini SMG', cena: '50 000 ₱' },
        { label: 'Sawn Off Shotgun', cena: '50 000 ₱' },
        { label: 'Pistol .50', cena: '20 000 ₱' },
        { label: 'Heavy Pistol', cena: '10 000 ₱' },
        { label: 'SNS Pistol', cena: '2 600 ₱' },
        { label: 'SNS Pistol MK2', cena: '2 800 ₱' },
        { label: 'Ceramic Pistol', cena: '1 000 ₱' },
        { label: '9mm', cena: '4 ₱' },
        { label: '.50cal', cena: '5 ₱' },
        { label: '5.56mm', cena: '8 ₱' },
        { label: '7.62mm', cena: '12 ₱' },
        { label: '12-gauge', cena: '8 ₱' },
        { label: '.75cal', cena: '20 ₱' },
      ],
    },
  ],
  updatedAt: null, updatedBy: null,
};
function loadCenik() {
  try {
    if (!fs.existsSync(CENIK_FILE)) return sPevnymiCenami(CENIK_DEFAULT);
    return sPevnymiCenami(JSON.parse(fs.readFileSync(CENIK_FILE, 'utf8')) || CENIK_DEFAULT);
  } catch { return CENIK_DEFAULT; }
}
function saveCenik(data) {
  try { writeJsonAtomic(CENIK_FILE, data); } catch (e) { console.error('[CENIK]', e.message); }
}

// ── SKLAD — KATALOG POLOŽEK ──
const KATALOG_FILE = path.join(DATA_DIR, 'katalog.json');
const KATALOG_KEYS = ['zbrane', 'naboje', 'akce', 'weed', 'drogy', 'chemky'];
function loadKatalog() {
  try {
    if (!fs.existsSync(KATALOG_FILE)) return { zbrane: [], naboje: [], akce: [], weed: [], drogy: [], chemky: [] };
    const d = JSON.parse(fs.readFileSync(KATALOG_FILE, 'utf8')) || {};
    KATALOG_KEYS.forEach(k => { if (!Array.isArray(d[k])) d[k] = []; });
    return d;
  } catch { return { zbrane: [], naboje: [], akce: [], weed: [], drogy: [], chemky: [] }; }
}
function saveKatalog(data) {
  try { writeJsonAtomic(KATALOG_FILE, data); } catch (e) { console.error('[KATALOG]', e.message); }
}
const KATALOG_TO_CONFIG_KEY = { zbrane: 'zbrane', naboje: 'naboje', akce: 'akce', weed: 'weedOdrudy', drogy: 'drogyTypy', chemky: 'chemkyTypy' };
(function mergeKatalogIntoConfig() {
  const kat = loadKatalog();
  Object.entries(KATALOG_TO_CONFIG_KEY).forEach(([katKey, cfgKey]) => {
    (kat[katKey] || []).forEach(item => { if (!CONFIG[cfgKey].includes(item)) CONFIG[cfgKey].push(item); });
  });
})();

// ── NOVÉ / PŘEJMENOVANÉ CHEMIKÁLIE (views/sklad.js — panel Výroba a ceník) ──
const VYROBA_EXTRA_CHEMKY = [
  'Kerosen', 'Pekáč', 'Potravinářský kofein', 'Technický benzín',
  'Genkadon', 'Amanita Genkia', 'Kapátka', 'Forma', 'Lithiová baterie', 'Semínko', 'Cukr', 'Nadrcené listy',
];
VYROBA_EXTRA_CHEMKY.forEach(item => { if (!CONFIG.chemkyTypy.includes(item)) CONFIG.chemkyTypy.push(item); });

// ── ORGANIZAČNÍ MILNÍKY ──
const MILESTONES_FILE = path.join(DATA_DIR, 'milestones.json');
const STOCK_MILESTONE_HRANICE = [100, 500, 1000, 2500, 5000];
const PENIZE_MILESTONE_HRANICE = { usd: [1000, 5000, 10000, 25000, 50000], pesos: [50000, 100000, 250000, 500000] };

function loadMilestones() {
  try {
    if (!fs.existsSync(MILESTONES_FILE)) return { dosazene: [] };
    const d = JSON.parse(fs.readFileSync(MILESTONES_FILE, 'utf8'));
    return { dosazene: Array.isArray(d.dosazene) ? d.dosazene : [] };
  } catch { return { dosazene: [] }; }
}
function saveMilestones(data) {
  try { writeJsonAtomic(MILESTONES_FILE, data); } catch (e) { console.error('[MILESTONES]', e.message); }
}

// ── PRAHY NÍZKÝCH ZÁSOB ──
const THRESHOLDS_FILE = path.join(DATA_DIR, 'thresholds.json');
const VYCHOZI_PRAHY = { zbrane: 5, weed: 20, drogy: 10, chemky: 10 };

function loadThresholds() {
  try {
    if (!fs.existsSync(THRESHOLDS_FILE)) return { ...VYCHOZI_PRAHY };
    const d = JSON.parse(fs.readFileSync(THRESHOLDS_FILE, 'utf8'));
    return { ...VYCHOZI_PRAHY, ...d };
  } catch { return { ...VYCHOZI_PRAHY }; }
}
function saveThresholds(data) {
  try { writeJsonAtomic(THRESHOLDS_FILE, data); } catch (e) { console.error('[THRESHOLDS]', e.message); }
}

app.get('/api/thresholds', requireAuth, (req, res) => {
  res.json({ ok: true, prahy: loadThresholds() });
});
app.put('/api/thresholds', requireAuth, requireAccess('audit'), (req, res) => {
  const { sekce, prah } = req.body;
  if (!VYCHOZI_PRAHY.hasOwnProperty(sekce)) return res.json({ ok: false, error: 'Neznámá sekce' });
  const cislo = parseInt(prah);
  if (isNaN(cislo) || cislo < 0) return res.json({ ok: false, error: 'Neplatná hodnota prahu' });
  const prahy = loadThresholds();
  prahy[sekce] = cislo;
  saveThresholds(prahy);
  res.json({ ok: true, prahy });
});

app.get('/api/bot/thresholds', (req, res) => {
  const key = req.headers['x-bot-key'];
  if (!key || key !== process.env.BOT_API_KEY) {
    return res.status(401).json({ ok: false, error: 'Neautorizováno' });
  }
  res.json({ ok: true, prahy: loadThresholds() });
});

const SEKCE_LABEL = { zbrane: 'Arzenál', weed: 'Botanický registr', drogy: 'Farmaceutický registr', chemky: 'Laboratorní registr' };

async function checkStockMilestone(sekce, sheetName) {
  try {
    const stav = await sheets.getStockSummary(sheetName);
    const celkem = Object.values(stav).reduce((s, v) => s + (v > 0 ? v : 0), 0);
    const ms = loadMilestones();
    for (const hranice of STOCK_MILESTONE_HRANICE) {
      const klic = `stock:${sekce}:${hranice}`;
      if (celkem >= hranice && !ms.dosazene.includes(klic)) {
        ms.dosazene.push(klic);
        saveMilestones(ms);
        await discord.notifyVyznamenani(
          `Milník — ${SEKCE_LABEL[sekce] || sekce}`,
          `${SEKCE_LABEL[sekce] || sekce} poprvé přesáhl **${hranice.toLocaleString('cs-CZ')} ks** celkem.`,
          'Organizace Obsidian', null,
        );
        return;
      }
    }
  } catch (e) { console.error('[MILESTONES] stock:', e.message); }
}

async function checkPenizeMilestone() {
  try {
    const { usd, pesos } = await sheets.getAccountingSummary();
    const ms = loadMilestones();
    let zmena = false;
    for (const [mena, hranice_pole] of Object.entries(PENIZE_MILESTONE_HRANICE)) {
      const aktualni = mena === 'usd' ? usd : pesos;
      for (const hranice of hranice_pole) {
        const klic = `penize:${mena}:${hranice}`;
        if (aktualni >= hranice && !ms.dosazene.includes(klic)) {
          ms.dosazene.push(klic);
          zmena = true;
          const symbol = mena === 'usd' ? '$' : '₱';
          await discord.notifyVyznamenani(
            `Milník — Pokladna (${mena.toUpperCase()})`,
            `Pokladna organizace poprvé přesáhla **${symbol}${hranice.toLocaleString('cs-CZ')}**.`,
            'Organizace Obsidian', null,
          );
          break;
        }
      }
    }
    if (zmena) saveMilestones(ms);
  } catch (e) { console.error('[MILESTONES] penize:', e.message); }
}

const { addWatermark } = require('./watermark');
async function saveGarageImage(dataUrl, existingPath) {
  if (!dataUrl || typeof dataUrl !== 'string') return existingPath || null;
  const match = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!match) return existingPath || null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  let buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 8 * 1024 * 1024) return existingPath || null;
  const filename = `car_${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`;
  try {
    buffer = await addWatermark(buffer);
    fs.writeFileSync(path.join(GARAGE_UPLOADS_DIR, filename), buffer);
    if (existingPath && existingPath.startsWith('/garage-uploads/')) {
      const oldFile = path.join(GARAGE_UPLOADS_DIR, path.basename(existingPath));
      fs.unlink(oldFile, () => {});
    }
    return `/garage-uploads/${filename}`;
  } catch (e) {
    console.error('[GARAGE] Chyba uložení obrázku:', e.message);
    return existingPath || null;
  }
}

// ── TRADING KARTA ──
const CARD_UPLOADS_DIR = path.join(DATA_DIR, 'card-uploads');
if (!fs.existsSync(CARD_UPLOADS_DIR)) { try { fs.mkdirSync(CARD_UPLOADS_DIR, { recursive: true }); } catch (e) { console.error('[CARD]', e.message); } }

app.get('/card-uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  res.sendFile(path.join(CARD_UPLOADS_DIR, safeName), (err) => { if (err) res.status(404).end(); });
});

async function saveCardImage(dataUrl, existingPath) {
  if (!dataUrl || typeof dataUrl !== 'string') return existingPath || null;
  const match = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!match) return existingPath || null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  let buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 6 * 1024 * 1024) return existingPath || null;
  const filename = `card_${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`;
  try {
    fs.writeFileSync(path.join(CARD_UPLOADS_DIR, filename), buffer);
    if (existingPath && existingPath.startsWith('/card-uploads/')) {
      fs.unlink(path.join(CARD_UPLOADS_DIR, path.basename(existingPath)), () => {});
    }
    return `/card-uploads/${filename}`;
  } catch (e) {
    console.error('[CARD IMG]', e.message);
    return existingPath || null;
  }
}

const RANK_LABEL_MAP = { 1: 'Founder/Council', 2: 'Senior Member', 3: 'Member/Associate' };

app.get('/api/me/card-data', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  res.json({ ok: true, data: {
    phone: user.card_phone || '',
    birthdate: user.card_birthdate || '',
    bank: user.card_bank || '',
    photo: user.card_photo || null,
    private: !!user.card_private,
  }});
});

app.post('/api/me/card-privacy', requireAuth, (req, res) => {
  const { isPrivate } = req.body;
  db.setCardPrivate(req.session.userId, !!isPrivate);
  res.json({ ok: true, isPrivate: !!isPrivate });
});

app.post('/api/me/card-data', requireAuth, async (req, res) => {
  let { phone, birthdate, bank, photo } = req.body;
  phone = (phone || '').toString().trim();
  birthdate = (birthdate || '').toString().trim();
  bank = (bank || '').toString().trim();

  if (phone && !/^\(\d{3}\)\s\d{3}-\d{3}$/.test(phone)) return res.json({ ok: false, error: 'Telefon musí být ve formátu (458) 627-517' });
  if (birthdate && !/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) return res.json({ ok: false, error: 'Neplatné datum narození' });
  if (bank && !/^\d{1,30}$/.test(bank)) return res.json({ ok: false, error: 'Bankovní účet smí obsahovat jen číslice' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  let photoPath = user.card_photo || null;
  if (photo === '') {
    if (photoPath && photoPath.startsWith('/card-uploads/')) fs.unlink(path.join(CARD_UPLOADS_DIR, path.basename(photoPath)), () => {});
    photoPath = null;
  } else if (photo) {
    photoPath = await saveCardImage(photo, photoPath);
  }

  db.setCardData(req.session.userId, { phone, birthdate, bank, photo: photoPath });
  res.json({ ok: true });
});

// ── SSE — živé notifikace ─────────────────────────────────────────────────────
const sseClients = new Set();

function broadcastSSE(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    // Legál nesmí dostávat události ze skladu, účetnictví apod.
    if (client.albionScope === 'legal' && !LEGAL_SSE_EVENTS.has(event)) continue;
    try { client.write(msg); } catch {}
  }
}
const LEGAL_SSE_EVENTS = new Set(['seasonChange', 'garageUpdate', 'nemovitostiUpdate', 'achievementUpdate']);

// nav.js má už dlouho posluchač na SSE event 'achievementUpdate' (bell toast
// "Vyznamenání · Label — Uživatel"), ale nikdy se neemitoval — grant() v
// achievements.js teď pošle interní event, tady ho jen přeposíláme dál.
// Guard: pokud běží starší/nesynchronizovaná verze achievements.js bez
// exportovaného `events`, tohle už neshodí celý server (viz Railway crash) —
// jen se to zaloguje, ať je hned vidět, že achievements.js potřebuje nahradit.
{
  const achievementsEvents = require('./achievements').events;
  if (achievementsEvents && typeof achievementsEvents.on === 'function') {
    achievementsEvents.on('granted', (info) => {
      broadcastSSE('achievementUpdate', { label: info.label, uzivatel: info.icName });
    });
  } else {
    console.error('[ACHIEVEMENTS] achievements.js neexportuje "events" — nahraj aktualizovanou verzi achievements.js do kořene projektu. Bell notifikace při udělení odznaku prozatím nepůjdou, ale server neshodí.');
  }
}

app.get('/api/events', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  res.write(`event: ping\ndata: ok\n\n`);
  res.albionIcName = req.session.icName;
  res.albionScope = req.session.scope;
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

app.get('/api/online-members', requireAuth, (req, res) => {
  const names = new Set();
  for (const client of sseClients) { if (client.albionIcName) names.add(client.albionIcName); }
  res.json({ ok: true, members: [...names], count: names.size });
});

// ── NAPLÁNOVANÁ OZNÁMENÍ ──
const SCHEDULED_ANN_FILE = path.join(DATA_DIR, 'scheduled-announcements.json');
function loadScheduledAnn() { try { return JSON.parse(fs.readFileSync(SCHEDULED_ANN_FILE, 'utf8')) || []; } catch { return []; } }
function saveScheduledAnn(list) { try { writeJsonAtomic(SCHEDULED_ANN_FILE, list); } catch (e) { console.error('[SCHEDULED ANN]', e.message); } }

setInterval(async () => {
  try {
    const list = loadScheduledAnn();
    if (!list.length) return;
    const now = Date.now();
    const due = list.filter(a => a.publishAt <= now);
    if (!due.length) return;
    for (const a of due) {
      await discord.sendAnnouncement(a.title || 'Oznámení', a.content, a.uzivatel);
      broadcastSSE('nastenska', { title: a.title || 'Oznámení', content: a.content, uzivatel: a.uzivatel, timestamp: new Date().toISOString() });
    }
    saveScheduledAnn(list.filter(a => a.publishAt > now));
  } catch (e) { console.error('[SCHEDULED ANN TICK]', e.message); }
}, 30 * 1000);

// ── DISCORD OAUTH ─────────────────────────────────────────────────────────────
const DISCORD_AUTH_URL = `https://discord.com/api/oauth2/authorize?client_id=${process.env.CLIENT_ID}&redirect_uri=${encodeURIComponent(process.env.DISCORD_REDIRECT_URI)}&response_type=code&scope=identify`;

app.get('/auth/discord', (req, res) => {
  req.session.authAction = req.query.action || 'login';
  res.redirect(DISCORD_AUTH_URL);
});

app.get('/auth/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.redirect('/login?error=no_code');
  try {
    const tokenRes = await axios.post('https://discord.com/api/oauth2/token',
      new URLSearchParams({
        client_id: process.env.CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: process.env.DISCORD_REDIRECT_URI,
      }),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    const accessToken = tokenRes.data.access_token;
    const userRes = await axios.get('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const discordUser = userRes.data;
    const onServer = await discord.isUserOnServer(discordUser.id);
    if (!onServer) return res.redirect('/login?error=not_on_server');
    req.session.pendingDiscord = { id: discordUser.id, username: discordUser.username };
    const action = req.session.authAction || 'login';
    if (action === 'register') {
      const existing = db.prepare('SELECT * FROM users WHERE discord_id = ?').get(discordUser.id);
      if (existing) return res.redirect('/login?error=already_registered');
      return res.redirect('/register/complete');
    } else if (action === 'forgot') {
      const user = db.prepare('SELECT * FROM users WHERE discord_id = ?').get(discordUser.id);
      req.session.pendingDiscord = null;
      if (!user) return res.redirect('/register?error=not_registered');
      const tempPassword = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 4).toUpperCase();
      const hash = await bcrypt.hash(tempPassword, 10);
      db.setPasswordHash(user.id, hash);
      const sent = await discord.sendPasswordResetDM(discordUser.id, user.ic_name, tempPassword);
      return res.redirect(sent ? '/login?success=password_reset' : '/login?error=dm_failed');
    } else {
      const user = db.prepare('SELECT * FROM users WHERE discord_id = ?').get(discordUser.id);
      if (!user) return res.redirect('/register?error=not_registered');
      return res.redirect('/login/password');
    }
  } catch (err) {
    console.error('[AUTH]', err.response?.data || err.message);
    res.redirect('/login?error=auth_failed');
  }
});

// ── AUTH STRÁNKY ──────────────────────────────────────────────────────────────
app.get('/manifest.webmanifest', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json');
  res.json({
    id: '/home',
    scope: '/',
    lang: 'cs',
    categories: ['productivity', 'social'],
    name: 'Caledonia · VassClair',
    short_name: 'Caledonia',
    description: 'Caledonia (VassClair) — spojení rodin Sinclair a Vass — interní rejstřík organizace',
    start_url: '/home',
    display: 'standalone',
    background_color: '#070A04',
    theme_color: '#070A04',
    icons: [
      { src: '/logo-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/logo.png', sizes: '512x512', type: 'image/png' },
    ],
  });
});

app.get('/', requireAuth, (req, res) => res.redirect('/home'));

app.get('/login', (req, res) => {
  if (req.session && req.session.userId) return res.redirect('/home');
  res.send(renderAuth('login', req.query.error));
});
app.get('/register', (req, res) => {
  if (req.session && req.session.userId) return res.redirect('/home');
  res.send(renderAuth('register', req.query.error));
});

app.get('/register/complete', (req, res) => {
  if (!req.session.pendingDiscord) return res.redirect('/register');
  res.send(renderAuth('register_complete', null, req.session.pendingDiscord));
});

app.post('/register/complete', async (req, res) => {
  if (!req.session.pendingDiscord) return res.redirect('/register');
  const { ic_name, password, password2 } = req.body;
  const dUser = req.session.pendingDiscord;
  if (!ic_name || !password) return res.redirect('/register/complete?error=missing');
  if (password !== password2) return res.redirect('/register/complete?error=password_mismatch');
  if (password.length < 6) return res.redirect('/register/complete?error=password_short');
  const hash = await bcrypt.hash(password, 10);
  try {
    // dřív odstraněný člen se vrátil na Discord → obnovit starý záznam místo vložení duplicity
    const dm = { ...loadDeleted() };
    const oldKey = Object.keys(dm).find(k => String(dm[k].discordId) === String(dUser.id));
    if (oldKey) {
      delete dm[oldKey]; saveDeleted(dm);
      db.setPasswordHash(parseInt(oldKey), hash);
      db.updateIcName(parseInt(oldKey), ic_name);
    } else {
      db.prepare('INSERT INTO users (discord_id, discord_username, ic_name, password_hash) VALUES (?, ?, ?, ?)').run(dUser.id, dUser.username, ic_name, hash);
    }
    req.session.pendingDiscord = null;
    discord.notifyRegistrace(ic_name, dUser.username, dUser.id).catch(e => console.error('[REGISTRACE NOTIFY]', e.message));
    discord.notifyPersonalni('nastup', ic_name, `Discord: @${dUser.username}`).catch(() => {});
    discord.sendOnboardingDM(dUser.id, ic_name).catch(() => {});
    res.redirect('/login?success=registered');
  } catch { res.redirect('/register/complete?error=exists'); }
});

// ── RATE LIMITING PŘIHLÁŠENÍ ─────────────────────────────────────────────────
const loginAttempts = new Map();
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
function loginRateLimited(key) {
  const rec = loginAttempts.get(key);
  if (!rec || Date.now() - rec.firstAt > LOGIN_WINDOW_MS) return false;
  return rec.count >= LOGIN_MAX_ATTEMPTS;
}
function loginRecordFail(key) {
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (!rec || now - rec.firstAt > LOGIN_WINDOW_MS) { loginAttempts.set(key, { count: 1, firstAt: now }); return; }
  rec.count++;
}
function loginRecordSuccess(key) { loginAttempts.delete(key); }

app.get('/login/password', (req, res) => {
  if (!req.session.pendingDiscord) return res.redirect('/login');
  res.send(renderAuth('login_password', req.query.error, req.session.pendingDiscord));
});

app.post('/login/password', async (req, res) => {
  if (!req.session.pendingDiscord) return res.redirect('/login');
  const { password } = req.body;
  const dUser = req.session.pendingDiscord;
  const rateKey = `${req.ip}:${dUser.id}`;
  if (loginRateLimited(rateKey)) return res.redirect('/login/password?error=too_many_attempts');
  const user = db.prepare('SELECT * FROM users WHERE discord_id = ?').get(dUser.id);
  if (!user) return res.redirect('/login?error=not_found');
  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) { loginRecordFail(rateKey); return res.redirect('/login/password?error=wrong_password'); }
  loginRecordSuccess(rateKey);
  req.session.userId = user.id;
  req.session.icName = user.ic_name;
  req.session.discordUsername = user.discord_username;
  req.session.discordId = dUser.id;
  req.session.pendingDiscord = null;
  try {
    const roles = await discord.getMemberRoles(dUser.id);
    req.session.accessLevel = levelFromRoleIds(roles);
    req.session.realAccessLevel = req.session.accessLevel;
    req.session.isAssociate = isAssociateOnly(roles);
    req.session.discordCheckedAt = Date.now();
    try { db.setAccessLevel(user.id, req.session.accessLevel); } catch (e) {}
  } catch (e) {
    console.error('[LOGIN ROLES]', e.message);
    // Discord při přihlášení neodpověděl — nesnižovat hodnost na Member, ale použít naposledy známou z databáze
    // (za ~30 s se role zkusí načíst znovu).
    const lastKnown = user.access_level || 3;
    req.session.accessLevel = lastKnown;
    req.session.realAccessLevel = lastKnown;
    req.session.isAssociate = false;
    req.session.discordCheckedAt = Date.now() - DISCORD_CHECK_INTERVAL_MS + 30 * 1000;
  }
  try { req.session.department = getDepartmentForUser(user.id); } catch (e) { req.session.department = null; }
  try { db.setLastLogin(user.id, new Date().toISOString()); } catch (e) { console.error('[LOGIN]', e.message); }
  try { require('./achievements').checkTenureAchievements(user.id, user.created_at); } catch (e) {}
  res.redirect('/home');
});

app.get('/logout', (req, res) => { req.session.destroy(); res.redirect('/login'); });

// ── MOJE ROLE (diagnostika + vynucené obnovení) ──
app.get('/api/me/roles-debug', requireAuth, async (req, res) => {
  const out = { ok: true, sessionLevel: req.session.accessLevel || 3, realLevel: req.session.realAccessLevel || null, isAssociate: !!req.session.isAssociate, roles: [], computedLevel: null, error: null };
  try { const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId); out.dbLevel = u ? (u.access_level || null) : null; } catch (e) {}
  try {
    if (!req.session.discordId) out.error = 'V session chybí Discord ID — odhlas se a přihlas znovu.';
    else {
      const roles = await discord.getMemberRoles(req.session.discordId);
      if (roles === null) out.error = 'Discord tě na serveru nevidí.';
      else { out.roles = describeRoles(roles); out.computedLevel = levelFromRoleIds(roles); out.associateOnly = isAssociateOnly(roles); }
    }
  } catch (e) { out.error = 'Discord neodpověděl: ' + e.message; }
  res.json(out);
});

app.post('/api/me/refresh-roles', requireAuth, async (req, res) => {
  if (!req.session.discordId) return res.json({ ok: false, error: 'V session chybí Discord ID — odhlas se a přihlas znovu.' });
  try {
    const r = await refreshSessionRoles(req);
    if (r.gone) return res.json({ ok: false, error: 'Discord tě na serveru nevidí.' });
    res.json({ ok: true, level: req.session.realAccessLevel, isAssociate: !!req.session.isAssociate });
  } catch (e) { res.json({ ok: false, error: 'Discord neodpověděl: ' + e.message }); }
});

// ── PROFIL — správa aliasů a IC jména ────────────────────────────────────────
app.get('/profil', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  const aliases = user && user.discord_aliases ? JSON.parse(user.discord_aliases) : [];
  res.send(renderProfil(req, user, aliases));
});

app.post('/api/me/aliases', requireAuth, (req, res) => {
  let { aliases } = req.body;
  if (!Array.isArray(aliases)) return res.json({ ok: false, error: 'Neplatný formát' });
  aliases = aliases.map(a => (a||'').toString().trim()).filter(Boolean).slice(0, 10);
  db.setAliases(req.session.userId, aliases);
  res.json({ ok: true, aliases });
});

app.post('/api/me/ic-name', requireAuth, async (req, res) => {
  const { ic_name } = req.body;
  const safe = (ic_name || '').toString().trim();
  if (!safe || safe.length < 3 || safe.length > 80) return res.json({ ok: false, error: 'IC jméno musí mít 3–80 znaků' });
  db.updateIcName(req.session.userId, safe);
  req.session.icName = safe;
  res.json({ ok: true });
});

// ── ZMĚNA HESLA (z profilu, po ověření aktuálního hesla) ────────────────────
app.post('/api/me/change-password', requireAuth, async (req, res) => {
  const { current_password, new_password, new_password2 } = req.body;
  if (!current_password || !new_password || !new_password2) return res.json({ ok: false, error: 'Vyplň všechna pole' });
  if (new_password.length < 6) return res.json({ ok: false, error: 'Nové heslo musí mít alespoň 6 znaků' });
  if (new_password !== new_password2) return res.json({ ok: false, error: 'Nová hesla se neshodují' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  const valid = await bcrypt.compare(current_password, user.password_hash);
  if (!valid) return res.json({ ok: false, error: 'Současné heslo není správně' });
  const hash = await bcrypt.hash(new_password, 10);
  db.setPasswordHash(req.session.userId, hash);
  res.json({ ok: true });
});

// ── EXPORT VLASTNÍCH DAT ČLENA (transparentnost — audit + statistiky) ───────
app.get('/api/me/export', requireAuth, async (req, res) => {
  try {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
    const [zbraneRows, weedRows, drogyRows, ucetRows, chemkyRows] = await Promise.all([
      sheets.getRows('Zbraně').catch(() => []),
      sheets.getRows('Weed').catch(() => []),
      sheets.getRows('Drogy').catch(() => []),
      sheets.getRows('Účetnictví').catch(() => []),
      sheets.getRows('Chemky').catch(() => []),
    ]);
    const allUsers = db.prepare('SELECT * FROM users').all();
    const { map: nameMap } = buildNameMap(allUsers);
    const norm = (n) => normalizeName(n, nameMap);
    const me = user.ic_name;
    const filterMine = (rows, col) => (rows || []).slice(1).filter(r => norm(r[col]) === me);
    const data = {
      ic_name: me,
      exported_at: new Date().toISOString(),
      profile: {
        discord_username: user.discord_username,
        created_at: user.created_at,
        access_level: user.access_level,
        achievements: user.achievements || [],
        promotions: user.promotions || [],
        action_count: user.action_count || 0,
      },
      zbrane: filterMine(zbraneRows, 5),
      weed: filterMine(weedRows, 6),
      drogy: filterMine(drogyRows, 6),
      chemky: filterMine(chemkyRows, 4),
      ucet: filterMine(ucetRows, 5),
    };
    res.setHeader('Content-Disposition', `attachment; filename="${(me || 'clen').replace(/[^a-z0-9]+/gi, '_')}_export.json"`);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('[EXPORT]', e.message);
    res.status(500).json({ ok: false, error: 'Export se nepodařil' });
  }
});

// ── GLOBÁLNÍ VYHLEDÁVÁNÍ ─────────────────────────────────────────────────────
app.get('/api/search', requireAuth, (req, res) => {
  const q = (req.query.q || '').toString().trim().toLowerCase();
  if (q.length < 2) return res.json({ ok: true, results: [] });
  const results = [];
  try {
    db.prepare('SELECT * FROM users').all().forEach(u => {
      if (u.ic_name && u.ic_name.toLowerCase().includes(q)) {
        results.push({ type: 'člen', label: u.ic_name, href: (req.session.realAccessLevel || 3) < 3 ? ('/karta/' + encodeURIComponent(u.ic_name)) : null });
      }
    });
  } catch (e) {}
  try {
    loadGarage().filter(c => req.session.scope !== 'legal' || c.verejne === true).forEach(c => {
      if ((c.spz || '').toLowerCase().includes(q) || (c.nazev || '').toLowerCase().includes(q)) {
        results.push({ type: 'vůz', label: `${c.spz} — ${c.nazev}`, href: '/garaz' });
      }
    });
  } catch (e) {}
  try {
    loadNemovitosti().filter(n => req.session.scope !== 'legal' || n.viditelnost !== 'vedeni').forEach(n => {
      if ((n.nazev || '').toLowerCase().includes(q) || (n.postal || '').toLowerCase().includes(q)) {
        results.push({ type: 'nemovitost', label: n.nazev, href: '/nemovitosti' });
      }
    });
  } catch (e) {}
  try {
    loadBazar().forEach(b => {
      if (!b.prodano && (b.nazev || '').toLowerCase().includes(q)) {
        results.push({ type: 'bazar', label: b.nazev, href: '/bazar' });
      }
    });
  } catch (e) {}
  try {
    loadRodokmen().persons.forEach(p => {
      if ((p.jmeno || '').toLowerCase().includes(q)) results.push({ type: 'rodokmen', label: p.jmeno, href: '/rodokmen' });
    });
  } catch (e) {}
  const out = req.session.scope === 'legal' ? results.filter(r => r.type === 'vůz' || r.type === 'nemovitost' || r.type === 'rodokmen') : results;
  res.json({ ok: true, results: out.slice(0, 25) });
});

// ── ADMIN — správa členů (Founder/Council) ───────────────────────────────────
function requireFounderCouncil(req, res, next) {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Jen Founder/Council' });
  next();
}

// ── ADMIN: členové na webu vs. na Discordu + odstranění ──
let MEMBER_STATUS_CACHE = { at: 0, key: '', data: null };
app.get('/api/admin/members-status', requireAuth, requireFounderCouncil, async (req, res) => {
  const users = db.prepare('SELECT * FROM users').all();
  const key = users.map(u => u.id).join(',');
  const now = Date.now();
  const deleted = Object.values(loadDeleted()).sort((a, b) => (a.icName || '').localeCompare(b.icName || '', 'cs'));
  if (req.query.refresh !== '1' && MEMBER_STATUS_CACHE.data && MEMBER_STATUS_CACHE.key === key && now - MEMBER_STATUS_CACHE.at < 3 * 60 * 1000) {
    return res.json({ ok: true, members: MEMBER_STATUS_CACHE.data, deleted });
  }
  const out = []; let idx = 0;
  const worker = async () => {
    while (idx < users.length) {
      const u = users[idx++]; let on = null;
      try { on = (await discord.getMemberRoles(u.discord_id)) === null ? false : true; } catch (e) { on = null; }
      out.push({ id: u.id, icName: u.ic_name, discordUsername: u.discord_username, level: u.access_level || 3, onDiscord: on, lastLogin: u.last_login_at || null, self: u.id === req.session.userId });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  out.sort((a, b) => (a.onDiscord === false ? 0 : 1) - (b.onDiscord === false ? 0 : 1) || (a.icName || '').localeCompare(b.icName || '', 'cs'));
  MEMBER_STATUS_CACHE = { at: now, key, data: out };
  res.json({ ok: true, members: out, deleted });
});
app.post('/api/admin/members/:id/delete', requireAuth, requireFounderCouncil, (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.json({ ok: false, error: 'Neplatné ID' });
  if (id === req.session.userId) return res.json({ ok: false, error: 'Sám sebe odstranit nemůžeš' });
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.json({ ok: false, error: 'Člen nenalezen' });
  softDeleteUser(u, req.session.icName);
  MEMBER_STATUS_CACHE = { at: 0, key: '', data: null };
  res.json({ ok: true });
});
app.post('/api/admin/members/delete-missing', requireAuth, requireFounderCouncil, async (req, res) => {
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(x => parseInt(x)).filter(Number.isInteger).slice(0, 200);
  let removed = 0, skipped = 0;
  for (const id of ids) {
    if (id === req.session.userId) { skipped++; continue; }
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u) { skipped++; continue; }
    let gone = false;
    try { gone = (await discord.getMemberRoles(u.discord_id)) === null; } catch (e) { gone = false; }   // před smazáním znovu ověřit na Discordu
    if (gone) { softDeleteUser(u, req.session.icName); removed++; } else skipped++;
  }
  MEMBER_STATUS_CACHE = { at: 0, key: '', data: null };
  res.json({ ok: true, removed, skipped });
});
app.post('/api/admin/members/:id/restore', requireAuth, requireFounderCouncil, (req, res) => {
  const m = { ...loadDeleted() };
  if (!m[String(req.params.id)]) return res.json({ ok: false, error: 'Záznam nenalezen' });
  delete m[String(req.params.id)]; saveDeleted(m);
  MEMBER_STATUS_CACHE = { at: 0, key: '', data: null };
  res.json({ ok: true });
});

app.get('/api/admin/members', requireAuth, requireFounderCouncil, (req, res) => {
  const members = db.prepare('SELECT * FROM users').all()
    .map(u => ({ id: u.id, ic_name: u.ic_name, discord_username: u.discord_username, access_level: u.access_level || 3 }))
    .sort((a, b) => (a.ic_name || '').localeCompare(b.ic_name || '', 'cs'));
  res.json({ ok: true, members });
});

app.post('/api/admin/reset-password/:userId', requireAuth, requireFounderCouncil, async (req, res) => {
  const targetId = parseInt(req.params.userId);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!user) return res.json({ ok: false, error: 'Člen nenalezen' });
  const tempPassword = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 4).toUpperCase();
  const hash = await bcrypt.hash(tempPassword, 10);
  db.setPasswordHash(targetId, hash);
  const sent = await discord.sendPasswordResetDM(user.discord_id, user.ic_name, tempPassword);
  res.json({ ok: true, sent });
});

app.get('/api/admin/discord-status', requireAuth, requireFounderCouncil, (req, res) => {
  const channels = {
    'Zbraně': process.env.CHANNEL_ZBRANE, 'Weed': process.env.CHANNEL_WEED, 'Drogy': process.env.CHANNEL_DROGY,
    'Chemky': process.env.CHANNEL_CHEMKY, 'Účetnictví': process.env.CHANNEL_UCETNICTVI, 'Audit': process.env.CHANNEL_AUDIT,
    'Nástěnka': process.env.CHANNEL_OZNAMENI, 'Povýšení': process.env.CHANNEL_POVYSENI, 'Vyznamenání': process.env.CHANNEL_VYZNAMENANI,
    'Personální': process.env.CHANNEL_PERSONALNI, 'Bazar': process.env.CHANNEL_BAZAR, 'Garáž': process.env.CHANNEL_GARAZ,
    'Fotoalbum': process.env.CHANNEL_FOTOALBUM, 'Registrace': process.env.CHANNEL_REGISTRACE, 'Blackbook souhrn': process.env.CHANNEL_BLACKBOOK,
  };
  const missing = Object.entries(channels).filter(([, v]) => !v).map(([k]) => k);
  res.json({ ok: true, missing, botConfigured: !!(process.env.DISCORD_TOKEN && process.env.GUILD_ID) });
});

function renderProfil(req, user, aliases) {
  const { baseStyles } = require('./styles');
  const { renderNav } = require('./nav');
  const aliasesJson = JSON.stringify(aliases);
  const isFounderCouncil = req.session.realAccessLevel === 1;
  return `<!DOCTYPE html><html lang="cs"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Caledonia — Profil</title>
  ${baseStyles()}
  </head><body>
  ${renderNav(req, '')}
  <main>
    <div class="page-header">
      <div>
        <div class="page-label">Caledonia · VassClair</div>
        <h1 class="page-title">Profil</h1>
        <p class="page-sub">Nastavení IC jména, hesla a Discord aliasů pro správné přiřazení záznamů</p>
      </div>
    </div>
    <p class="folio-footnote"><strong>Discord aliasy.</strong> Pokud Discord bot zapisuje do tabulky jiné jméno než tvoje IC jméno (např. <code style="background:var(--panel3);padding:0.1rem 0.4rem;font-family:var(--font-mono);font-size:0.85em">j_jakuub</code>), přidej ho sem. Systém pak všechny záznamy pod tímto jménem přiřadí k tvému profilu.</p>

    ${isFounderCouncil ? `
    <div class="report-nav" style="margin-bottom:1.8rem">
      <button class="report-nav-item active" id="ptab-btn-profil" onclick="profilTab('profil')">Profil</button>
      <button class="report-nav-item" id="ptab-btn-organizace" onclick="profilTab('organizace')">Organizace</button>
    </div>` : ''}

    <div class="profil-tab-panel active" id="ptab-profil">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;align-items:start">

      <div class="card">
        <div class="card-header"><span class="card-title">IC jméno</span><span class="card-badge">Zobrazované jméno</span></div>
        <div class="form-group" style="margin-bottom:0.8rem">
          <label>Jméno postavy (IC)</label>
          <input type="text" id="ic-name-input" value="${escapeHtml(user.ic_name||'')}" maxlength="80">
        </div>
        <button class="btn-submit" onclick="saveIcName()">Uložit IC jméno</button>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Změna hesla</span><span class="card-badge">Bezpečnost</span></div>
        <div class="form-group" style="margin-bottom:0.7rem"><label>Současné heslo</label><input type="password" id="pw-current" autocomplete="current-password"></div>
        <div class="form-group" style="margin-bottom:0.7rem"><label>Nové heslo</label><input type="password" id="pw-new" autocomplete="new-password" placeholder="Alespoň 6 znaků"></div>
        <div class="form-group" style="margin-bottom:0.8rem"><label>Nové heslo znovu</label><input type="password" id="pw-new2" autocomplete="new-password"></div>
        <button class="btn-submit" onclick="changePassword()">Změnit heslo</button>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Discord aliasy</span><span class="card-badge">Jména z bota / sheetu</span></div>
        <p style="font-size:0.84rem;color:var(--ivory-dim);margin-bottom:1rem;line-height:1.7">Přidej všechna jména která bot nebo ostatní používají při zápisu do Google Sheets — discord username, přezdívky, atd.</p>
        <div id="aliases-list" style="margin-bottom:1rem"></div>
        <div style="display:flex;gap:0.5rem">
          <input type="text" id="alias-input" placeholder="j_jakuub, přezdívka…" style="flex:1" onkeydown="if(event.key==='Enter')addAlias()">
          <button class="btn-submit" style="width:auto;padding:0.75rem 1.2rem;margin-top:0" onclick="addAlias()">Přidat</button>
        </div>
        <button class="btn-submit" style="margin-top:0.8rem" onclick="saveAliases()">Uložit aliasy</button>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Historie povýšení</span><span class="card-badge">Růst v organizaci</span></div>
        <div id="promotions-list"><div class="ledger-loading">Načítám…</div></div>
        ${!req.session.isAssociate ? `
        <label style="display:flex;align-items:center;gap:0.5rem;margin-top:1rem;font-family:var(--font-mono);font-size:0.78rem;color:var(--ivory-dim);cursor:pointer">
          <input type="checkbox" id="card-private-toggle" style="width:auto"> Skrýt mou kartu před ostatními členy
        </label>
        <a href="/karta" class="btn-submit" style="display:block;text-align:center;text-decoration:none;margin-top:0.8rem">Moje trading karta</a>` : ''}
        <a href="/api/me/export" class="btn-submit" style="display:block;text-align:center;text-decoration:none;margin-top:0.6rem;background:transparent;border:1px solid var(--border-brass);color:var(--ivory-dim)">Stáhnout má data (JSON)</a>
      </div>

      <div class="card" style="grid-column:1/-1">
        <div class="card-header"><span class="card-title">Výkon</span><span class="card-badge">Plynulost webu</span></div>
        <p style="font-size:0.84rem;color:var(--ivory-dim);margin-bottom:1rem;line-height:1.7">Pokud ti web seká (třeba při hraní), zapni <strong>Lehký režim</strong> — vypne animace, záře a stíny. „Automaticky“ ho zapne jen na slabších počítačích. Nastavení platí jen pro tento prohlížeč.</p>
        <select id="lite-select" style="max-width:320px"><option value="auto">Automaticky</option><option value="on">Lehký režim zapnutý</option><option value="off">Lehký režim vypnutý</option></select>
      </div>

      <div class="card" style="grid-column:1/-1">
        <div class="card-header"><span class="card-title">Moje role z Discordu</span><span class="card-badge">Oprávnění na webu</span></div>
        <p style="font-size:0.84rem;color:var(--ivory-dim);margin-bottom:1rem;line-height:1.7">Oprávnění na webu (Sklad, Účetnictví…) se berou z tvých rolí na Discordu. Po změně role se to na webu projeví do 5 minut, nebo hned po kliknutí na tlačítko níže.</p>
        <div id="roles-box"><div class="ledger-loading">Načítám…</div></div>
        <button class="btn-submit" onclick="refreshRoles()" style="width:auto;padding:0.7rem 1.3rem;margin-top:0.8rem">Obnovit role z Discordu</button>
      </div>

      <div class="card" style="grid-column:1/-1">
        <div class="card-header"><span class="card-title">Trading karta — IC údaje</span><span class="card-badge">Viditelné na kartě</span></div>
        <p style="font-size:0.84rem;color:var(--ivory-dim);margin-bottom:1.2rem;line-height:1.7">Tyto údaje se zobrazí na tvé trading kartě. Fotku vlož přes <strong style="color:var(--brass-bright)">Ctrl+V</strong> (screenshot) nebo klikni a vyber soubor.</p>

        <div style="display:grid;grid-template-columns:140px 1fr;gap:1.5rem;align-items:start">
          <div class="upload-zone" id="cardPhotoZone" tabindex="0" style="min-height:140px;aspect-ratio:1/1;padding:0.8rem">
            <button type="button" class="upload-clear" id="cardPhotoClear" onclick="clearCardPhoto(event)">✕</button>
            <img class="upload-preview" id="cardPhotoPreview" style="display:none;object-fit:cover">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="1"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
            <div class="upload-zone-text">Klikni / <strong>Ctrl+V</strong></div>
          </div>
          <input type="file" id="cardPhotoFile" accept="image/*" style="display:none">

          <div>
            <div class="form-row">
              <div class="form-group"><label>Telefonní číslo</label><input type="text" id="card-phone" placeholder="(458) 627-517" maxlength="14"></div>
              <div class="form-group"><label>Datum narození</label><input type="date" id="card-birthdate"></div>
            </div>
            <div class="form-group" style="margin-bottom:0.8rem"><label>Bankovní účet</label><input type="text" id="card-bank" placeholder="1234567890" inputmode="numeric"></div>
            <button class="btn-submit" onclick="saveCardData()">Uložit IC údaje</button>
          </div>
        </div>
      </div>

    </div>

    <div style="margin-top:2rem;padding:1rem 1.4rem;background:var(--panel2);border:1px solid var(--border);font-family:var(--font-mono);font-size:0.72rem;color:var(--ivory-faint)">
      <strong style="color:var(--brass)">Tvůj profil:</strong>
      &nbsp;IC: <strong style="color:var(--ivory)">${escapeHtml(user.ic_name||'—')}</strong>
      &nbsp;·&nbsp; Discord: <strong style="color:var(--ivory)">${escapeHtml(user.discord_username||'—')}</strong>
      &nbsp;·&nbsp; ID: <strong style="color:var(--ivory)">${escapeHtml(user.discord_id||'—')}</strong>
    </div>
    </div><!-- /ptab-profil -->

    ${isFounderCouncil ? `
    <div class="profil-tab-panel" id="ptab-organizace">
      <p class="folio-footnote"><strong>Organizace.</strong> Tahle záložka je viditelná jen pro Founder/Council — sezónní vzhled webu, správa hesel členů a stav Discord notifikací.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;align-items:start">
        <div class="card">
          <div class="card-header"><span class="card-title">Sezónní vzhled</span><span class="card-badge">Founder/Council</span></div>
          <select id="season-select" onchange="setSeason(this.value)">
            <option value="none">Žádný</option><option value="vanoce">Vánoce</option><option value="halloween">Halloween</option><option value="novy-rok">Nový rok</option>
          </select>
        </div>
        <div class="card" style="grid-column:1/-1">
          <div class="card-header"><span class="card-title">Legál / Nelegál</span><span class="card-badge">Founder/Council</span></div>
          <p style="font-size:0.84rem;color:var(--ivory-dim);margin-bottom:1rem;line-height:1.7"><strong>Legál</strong> vidí jen Deník, veřejné vozy, veřejné nemovitosti a Rodokmen (vzhled Caledonia). <strong>Nelegál</strong> vidí celý web podle své hodnosti, vzhled je Obsidian a má záložku Whiteboard. Nepřiřazení členové jsou <strong id="scope-default">Legál</strong>, vedení je bez přídělu Nelegál.</p>
          <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-bottom:1rem">
            <button class="modal-btn-cancel" style="padding:0.4rem 0.9rem" onclick="bulkScope('illegal')">Nepřiřazené → Nelegál</button>
            <button class="modal-btn-cancel" style="padding:0.4rem 0.9rem" onclick="bulkScope('legal')">Nepřiřazené → Legál</button>
            <span style="flex:1"></span>
            <button class="modal-btn-cancel" style="padding:0.4rem 0.9rem" onclick="previewScope('legal')">Náhled jako Legál</button>
            <button class="modal-btn-cancel" style="padding:0.4rem 0.9rem" onclick="previewScope('illegal')">Náhled jako Nelegál</button>
            <button class="modal-btn-cancel" style="padding:0.4rem 0.9rem" onclick="previewScope('')">Zrušit náhled</button>
          </div>
          <div id="scope-list"><div class="ledger-loading">Načítám členy…</div></div>
          <div class="folio-rule tight"></div>
          <div class="panel-list-label" style="font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.2em;text-transform:uppercase;color:var(--brass);margin-bottom:0.8rem">Veřejné vozy (vidí je i Legál)</div>
          <div id="scope-cars"><div class="ledger-loading">Načítám vozy…</div></div>
        </div>
        <div class="card" style="grid-column:1/-1">
          <div class="card-header"><span class="card-title">Reserve Fund</span><span class="card-badge">Founder/Council</span></div>
          <p style="font-size:0.84rem;color:var(--ivory-dim);margin-bottom:1rem;line-height:1.7">Když je Reserve Fund <strong>vypnutý</strong>, nikdo nic neplatí, nikomu se nepřipomíná splatnost a v pondělí se na Discord neposílá seznam dlužníků. Peníze už na jeho účtu zůstávají.</p>
          <label style="display:flex;align-items:center;gap:0.6rem;font-family:var(--font-mono);font-size:0.82rem;color:var(--ivory);cursor:pointer;margin-bottom:0.9rem"><input type="checkbox" id="rf-enabled" style="width:auto"> Reserve Fund je zapnutý</label>
          <div style="display:flex;gap:0.6rem;align-items:center;flex-wrap:wrap"><span style="font-family:var(--font-mono);font-size:0.78rem;color:var(--ivory-dim)">Týdenní částka ($)</span><input type="number" id="rf-amount" min="1" max="100000" style="width:140px"><button class="modal-btn-cancel" style="padding:0.4rem 0.9rem" onclick="saveReserveAmount()">Uložit částku</button></div>
        </div>

        <div class="card" style="grid-column:1/-1">
          <div class="card-header"><span class="card-title">Odstranění členů z webu</span><span class="card-badge">Founder/Council</span></div>
          <p style="font-size:0.84rem;color:var(--ivory-dim);margin-bottom:1rem;line-height:1.7">Web si pamatuje každého, kdo se kdy zaregistroval, i když už není na Discordu. Tady vidíš, kdo na Discordu <strong>chybí</strong>, a můžeš ho odstranit. Odstraněný člen zmizí ze všech seznamů a nemůže se přihlásit; historie ve Sheets zůstává. Kdykoli ho můžeš obnovit a když se vrátí na Discord a znovu zaregistruje, jeho starý záznam se obnoví.</p>
          <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-bottom:1rem">
            <button class="modal-btn-cancel" style="padding:0.4rem 0.9rem" onclick="loadMembersStatus(true)">Znovu zkontrolovat na Discordu</button>
            <button class="modal-btn-cancel" id="mem-missing-btn" style="padding:0.4rem 0.9rem" onclick="deleteMissing()" disabled>Smazat všechny, kdo nejsou na Discordu</button>
          </div>
          <div id="mem-list"><div class="ledger-loading">Ověřuji členy na Discordu…</div></div>
          <div id="mem-deleted"></div>
        </div>

        <div class="card" style="grid-column:1/-1">
          <div class="card-header"><span class="card-title">Správa členů</span><span class="card-badge">Founder/Council</span></div>
          <p style="font-size:0.84rem;color:var(--ivory-dim);margin-bottom:1rem;line-height:1.7">Pokud se člen zamkne (zapomenuté heslo a nemůže / nechce použít Discord OAuth), můžeš mu tady vystavit nové dočasné heslo — pošle se mu přes Discord DM.</p>
          <div id="admin-members-list"><div class="ledger-loading">Načítám členy…</div></div>
          <div class="folio-rule tight"></div>
          <div class="panel-list-label" style="font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.2em;text-transform:uppercase;color:var(--brass);margin-bottom:0.8rem">Stav Discord notifikací</div>
          <div id="admin-discord-status"><div class="ledger-loading">Kontroluji…</div></div>
        </div>
      </div>
    </div>` : ''}
  </main>

  <script>
    function profilTab(id){
      document.querySelectorAll('.profil-tab-panel').forEach(function(p){ p.classList.toggle('active', p.id==='ptab-'+id); });
      document.querySelectorAll('.report-nav-item').forEach(function(b){ b.classList.toggle('active', b.id==='ptab-btn-'+id); });
    }
    window.profilTab = profilTab;

    let aliases = ${aliasesJson};
    function escHtml(s){return (s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}

    function renderAliases() {
      const list = document.getElementById('aliases-list');
      if (!aliases.length) {
        list.innerHTML = '<div style="color:var(--ivory-faint);font-size:0.82rem;font-family:var(--font-mono)">Žádné aliasy</div>';
        return;
      }
      list.innerHTML = aliases.map((a, i) =>
        '<div style="display:flex;justify-content:space-between;align-items:center;padding:0.45rem 0;border-bottom:1px solid var(--border)">' +
        '<span style="font-family:var(--font-mono);font-size:0.84rem;color:var(--ivory)">' + escHtml(a) + '</span>' +
        '<button onclick="removeAlias(' + i + ')" style="background:none;border:none;color:var(--oxblood-bright);cursor:pointer;font-size:0.8rem;font-family:var(--font-label);letter-spacing:0.08em">✕ odebrat</button>' +
        '</div>'
      ).join('');
    }

    function addAlias() {
      const input = document.getElementById('alias-input');
      const val = input.value.trim();
      if (!val) return;
      if (!aliases.includes(val)) aliases.push(val);
      input.value = '';
      renderAliases();
    }

    function removeAlias(i) {
      aliases.splice(i, 1);
      renderAliases();
    }

    async function saveAliases() {
      const res = await fetch('/api/me/aliases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aliases }) });
      const d = await res.json();
      if (d.ok) showToast('Aliasy uloženy');
      else showToast(d.error, true);
    }

    async function saveIcName() {
      const ic_name = document.getElementById('ic-name-input').value.trim();
      const res = await fetch('/api/me/ic-name', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ic_name }) });
      const d = await res.json();
      if (d.ok) showToast('IC jméno uloženo — stránka se obnoví');
      else showToast(d.error, true);
    }

    async function changePassword(){
      const current_password = document.getElementById('pw-current').value;
      const new_password = document.getElementById('pw-new').value;
      const new_password2 = document.getElementById('pw-new2').value;
      if(!current_password || !new_password || !new_password2) return showToast('Vyplň všechna pole', true);
      const res = await fetch('/api/me/change-password', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ current_password, new_password, new_password2 }) });
      const d = await res.json();
      if(d.ok){
        showToast('Heslo změněno');
        document.getElementById('pw-current').value='';
        document.getElementById('pw-new').value='';
        document.getElementById('pw-new2').value='';
      } else showToast(d.error, true);
    }
    window.changePassword = changePassword;

    renderAliases();

    (function liteInit(){
      const sel=document.getElementById('lite-select'); if(!sel) return;
      let v=null; try{ v=localStorage.getItem('lite'); }catch(e){}
      sel.value = v==='1' ? 'on' : (v==='0' ? 'off' : 'auto');
      sel.addEventListener('change', function(){
        try{ if(sel.value==='on') localStorage.setItem('lite','1'); else if(sel.value==='off') localStorage.setItem('lite','0'); else localStorage.removeItem('lite'); }catch(e){}
        const weak=(navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=4;
        document.documentElement.classList.toggle('lite', sel.value==='on'||(sel.value==='auto'&&weak));
        showToast('Nastavení výkonu uloženo');
      });
    })();
    function levelName(l){ return l===1?'Founder / Council / GenK':(l===2?'Senior Member':'Member / Associate'); }
    async function loadRolesBox(){
      const box=document.getElementById('roles-box');
      try{
        const res=await fetch('/api/me/roles-debug',{cache:'no-store'});
        const d=await res.json();
        let h='<div class="manifest-row"><span class="mr-name">Hodnost, kterou teď vidí web</span><span class="mr-dots"></span><span class="mr-val">'+levelName(d.sessionLevel)+(d.isAssociate?' (Associate)':'')+'</span></div>';
        if(d.computedLevel!=null) h+='<div class="manifest-row"><span class="mr-name">Hodnost podle tvých Discord rolí</span><span class="mr-dots"></span><span class="mr-val">'+levelName(d.computedLevel)+'</span></div>';
        if(d.error) h+='<div style="margin-top:0.7rem;font-family:var(--font-mono);font-size:0.78rem;color:var(--oxblood-bright)">'+escHtml(d.error)+'</div>';
        if(d.roles&&d.roles.length){
          h+='<div style="margin-top:0.9rem;font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.2em;text-transform:uppercase;color:var(--brass)">Tvoje role (ID)</div>';
          h+=d.roles.map(function(r){return '<div style="font-family:var(--font-mono);font-size:0.76rem;padding:0.25rem 0;color:'+(r.key?'var(--ivory)':'var(--ivory-faint)')+'">'+escHtml(r.id)+' &nbsp;→&nbsp; '+(r.key?escHtml(r.key):'<em>web tuto roli nezná</em>')+'</div>';}).join('');
          if(!d.roles.some(function(r){return r.key;})) h+='<div style="margin-top:0.7rem;font-size:0.82rem;line-height:1.7;color:var(--oxblood-bright)">Žádná z tvých rolí není web rozpoznaná, proto jsi Member. Nejspíš mají role na Discordu jiná ID než ta, která má web nastavená. Pošli tato ID adminovi.</div>';
        } else if(!d.error) h+='<div style="margin-top:0.7rem;font-size:0.82rem;color:var(--ivory-faint)">Na Discordu nemáš žádné role.</div>';
        box.innerHTML=h;
      }catch(e){ box.innerHTML='<div style="color:var(--ivory-faint)">Nepodařilo se načíst.</div>'; }
    }
    async function refreshRoles(){
      const res=await fetch('/api/me/refresh-roles',{method:'POST'});
      const d=await res.json();
      if(d.ok){ showToast('Role obnoveny — hodnost: '+levelName(d.level)); await loadRolesBox(); setTimeout(function(){location.reload();},900); }
      else showToast(d.error||'Obnovení se nepovedlo', true);
    }
    window.refreshRoles=refreshRoles;
    loadRolesBox();

    let pendingCardPhoto = null;

    function setCardPhotoPreview(src){
      const zone=document.getElementById('cardPhotoZone');
      const img=document.getElementById('cardPhotoPreview');
      if(src){img.src=src;img.style.display='block';zone.classList.add('has-image');}
      else{img.src='';img.style.display='none';zone.classList.remove('has-image');}
    }
    function clearCardPhoto(e){e.stopPropagation();pendingCardPhoto='';setCardPhotoPreview(null);}
    function fileToDataUrlProfil(file,cb){
      if(!file||!file.type||!file.type.startsWith('image/'))return;
      const reader=new FileReader();reader.onload=()=>cb(reader.result);reader.readAsDataURL(file);
    }
    const cardPhotoZone=document.getElementById('cardPhotoZone');
    const cardPhotoFile=document.getElementById('cardPhotoFile');
    cardPhotoZone.addEventListener('click',()=>cardPhotoFile.click());
    cardPhotoFile.addEventListener('change',(e)=>{const f=e.target.files&&e.target.files[0];fileToDataUrlProfil(f,(d)=>{pendingCardPhoto=d;setCardPhotoPreview(d);});});
    cardPhotoZone.addEventListener('paste',(e)=>{
      const items=e.clipboardData&&e.clipboardData.items;if(!items)return;
      for(const item of items){if(item.type&&item.type.startsWith('image/')){const f=item.getAsFile();fileToDataUrlProfil(f,(d)=>{pendingCardPhoto=d;setCardPhotoPreview(d);});e.preventDefault();break;}}
    });

    async function loadCardData(){
      const res=await fetch('/api/me/card-data');
      const d=await res.json();
      if(!d.ok)return;
      document.getElementById('card-phone').value=d.data.phone||'';
      document.getElementById('card-birthdate').value=d.data.birthdate||'';
      document.getElementById('card-bank').value=d.data.bank||'';
      if(d.data.photo)setCardPhotoPreview(d.data.photo);
      const cpt=document.getElementById('card-private-toggle');
      if(cpt){
        cpt.checked=!!d.data.private;
        cpt.addEventListener('change',async()=>{
          const r=await fetch('/api/me/card-privacy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({isPrivate:cpt.checked})});
          const dd=await r.json();
          if(dd.ok) showToast(cpt.checked?'Karta je nyní skrytá':'Karta je nyní veřejná');
        });
      }
    }
    loadCardData();

    async function saveCardData(){
      const phone=document.getElementById('card-phone').value.trim();
      const birthdate=document.getElementById('card-birthdate').value;
      const bank=document.getElementById('card-bank').value.trim();
      const payload={phone,birthdate,bank};
      if(pendingCardPhoto!==null)payload.photo=pendingCardPhoto;
      const res=await fetch('/api/me/card-data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const d=await res.json();
      if(d.ok){showToast('IC údaje uloženy');pendingCardPhoto=null;}
      else showToast(d.error,true);
    }

    async function loadPromotions(){
      const res=await fetch('/api/me/promotions');
      const d=await res.json();
      const wrap=document.getElementById('promotions-list');
      if(!d.promotions||!d.promotions.length){wrap.innerHTML=ledgerEmptyHTML('Zatím žádné povýšení',true);return;}
      wrap.innerHTML=d.promotions.slice().reverse().map(p=>
        '<div class="manifest-row"><span class="mr-name">'+p.fromLabel+' → '+p.toLabel+'</span><span class="mr-dots"></span><span class="mr-val">'+new Date(p.at).toLocaleDateString('cs-CZ')+'</span></div>'
      ).join('');
    }
    loadPromotions();

    ${isFounderCouncil ? `
    fetch('/api/season').then(r=>r.json()).then(d=>{const sel=document.getElementById('season-select');if(sel)sel.value=d.season;});
    async function setSeason(season){await fetch('/api/season',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({season})});showToast('Sezónní motiv změněn');}

    async function loadAdminMembers(){
      const wrap=document.getElementById('admin-members-list');
      try{
        const res=await fetch('/api/admin/members');
        const d=await res.json();
        if(!d.ok){wrap.innerHTML='<div style="color:var(--ivory-faint)">Nelze načíst</div>';return;}
        if(!d.members.length){wrap.innerHTML=ledgerEmptyHTML('Žádní členové',true);return;}
        wrap.innerHTML=d.members.map(m=>
          '<div class="manifest-row"><span class="mr-name">'+escHtml(m.ic_name||'—')+'</span><span class="mr-dots"></span>'+
          '<span class="mr-val"><button class="modal-btn-cancel" style="padding:0.3rem 0.8rem;font-size:0.55rem" onclick="adminResetPassword('+m.id+',\\''+escHtml(m.ic_name||'').replace(/'/g,"&#39;")+'\\')">Resetovat heslo</button></span></div>'
        ).join('');
      }catch(e){ wrap.innerHTML='<div style="color:var(--ivory-faint)">Nelze načíst</div>'; }
    }
    async function adminResetPassword(userId, icName){
      if(!confirm('Vygenerovat a poslat nové dočasné heslo pro '+icName+' přes Discord DM?'))return;
      const res=await fetch('/api/admin/reset-password/'+userId,{method:'POST'});
      const d=await res.json();
      if(d.ok) showToast(d.sent ? 'Nové heslo odesláno přes Discord DM' : 'Heslo bylo vygenerováno, ale DM se nepodařilo odeslat (má vypnuté DM?)', !d.sent);
      else showToast(d.error||'Chyba', true);
    }
    window.adminResetPassword = adminResetPassword;
    loadAdminMembers();

    async function loadDiscordStatus(){
      const wrap=document.getElementById('admin-discord-status');
      try{
        const res=await fetch('/api/admin/discord-status');
        const d=await res.json();
        if(!d.ok){wrap.innerHTML='<div style="color:var(--ivory-faint)">Nelze načíst</div>';return;}
        let html='<div style="font-family:var(--font-mono);font-size:0.78rem;color:'+(d.botConfigured?'#6FBF52':'var(--oxblood-bright)')+'">Discord bot: '+(d.botConfigured?'nakonfigurován':'CHYBÍ DISCORD_TOKEN / GUILD_ID')+'</div>';
        if(d.missing.length){
          html+='<div style="margin-top:0.6rem;font-family:var(--font-mono);font-size:0.76rem;color:var(--oxblood-bright)">Chybí kanál pro: '+d.missing.join(', ')+' — tyto notifikace se tiše neodesílají.</div>';
        } else {
          html+='<div style="margin-top:0.6rem;font-family:var(--font-mono);font-size:0.76rem;color:#6FBF52">Všechny kanály jsou nakonfigurované.</div>';
        }
        wrap.innerHTML=html;
      }catch(e){ wrap.innerHTML='<div style="color:var(--ivory-faint)">Nelze načíst</div>'; }
    }
    loadDiscordStatus();

    async function loadScopeAdmin(){
      const list=document.getElementById('scope-list'), cars=document.getElementById('scope-cars');
      try{
        const res=await fetch('/api/admin/scopes',{cache:'no-store'});
        const d=await res.json();
        if(!d.ok){ list.innerHTML='<div style="color:var(--ivory-faint)">Nelze načíst</div>'; return; }
        document.getElementById('scope-default').textContent = d.defaultScope==='illegal' ? 'Nelegál' : 'Legál';
        list.innerHTML = d.members.map(function(m){
          return '<div class="manifest-row"><span class="mr-name">'+escHtml(m.icName||'—')+(m.assigned?'':' <span style="color:var(--ivory-faint);font-size:0.7rem">(nepřiřazeno)</span>')+'</span><span class="mr-dots"></span><span class="mr-val">'+
            '<select data-uid="'+m.id+'" onchange="setScope(this.dataset.uid,this.value)" style="width:auto;padding:0.25rem 0.6rem"><option value="legal"'+(m.scope==='legal'?' selected':'')+'>Legál</option><option value="illegal"'+(m.scope==='illegal'?' selected':'')+'>Nelegál</option></select></span></div>';
        }).join('') || ledgerEmptyHTML('Žádní členové',true);
        cars.innerHTML = d.cars.length ? d.cars.map(function(c){
          return '<label class="manifest-row" style="cursor:pointer"><span class="mr-name">'+escHtml(c.spz)+' — '+escHtml(c.nazev)+'</span><span class="mr-dots"></span><span class="mr-val"><input type="checkbox" data-cid="'+escHtml(c.id)+'"'+(c.verejne?' checked':'')+' onchange="setCarPublic(this.dataset.cid,this.checked)" style="width:auto"></span></label>';
        }).join('') : ledgerEmptyHTML('Žádné vozy v garáži',true);
      }catch(e){ list.innerHTML='<div style="color:var(--ivory-faint)">Nelze načíst</div>'; }
    }
    async function setScope(userId, scope){
      const res=await fetch('/api/admin/scopes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:parseInt(userId),scope})});
      const d=await res.json();
      if(d.ok) showToast('Příděl uložen'); else showToast(d.error||'Chyba', true);
    }
    async function bulkScope(scope){
      if(!confirm('Nastavit všem dosud nepřiřazeným členům (mimo vedení) příděl '+(scope==='illegal'?'Nelegál':'Legál')+'?')) return;
      const res=await fetch('/api/admin/scopes-bulk',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope,onlyUnassigned:true})});
      const d=await res.json();
      if(d.ok){ showToast('Změněno: '+d.changed+' členů'); loadScopeAdmin(); } else showToast(d.error||'Chyba', true);
    }
    async function setCarPublic(id, verejne){
      const res=await fetch('/api/admin/garage-public',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,verejne})});
      const d=await res.json();
      if(d.ok) showToast(verejne?'Vůz je nově veřejný':'Vůz už není veřejný'); else showToast(d.error||'Chyba', true);
    }
    async function previewScope(scope){
      const res=await fetch('/api/admin/view-as-scope',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope})});
      const d=await res.json();
      if(d.ok) location.href='/home'; else showToast(d.error||'Chyba', true);
    }
    window.setScope=setScope; window.bulkScope=bulkScope; window.setCarPublic=setCarPublic; window.previewScope=previewScope;
    loadScopeAdmin();

    async function loadReserveAdmin(){
      try{
        const res=await fetch('/api/reserve-fund/config',{cache:'no-store'}); const d=await res.json();
        if(d.ok){ document.getElementById('rf-enabled').checked=!!d.enabled; document.getElementById('rf-amount').value=d.amount; }
      }catch(e){}
      document.getElementById('rf-enabled').addEventListener('change',async function(){
        const enabled=this.checked;
        const r=await fetch('/api/reserve-fund/config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled})});
        const d=await r.json();
        if(d.ok) showToast(enabled?'Reserve Fund zapnut':'Reserve Fund vypnut'); else { showToast(d.error||'Chyba',true); this.checked=!enabled; }
      });
    }
    async function saveReserveAmount(){
      const amount=parseInt(document.getElementById('rf-amount').value);
      const r=await fetch('/api/reserve-fund/config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({amount})});
      const d=await r.json(); if(d.ok) showToast('Částka uložena'); else showToast(d.error||'Chyba',true);
    }
    window.saveReserveAmount=saveReserveAmount;

    let MEM_MISSING=[];
    async function loadMembersStatus(force){
      const box=document.getElementById('mem-list');
      box.innerHTML='<div class="ledger-loading">Ověřuji členy na Discordu… (může to chvíli trvat)</div>';
      try{
        const res=await fetch('/api/admin/members-status'+(force?'?refresh=1':''),{cache:'no-store'}); const d=await res.json();
        if(!d.ok){ box.innerHTML='<div style="color:var(--ivory-faint)">Nelze načíst</div>'; return; }
        MEM_MISSING=d.members.filter(function(m){ return m.onDiscord===false && !m.self; });
        const btn=document.getElementById('mem-missing-btn');
        btn.textContent='Smazat všechny, kdo nejsou na Discordu ('+MEM_MISSING.length+')'; btn.disabled=!MEM_MISSING.length;
        box.innerHTML=d.members.map(function(m){
          const badge = m.onDiscord===true ? '<span style="color:#6FBF52">na Discordu</span>' : (m.onDiscord===false ? '<span style="color:var(--oxblood-bright);font-weight:600">NENÍ na Discordu</span>' : '<span style="color:var(--ivory-faint)">neověřeno</span>');
          const del = m.self ? '<span style="color:var(--ivory-faint);font-size:0.72rem">(ty)</span>' : '<button class="modal-btn-cancel" style="padding:0.3rem 0.8rem;font-size:0.55rem" data-mid="'+m.id+'" data-mname="'+escHtml(m.icName||'')+'" onclick="deleteMember(this.dataset.mid,this.dataset.mname)">Smazat</button>';
          return '<div class="manifest-row"><span class="mr-name">'+escHtml(m.icName||'—')+' <span style="color:var(--ivory-faint);font-size:0.7rem">@'+escHtml(m.discordUsername||'—')+'</span></span><span class="mr-dots"></span><span class="mr-val" style="display:flex;gap:0.8rem;align-items:center">'+badge+del+'</span></div>';
        }).join('') || ledgerEmptyHTML('Žádní členové',true);
        const dl=document.getElementById('mem-deleted');
        dl.innerHTML = d.deleted.length ? '<div class="folio-rule tight"></div><div class="panel-list-label" style="font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.2em;text-transform:uppercase;color:var(--brass);margin-bottom:0.8rem">Odstraněni (lze obnovit)</div>'+d.deleted.map(function(m){
          return '<div class="manifest-row"><span class="mr-name">'+escHtml(m.icName||'—')+'</span><span class="mr-dots"></span><span class="mr-val"><button class="modal-btn-cancel" style="padding:0.3rem 0.8rem;font-size:0.55rem" data-mid="'+m.id+'" onclick="restoreMember(this.dataset.mid)">Obnovit</button></span></div>';
        }).join('') : '';
      }catch(e){ box.innerHTML='<div style="color:var(--ivory-faint)">Nelze načíst</div>'; }
    }
    async function deleteMember(id,name){
      if(!confirm('Odstranit člena „'+name+'“ z webu? Zmizí ze seznamů a nebude se moci přihlásit (jde obnovit).')) return;
      const r=await fetch('/api/admin/members/'+id+'/delete',{method:'POST'}); const d=await r.json();
      if(d.ok){ showToast('Člen odstraněn'); loadMembersStatus(true); } else showToast(d.error||'Chyba',true);
    }
    async function deleteMissing(){
      if(!MEM_MISSING.length) return;
      if(!confirm('Odstranit z webu '+MEM_MISSING.length+' členů, kteří nejsou na Discordu?'+String.fromCharCode(10,10)+MEM_MISSING.map(function(m){return m.icName;}).join(', '))) return;
      const r=await fetch('/api/admin/members/delete-missing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:MEM_MISSING.map(function(m){return m.id;})})});
      const d=await r.json();
      if(d.ok){ showToast('Odstraněno: '+d.removed+(d.skipped?' (přeskočeno '+d.skipped+')':'')); loadMembersStatus(true); } else showToast(d.error||'Chyba',true);
    }
    async function restoreMember(id){
      const r=await fetch('/api/admin/members/'+id+'/restore',{method:'POST'}); const d=await r.json();
      if(d.ok){ showToast('Člen obnoven'); loadMembersStatus(true); } else showToast(d.error||'Chyba',true);
    }
    window.loadMembersStatus=loadMembersStatus; window.deleteMember=deleteMember; window.deleteMissing=deleteMissing; window.restoreMember=restoreMember;
    loadReserveAdmin();
    loadMembersStatus(false);
    ` : ''}
  </script>
  </body></html>`;
}

// ── DISCORD MEMBERSHIP CHECK ──────────────────────────────────────────────────
const DISCORD_CHECK_INTERVAL_MS = 5 * 60 * 1000;

// Přepočítá hodnost z aktuálních Discord rolí a uloží ji do session i do databáze.
// Vrací { gone:true }, pokud Discord uživatele na serveru nevidí.
async function refreshSessionRoles(req) {
  const roles = await discord.getMemberRoles(req.session.discordId);
  if (roles === null) return { gone: true };
  const newLevel = levelFromRoleIds(roles);
  if (roles.length && !roles.some(r => ROLE_ID_TO_KEY[r])) {
    console.warn(`[ROLES] ${req.session.icName || req.session.discordUsername}: ${roles.length} Discord rolí, ale žádná není v roles.js / ROLE_ID_* — hodnost bude Member. ID rolí: ${roles.join(', ')}`);
  }

  if (req.session.realAccessLevel !== undefined && newLevel < req.session.realAccessLevel) {
    const RANK_LABEL = { 1: 'Council', 2: 'Senior Member', 3: 'Member' };
    const fromLabel = RANK_LABEL[req.session.realAccessLevel] || '—';
    const toLabel   = RANK_LABEL[newLevel] || '—';
    try { db.addPromotion(req.session.userId, req.session.realAccessLevel, newLevel, fromLabel, toLabel); } catch(e){}
    // Zápis na Discord posílá jen bot (utils/onboarding.js), ať není dvakrát.
  }

  req.session.realAccessLevel = newLevel;
  req.session.isAssociate = isAssociateOnly(roles);
  try { db.setAccessLevel(req.session.userId, newLevel); } catch (e) {}
  if (!req.session.viewAsLevel) req.session.accessLevel = newLevel;
  try { req.session.department = getDepartmentForUser(req.session.userId); } catch (e) {}
  req.session.discordCheckedAt = Date.now();
  return { roles, newLevel };
}

async function requireDiscordMember(req, res, next) {
  if (!req.session || !req.session.userId) return next();
  if (isDeletedUserId(req.session.userId)) {
    req.session.destroy(() => {});
    if (req.path.startsWith('/api/')) return res.json({ ok: false, error: 'Tvůj účet byl odstraněn z webu' });
    return res.redirect('/login?error=not_on_server');
  }

  // Starší sessiony (vzniklé před zavedením kontroly) nemají uložené discordId, takže se jim hodnost
  // NIKDY neobnovovala a zůstala z dne přihlášení — doplníme ho z databáze.
  if (!req.session.discordId) {
    try {
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
      if (u && u.discord_id) req.session.discordId = u.discord_id;
    } catch (e) {}
    if (!req.session.discordId) return next();
  }

  // Rychlé jednorázové doplnění oddělení pro session, která vznikla ještě
  // před zavedením oddělení (aby uživatel nemusel kvůli tomu dělat nový
  // login) — nezávislé na 5min throttlu Discord kontroly níže.
  if (req.session.department === undefined) {
    try { req.session.department = getDepartmentForUser(req.session.userId); } catch (e) { req.session.department = null; }
  }

  const now = Date.now();
  const lastCheck = req.session.discordCheckedAt || 0;

  if (now - lastCheck < DISCORD_CHECK_INTERVAL_MS) return next();

  try {
    const r = await refreshSessionRoles(req);
    if (r.gone) {
      req.session.destroy(() => {});
      const isApi = req.path.startsWith('/api/');
      if (isApi) return res.json({ ok: false, error: 'Přístup odepřen — nejsi evidován/a v systému organizace' });
      return res.redirect('/login?error=not_on_server');
    }
    return next();
  } catch (err) {
    console.error('[DISCORD CHECK]', err.message);
    // zkusit znovu za ~30 s (dřív se zkoušelo při KAŽDÉM požadavku, což u výpadku Discordu jen zhoršovalo limity)
    req.session.discordCheckedAt = now - DISCORD_CHECK_INTERVAL_MS + 30 * 1000;
    return next();
  }
}

function applyViewAs(req, res, next) {
  if (req.session && req.session.userId) {
    const real = req.session.realAccessLevel ?? req.session.accessLevel ?? 3;
    if (req.session.viewAsLevel && real === 1) {
      req.session.accessLevel = req.session.viewAsLevel;
      // Preview konkrétního oddělení má smysl jen při View As level 2
      // (Senior Member) — jinak se použije skutečné oddělení účtu.
      req.session.department = req.session.viewAsLevel === 2
        ? (req.session.viewAsDepartment || null)
        : getDepartmentForUser(req.session.userId);
    } else {
      req.session.viewAsLevel = null;
      req.session.viewAsDepartment = null;
      req.session.accessLevel = real;
      req.session.department = getDepartmentForUser(req.session.userId);
    }
  }
  next();
}

app.post('/api/view-as', requireAuth, (req, res) => {
  const real = req.session.realAccessLevel ?? req.session.accessLevel ?? 3;
  if (real !== 1) return res.status(403).json({ ok: false, error: 'Pouze Founder/Council může používat View As' });
  const { level, department } = req.body;
  if (level === null || level === undefined) {
    req.session.viewAsLevel = null;
    req.session.viewAsDepartment = null;
    req.session.viewAsScope = null;
  } else {
    const lvl = parseInt(level);
    if (![1,2,3].includes(lvl)) return res.json({ ok: false, error: 'Neplatná úroveň' });
    req.session.viewAsLevel = lvl;
    if (department !== undefined) {
      const dept = (department || '').toString().trim() || null;
      if (dept && !DEPARTMENTS[dept]) return res.json({ ok: false, error: 'Neplatné oddělení' });
      req.session.viewAsDepartment = dept;
    }
  }
  res.json({ ok: true, viewAsLevel: req.session.viewAsLevel, viewAsDepartment: req.session.viewAsDepartment || null });
});

// ── ODDĚLENÍ — vynucení i na serveru (ne jen schování tabu v UI) ────────────
// Founder/Council (level 1) vždy bez omezení. Member/Associate (level 3) sem
// vůbec nedojde, protože requireAccess('sklad') je pustí až za touto branou.
function requireSkladTab(tabId) {
  return (req, res, next) => {
    const level = req.session.accessLevel || 3;
    if (canAccessSkladTab(level, req.session.department, tabId)) return next();
    return res.status(403).json({ ok: false, error: 'Tvoje oddělení nemá k této sekci skladu přístup' });
  };
}

// ── VALIDAČNÍ HELPERY ─────────────────────────────────────────────────────────
function inEnum(value, allowed) { return allowed.includes((value || '').toString().toUpperCase()); }
function isQty(n, max = 500) { return Number.isInteger(n) && n > 0 && n <= max; }
function isAmount(n, max = 1_000_000) { return typeof n === 'number' && isFinite(n) && n > 0 && n <= max; }
function inList(value, list) { return list.includes((value || '').toString().trim()); }
function sanitizeText(value, max = 300) {
  const s = (value || '').toString().trim();
  return s.length > 0 && s.length <= max ? s : null;
}

const TYP_SKLAD = ['VKLAD', 'VÝBĚR'];
const TYP_UCET  = ['PŘÍJEM', 'VÝDAJ'];
const VALUTY    = ['USD', 'PESOS'];

// ── "VRÁTIT POSLEDNÍ ZÁPIS ZPĚT" (undo) ─────────────────────────────────────
const LAST_ACTION_FILE = path.join(DATA_DIR, 'last-actions.json');
const UNDO_WINDOW_MS = 10 * 60 * 1000;
function loadLastActions() { try { return JSON.parse(fs.readFileSync(LAST_ACTION_FILE, 'utf8')) || {}; } catch { return {}; } }
function saveLastActions(d) { try { writeJsonAtomic(LAST_ACTION_FILE, d); } catch (e) { console.error('[LAST-ACTION]', e.message); } }
function recordLastAction(icName, sheet, rowIndex, summary) {
  if (!icName || !rowIndex) return;
  const all = loadLastActions();
  all[icName] = { sheet, rowIndex, summary, at: Date.now() };
  saveLastActions(all);
}

app.post('/api/sklad/undo', requireAuth, requireAccess('sklad'), async (req, res) => {
  const all = loadLastActions();
  const rec = all[req.session.icName];
  if (!rec) return res.json({ ok: false, error: 'Není co vracet zpět' });
  if (Date.now() - rec.at > UNDO_WINDOW_MS) {
    delete all[req.session.icName]; saveLastActions(all);
    return res.json({ ok: false, error: 'Poslední akci lze vrátit jen do 10 minut od zápisu' });
  }
  try {
    const smazano = await sheets.deleteRow(rec.sheet, rec.rowIndex);
    if (!smazano) return res.json({ ok: false, error: 'Řádek se nepodařilo najít — možná už byl smazán jinak' });
    delete all[req.session.icName];
    saveLastActions(all);
    discord.notifyAudit(rec.sheet, req.session.icName, req.session.discordUsername, `ZRUŠENO (undo) — ${rec.summary}`).catch(() => {});
    broadcastSSE('skladUpdate', { sekce: 'undo', typ: 'ZRUŠENO', polozka: rec.summary, uzivatel: req.session.icName, cas: sheets.timestamp() });
    res.json({ ok: true });
  } catch (e) {
    console.error('[UNDO]', e.message);
    res.json({ ok: false, error: 'Vrácení zpět se nepodařilo — oprav to prosím ručně v tabulce.' });
  }
});

// ── API — SKLADY ──────────────────────────────────────────────────────────────
app.post('/api/zbrane', requireAuth, requireAccess('sklad'), requireSkladTab('zbrane'), async (req, res) => {
  const { typ, polozka, mnozstvi, kategorie, ucel } = req.body;
  const typUp = (typ || '').toString().toUpperCase();
  const qty = parseInt(mnozstvi);
  const polozkaTrim = (polozka || '').toString().trim();
  const polozkyVse = [...CONFIG.zbrane, ...CONFIG.naboje, ...CONFIG.akce];

  if (!inEnum(typUp, TYP_SKLAD))          return res.json({ ok: false, error: 'Neplatný typ pohybu (VKLAD nebo VÝBĚR)' });
  if (!inList(polozkaTrim, polozkyVse))    return res.json({ ok: false, error: 'Nepovolená položka' });
  if (!isQty(qty))                         return res.json({ ok: false, error: 'Neplatné množství (max 500 ks)' });
  const ucelSafe = ucel ? sanitizeText(ucel) : null;
  if (ucel && ucelSafe === null)           return res.json({ ok: false, error: 'Účel je příliš dlouhý (max 300 znaků)' });

  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;
  const { rowIndex } = await sheets.appendRowTracked('Zbraně', [cas, typUp, polozkaTrim, qty, kategorie, uzivatel, ucelSafe || '-']);
  recordLastAction(uzivatel, 'Zbraně', rowIndex, `${typUp} — ${polozkaTrim} (${qty} ks)`);
  await discord.notifyZbrane(typUp, polozkaTrim, qty, kategorie, uzivatel, ucelSafe, req.session.accessLevel);
  sheets.getStockSummary('Zbraně').then(stav => discord.checkNizkaZasoba('zbrane', polozkaTrim, typUp, qty, stav[polozkaTrim], loadThresholds().zbrane)).catch(() => {});
  checkStockMilestone('zbrane', 'Zbraně').catch(() => {});
  await discord.notifyAudit('Zbraně', uzivatel, discordUser, `${typUp} — ${polozkaTrim} (${qty} ks) [${kategorie}]${ucelSafe ? ' | Účel: ' + ucelSafe : ''}`);
  broadcastSSE('skladUpdate', { sekce: 'zbrane', typ: typUp, polozka: polozkaTrim, qty, uzivatel, cas });
  try { const cnt = db.incrementActionCount(req.session.userId); require('./achievements').checkActionAchievements(req.session.userId, cnt); } catch(e){}
  if (typUp === 'VKLAD') { try { const dcnt = db.incrementDepositCount(req.session.userId); require('./achievements').checkDepositAchievements(req.session.userId, dcnt); } catch(e){} }
  res.json({ ok: true });
});

app.post('/api/weed', requireAuth, requireAccess('sklad'), requireSkladTab('weed'), async (req, res) => {
  const { typ, odruda, mnozstvi } = req.body;
  const typUp = (typ || '').toString().toUpperCase();
  const qty = parseInt(mnozstvi);
  const odruda_trim = (odruda || '').toString().trim();

  if (!inEnum(typUp, TYP_SKLAD))              return res.json({ ok: false, error: 'Neplatný typ pohybu (VKLAD nebo VÝBĚR)' });
  if (!inList(odruda_trim, CONFIG.weedOdrudy)) return res.json({ ok: false, error: 'Nepovolená odrůda' });
  if (!isQty(qty))                             return res.json({ ok: false, error: 'Neplatné množství (max 500 ks)' });

  const ceny = CONFIG.weedCeny[odruda_trim] || { vyroba: 100, prodej: 150 };
  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;
  const { rowIndex } = await sheets.appendRowTracked('Weed', [cas, typUp, odruda_trim, qty, ceny.vyroba, ceny.prodej, uzivatel]);
  recordLastAction(uzivatel, 'Weed', rowIndex, `${typUp} — ${odruda_trim} (${qty} sáčků)`);
  await discord.notifyWeed(typUp, odruda_trim, qty, ceny.vyroba, ceny.prodej, uzivatel, req.session.accessLevel);
  sheets.getStockSummary('Weed').then(stav => discord.checkNizkaZasoba('weed', odruda_trim, typUp, qty, stav[odruda_trim], loadThresholds().weed)).catch(() => {});
  checkStockMilestone('weed', 'Weed').catch(() => {});
  await discord.notifyAudit('Weed', uzivatel, discordUser, `${typUp} — ${odruda_trim} (${qty} ks) | Výroba: ~$${ceny.vyroba * qty} | Prodej: $${ceny.prodej * qty}`);
  broadcastSSE('skladUpdate', { sekce: 'weed', typ: typUp, odruda: odruda_trim, qty, uzivatel, cas });
  try { const cnt = db.incrementActionCount(req.session.userId); require('./achievements').checkActionAchievements(req.session.userId, cnt); } catch(e){}
  if (typUp === 'VKLAD') { try { const dcnt = db.incrementDepositCount(req.session.userId); require('./achievements').checkDepositAchievements(req.session.userId, dcnt); } catch(e){} }
  res.json({ ok: true, celkVyroba: ceny.vyroba * qty, celkProdej: ceny.prodej * qty });
});

// Zvláštní, úmyslně omezená routa: členi (level 3) nemají obecný přístup ke skladu
// ('sklad' vyžaduje level <= 2), ale smí si sami vzít žlutý kanabis. Typ pohybu i
// odrůda jsou napevno dané (jen VÝBĚR žlutého), takže se tím nijak neotvírá zbytek skladu.
app.post('/api/weed/yellow-take', requireAuth, async (req, res) => {
  const { mnozstvi } = req.body;
  const qty = parseInt(mnozstvi);
  const typUp = 'VÝBĚR';
  const odruda_trim = 'Žlutý kanabis';

  if (!isQty(qty)) return res.json({ ok: false, error: 'Neplatné množství (max 500 ks)' });

  const ceny = CONFIG.weedCeny[odruda_trim] || { vyroba: 100, prodej: 150 };
  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;
  const { rowIndex } = await sheets.appendRowTracked('Weed', [cas, typUp, odruda_trim, qty, ceny.vyroba, ceny.prodej, uzivatel]);
  recordLastAction(uzivatel, 'Weed', rowIndex, `${typUp} — ${odruda_trim} (${qty} sáčků)`);
  await discord.notifyWeed(typUp, odruda_trim, qty, ceny.vyroba, ceny.prodej, uzivatel, req.session.accessLevel);
  sheets.getStockSummary('Weed').then(stav => discord.checkNizkaZasoba('weed', odruda_trim, typUp, qty, stav[odruda_trim], loadThresholds().weed)).catch(() => {});
  checkStockMilestone('weed', 'Weed').catch(() => {});
  await discord.notifyAudit('Weed', uzivatel, discordUser, `${typUp} — ${odruda_trim} (${qty} ks) | Výroba: ~$${ceny.vyroba * qty} | Prodej: $${ceny.prodej * qty}`);
  broadcastSSE('skladUpdate', { sekce: 'weed', typ: typUp, odruda: odruda_trim, qty, uzivatel, cas });
  flagNevyrizeno('Žlutý weed', uzivatel, `${qty} sáčků`, cas);
  try { const cnt = db.incrementActionCount(req.session.userId); require('./achievements').checkActionAchievements(req.session.userId, cnt); } catch(e){}
  res.json({ ok: true });
});

app.post('/api/drogy', requireAuth, requireAccess('sklad'), requireSkladTab('drogy'), async (req, res) => {
  const { typ, droga, mnozstvi } = req.body;
  const typUp = (typ || '').toString().toUpperCase();
  const qty = parseInt(mnozstvi);
  const drogaTrim = (droga || '').toString().trim();

  if (!inEnum(typUp, TYP_SKLAD))              return res.json({ ok: false, error: 'Neplatný typ pohybu (VKLAD nebo VÝBĚR)' });
  if (!inList(drogaTrim, CONFIG.drogyTypy))    return res.json({ ok: false, error: 'Nepovolená droga' });
  if (!isQty(qty))                             return res.json({ ok: false, error: 'Neplatné množství (max 500 ks)' });

  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;
  const { rowIndex } = await sheets.appendRowTracked('Drogy', [cas, typUp, drogaTrim, qty, '-', '-', uzivatel]);
  recordLastAction(uzivatel, 'Drogy', rowIndex, `${typUp} — ${drogaTrim} (${qty} sáčků)`);
  await discord.notifyDrogy(typUp, drogaTrim, qty, undefined, undefined, uzivatel, req.session.accessLevel);
  sheets.getStockSummary('Drogy').then(stav => discord.checkNizkaZasoba('drogy', drogaTrim, typUp, qty, stav[drogaTrim], loadThresholds().drogy)).catch(() => {});
  checkStockMilestone('drogy', 'Drogy').catch(() => {});
  await discord.notifyAudit('Drogy', uzivatel, discordUser, `${typUp} — ${drogaTrim} (${qty} ks)`);
  broadcastSSE('skladUpdate', { sekce: 'drogy', typ: typUp, droga: drogaTrim, qty, uzivatel, cas });
  try { const cnt = db.incrementActionCount(req.session.userId); require('./achievements').checkActionAchievements(req.session.userId, cnt); } catch(e){}
  if (typUp === 'VKLAD') { try { const dcnt = db.incrementDepositCount(req.session.userId); require('./achievements').checkDepositAchievements(req.session.userId, dcnt); } catch(e){} }
  res.json({ ok: true });
});

app.post('/api/ucet', requireAuth, requireAccess('sklad'), async (req, res) => {
  const { typ, castka, valuta, poznamka } = req.body;
  const typUp = (typ || '').toString().toUpperCase();
  const amount = parseFloat(castka);
  const valutaUp = (valuta || '').toString().toUpperCase();
  const poznamkaSafe = sanitizeText(poznamka);

  if (!inEnum(typUp, TYP_UCET))          return res.json({ ok: false, error: 'Neplatný typ pohybu (PŘÍJEM nebo VÝDAJ)' });
  if (!isAmount(amount))                  return res.json({ ok: false, error: 'Neplatná částka (max 1 000 000)' });
  if (!inEnum(valutaUp, VALUTY))          return res.json({ ok: false, error: 'Neplatná valuta (USD nebo PESOS)' });
  if (!poznamkaSafe)                      return res.json({ ok: false, error: 'Poznámka je povinná (max 300 znaků)' });

  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;
  await sheets.appendRow('Účetnictví', [cas, typUp, amount, valutaUp, poznamkaSafe, uzivatel]);
  await discord.notifyUcet(typUp, amount, valutaUp, poznamkaSafe, uzivatel);
  checkPenizeMilestone().catch(() => {});
  await discord.notifyAudit('Účetnictví', uzivatel, discordUser, `${typUp} — ${valutaUp === 'USD' ? 'SAD ' : '₱'}${amount} | ${poznamkaSafe}`);
  broadcastSSE('ucetUpdate', { typ: typUp, castka: amount, valuta: valutaUp, poznamka: poznamkaSafe, uzivatel, cas });
  res.json({ ok: true });
});

app.post('/api/chemky', requireAuth, requireAccess('sklad'), requireSkladTab('chemky'), async (req, res) => {
  const { typ, chemikalie, mnozstvi, cenaZdroj, cenaVlastni, cenaVlastniMena } = req.body;
  const typUp = (typ || '').toString().toUpperCase();
  const qty = parseInt(mnozstvi);
  const chemikalieTrim = (chemikalie || '').toString().trim();

  if (!inEnum(typUp, TYP_SKLAD))                        return res.json({ ok: false, error: 'Neplatný typ pohybu (VKLAD nebo VÝBĚR)' });
  if (!inList(chemikalieTrim, CONFIG.chemkyTypy))        return res.json({ ok: false, error: 'Nepovolená chemikálie' });
  if (!isQty(qty))                                       return res.json({ ok: false, error: 'Neplatné množství (max 500 ks)' });

  // ── VOLITELNÝ ODEČET Z ÚČTU PŘI NÁKUPU (VKLADU) ─────────────────────────
  // Člen si při vkladu může vybrat, jestli se má za nakoupenou chemikálii
  // rovnou strhnout částka z hlavního účtu — buď dle "ceny z varny" (server
  // si částku dopočítá SÁM z CHEMKY_CENY, klientovu matematiku nikdy
  // nepřebírá), nebo "vlastní cenou" (člen zadá reálně zaplacenou částku,
  // stejně jako u běžného ručního výdaje v Účetnictví). Bez volby (cenaZdroj
  // chybí/'zadna', nebo typ VÝBĚR) se chová přesně jako dřív — žádný zápis
  // do Účetnictví.
  let ucetZapis = null;
  const zdroj = (cenaZdroj || '').toString();
  if (typUp === 'VKLAD' && (zdroj === 'vyrobni' || zdroj === 'vlastni')) {
    if (zdroj === 'vyrobni') {
      const cenik = CHEMKY_CENY[chemikalieTrim];
      if (!cenik) return res.json({ ok: false, error: 'Pro tuto chemikálii není v ceníku z varny žádná cena — zvol vlastní cenu.' });
      ucetZapis = { castka: Math.round(cenik.cena * qty * 100) / 100, valuta: cenik.mena === 'sad' ? 'USD' : 'PESOS', popis: 'cena z varny' };
    } else {
      const castkaVlastni = parseFloat(cenaVlastni);
      if (!isAmount(castkaVlastni)) return res.json({ ok: false, error: 'Vyplň platnou vlastní cenu nákupu' });
      const valutaVlastni = (cenaVlastniMena || '').toString().toUpperCase();
      if (!inEnum(valutaVlastni, VALUTY)) return res.json({ ok: false, error: 'Neplatná měna vlastní ceny' });
      ucetZapis = { castka: castkaVlastni, valuta: valutaVlastni, popis: 'vlastní cena' };
    }
  }

  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;
  const { rowIndex } = await sheets.appendRowTracked('Chemky', [cas, typUp, chemikalieTrim, qty, uzivatel]);
  recordLastAction(uzivatel, 'Chemky', rowIndex, `${typUp} — ${chemikalieTrim} (${qty} ks)`);
  await discord.notifyChemky(typUp, chemikalieTrim, qty, uzivatel, req.session.accessLevel);
  sheets.getStockSummary('Chemky').then(stav => discord.checkNizkaZasoba('chemky', chemikalieTrim, typUp, qty, stav[chemikalieTrim], loadThresholds().chemky)).catch(() => {});
  checkStockMilestone('chemky', 'Chemky').catch(() => {});
  await discord.notifyAudit('Chemky', uzivatel, discordUser, `${typUp} — ${chemikalieTrim} (${qty} ks)`);
  broadcastSSE('skladUpdate', { sekce: 'chemky', typ: typUp, chemikalie: chemikalieTrim, qty, uzivatel, cas });
  try { const cnt = db.incrementActionCount(req.session.userId); require('./achievements').checkActionAchievements(req.session.userId, cnt); } catch(e){}
  if (typUp === 'VKLAD') { try { const dcnt = db.incrementDepositCount(req.session.userId); require('./achievements').checkDepositAchievements(req.session.userId, dcnt); } catch(e){} }

  if (ucetZapis) {
    const poznamka = `Nákup chemikálie — ${chemikalieTrim} (${qty} ks) [${ucetZapis.popis}]`;
    try {
      await sheets.appendRow('Účetnictví', [cas, 'VÝDAJ', ucetZapis.castka, ucetZapis.valuta, poznamka, uzivatel]);
      await discord.notifyUcet('VÝDAJ', ucetZapis.castka, ucetZapis.valuta, poznamka, uzivatel);
      checkPenizeMilestone().catch(() => {});
      await discord.notifyAudit('Účetnictví', uzivatel, discordUser, `VÝDAJ — ${ucetZapis.valuta === 'USD' ? 'SAD ' : '₱'}${ucetZapis.castka} | ${poznamka}`);
      broadcastSSE('ucetUpdate', { typ: 'VÝDAJ', castka: ucetZapis.castka, valuta: ucetZapis.valuta, poznamka, uzivatel, cas });
    } catch (e) {
      console.error('[CHEMKY NÁKUP — ÚČETNICTVÍ]', e.message);
      return res.json({ ok: true, ucetChyba: 'Chemikálie byla zapsána do skladu, ale odečet z účtu se nepodařil — dopiš ho prosím ručně do Účetnictví.' });
    }
    return res.json({ ok: true, ucetZapis: { castka: ucetZapis.castka, valuta: ucetZapis.valuta } });
  }

  res.json({ ok: true });
});

// ── API — VÝROBA (várky Metamfetaminu) ──────────────────────────────────────
// Server nikdy nedůvěřuje počtu várek/surovin poslanému z klienta — vždy si
// sám ověří AKTUÁLNÍ stav skladu chemikálií a sám dopočítá odečet i výstup,
// stejně jako u ostatních skladových zápisů. Odečet surovin a přírůstek
// hotového produktu (Metamfetamin) se zapíší v jednom požadavku, ať sklad
// nikdy neskončí v mezistavu (suroviny pryč, produkt nikde).
app.post('/api/vyroba/potvrdit', requireAuth, requireAccess('sklad'), requireSkladTab('vyroba'), async (req, res) => {
  const batches = parseInt(req.body.batches);
  if (!Number.isInteger(batches) || batches < 1 || batches > 50) {
    return res.json({ ok: false, error: 'Neplatný počet várek (1–50)' });
  }

  // Skutečné vyrobené množství teď zapisuje sám člen (dřív se natvrdo
  // počítalo jako batches × METH_RECIPE.yieldPerBatch = fixních 150 ks na
  // várku) — reálný výtěžek z vaření kolísá. Pole je povinné a server si
  // ho ověří stejně přísně jako počet várek; pokud klient množství vůbec
  // nepošle (starší verze frontendu), spadne to na starý výchozí výpočet
  // jako záchrannou síť, ať se nic nerozbije.
  let vyrobenoQty = req.body.vyrobenoQty === undefined ? undefined : parseInt(req.body.vyrobenoQty);
  if (vyrobenoQty === undefined) {
    vyrobenoQty = batches * METH_RECIPE.yieldPerBatch;
  } else if (!Number.isInteger(vyrobenoQty) || vyrobenoQty < 1 || vyrobenoQty > batches * 1000) {
    return res.json({ ok: false, error: `Neplatné vyrobené množství — zadej počet kusů, které z ${batches} ${batches === 1 ? 'várky' : 'várek'} skutečně vzniklo.` });
  }

  const stavChemky = await sheets.getStockSummary('Chemky').catch(() => ({}));
  const chybi = [];
  Object.entries(METH_RECIPE.rawPerBatch).forEach(([item, qtyPerBatch]) => {
    const potreba = qtyPerBatch * batches;
    const maSklad = stavChemky[item] || 0;
    if (maSklad < potreba) chybi.push(`${item} (chybí ${potreba - maSklad} ks)`);
  });
  if (chybi.length) {
    return res.json({ ok: false, error: `Na skladě nejsou potřebné suroviny: ${chybi.join(', ')}` });
  }

  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;

  // Odečet surovin — jeden hromadný zápis (buď se zapíšou všechny řádky, nebo žádný)
  const chemRows = Object.entries(METH_RECIPE.rawPerBatch).map(([item, qtyPerBatch]) =>
    [cas, 'VÝBĚR', item, qtyPerBatch * batches, uzivatel]
  );
  try {
    await sheets.appendRows('Chemky', chemRows);
  } catch (e) {
    console.error('[VYROBA]', e.message);
    return res.json({ ok: false, error: 'Zápis do skladu chemikálií selhal, žádná surovina nebyla odečtena — zkus to znovu.' });
  }

  // Přírůstek hotového produktu — vyrobenoQty už je ověřené výše (buď
  // ručně zadané členem, nebo záchranný fallback ze starého receptu).
  try {
    await sheets.appendRow('Drogy', [cas, 'VKLAD', METH_RECIPE.outputItem, vyrobenoQty, '-', '-', uzivatel]);
  } catch (e) {
    console.error('[VYROBA]', e.message);
    await discord.notifyAudit('Chemky', uzivatel, discordUser, `VÝBĚR (VÝROBA ×${batches}) — suroviny byly odečteny, ale zápis výstupu (${METH_RECIPE.outputItem}) selhal — dopiš ručně do tabulky Drogy!`).catch(() => {});
    return res.json({ ok: false, error: 'Suroviny byly odečteny, ale zápis vyrobeného množství selhal — nahlas to vedení a dopiš ručně do tabulky Drogy.' });
  }

  const spotrebovano = {};
  Object.entries(METH_RECIPE.rawPerBatch).forEach(([item, qtyPerBatch]) => { spotrebovano[item] = qtyPerBatch * batches; });
  const shrnutiSurovin = Object.entries(spotrebovano).map(([item, q]) => `${item} (${q} ks)`).join(', ');

  await discord.notifyAudit('Chemky', uzivatel, discordUser, `VÝBĚR (VÝROBA ×${batches} várek) — ${shrnutiSurovin}`);
  await discord.notifyAudit('Drogy', uzivatel, discordUser, `VKLAD (VÝROBA) — ${METH_RECIPE.outputItem} (${vyrobenoQty} ks)`);
  discord.notifyVyroba(batches, spotrebovano, METH_RECIPE.outputItem, vyrobenoQty, uzivatel, req.session.accessLevel).catch(() => {});

  sheets.getStockSummary('Chemky').then(stav => {
    Object.entries(spotrebovano).forEach(([item, qty]) => {
      discord.checkNizkaZasoba('chemky', item, 'VÝBĚR', qty, stav[item], loadThresholds().chemky).catch(() => {});
    });
  }).catch(() => {});
  checkStockMilestone('drogy', 'Drogy').catch(() => {});

  broadcastSSE('skladUpdate', { sekce: 'vyroba', typ: 'VÝROBA', polozka: `${METH_RECIPE.outputItem} (×${batches} várek)`, qty: vyrobenoQty, uzivatel, cas });
  try { const cnt = db.incrementActionCount(req.session.userId); require('./achievements').checkActionAchievements(req.session.userId, cnt); } catch (e) {}

  res.json({ ok: true, batches, vyrobenoQty, outputItem: METH_RECIPE.outputItem, spotrebovano });
});

// ── API — SMĚNÁRNA ──
app.post('/api/smena', requireAuth, requireAccess('sklad'), requireSkladTab('smena'), async (req, res) => {
  const { smer, castka } = req.body;
  const smerOk = (smer || '').toString().trim();
  const amount = parseFloat(castka);

  if (!['usd_to_pesos', 'pesos_to_usd'].includes(smerOk)) return res.json({ ok: false, error: 'Neplatný směr směny' });
  if (!isAmount(amount)) return res.json({ ok: false, error: 'Neplatná částka (max 1 000 000)' });

  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;

  const zValuta = smerOk === 'usd_to_pesos' ? 'USD' : 'PESOS';
  const naValuta = smerOk === 'usd_to_pesos' ? 'PESOS' : 'USD';
  const poznamka = `Směna 1:1 — ${zValuta === 'USD' ? 'SAD' : 'Pesos'} → ${naValuta === 'USD' ? 'SAD' : 'Pesos'}`;

  await sheets.appendRow('Účetnictví', [cas, 'VÝDAJ', amount, zValuta, poznamka, uzivatel]);
  await sheets.appendRow('Účetnictví', [cas, 'PŘÍJEM', amount, naValuta, poznamka, uzivatel]);

  await discord.notifySmena(smerOk, amount, amount, uzivatel);
  checkPenizeMilestone().catch(() => {});
  await discord.notifyAudit('Účetnictví', uzivatel, discordUser, `SMĚNA — ${poznamka} | ${zValuta === 'USD' ? '$' : '₱'}${amount} → ${naValuta === 'USD' ? '$' : '₱'}${amount}`);
  broadcastSSE('ucetUpdate', { typ: 'SMĚNA', castka: amount, valuta: zValuta, poznamka, uzivatel, cas });

  res.json({ ok: true, zValuta, naValuta, castka: amount });
});

// ── API — BULK SKLAD ──
const BULK_SEKCE = {
  zbrane: { sheet: 'Zbraně', allowedList: () => [...CONFIG.zbrane, ...CONFIG.naboje, ...CONFIG.akce] },
  weed:   { sheet: 'Weed',   allowedList: () => CONFIG.weedOdrudy },
  drogy:  { sheet: 'Drogy',  allowedList: () => CONFIG.drogyTypy },
  chemky: { sheet: 'Chemky', allowedList: () => CONFIG.chemkyTypy },
};

app.post('/api/sklad/bulk', requireAuth, requireAccess('sklad'), async (req, res) => {
  const { sekce, typ, items } = req.body;
  const cfg = BULK_SEKCE[sekce];
  if (!cfg) return res.json({ ok: false, error: 'Neplatná sekce skladu' });
  if (!canAccessSkladTab(req.session.accessLevel || 3, req.session.department, sekce)) {
    return res.status(403).json({ ok: false, error: 'Tvoje oddělení nemá k této sekci skladu přístup' });
  }

  const typUp = (typ || '').toString().toUpperCase();
  if (!inEnum(typUp, TYP_SKLAD)) return res.json({ ok: false, error: 'Neplatný typ pohybu (VKLAD nebo VÝBĚR)' });

  if (!Array.isArray(items) || !items.length) return res.json({ ok: false, error: 'Žádné položky k zápisu' });
  if (items.length > 30) return res.json({ ok: false, error: 'Max 30 položek najednou' });

  const allowed = cfg.allowedList();
  const validated = [];
  for (const it of items) {
    const polozka = (it.polozka || '').toString().trim();
    const qty = parseInt(it.mnozstvi);
    if (!inList(polozka, allowed)) return res.json({ ok: false, error: `Nepovolená položka: ${polozka}` });
    if (!isQty(qty) && !(sekce === 'chemky' && qty > 0 && qty <= 5000)) return res.json({ ok: false, error: `Neplatné množství u položky ${polozka}` });
    let ucelSafe = null;
    if (sekce === 'zbrane' && it.ucel) {
      ucelSafe = sanitizeText(it.ucel);
      if (ucelSafe === null) return res.json({ ok: false, error: `Účel je příliš dlouhý u položky ${polozka}` });
    }
    let nakup = null;
    if (sekce === 'chemky' && typUp === 'VKLAD' && it.cenaZdroj === 'vyrobni') {
      const c = CHEMKY_CENY[polozka];
      if (!c) return res.json({ ok: false, error: `${polozka} nemá cenu z varny — zadej vlastní` });
      nakup = { castka: Math.round(c.cena * qty * 100) / 100, valuta: c.mena === 'sad' ? 'USD' : 'PESOS' };
    } else if (sekce === 'chemky' && typUp === 'VKLAD' && it.cenaZdroj === 'vlastni') {
      const castka = parseFloat(it.cenaVlastni), valuta = String(it.cenaVlastniMena || '').toUpperCase();
      if (!isAmount(castka, 50_000_000) || !inEnum(valuta, VALUTY)) return res.json({ ok: false, error: `Neplatná cena u položky ${polozka}` });
      nakup = { castka, valuta };
    }
    validated.push({ nakup, polozka, qty, kategorie: it.kategorie || null, ucel: ucelSafe });
  }

  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;

  const rows = validated.map(v => {
    if (sekce === 'zbrane') return [cas, typUp, v.polozka, v.qty, v.kategorie || '?', uzivatel, v.ucel || '-'];
    if (sekce === 'weed') { const ceny = CONFIG.weedCeny[v.polozka] || { vyroba: 100, prodej: 150 }; return [cas, typUp, v.polozka, v.qty, ceny.vyroba, ceny.prodej, uzivatel]; }
    if (sekce === 'drogy') return [cas, typUp, v.polozka, v.qty, '-', '-', uzivatel];
    if (sekce === 'chemky') return [cas, typUp, v.polozka, v.qty, uzivatel];
    return null;
  }).filter(Boolean);

  try {
    await sheets.appendRows(cfg.sheet, rows);
  } catch (e) {
    console.error('[BULK SKLAD]', e.message);
    return res.json({ ok: false, error: 'Zápis do tabulky selhal, žádná položka nebyla uložena.' });
  }

  const shrnuti = validated.map(v => `${v.polozka} (${v.qty} ks)`).join(', ');
  // Jeden výdaj za každou měnu
  const soucty = {};
  validated.forEach(v => { if (v.nakup) soucty[v.nakup.valuta] = (soucty[v.nakup.valuta] || 0) + v.nakup.castka; });
  let ucetChyba;
  for (const [valuta, suma] of Object.entries(soucty)) {
    const castka = Math.round(suma * 100) / 100;
    const poznamka = `Hromadný nákup chemikálií — ${validated.filter(v => v.nakup?.valuta === valuta).map(v => `${v.polozka} ×${v.qty}`).join(', ')}`;
    try {
      await sheets.appendRow('Účetnictví', [cas, 'VÝDAJ', castka, valuta, poznamka, uzivatel]);
    } catch (e) {
      console.error('[BULK NÁKUP]', e.message);
      ucetChyba = 'Sklad je zapsaný, ale odečet z účtu selhal — dopiš ho ručně.';
      continue;
    }
    await discord.notifyUcet('VÝDAJ', castka, valuta, poznamka, uzivatel).catch(() => {});
    broadcastSSE('ucetUpdate', { typ: 'VÝDAJ', castka, valuta, poznamka, uzivatel, cas });
  }
  const odpovez = res.json.bind(res);
  res.json = d => odpovez(ucetChyba ? { ...d, ucetChyba } : d);

  await discord.notifyBulkSklad(sekce, typUp, validated, uzivatel);
  await discord.notifyAudit(cfg.sheet, uzivatel, discordUser, `${typUp} (HROMADNĚ ×${validated.length}) — ${shrnuti}`);
  broadcastSSE('skladUpdate', { sekce, typ: typUp, polozka: `${validated.length} položek`, qty: validated.reduce((a,v)=>a+v.qty,0), uzivatel, cas });
  try { const cnt = db.incrementActionCount(req.session.userId); require('./achievements').checkActionAchievements(req.session.userId, cnt); } catch(e){}
  if (typUp === 'VKLAD') {
    try {
      const ach = require('./achievements');
      validated.forEach(() => { const dcnt = db.incrementDepositCount(req.session.userId); ach.checkDepositAchievements(req.session.userId, dcnt); });
    } catch(e){}
  }

  res.json({ ok: true, count: validated.length });
});

// ── API — SKLAD SOUHRN (pro tichý JS refresh místo location.reload()) ───────
async function buildSkladSummary() {
  const [zbrane, weed, drogy, chemky, ucet, recentUcet] = await Promise.all([
    sheets.getStockSummary('Zbraně').catch(() => ({})),
    sheets.getStockSummary('Weed').catch(() => ({})),
    sheets.getStockSummary('Drogy').catch(() => ({})),
    sheets.getStockSummary('Chemky').catch(() => ({})),
    sheets.getAccountingSummary().catch(() => ({ usd: 0, pesos: 0 })),
    sheets.getRecentRows('Účetnictví', 5).catch(() => []),
  ]);
  return { zbrane, weed, drogy, chemky, ucet, recentUcet };
}
app.get('/api/sklad/summary', requireAuth, async (req, res) => {
  try { res.json({ ok: true, ...(await buildSkladSummary()) }); }
  catch (e) { res.json({ ok: false, error: e.message }); }
});

// ── API — CENÍK ──
app.get('/api/cenik', requireAuth, (req, res) => {
  res.json({ ok: true, cenik: loadCenik() });
});
app.put('/api/cenik', requireAuth, requireAccess('sklad'), (req, res) => {
  if (!canManageCenik(req.session.accessLevel, req.session.department)) return res.status(403).json({ ok: false, error: 'Ceník smí upravovat jen Founder/Council nebo Head of Financials' });
  const { categories } = req.body;
  if (!Array.isArray(categories)) return res.json({ ok: false, error: 'Neplatná data ceníku' });
  const clean = categories.map(cat => ({
    id: sanitizeText(cat.id, 40) || 'kategorie',
    label: sanitizeText(cat.label, 80) || 'Kategorie',
    rows: (Array.isArray(cat.rows) ? cat.rows : [])
      .map(r => ({ label: sanitizeText(r.label, 100), cena: sanitizeText(r.cena, 60) }))
      .filter(r => r.label),
  }));
  const data = { categories: clean, updatedAt: new Date().toISOString(), updatedBy: req.session.icName };
  saveCenik(data);
  broadcastSSE('cenikUpdate', {});
  res.json({ ok: true });
});

// ── API — KATALOG POLOŽEK SKLADU ──
app.get('/api/sklad/katalog', requireAuth, requireAccess('sklad'), (req, res) => {
  res.json({ ok: true, katalog: loadKatalog() });
});
app.post('/api/sklad/katalog', requireAuth, requireAccess('sklad'), (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Přidávat položky smí jen Founder/Council' });
  let { kategorie, polozka } = req.body;
  polozka = sanitizeText(polozka, 60);
  const cfgKey = KATALOG_TO_CONFIG_KEY[kategorie];
  if (!cfgKey) return res.json({ ok: false, error: 'Neplatná kategorie' });
  if (!polozka) return res.json({ ok: false, error: 'Vyplň název položky' });
  if (CONFIG[cfgKey].includes(polozka)) return res.json({ ok: false, error: 'Tato položka už existuje' });
  const kat = loadKatalog();
  kat[kategorie].push(polozka);
  saveKatalog(kat);
  CONFIG[cfgKey].push(polozka);
  broadcastSSE('katalogUpdate', {});
  res.json({ ok: true, katalog: kat });
});
app.put('/api/sklad/katalog', requireAuth, requireAccess('sklad'), (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Upravovat položky smí jen Founder/Council' });
  let { kategorie, stara, nova } = req.body;
  nova = sanitizeText(nova, 60);
  stara = (stara || '').toString().trim();
  const cfgKey = KATALOG_TO_CONFIG_KEY[kategorie];
  if (!cfgKey) return res.json({ ok: false, error: 'Neplatná kategorie' });
  if (!nova) return res.json({ ok: false, error: 'Vyplň nový název položky' });
  const kat = loadKatalog();
  const idx = (kat[kategorie] || []).indexOf(stara);
  if (idx === -1) return res.json({ ok: false, error: 'Položku lze upravit, jen pokud byla přidána přes katalog' });
  if (kat[kategorie].includes(nova)) return res.json({ ok: false, error: 'Tato položka už existuje' });
  kat[kategorie][idx] = nova;
  saveKatalog(kat);
  const cfgIdx = CONFIG[cfgKey].indexOf(stara);
  if (cfgIdx !== -1) CONFIG[cfgKey][cfgIdx] = nova;
  else CONFIG[cfgKey].push(nova);
  broadcastSSE('katalogUpdate', {});
  res.json({ ok: true, katalog: kat });
});
app.delete('/api/sklad/katalog', requireAuth, requireAccess('sklad'), (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Odebírat položky smí jen Founder/Council' });
  let { kategorie, polozka } = req.body;
  polozka = (polozka || '').toString().trim();
  const cfgKey = KATALOG_TO_CONFIG_KEY[kategorie];
  if (!cfgKey) return res.json({ ok: false, error: 'Neplatná kategorie' });
  const kat = loadKatalog();
  if (!kat[kategorie].includes(polozka)) return res.json({ ok: false, error: 'Položku lze odebrat, jen pokud byla přidána přes katalog' });
  kat[kategorie] = kat[kategorie].filter(p => p !== polozka);
  saveKatalog(kat);
  CONFIG[cfgKey] = CONFIG[cfgKey].filter(p => p !== polozka);
  broadcastSSE('katalogUpdate', {});
  res.json({ ok: true, katalog: kat });
});

// ── API — NEJPOUŽÍVANĚJŠÍ POLOŽKY DANÉHO ČLENA (rychlé vyplnění formuláře) ──
app.get('/api/sklad/moje-oblibene', requireAuth, requireAccess('sklad'), async (req, res) => {
  try {
    const [zbraneRows, weedRows, drogyRows, chemkyRows] = await Promise.all([
      sheets.getRows('Zbraně').catch(() => []),
      sheets.getRows('Weed').catch(() => []),
      sheets.getRows('Drogy').catch(() => []),
      sheets.getRows('Chemky').catch(() => []),
    ]);
    const allUsers = db.prepare('SELECT * FROM users').all();
    const { map: nameMap } = buildNameMap(allUsers);
    const norm = (n) => normalizeName(n, nameMap);
    const me = req.session.icName;

    const tally = { zbrane: {}, weed: {}, drogy: {}, chemky: {} };
    const bump = (bucket, item, qty) => { if (!item) return; bucket[item] = (bucket[item] || 0) + qty; };

    for (let i = 1; i < zbraneRows.length; i++) {
      const r = zbraneRows[i]; if (norm(r[5]) !== me) continue;
      bump(tally.zbrane, r[2], parseInt(r[3]) || 0);
    }
    for (let i = 1; i < weedRows.length; i++) {
      const r = weedRows[i]; const u = (r[6] && isNaN(r[6])) ? r[6] : (r[7] || r[6]);
      if (norm(u) !== me) continue;
      bump(tally.weed, r[2], parseInt(r[3]) || 0);
    }
    for (let i = 1; i < drogyRows.length; i++) {
      const r = drogyRows[i]; const u = (r[6] && isNaN(r[6])) ? r[6] : (r[7] || r[6]);
      if (norm(u) !== me) continue;
      bump(tally.drogy, r[2], parseInt(r[3]) || 0);
    }
    for (let i = 1; i < chemkyRows.length; i++) {
      const r = chemkyRows[i]; if (norm(r[4]) !== me) continue;
      bump(tally.chemky, r[2], parseInt(r[3]) || 0);
    }

    const top = (obj, n = 5) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n).map(([item]) => item);
    res.json({ ok: true, zbrane: top(tally.zbrane), weed: top(tally.weed), drogy: top(tally.drogy), chemky: top(tally.chemky) });
  } catch (e) {
    res.json({ ok: false, zbrane: [], weed: [], drogy: [], chemky: [] });
  }
});

// ── API — WEED SÁZENÍ ──
app.get('/api/weed-timers', requireAuth, (req, res) => {
  const timers = loadWeedTimers().sort((a, b) => a.endsAt - b.endsAt);
  res.json({ ok: true, timers, now: Date.now(), growMs: WEED_PLANT.growMs });
});

app.post('/api/weed-timers', requireAuth, (req, res) => {
  let { icName, postal, plants } = req.body;
  icName = (icName || '').toString().trim();
  postal = (postal || '').toString().trim();
  const pocet = Math.max(1, parseInt(plants) || 1);
  if (!icName) return res.json({ ok: false, error: 'Vyplň IC jméno' });
  if (!/^\d{4}$/.test(postal)) return res.json({ ok: false, error: 'Postal musí být 4 číslice' });

  const now = Date.now();
  const timer = {
    id: `${now}-${Math.floor((now % 100000))}-${(loadWeedTimers().length + 1)}`,
    icName,
    postal,
    plants: pocet,
    startedAt: now,
    endsAt: now + WEED_PLANT.growMs,
    createdBy: req.session.icName,
  };
  const timers = loadWeedTimers();
  timers.push(timer);
  saveWeedTimers(timers);
  broadcastSSE('weedTimer', { action: 'add', timer });
  res.json({ ok: true, timer });
});

app.post('/api/weed-timers/remove', requireAuth, (req, res) => {
  const { id } = req.body;
  let timers = loadWeedTimers();
  const timer = timers.find(t => t.id === id);
  if (!timer) return res.json({ ok: false, error: 'Odpočet nenalezen' });
  const isOwner = timer.createdBy === req.session.icName;
  const isAdmin = req.session.accessLevel === 1;
  if (!isOwner && !isAdmin) return res.status(403).json({ ok: false, error: 'Smazat odpočet smí jen ten, kdo ho založil, nebo vedení' });
  timers = timers.filter(t => t.id !== id);
  saveWeedTimers(timers);
  broadcastSSE('weedTimer', { action: 'remove', id });
  res.json({ ok: true });
});

// ── API — GARÁŽ ──
app.get('/api/garage', requireAuth, (req, res) => {
  let cars = loadGarage().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (req.session.scope === 'legal') cars = cars.filter(c => c.verejne === true);   // Legál vidí jen veřejné vozy
  res.json({ ok: true, cars });
});

// Karty pro bota (inventura, přehled skladu)
require('./karta-api')(app);

app.get('/api/bot/cenik', (req, res) => {
  const key = req.headers['x-bot-key'];
  if (!key || key !== process.env.BOT_API_KEY) {
    return res.status(401).json({ ok: false, error: 'Neautorizováno' });
  }
  res.json({ ok: true, cenik: loadCenik() });
});

app.get('/api/bot/garage', (req, res) => {
  const key = req.headers['x-bot-key'];
  if (!key || key !== process.env.BOT_API_KEY) {
    return res.status(401).json({ ok: false, error: 'Neautorizováno' });
  }
  const cars = loadGarage().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  res.json({ ok: true, cars });
});

app.post('/api/garage', requireAuth, async (req, res) => {
  let { spz, nazev, cena, kupil, ucel, image } = req.body;
  const ucelRaw = ucel;
  spz = sanitizeText(spz, 12);
  nazev = sanitizeText(nazev, 80);
  ucel = ucelRaw ? sanitizeText(ucelRaw, 400) : null;
  kupil = sanitizeText(kupil, 80) || req.session.icName;
  const cenaNum = parseFloat(cena);

  if (!spz) return res.json({ ok: false, error: 'Vyplň SPZ vozu (max 12 znaků)' });
  if (!nazev) return res.json({ ok: false, error: 'Vyplň název / model vozu' });
  if (!isAmount(cenaNum, 50_000_000)) return res.json({ ok: false, error: 'Neplatná cena v SAD' });
  if (ucelRaw && !ucel) return res.json({ ok: false, error: 'Účel je příliš dlouhý (max 400 znaků)' });

  const imagePath = await saveGarageImage(image, null);

  const cars = loadGarage();
  const car = {
    id: `car_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
    spz: spz.toUpperCase(),
    nazev,
    cena: cenaNum,
    kupil,
    ucel: ucel || '',
    image: imagePath,
    verejne: req.body.verejne === true,
    pridal: req.session.icName,
    createdAt: Date.now(),
    createdAtText: sheets.timestamp ? sheets.timestamp() : new Date().toLocaleString('cs-CZ'),
  };
  cars.push(car);
  saveGarage(cars);
  broadcastSSE('garageUpdate', { action: 'add', car: { spz: car.spz, nazev: car.nazev } });

  const imageUrl = car.image ? `${req.protocol}://${req.get('host')}${car.image}` : null;
  discord.notifyGarage(car, req.session.icName, req.session.discordUsername, imageUrl)
    .catch(e => console.error('[DISCORD GARAGE]', e.message));

  res.json({ ok: true, car });
});

app.put('/api/garage/:id', requireAuth, async (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Úpravu vozidel smí provádět jen Founder/Council' });
  const cars = loadGarage();
  const car = cars.find(c => c.id === req.params.id);
  if (!car) return res.json({ ok: false, error: 'Vůz nenalezen' });

  let { spz, nazev, cena, kupil, ucel, image } = req.body;
  spz = sanitizeText(spz, 12);
  nazev = sanitizeText(nazev, 80);
  ucel = ucel != null ? sanitizeText(ucel, 400) : '';
  kupil = sanitizeText(kupil, 80);
  const cenaNum = parseFloat(cena);

  if (!spz) return res.json({ ok: false, error: 'Vyplň SPZ vozu (max 12 znaků)' });
  if (!nazev) return res.json({ ok: false, error: 'Vyplň název / model vozu' });
  if (!isAmount(cenaNum, 50_000_000)) return res.json({ ok: false, error: 'Neplatná cena v SAD' });

  car.spz = spz.toUpperCase();
  car.nazev = nazev;
  car.cena = cenaNum;
  car.kupil = kupil || car.kupil;
  car.ucel = ucel || '';
  if (req.body.verejne !== undefined) car.verejne = req.body.verejne === true;
  if (image) car.image = await saveGarageImage(image, car.image);
  else if (image === '') {
    if (car.image && car.image.startsWith('/garage-uploads/')) {
      fs.unlink(path.join(GARAGE_UPLOADS_DIR, path.basename(car.image)), () => {});
    }
    car.image = null;
  }
  car.updatedAt = Date.now();

  saveGarage(cars);
  broadcastSSE('garageUpdate', { action: 'edit', car: { spz: car.spz, nazev: car.nazev } });
  res.json({ ok: true, car });
});

app.delete('/api/garage/:id', requireAuth, (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Mazání vozidel smí provádět jen Founder/Council' });
  let cars = loadGarage();
  const car = cars.find(c => c.id === req.params.id);
  if (!car) return res.json({ ok: false, error: 'Vůz nenalezen' });
  if (car.image && car.image.startsWith('/garage-uploads/')) {
    fs.unlink(path.join(GARAGE_UPLOADS_DIR, path.basename(car.image)), () => {});
  }
  cars = cars.filter(c => c.id !== req.params.id);
  saveGarage(cars);
  broadcastSSE('garageUpdate', { action: 'remove', id: req.params.id });
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════
// NEMOVITOSTI
// ══════════════════════════════════════════════════════════════════════
const NEMOVITOSTI_FILE = path.join(DATA_DIR, 'nemovitosti.json');
const NEMOVITOSTI_UPLOADS_DIR = path.join(DATA_DIR, 'nemovitosti-uploads');
if (!fs.existsSync(NEMOVITOSTI_UPLOADS_DIR)) { try { fs.mkdirSync(NEMOVITOSTI_UPLOADS_DIR, { recursive: true }); } catch (e) { console.error('[NEMOVITOSTI]', e.message); } }

function loadNemovitosti() { try { const d = JSON.parse(fs.readFileSync(NEMOVITOSTI_FILE, 'utf8')); return Array.isArray(d) ? d : []; } catch { return []; } }
function saveNemovitosti(d) { try { writeJsonAtomic(NEMOVITOSTI_FILE, d); } catch (e) { console.error('[NEMOVITOSTI]', e.message); } }
function isVedeniSession(req) { return (req.session.accessLevel || 3) <= 2; }

app.get('/nemovitosti-uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  res.sendFile(path.join(NEMOVITOSTI_UPLOADS_DIR, safeName), (err) => { if (err) res.status(404).end(); });
});

async function saveNemovitostImage(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!match) return null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  let buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 8 * 1024 * 1024) return null;
  const filename = `nem_${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`;
  try {
    buffer = await addWatermark(buffer);
    fs.writeFileSync(path.join(NEMOVITOSTI_UPLOADS_DIR, filename), buffer);
    return `/nemovitosti-uploads/${filename}`;
  } catch (e) { console.error('[NEMOVITOSTI IMG]', e.message); return null; }
}

app.get('/api/nemovitosti', requireAuth, (req, res) => {
  const all = loadNemovitosti().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const visible = (isVedeniSession(req) && req.session.scope !== 'legal') ? all : all.filter(n => n.viditelnost !== 'vedeni');
  res.json({ ok: true, items: visible });
});

app.post('/api/nemovitosti', requireAuth, async (req, res) => {
  const nazev = sanitizeText(req.body.nazev, 100);
  const popis = req.body.popis ? sanitizeText(req.body.popis, 1000) : '';
  const postal = sanitizeText(req.body.postal, 20);
  const cena = parseFloat(req.body.cena);
  if (!nazev) return res.json({ ok: false, error: 'Vyplň název nemovitosti' });
  if (!postal) return res.json({ ok: false, error: 'Vyplň postal' });
  if (!isAmount(cena, 100_000_000) && cena !== 0) return res.json({ ok: false, error: 'Neplatná cena' });

  let viditelnost = req.body.viditelnost === 'vedeni' ? 'vedeni' : 'vsichni';
  if (viditelnost === 'vedeni' && !isVedeniSession(req)) viditelnost = 'vsichni';

  const imagesRaw = Array.isArray(req.body.images) ? req.body.images.slice(0, 8) : [];
  const images = [];
  for (const dataUrl of imagesRaw) {
    const p = await saveNemovitostImage(dataUrl);
    if (p) images.push(p);
  }

  const list = loadNemovitosti();
  const item = {
    id: `nem_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
    nazev, popis: popis || '', postal, cena, viditelnost, images,
    pridal: req.session.icName,
    discordUsername: req.session.discordUsername,
    createdAt: Date.now(),
    createdAtText: sheets.timestamp ? sheets.timestamp() : new Date().toLocaleString('cs-CZ'),
  };
  list.push(item);
  saveNemovitosti(list);
  broadcastSSE('nemovitostiUpdate', { action: 'add' });
  res.json({ ok: true, item });
});

app.put('/api/nemovitosti/:id', requireAuth, async (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Úpravu nemovitostí smí provádět jen Founder/Council' });
  const list = loadNemovitosti();
  const item = list.find(i => i.id === req.params.id);
  if (!item) return res.json({ ok: false, error: 'Nemovitost nenalezena' });

  const nazev = sanitizeText(req.body.nazev, 100);
  const popis = req.body.popis != null ? sanitizeText(req.body.popis, 1000) : '';
  const postal = sanitizeText(req.body.postal, 20);
  const cena = parseFloat(req.body.cena);
  if (!nazev) return res.json({ ok: false, error: 'Vyplň název nemovitosti' });
  if (!postal) return res.json({ ok: false, error: 'Vyplň postal' });
  if (!isAmount(cena, 100_000_000) && cena !== 0) return res.json({ ok: false, error: 'Neplatná cena' });

  const viditelnost = req.body.viditelnost === 'vedeni' ? 'vedeni' : 'vsichni';

  if (Array.isArray(req.body.images)) {
    const imagesRaw = req.body.images.slice(0, 8);
    const images = [];
    for (const dataUrl of imagesRaw) {
      if (typeof dataUrl === 'string' && dataUrl.startsWith('/nemovitosti-uploads/')) { images.push(dataUrl); continue; }
      const p = await saveNemovitostImage(dataUrl);
      if (p) images.push(p);
    }
    (item.images || []).forEach(old => {
      if (!images.includes(old) && old.startsWith('/nemovitosti-uploads/')) fs.unlink(path.join(NEMOVITOSTI_UPLOADS_DIR, path.basename(old)), () => {});
    });
    item.images = images;
  }

  item.nazev = nazev; item.popis = popis || ''; item.postal = postal; item.cena = cena; item.viditelnost = viditelnost;
  item.updatedAt = Date.now();
  saveNemovitosti(list);
  broadcastSSE('nemovitostiUpdate', { action: 'edit' });
  res.json({ ok: true, item });
});

app.delete('/api/nemovitosti/:id', requireAuth, (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Mazání nemovitostí smí provádět jen Founder/Council' });
  const list = loadNemovitosti();
  const item = list.find(i => i.id === req.params.id);
  if (!item) return res.json({ ok: false, error: 'Nemovitost nenalezena' });
  (item.images || []).forEach(p => { if (p.startsWith('/nemovitosti-uploads/')) fs.unlink(path.join(NEMOVITOSTI_UPLOADS_DIR, path.basename(p)), () => {}); });
  saveNemovitosti(list.filter(i => i.id !== req.params.id));
  broadcastSSE('nemovitostiUpdate', { action: 'remove' });
  res.json({ ok: true });
});

app.get('/nemovitosti', requireAuth, requireAccess('nemovitosti'), (req, res) => res.send(renderNemovitosti(req)));

// ── API — GALERIE ORGANIZACE ──
app.get('/api/gallery', requireAuth, (req, res) => {
  if (req.session.isAssociate) return res.status(403).json({ ok: false, error: 'Galerie je dostupná od hodnosti Member' });
  res.json({ ok: true, items: loadGallery().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)) });
});

app.post('/api/gallery', requireAuth, requireAccess('audit'), async (req, res) => {
  const { image, caption } = req.body;
  if (!image) return res.json({ ok: false, error: 'Chybí obrázek' });
  const match = image.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!match) return res.json({ ok: false, error: 'Neplatný formát obrázku' });
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  let buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 8*1024*1024) return res.json({ ok: false, error: 'Obrázek je příliš velký (max 8MB)' });
  const filename = `gal_${Date.now()}_${Math.floor(Math.random()*1e6)}.${ext}`;
  buffer = await addWatermark(buffer);
  fs.writeFileSync(path.join(GALLERY_UPLOADS_DIR, filename), buffer);
  const items = loadGallery();
  const item = { id: filename, image: `/gallery-uploads/${filename}`, caption: (caption||'').toString().slice(0,200), pridal: req.session.icName, createdAt: Date.now() };
  items.push(item);
  saveGallery(items);
  const imageUrl = `${req.protocol}://${req.get('host')}${item.image}`;
  discord.notifyGalerie(imageUrl, item.caption, req.session.icName).catch(e => console.error('[DISCORD GALERIE]', e.message));
  res.json({ ok: true, item });
});

app.delete('/api/gallery/:id', requireAuth, requireAccess('audit'), (req, res) => {
  let items = loadGallery();
  const item = items.find(i => i.id === req.params.id);
  if (!item) return res.json({ ok: false, error: 'Nenalezeno' });
  fs.unlink(path.join(GALLERY_UPLOADS_DIR, path.basename(item.image)), () => {});
  items = items.filter(i => i.id !== req.params.id);
  saveGallery(items);
  res.json({ ok: true });
});

// ── API — NÁSTĚNKA ──
app.get('/api/nastenska', requireAuth, requireAccess('nastenska'), async (req, res) => {
  try {
    const msgs = await discord.getAnnouncementMessages(20);
    const formatted = msgs
      .filter(m => m.content || (m.embeds && m.embeds.length))
      .map(m => ({
        id: m.id,
        author: m.author?.username || 'Caledonia',
        content: m.content || (m.embeds[0]?.description || ''),
        title: m.embeds?.[0]?.title || null,
        timestamp: m.timestamp,
        color: m.embeds?.[0]?.color || null,
      }));
    res.json({ ok: true, messages: formatted });
  } catch (e) {
    res.json({ ok: false, messages: [] });
  }
});

app.post('/api/nastenska', requireAuth, requireAccess('nastenska'), async (req, res) => {
  const { title, content, publishAt } = req.body;
  if (!content || content.trim().length < 3) return res.json({ ok: false, error: 'Obsah je příliš krátký' });
  const uzivatel = req.session.icName;

  if (publishAt) {
    const ts = new Date(publishAt).getTime();
    if (!ts || isNaN(ts)) return res.json({ ok: false, error: 'Neplatné datum/čas naplánování' });
    if (ts > Date.now() + 5000) {
      const list = loadScheduledAnn();
      list.push({ id: `sch_${Date.now()}_${Math.floor(Math.random()*1e6)}`, title: title || 'Oznámení', content, uzivatel, publishAt: ts });
      saveScheduledAnn(list);
      return res.json({ ok: true, scheduled: true, publishAt: ts });
    }
  }

  await discord.sendAnnouncement(title || 'Oznámení', content, uzivatel);
  broadcastSSE('nastenska', { title: title || 'Oznámení', content, uzivatel, timestamp: new Date().toISOString() });
  res.json({ ok: true });
});

app.get('/api/nastenska/scheduled', requireAuth, requireAccess('nastenska'), (req, res) => {
  res.json({ ok: true, items: loadScheduledAnn().sort((a, b) => a.publishAt - b.publishAt) });
});
app.delete('/api/nastenska/scheduled/:id', requireAuth, requireAccess('nastenska'), (req, res) => {
  let list = loadScheduledAnn();
  const before = list.length;
  list = list.filter(a => a.id !== req.params.id);
  if (list.length === before) return res.json({ ok: false, error: 'Nenalezeno' });
  saveScheduledAnn(list);
  res.json({ ok: true });
});

// ── API — STATISTIKY ──
app.get('/api/stats', requireAuth, requireAccess('statistiky'), async (req, res) => {
  try {
    const [zbraneRows, weedRows, drogyRows, ucetRows, chemkyRows] = await Promise.all([
      sheets.getRows('Zbraně').catch(() => []),
      sheets.getRows('Weed').catch(() => []),
      sheets.getRows('Drogy').catch(() => []),
      sheets.getRows('Účetnictví').catch(() => []),
      sheets.getRows('Chemky').catch(() => []),
    ]);
    const allUsers = db.prepare('SELECT * FROM users').all();
    const { map: nameMapStats, icToDiscord } = buildNameMap(allUsers);
    const normalizeUser = (name) => normalizeName(name, nameMapStats);

    const stats = {};

    const ensureUser = (icName) => {
      if (!icName) return;
      if (!stats[icName]) stats[icName] = {
        discordUsername: icToDiscord[icName] || null,
        zbrane: { vklad: {}, vyber: {} },
        naboje: { vklad: {}, vyber: {} },
        akce:   { vklad: {}, vyber: {} },
        weed:   { vklad: {}, vyber: {} },
        drogy:  { vklad: {}, vyber: {} },
        chemky: { vklad: {}, vyber: {} },
        ucet:   { prijem_usd: 0, vydaj_usd: 0, prijem_pesos: 0, vydaj_pesos: 0 },
      };
    };

    const addItemQty = (obj, key, qty) => { obj[key] = (obj[key] || 0) + qty; };

    for (let i = 1; i < zbraneRows.length; i++) {
      const r = zbraneRows[i];
      const uzivatelRaw = r[5]; if (!uzivatelRaw) continue;
      const uzivatel = normalizeUser(uzivatelRaw);
      ensureUser(uzivatel);
      const typ = (r[1]||'').toUpperCase();
      const polozka = r[2] || '?';
      const qty = parseInt(r[3]) || 0;
      const kat = (r[4]||'').toLowerCase();
      let bucket = 'zbrane';
      if (kat === 'střelivo') bucket = 'naboje';
      else if (kat === 'akce') bucket = 'akce';
      if (typ === 'VKLAD') addItemQty(stats[uzivatel][bucket].vklad, polozka, qty);
      else addItemQty(stats[uzivatel][bucket].vyber, polozka, qty);
    }

    for (let i = 1; i < weedRows.length; i++) {
      const r = weedRows[i];
      const uzivatelRaw = r[6]; if (!uzivatelRaw) continue;
      const uzivatel = normalizeUser(uzivatelRaw);
      ensureUser(uzivatel);
      const typ = (r[1]||'').toUpperCase();
      const odruda = r[2] || '?';
      const qty = parseInt(r[3]) || 0;
      if (typ === 'VKLAD') addItemQty(stats[uzivatel].weed.vklad, odruda, qty);
      else addItemQty(stats[uzivatel].weed.vyber, odruda, qty);
    }

    for (let i = 1; i < drogyRows.length; i++) {
      const r = drogyRows[i];
      const uzivatelRaw = r[6]; if (!uzivatelRaw) continue;
      const uzivatel = normalizeUser(uzivatelRaw);
      ensureUser(uzivatel);
      const typ = (r[1]||'').toUpperCase();
      const droga = r[2] || '?';
      const qty = parseInt(r[3]) || 0;
      if (typ === 'VKLAD') addItemQty(stats[uzivatel].drogy.vklad, droga, qty);
      else addItemQty(stats[uzivatel].drogy.vyber, droga, qty);
    }

    for (let i = 1; i < chemkyRows.length; i++) {
      const r = chemkyRows[i];
      const uzivatelRaw = r[4]; if (!uzivatelRaw) continue;
      const uzivatel = normalizeUser(uzivatelRaw);
      ensureUser(uzivatel);
      const typ = (r[1]||'').toUpperCase();
      const chem = r[2] || '?';
      const qty = parseInt(r[3]) || 0;
      if (typ === 'VKLAD') addItemQty(stats[uzivatel].chemky.vklad, chem, qty);
      else addItemQty(stats[uzivatel].chemky.vyber, chem, qty);
    }

    for (let i = 1; i < ucetRows.length; i++) {
      const r = ucetRows[i];
      const uzivatelRaw = r[5]; if (!uzivatelRaw) continue;
      const uzivatel = normalizeUser(uzivatelRaw);
      ensureUser(uzivatel);
      const typ = (r[1]||'').toUpperCase();
      const castka = parseFloat((r[2]||'0').replace(',','.')) || 0;
      const valuta = (r[3]||'USD').toUpperCase();
      const s = stats[uzivatel].ucet;
      if (typ === 'PŘÍJEM') { if (valuta === 'USD') s.prijem_usd += castka; else s.prijem_pesos += castka; }
      else                  { if (valuta === 'USD') s.vydaj_usd += castka; else s.vydaj_pesos += castka; }
    }

    const elite = allUsers.filter(u => (u.access_level || 3) === 1).map(u => u.ic_name);
    res.json({ ok: true, stats, elite });
  } catch (e) {
    console.error('[STATS]', e);
    res.json({ ok: false, stats: {} });
  }
});

// ── API — AUDIT ──
app.get('/api/audit', requireAuth, requireAccess('audit'), async (req, res) => {
  try {
    const [zbraneRows, weedRows, drogyRows, ucetRows, chemkyRows, rezervaRows] = await Promise.all([
      sheets.getRows('Zbraně').catch(() => []),
      sheets.getRows('Weed').catch(() => []),
      sheets.getRows('Drogy').catch(() => []),
      sheets.getRows('Účetnictví').catch(() => []),
      sheets.getRows('Chemky').catch(() => []),
      sheets.getRows('Reserve Fond').catch(() => []),
    ]);

    const allUsersAudit = db.prepare('SELECT * FROM users').all();
    const { map: nameMap } = buildNameMap(allUsersAudit);
    const normAudit = (name) => normalizeName(name, nameMap) || '—';

    const detectSource = (r) => {
      const ts = (r[0] || '').toString().trim();
      if (!ts) return 'discord';
      if (/\d{1,2}\.\s?\d{1,2}\.\s?\d{4}/.test(ts)) return 'web';
      if (/^\d{4}-\d{2}-\d{2}/.test(ts)) return 'bot';
      return 'discord';
    };

    const events = [];

    const addRows = (rows, sekce, icon) => {
      // Stejný problém jako v sheets.js: dřív se natvrdo přeskakoval první
      // řádek jako hlavička (`i = 1`), takže nově založený list (např.
      // "Reserve Fond" bez ruční hlavičky) přišel v Auditu o svůj jediný
      // datový řádek. Přeskočíme jen řádek, který OPRAVDU vypadá jako
      // hlavička — tedy sloupec s typem pohybu není žádná z platných hodnot.
      const VALID_TYPY = new Set(['VKLAD', 'VÝBĚR', 'PŘÍJEM', 'VÝDAJ']);
      const startIdx = rows.length > 0 && !VALID_TYPY.has((rows[0][1] || '').toString().toUpperCase()) ? 1 : 0;
      for (let i = startIdx; i < rows.length; i++) {
        const r = rows[i];
        const hasContent = r && r.some(cell => cell && cell.toString().trim() !== '');
        if (!hasContent) continue;

        let detail = '';
        let rawUzivatel = '—';
        const source = detectSource(r);

        if (sekce === 'Zbraně') {
          const polozka = r[2] || '?';
          const qty = r[3] || '?';
          const kat = r[4] || '?';
          const ucel = r[6] && r[6] !== '-' ? r[6] : '';
          detail = `${polozka} (${qty} ks) [${kat}]${ucel ? ' | Účel: '+ucel : ''}`;
          rawUzivatel = r[5] || '—';
        } else if (sekce === 'Weed') {
          const qty = parseInt(r[3]) || 0;
          const vyrobaCena = parseFloat(r[4]) || 0;
          const prodejCena = parseFloat(r[5]) || 0;
          detail = `${r[2] || '?'} (${qty} ks)${vyrobaCena ? ` | Výroba: ~$${vyrobaCena * qty}` : ''}${prodejCena ? ` | Prodej: $${prodejCena * qty}` : ''}`;
          rawUzivatel = (r[6] && isNaN(r[6])) ? r[6] : (r[7] || r[6] || '—');
        } else if (sekce === 'Drogy') {
          const qty = r[3] || '?';
          detail = `${r[2] || '?'} (${qty} ks)`;
          rawUzivatel = (r[6] && isNaN(r[6])) ? r[6] : (r[7] || r[6] || '—');
        } else if (sekce === 'Chemky') {
          const qty = r[3] || '?';
          detail = `${r[2] || '?'} (${qty} ks)`;
          rawUzivatel = r[4] || '—';
        } else if (sekce === 'Účetnictví' || sekce === 'Reserve Fond') {
          const sym = (r[3]||'') === 'USD' ? 'SAD ' : '₱';
          detail = `${sym}${r[2] || '?'} | ${r[4] || '—'}`;
          rawUzivatel = r[5] || '—';
        }

        if (!rawUzivatel || rawUzivatel === '—' || rawUzivatel === '-') {
          for (let ci = r.length - 1; ci >= 0; ci--) {
            const v = (r[ci] || '').toString().trim();
            if (v && isNaN(v) && v !== '-' && v !== '—' && v.length > 1 &&
                !/^\d{1,2}\.\d{1,2}\.\d{4}/.test(v) && !/^(VKLAD|VÝBĚR|PŘÍJEM|VÝDAJ|USD|PESOS)$/i.test(v)) {
              rawUzivatel = v;
              break;
            }
          }
        }

        const cas = r[0] && r[0].toString().trim() ? r[0] : (new Date().toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' }));
        const typ = (r[1]||'').toString().toUpperCase();

        events.push({
          cas,
          sekce,
          icon,
          typ: typ || 'NEZNÁMÝ',
          uzivatel: normAudit(rawUzivatel),
          detail,
          source,
          _raw: r,
        });
      }
    };

    addRows(zbraneRows, 'Zbraně', '🔫');
    addRows(weedRows, 'Weed', '🌿');
    addRows(drogyRows, 'Drogy', '💊');
    addRows(chemkyRows, 'Chemky', '⚗️');
    addRows(ucetRows, 'Účetnictví', '💰');
    // Reserve Fond je od teď samostatný bankovní účet (viz /api/reserve-fund/pay)
    // — v Auditu je vidět jako vlastní sekce, ale NEPOČÍTÁ se do souhrnu
    // hlavního účtu (ucetSouhrn níže), aby se oba účty nijak nemíchaly.
    addRows(rezervaRows, 'Reserve Fond', '🏦');

    const ucetSouhrn = {};
    for (let i = 1; i < ucetRows.length; i++) {
      const r = ucetRows[i];
      const uz = normAudit(r[5]); if (!uz || uz === '—') continue;
      if (!ucetSouhrn[uz]) ucetSouhrn[uz] = { prijem_usd: 0, vydaj_usd: 0, prijem_pesos: 0, vydaj_pesos: 0 };
      const typ = (r[1]||'').toUpperCase();
      const castka = parseFloat((r[2]||'0').replace(',','.')) || 0;
      const valuta = (r[3]||'USD').toUpperCase();
      const s = ucetSouhrn[uz];
      if (typ === 'PŘÍJEM') { if (valuta === 'USD') s.prijem_usd += castka; else s.prijem_pesos += castka; }
      else                  { if (valuta === 'USD') s.vydaj_usd += castka; else s.vydaj_pesos += castka; }
    }

    const parseCas = (cas) => {
      if (!cas) return 0;
      const s = cas.toString().trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(s).getTime() || 0;
      const m = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})/);
      if (m) return new Date(+m[3], +m[2]-1, +m[1], +m[4], +m[5], +m[6]).getTime();
      return 0;
    };

    events.sort((a, b) => parseCas(b.cas) - parseCas(a.cas));

    const elite = allUsersAudit.filter(u => (u.access_level || 3) === 1).map(u => u.ic_name);
    const total = events.length;
    const limit = Math.min(500, Math.max(10, parseInt(req.query.limit) || 200));
    const offset = Math.max(0, parseInt(req.query.offset) || 0);
    const page = events.slice(offset, offset + limit);
    res.json({ ok: true, events: page, total, limit, offset, ucetSouhrn, elite });
  } catch (e) {
    console.error('[AUDIT]', e);
    res.json({ ok: false, events: [], ucetSouhrn: {} });
  }
});

// ── API — IC JMÉNA ──
app.get('/api/ic-names', requireAuth, (req, res) => {
  try {
    const users = db.prepare('SELECT ic_name FROM users WHERE ic_name IS NOT NULL ORDER BY ic_name ASC').all();
    res.json({ ok: true, names: users.map(u => u.ic_name) });
  } catch (e) {
    res.json({ ok: false, names: [] });
  }
});

// ── API — LEADERBOARD AKTIVITY ──
app.get('/api/leaderboard', requireAuth, async (req, res) => {
  try {
    const [zbraneRows, weedRows, drogyRows, chemkyRows] = await Promise.all([
      sheets.getRows('Zbraně').catch(() => []),
      sheets.getRows('Weed').catch(() => []),
      sheets.getRows('Drogy').catch(() => []),
      sheets.getRows('Chemky').catch(() => []),
    ]);
    const allUsers = db.prepare('SELECT * FROM users').all();
    const { map: nameMap } = buildNameMap(allUsers);
    const norm = (name) => normalizeName(name, nameMap);

    const parseCas = (cas) => {
      if (!cas) return 0;
      const s = cas.toString().trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(s).getTime() || 0;
      const m = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})/);
      if (m) return new Date(+m[3], +m[2]-1, +m[1], +m[4], +m[5], +m[6]).getTime();
      return 0;
    };

    const counts = {};
    const bump = (member) => {
      if (!member) return;
      if (!counts[member]) counts[member] = { acts: 0, lastTs: 0 };
      counts[member].acts++;
    };
    const addRows = (rows, memberCol) => {
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
        const member = norm(r[memberCol]);
        bump(member);
        if (member) counts[member].lastTs = Math.max(counts[member].lastTs, parseCas(r[0]));
      }
    };
    addRows(zbraneRows, 5);
    addRows(weedRows, 6);
    addRows(drogyRows, 6);
    addRows(chemkyRows, 4);

    const list = Object.entries(counts).map(([member, c]) => ({ member, acts: c.acts, lastTs: c.lastTs }));
    list.sort((a, b) => b.acts - a.acts);

    res.json({ ok: true, leaderboard: list.slice(0, 15), generatedAt: sheets.timestamp() });
  } catch (e) {
    console.error('[LEADERBOARD]', e);
    res.json({ ok: false, leaderboard: [] });
  }
});

// ── API — TÝDENNÍ SOUHRN ──
app.get('/api/weekly-summary', requireAuth, requireAccess('statistiky'), async (req, res) => {
  try {
    // Timeout: když Google Sheets neodpoví do 8 s, vrátíme chybu místo nekonečného čekání dashboardu.
    const ucetRows = await Promise.race([
      sheets.getRows('Účetnictví').catch(() => null),
      new Promise(resolve => setTimeout(() => resolve(null), 8000)),
    ]);
    if (!ucetRows) return res.json({ ok: false, error: 'Google Sheets neodpovídá' });
    const now = Date.now(), WEEK = 7*86400000;
    let income=0, expense=0, ops=0;
    for (let i=1;i<ucetRows.length;i++){
      const r=ucetRows[i]; if(!r||!r[0])continue;
      const ts = (()=>{const s=(r[0]||'').toString();const m=s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})/);return m?new Date(+m[3],+m[2]-1,+m[1],+m[4],+m[5],+m[6]).getTime():0;})();
      if (now-ts>WEEK || ts===0) continue;
      ops++;
      const castka=parseFloat((r[2]||'0').replace(',','.'))||0;
      if((r[1]||'').toUpperCase()==='PŘÍJEM') income+=castka; else expense+=castka;
    }
    res.json({ ok:true, income, expense, net: income-expense, ops });
  } catch(e){ res.json({ ok:false }); }
});

// ── API — DENNÍ HLÁŠENÍ (souhrn z dat Blackbooku: finance, sklad, aktivita) ──
app.get('/api/daily-brief', requireAuth, requireAccess('statistiky'), async (req, res) => {
  const guard = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise(r => setTimeout(() => r(null), ms))]);
  try {
    const [ucetRows, ucet, sklad] = await Promise.all([
      guard(sheets.getRows('Účetnictví'), 8000),
      guard(sheets.getAccountingSummary(), 8000),
      guard(buildSkladSummary(), 8000),
    ]);
    if (!ucetRows && !ucet && !sklad) return res.json({ ok: false, error: 'Google Sheets právě neodpovídá — data nejsou dostupná.' });

    const lines = [];
    const fmt = (n) => Math.round(n).toLocaleString('cs-CZ');
    const DAY = 86400000, now = Date.now();

    if (ucetRows) {
      const parseTs = (s) => { const m = (s || '').toString().match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})/); return m ? new Date(+m[3], +m[2]-1, +m[1], +m[4], +m[5], +m[6]).getTime() : 0; };
      let inc = 0, exp = 0, ops = 0, prevNet = 0;
      for (let i = 1; i < ucetRows.length; i++) {
        const r = ucetRows[i]; if (!r || !r[0]) continue;
        if ((r[3] || 'USD').toString().toUpperCase() !== 'USD') continue;
        const ts = parseTs(r[0]); if (!ts) continue;
        const age = now - ts;
        const castka = parseFloat((r[2] || '0').toString().replace(',', '.')) || 0;
        const sign = (r[1] || '').toString().toUpperCase() === 'PŘÍJEM' ? 1 : -1;
        if (age <= 7 * DAY) { ops++; if (sign > 0) inc += castka; else exp += castka; }
        else if (age <= 14 * DAY) prevNet += sign * castka;
      }
      const net = inc - exp;
      let l = `Tento týden: ${ops} finančních pohybů, příjmy $${fmt(inc)}, výdaje $${fmt(exp)}, čistě ${net >= 0 ? '+' : '−'}$${fmt(Math.abs(net))}`;
      if (prevNet !== 0) {
        const ch = Math.round(((net - prevNet) / Math.abs(prevNet)) * 100);
        l += ` (${ch >= 0 ? '↑' : '↓'} ${Math.abs(ch)} % oproti minulému týdnu)`;
      }
      lines.push(l + '.');
    }
    if (ucet) lines.push(`Pokladna: $${fmt(ucet.usd || 0)} a ₱${fmt(ucet.pesos || 0)}.`);

    if (sklad) {
      const prahy = loadThresholds();
      const nizke = [];
      ['zbrane', 'weed', 'drogy', 'chemky'].forEach(k => {
        Object.entries(sklad[k] || {}).forEach(([item, q]) => { if (q > 0 && q < (prahy[k] || 0)) nizke.push(`${item} (${q} ks)`); });
      });
      lines.push(nizke.length ? `Dochází zásoby u ${nizke.length} položek: ${nizke.slice(0, 4).join(', ')}${nizke.length > 4 ? '…' : ''}.` : 'Sklad: žádná položka nehrozí vyprodáním.');
    }

    try {
      const nev = loadNevyrizeneAkce().filter(r => !r.vyrizeno).length;
      if (nev) lines.push(`Čeká na vyřízení ${nev} ${nev === 1 ? 'akce' : nev < 5 ? 'akce' : 'akcí'} (žlutý weed / vklady do kufru).`);
    } catch (e) {}
    try {
      const users = db.prepare('SELECT * FROM users').all();
      const neaktivni = users.filter(u => { const t = u.last_login_at ? new Date(u.last_login_at).getTime() : 0; return !t || (now - t) > 7 * DAY; }).length;
      if (neaktivni) lines.push(`Neaktivních členů (bez přihlášení 7+ dní): ${neaktivni} z ${users.length}.`);
    } catch (e) {}
    try {
      if (!reserveFundEnabled()) throw new Error('rf off');
      const paid = new Set(loadReserveFund().filter(r => r.weekKey === getReserveWeekKey()).map(r => r.icName));
      const dluzi = db.prepare('SELECT * FROM users').all().filter(u => u.ic_name && !u.is_associate && !paid.has(u.ic_name)).length;
      if (dluzi) lines.push(`Reserve Fund tento týden ještě nezaplatilo ${dluzi} členů.`);
    } catch (e) {}

    res.json({ ok: true, lines });
  } catch (e) {
    console.error('[DAILY BRIEF]', e.message);
    res.json({ ok: false, error: 'Souhrn se nepodařilo sestavit.' });
  }
});

// ── API — EVELYN ASHCROFT ──
app.get('/api/evelyn/brief', requireAuth, async (req, res) => {
  if (req.session.scope === 'legal') {
    return res.json({ ok: true, subject: `Vítej, ${req.session.icName || 'člene'}.`, lines: ['Tady najdeš Deník, veřejné vozy, veřejné nemovitosti a Rodokmen rodiny.'], tips: [],
      actions: [{ label: 'Deník', href: '/denik' }, { label: 'Rodokmen', href: '/rodokmen' }, { label: 'Profil', href: '/profil' }] });
  }
  const page = (req.query.page || 'home').toString();
  const accessLevel = req.session.accessLevel || 3;
  const hodina = new Date().getHours();
  const pozdrav = hodina>=5&&hodina<10?'Dobré ráno':hodina>=10&&hodina<18?'Dobrý den':hodina>=18&&hodina<23?'Dobrý večer':'Dobrou noc';

  const lines = [];
  const tips = [];
  const actions = [];

  try {
    if ((page === 'sklad' || page === 'home') && canAccess(accessLevel, 'sklad')) {
      const PRAHY = { 'Zbraně': 5, 'Weed': 20, 'Drogy': 10, 'Chemky': 10 };
      for (const [sheet, prah] of Object.entries(PRAHY)) {
        try {
          const stav = await sheets.getStockSummary(sheet);
          Object.entries(stav).forEach(([item, q]) => {
            if (q > 0 && q < prah) tips.push(`${item} (${sheet}) — už jen ${q} ks, pod hranicí ${prah}.`);
          });
        } catch (e) {}
      }
      lines.push(tips.length ? 'Při kontrole skladu jsem narazila na pár položek, které se blíží vyprodání.' : 'Sklad jsem prošla — žádná položka aktuálně nehrozí vyprodáním.');
      actions.push({ label: 'Otevřít sklad', href: '/sklad' });
    }

    if (page === 'weed-sazeni' || page === 'home') {
      try {
        const timers = loadWeedTimers();
        const now = Date.now();
        const hotove = timers.filter(t => t.endsAt <= now).length;
        const bezici = timers.length - hotove;
        if (hotove > 0) {
          tips.push(`${hotove} odpočet(y) sázení už dorostly a čekají na sklizeň.`);
          actions.push({ label: 'Weed sázení', href: '/weed-sazeni' });
        } else if (bezici > 0) {
          lines.push(`Právě běží ${bezici} odpočet(y) sázení.`);
        }
      } catch (e) {}
    }

    if ((page === 'blackbook' || page === 'profit-centrum' || page === 'home') && canAccess(accessLevel, 'blackbook')) {
      try {
        const acc = await sheets.getAccountingSummary();
        lines.push(`Pokladna organizace aktuálně stojí na $${Math.round(acc.usd).toLocaleString('cs-CZ')} a ₱${Math.round(acc.pesos).toLocaleString('cs-CZ')}.`);
        actions.push({ label: 'Profit centrum', href: '/profit-centrum' });
      } catch (e) {}
      try {
        const cont = loadContinental().filter(c => !c.settled);
        if (cont.length) {
          tips.push(`V Continental knize je ${cont.length} nevyrovnaných záznamů.`);
          actions.push({ label: 'Blackbook', href: '/blackbook' });
        }
      } catch (e) {}
    }

    if (page === 'garaz' || page === 'home') {
      try {
        const cars = loadGarage();
        if (cars.length) lines.push(`Vozový park čítá aktuálně ${cars.length} vozidel.`);
        actions.push({ label: 'Garáž', href: '/garaz' });
      } catch (e) {}
    }

    if (page === 'home' && !req.session.isAssociate && reserveFundEnabled()) {
      try {
        const weekKey = getReserveWeekKey();
        const rfList = loadReserveFund();
        const paid = rfList.some(r => r.weekKey === weekKey && r.icName === req.session.icName);
        if (!paid) {
          tips.push(`Ještě jsi nezaplatil/a a nepodepsal/a odvod za tento týden ($${getReserveFundAmount().toLocaleString('cs-CZ')}) — splatnost je do neděle.`);
          actions.push({ label: 'Zaplatit odvod', href: '/odvod' });
        }
      } catch (e) {}
    }

    if (page === 'nastenska') {
      lines.push('Nástěnka se synchronizuje s Discordem každých 30 sekund — nic vám neuteče.');
      actions.push({ label: 'Nástěnka', href: '/nastenska' });
    }

    if (['kodex', 'lore', 'hierarchy'].includes(page)) {
      lines.push('Pokud si nejste jistí postupem, kodex a hierarchie jsou tu přesně pro tyto chvíle.');
      actions.push({ label: 'Otevřít stránku', href: '/' + page });
    }

    if (page === 'audit' || page === 'statistiky') {
      lines.push('Kompletní historii najdete zde — klidně použijte vyhledávání pro rychlejší orientaci.');
      actions.push({ label: page === 'audit' ? 'Otevřít audit' : 'Otevřít statistiky', href: '/' + page });
    }

    try {
      const season = loadSeason();
      if (season === 'vanoce') lines.push('Přes svátky je to tu v kanceláři výjimečně klidné.');
      else if (season === 'halloween') lines.push('Dnešní noc na Discordu je... neklidnější než obvykle.');
      else if (season === 'novy-rok') lines.push('Nový rok, nové účty — začínáme na nule.');
    } catch (e) {}
  } catch (e) {
    console.error('[EVELYN BRIEF]', e.message);
  }

  if (!lines.length && !tips.length) {
    lines.push('Vše je v pořádku, žádné naléhavé záležitosti k řešení.');
  }
  actions.push({ label: 'Profil', href: '/profil' });

  res.json({
    ok: true,
    subject: `${pozdrav}, ${req.session.icName || 'člene'}.`,
    lines,
    tips: tips.slice(0, 5),
    actions: actions.slice(0, 4),
  });
});

// ── API — PROFIL: PROMOTIONS, ACHIEVEMENTY, ONBOARDING ──
app.get('/api/me/promotions', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  res.json({ ok: true, promotions: user?.promotions || [] });
});

app.get('/api/me/session', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  const photo = (user && (user.card_photo || user.avatar_url)) || '/logo.png';
  const accessLevel = req.session.accessLevel || 3;
  const pages = ['home','garaz','sklad','blackbook','profit-centrum','audit','statistiky','nastenska','hierarchy','kodex','lore','profil','galerie','karta','weed-sazeni'];
  const permissions = pages.filter(p => canAccess(accessLevel, p));
  const legal = req.session.scope === 'legal';
  res.json({ ok: true, icName: req.session.icName, accessLevel, isAssociate: !!req.session.isAssociate, scope: req.session.scope, photo, permissions: legal ? permissions.filter(p => ['home', 'garaz', 'profil'].includes(p)) : permissions });
});

app.get('/api/me/promotions/pending', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user?.pendingPromotionAck || !user.promotions?.length) return res.json({ ok: true, pending: false });
  const last = user.promotions[user.promotions.length - 1];
  res.json({ ok: true, pending: true, toLabel: last.toLabel });
});

app.post('/api/me/promotions/ack', requireAuth, (req, res) => {
  db.ackPromotion(req.session.userId);
  res.json({ ok: true });
});

app.get('/api/me/achievements', requireAuth, (req, res) => {
  const { ACHIEVEMENTS } = require('./achievements');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  const earned = user?.achievements || [];
  res.json({ ok: true, earned, catalog: ACHIEVEMENTS });
});

app.post('/api/admin/achievements/grant', requireAuth, requireFounderCouncil, (req, res) => {
  const { ACHIEVEMENTS, grant } = require('./achievements');
  const userId = parseInt(req.body.userId);
  const key = (req.body.key || '').toString();
  if (!Number.isInteger(userId)) return res.json({ ok: false, error: 'Neplatné ID člena' });
  const info = ACHIEVEMENTS[key];
  if (!info) return res.json({ ok: false, error: 'Neznámý odznak' });
  if (!info.manual) return res.json({ ok: false, error: 'Tenhle odznak se uděluje automaticky, ne ručně' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return res.json({ ok: false, error: 'Člen nenalezen' });
  const granted = grant(userId, key, req.session.icName);
  if (!granted) return res.json({ ok: false, error: 'Člen tento odznak už má' });
  res.json({ ok: true });
});

app.get('/api/me/onboarding', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  res.json({ ok: true, seen: !!user?.onboarding_seen });
});

app.post('/api/me/onboarding/seen', requireAuth, (req, res) => {
  db.markOnboardingSeen(req.session.userId);
  res.json({ ok: true });
});

// ── API — TRADING KARTA ČLENA ──
app.get('/api/card/:icName', requireAuth, (req, res) => {
  const user = db.findByIcName(req.params.icName);
  if (!user) return res.json({ ok: false, error: 'Člen nenalezen' });
  const accessLevel = req.session.realAccessLevel || req.session.accessLevel || 3;
  if (accessLevel >= 3) return res.json({ ok: false, error: 'Karta je dostupná od hodnosti Member' });
  const isSelf = req.session.icName === user.ic_name;
  if (user.card_private && !isSelf && accessLevel !== 1) {
    return res.json({ ok: false, error: 'Tento člen si kartu nastavil jako skrytou.' });
  }
  const rank = RANK_LABEL_MAP[user.access_level || 3] || 'Member/Associate';
  res.json({
    ok: true,
    card: {
      ic_name: user.ic_name,
      discord_username: user.discord_username,
      avatar_url: user.avatar_url || null,
      created_at: user.created_at,
      achievements: (user.achievements || []).map(a => ({
        id: a.id, at: a.at,
        label: ACHIEVEMENTS[a.id]?.label || a.id,
        icon: ACHIEVEMENTS[a.id]?.icon || '★',
      })),
      action_count: user.action_count || 0,
      promotions: user.promotions || [],
      rank,
      ic_photo: user.card_photo || null,
      phone: user.card_phone || null,
      birthdate: user.card_birthdate || null,
      bank: user.card_bank || null,
      private: !!user.card_private,
    },
  });
});

app.get('/karta/:icName?', requireAuth, (req, res) => {
  const target = req.query.icName || req.params.icName || req.session.icName;
  res.send(renderCard(req, target));
});

// ── VEŘEJNÁ NÁBOROVÁ STRÁNKA ──
app.get('/nabor', (req, res) => {
  res.send(`<!DOCTYPE html><html lang="cs"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Caledonia — Připoj se</title>
  ${require('./styles').baseStyles()}
  </head><body>
  <main style="text-align:center;padding-top:4rem">
    <img src="/seal.png" alt="VassClair" style="width:200px;margin-bottom:1.6rem;filter:drop-shadow(0 0 34px rgba(110,140,45,0.45))">
    <h1 class="page-title" style="font-size:3.5rem">CALEDONIA</h1>
    <div class="page-label" style="margin-top:0.4rem">VassClair · spojení rodin Sinclair &amp; Vass</div>
    <p class="page-sub" style="max-width:600px;margin:1.4rem auto 2.4rem">Caledonia vznikla spojením dvou rodin, Sinclair a Vass, které dnes nesou společné jméno VassClair. Stavíme na ambicích, loajalitě a důvěře. Nehledáme hlasité — hledáme schopné.</p>
    <div class="folio-footnote" style="text-align:left;max-width:600px;margin:0 auto 2rem">
      <strong>Poslání.</strong> Budovat dlouhodobý vliv v Los Santos skrze kontakty, důvěru a profesionalitu — ne násilí.
    </div>
    <a href="/register" class="auth-btn" style="max-width:320px;margin:0 auto;display:block">Žádost o členství</a>
  </main>
  </body></html>`);
});

// ── API — DEBUG SHEETS ──
app.get('/api/debug-sheets', requireAuth, requireAccess('audit'), async (req, res) => {
  try {
    const sheet = req.query.sheet || 'Weed';
    const rows = await sheets.getRows(sheet).catch(e => ({ error: e.message }));
    const preview = Array.isArray(rows)
      ? rows.slice(0, 15).map((r, i) => ({ rowIndex: i, cols: r }))
      : rows;
    res.json({ sheet, totalRows: Array.isArray(rows) ? rows.length : '?', preview });
  } catch (e) {
    res.json({ error: e.message });
  }
});

// ── API — BLACKBOOK ──
app.get('/api/blackbook', requireAuth, requireAccess('blackbook'), async (req, res) => {
  try {
    const [zbraneRows, weedRows, drogyRows, ucetRows, chemkyRows] = await Promise.all([
      sheets.getRows('Zbraně').catch(() => []),
      sheets.getRows('Weed').catch(() => []),
      sheets.getRows('Drogy').catch(() => []),
      sheets.getRows('Účetnictví').catch(() => []),
      sheets.getRows('Chemky').catch(() => []),
    ]);

    const allUsers = db.prepare('SELECT * FROM users').all();
    const { map: nameMap, icToDiscord } = buildNameMap(allUsers);
    const norm = (name) => normalizeName(name, nameMap);

    const parseCas = (cas) => {
      if (!cas) return 0;
      const s = cas.toString().trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(s).getTime() || 0;
      const m = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})/);
      if (m) return new Date(+m[3], +m[2]-1, +m[1], +m[4], +m[5], +m[6]).getTime();
      const m2 = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
      if (m2) return new Date(+m2[3], +m2[2]-1, +m2[1]).getTime();
      return 0;
    };

    const WEED_SELL = 150;
    const DROGY_P = {}; Object.entries(CONFIG.drogyCeny || {}).forEach(([k,v]) => DROGY_P[k] = v.prodej);
    const ZBRANE_P = {}; Object.entries(CONFIG.zbraneCeny || {}).forEach(([k,v]) => ZBRANE_P[k] = v.prodej);

    const ev = [];
    const push = (o) => ev.push(o);

    for (let i = 1; i < zbraneRows.length; i++) {
      const r = zbraneRows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
      const member = norm(r[5]); const qty = parseInt(r[3]) || 0;
      const kat = (r[4]||'').toString().toLowerCase();
      push({ ts: parseCas(r[0]), cas: r[0]||'', sekce: 'Zbraně', typ: (r[1]||'').toUpperCase(), member, item: r[2]||'?', qty, kat, ucel: (r[6] && r[6] !== '-') ? r[6] : '', hodnota: (ZBRANE_P[r[2]]||0)*qty });
    }
    for (let i = 1; i < weedRows.length; i++) {
      const r = weedRows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
      const member = norm((r[6] && isNaN(r[6])) ? r[6] : (r[7] || r[6])); const qty = parseInt(r[3]) || 0;
      push({ ts: parseCas(r[0]), cas: r[0]||'', sekce: 'Weed', typ: (r[1]||'').toUpperCase(), member, item: r[2]||'?', qty, hodnota: WEED_SELL*qty });
    }
    for (let i = 1; i < drogyRows.length; i++) {
      const r = drogyRows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
      const member = norm((r[6] && isNaN(r[6])) ? r[6] : (r[7] || r[6])); const qty = parseInt(r[3]) || 0;
      push({ ts: parseCas(r[0]), cas: r[0]||'', sekce: 'Drogy', typ: (r[1]||'').toUpperCase(), member, item: r[2]||'?', qty, hodnota: (DROGY_P[r[2]]||0)*qty });
    }
    for (let i = 1; i < chemkyRows.length; i++) {
      const r = chemkyRows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
      const member = norm(r[4]); const qty = parseInt(r[3]) || 0;
      push({ ts: parseCas(r[0]), cas: r[0]||'', sekce: 'Chemky', typ: (r[1]||'').toUpperCase(), member, item: r[2]||'?', qty });
    }
    for (let i = 1; i < ucetRows.length; i++) {
      const r = ucetRows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
      const member = norm(r[5]); const castka = parseFloat((r[2]||'0').toString().replace(',','.')) || 0;
      push({ ts: parseCas(r[0]), cas: r[0]||'', sekce: 'Účetnictví', typ: (r[1]||'').toUpperCase(), member, item: r[4]||'', castka, valuta: (r[3]||'USD').toUpperCase(), pozn: r[4]||'' });
    }

    const now = Date.now();
    const DAY = 86400000;
    const inWindow = (ts, days) => ts > 0 && (now - ts) <= days * DAY;
    const isVklad = (t) => t === 'VKLAD' || t === 'PŘÍJEM';
    const stockSekce = ['Zbraně','Weed','Drogy','Chemky'];

    const emptyFin = () => ({ prijem_usd:0, vydaj_usd:0, prijem_pesos:0, vydaj_pesos:0 });
    const finance = { day: emptyFin(), week: emptyFin(), month: emptyFin(), total: emptyFin() };
    const ucetEv = ev.filter(e => e.sekce === 'Účetnictví');
    ucetEv.forEach(e => {
      const buckets = ['total'];
      if (inWindow(e.ts, 1)) buckets.push('day');
      if (inWindow(e.ts, 7)) buckets.push('week');
      if (inWindow(e.ts, 30)) buckets.push('month');
      buckets.forEach(b => {
        const f = finance[b];
        const usd = e.valuta === 'USD';
        if (e.typ === 'PŘÍJEM') f[usd?'prijem_usd':'prijem_pesos'] += e.castka;
        else f[usd?'vydaj_usd':'vydaj_pesos'] += e.castka;
      });
    });

    const balanceTimeline = [];
    let runUsd = 0, runPesos = 0;
    ucetEv.filter(e => e.ts > 0).sort((a,b) => a.ts - b.ts).forEach(e => {
      const sign = e.typ === 'PŘÍJEM' ? 1 : -1;
      if (e.valuta === 'USD') runUsd += sign * e.castka; else runPesos += sign * e.castka;
      balanceTimeline.push({ ts: e.ts, cas: e.cas, usd: runUsd, pesos: runPesos });
    });

    const stockTimeline = [];
    let runStock = 0;
    ev.filter(e => stockSekce.includes(e.sekce) && e.ts > 0 && e.hodnota).sort((a,b) => a.ts - b.ts).forEach(e => {
      runStock += (isVklad(e.typ) ? 1 : -1) * (e.hodnota || 0);
      stockTimeline.push({ ts: e.ts, cas: e.cas, value: runStock });
    });

    const earnAgg = {};
    ucetEv.forEach(e => {
      if (!e.member) return;
      if (!earnAgg[e.member]) earnAgg[e.member] = { prijem_usd:0, vydaj_usd:0, prijem_pesos:0, vydaj_pesos:0 };
      const usd = e.valuta === 'USD';
      if (e.typ === 'PŘÍJEM') earnAgg[e.member][usd?'prijem_usd':'prijem_pesos'] += e.castka;
      else earnAgg[e.member][usd?'vydaj_usd':'vydaj_pesos'] += e.castka;
    });
    const topEarners = Object.entries(earnAgg).map(([member, s]) => ({ member, ...s, net: s.prijem_usd - s.vydaj_usd }))
      .sort((a,b) => b.prijem_usd - a.prijem_usd).slice(0, 15);

    const WEEK = 7 * DAY;
    const weekBuckets = {};
    ucetEv.filter(e => e.valuta === 'USD' && e.ts > 0).forEach(e => {
      const wAgo = Math.floor((now - e.ts) / WEEK);
      if (wAgo < 0 || wAgo > 7) return;
      if (!weekBuckets[wAgo]) weekBuckets[wAgo] = { income: 0, expense: 0 };
      if (e.typ === 'PŘÍJEM') weekBuckets[wAgo].income += e.castka; else weekBuckets[wAgo].expense += e.castka;
    });
    const weeklyTrend = [];
    for (let w = 7; w >= 0; w--) {
      const b = weekBuckets[w] || { income: 0, expense: 0 };
      weeklyTrend.push({ label: w === 0 ? 'tento týden' : `-${w}t`, income: b.income, expense: b.expense, net: b.income - b.expense });
    }

    const revenueAgg = {};
    ev.filter(e => stockSekce.includes(e.sekce) && !isVklad(e.typ) && e.hodnota).forEach(e => {
      revenueAgg[e.sekce] = (revenueAgg[e.sekce] || 0) + e.hodnota;
    });
    const revenueByCategory = Object.entries(revenueAgg).map(([sekce, value]) => ({ sekce, value }))
      .sort((a,b) => b.value - a.value);

    const tips = [];
    const lastW = weeklyTrend[weeklyTrend.length - 1], prevW = weeklyTrend[weeklyTrend.length - 2];
    if (lastW && prevW && prevW.net !== 0) {
      const change = ((lastW.net - prevW.net) / Math.abs(prevW.net)) * 100;
      if (change <= -25) {
        tips.push({ type: 'warning', cat: 'Výkonnost', text: `Čistý zisk tento týden klesl o ${Math.abs(Math.round(change))} % oproti minulému týdnu ($${Math.round(prevW.net).toLocaleString('cs-CZ')} → $${Math.round(lastW.net).toLocaleString('cs-CZ')}). Stojí za to zkontrolovat, co se změnilo ve výdajích nebo výrobě.` });
      } else if (change >= 25) {
        tips.push({ type: 'good', cat: 'Výkonnost', text: `Čistý zisk tento týden vzrostl o ${Math.round(change)} % oproti minulému týdnu. Frakce jede dobře — vyplatí se udržet aktuální tempo výroby a prodeje.` });
      }
    }
    const monthIncome = finance.month.prijem_usd, monthNet = finance.month.prijem_usd - finance.month.vydaj_usd;
    const savingsRate = monthIncome > 0 ? (monthNet / monthIncome) * 100 : null;
    if (savingsRate !== null) {
      if (savingsRate < 10) {
        tips.push({ type: 'warning', cat: 'Spoření', text: `Za poslední měsíc frakci zbylo jen ${Math.max(0,Math.round(savingsRate))} % příjmů jako rezerva, zbytek šel na výdaje. Doporučujeme nastavit minimální rezervu (např. 20–30 % příjmů) a hlídat větší jednotlivé výdaje.` });
      } else if (savingsRate >= 40) {
        tips.push({ type: 'good', cat: 'Spoření', text: `Frakce si za poslední měsíc nechává ${Math.round(savingsRate)} % příjmů jako rezervu — zdravá míra úspor, je z čeho investovat dál.` });
      }
    }
    if (revenueByCategory.length >= 2 && revenueByCategory[0].value > 0) {
      const top = revenueByCategory[0];
      const podilTop = (top.value / revenueByCategory.reduce((a,r) => a + r.value, 0)) * 100;
      tips.push({ type: 'info', cat: 'Investice', text: `Nejvíc tržeb (${Math.round(podilTop)} %) generuje kategorie „${top.sekce}“ ($${Math.round(top.value).toLocaleString('cs-CZ')}). Pokud chcete zvýšit zisk frakce, vyplatí se investovat čas a materiál právě sem — případně prověřit, zda jiné kategorie nemají skrytý potenciál.` });
    }
    const last30PerDay = monthNet / 30;
    if (last30PerDay < 0) {
      const lastBalance = balanceTimeline.length ? balanceTimeline[balanceTimeline.length - 1].usd : 0;
      if (lastBalance > 0) {
        const daysLeft = Math.round(lastBalance / Math.abs(last30PerDay));
        tips.push({ type: 'warning', cat: 'Výkonnost', text: `Při současném tempu výdajů (přibližně $${Math.round(Math.abs(last30PerDay)).toLocaleString('cs-CZ')}/den) by zůstatek na účtu ($${Math.round(lastBalance).toLocaleString('cs-CZ')}) vydržel zhruba ${daysLeft} dní. Doporučujeme zvýšit příjmy nebo dočasně omezit výdaje.` });
      }
    }
    if (!tips.length) {
      tips.push({ type: 'info', cat: 'Info', text: 'Pro podrobnější doporučení je potřeba víc finančních dat — alespoň pár týdnů pohybů na účtu.' });
    }

    const memberActivity = {};
    const ensureMA = (m) => { if (m && !memberActivity[m]) memberActivity[m] = { member: m, discord: icToDiscord[m]||null, lastTs: 0, lastCas: '', lastWebLoginTs: 0, lastWebLoginCas: '', pohyby: 0, vklady: 0, vybery: 0, ucetVkladUsd: 0 }; };
    allUsers.forEach(u => {
      if (!u.ic_name) return;
      ensureMA(u.ic_name);
      const ma = memberActivity[u.ic_name];
      const loginTs = u.last_login_at ? (new Date(u.last_login_at).getTime() || 0) : 0;
      if (loginTs) {
        ma.lastWebLoginTs = loginTs;
        ma.lastWebLoginCas = new Date(loginTs).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' });
      }
    });
    ev.forEach(e => {
      if (!e.member) return; ensureMA(e.member);
      const ma = memberActivity[e.member];
      ma.pohyby++;
      if (e.ts > ma.lastTs) { ma.lastTs = e.ts; ma.lastCas = e.cas; }
      if (e.sekce !== 'Účetnictví') { if (isVklad(e.typ)) ma.vklady++; else ma.vybery++; }
      else if (e.typ === 'PŘÍJEM' && e.valuta === 'USD') ma.ucetVkladUsd += e.castka;
    });
    const aktivita = Object.values(memberActivity).map(ma => {
      let lastTs = ma.lastTs, lastCas = ma.lastCas, lastZdroj = ma.lastTs ? 'sklad/finance' : null;
      if (ma.lastWebLoginTs > lastTs) { lastTs = ma.lastWebLoginTs; lastCas = ma.lastWebLoginCas; lastZdroj = 'web (přihlášení)'; }
      return {
        ...ma,
        lastTs, lastCas, lastZdroj,
        daysSince: lastTs ? Math.floor((now - lastTs) / DAY) : null,
        inactive: !lastTs || (now - lastTs) > 7 * DAY,
      };
    }).sort((a,b) => (b.lastTs||0) - (a.lastTs||0));
    const inactiveCount = aktivita.filter(a => a.inactive).length;

    const stockByItem = {};
    ev.filter(e => stockSekce.includes(e.sekce)).forEach(e => {
      const k = e.sekce + '|' + e.item;
      if (!stockByItem[k]) stockByItem[k] = { item: e.item, sekce: e.sekce, current: 0, vklad: 0, vyber: 0 };
      const s = stockByItem[k];
      if (isVklad(e.typ)) { s.current += e.qty; s.vklad += e.qty; } else { s.current -= e.qty; s.vyber += e.qty; }
    });
    const stockList = Object.values(stockByItem).sort((a,b) => b.current - a.current);

    const moveAgg = {};
    ev.filter(e => stockSekce.includes(e.sekce) && e.member).forEach(e => {
      if (!moveAgg[e.member]) moveAgg[e.member] = { member: e.member, vklad: 0, vyber: 0 };
      if (isVklad(e.typ)) moveAgg[e.member].vklad += e.qty; else moveAgg[e.member].vyber += e.qty;
    });
    const topVklad = Object.values(moveAgg).filter(m => m.vklad).sort((a,b) => b.vklad - a.vklad).slice(0, 10);
    const topVyber = Object.values(moveAgg).filter(m => m.vyber).sort((a,b) => b.vyber - a.vyber).slice(0, 10);

    const predikce = Object.values(stockByItem).map(s => {
      const recent = ev.filter(e => e.sekce === s.sekce && e.item === s.item && inWindow(e.ts, 30));
      let net = 0; recent.forEach(e => { net += (isVklad(e.typ) ? 1 : -1) * e.qty; });
      const perDay = net / 30;
      let daysLeft = null;
      if (perDay < 0 && s.current > 0) daysLeft = Math.max(0, Math.round(s.current / Math.abs(perDay)));
      return { item: s.item, sekce: s.sekce, current: s.current, perDay: +perDay.toFixed(2), daysLeft };
    }).filter(p => p.daysLeft !== null).sort((a,b) => a.daysLeft - b.daysLeft);

    const qtyBySekce = {};
    ev.filter(e => stockSekce.includes(e.sekce) && !isVklad(e.typ)).forEach(e => {
      (qtyBySekce[e.sekce] = qtyBySekce[e.sekce] || []).push(e.qty);
    });
    const avgVyber = {}; Object.entries(qtyBySekce).forEach(([s, arr]) => avgVyber[s] = arr.reduce((a,b)=>a+b,0)/arr.length);
    const podezreleSklad = ev.filter(e => stockSekce.includes(e.sekce) && !isVklad(e.typ))
      .filter(e => e.qty >= Math.max(10, (avgVyber[e.sekce]||0) * 3))
      .sort((a,b) => b.ts - a.ts).slice(0, 20)
      .map(e => ({ cas: e.cas, sekce: e.sekce, item: e.item, qty: e.qty, member: e.member, duvod: `Velký výběr (${e.qty} ks, průměr ${Math.round(avgVyber[e.sekce]||0)})` }));

    const recentMoves = ev.filter(e => stockSekce.includes(e.sekce)).sort((a,b) => b.ts - a.ts).slice(0, 25)
      .map(e => ({ cas: e.cas, sekce: e.sekce, typ: e.typ, item: e.item, qty: e.qty, member: e.member }));

    const zbWeapons = ev.filter(e => e.sekce === 'Zbraně' && (e.kat === 'zbraň' || e.kat === 'zbrane'));
    const zbVyberAgg = {};
    zbWeapons.filter(e => !isVklad(e.typ)).forEach(e => { zbVyberAgg[e.member] = (zbVyberAgg[e.member]||0) + e.qty; });
    const zbTopVyber = Object.entries(zbVyberAgg).filter(([m]) => m).map(([member, qty]) => ({ member, qty })).sort((a,b) => b.qty - a.qty).slice(0, 10);
    const zbHistorie = ev.filter(e => e.sekce === 'Zbraně' && !isVklad(e.typ)).sort((a,b) => b.ts - a.ts).slice(0, 30)
      .map(e => ({ cas: e.cas, item: e.item, qty: e.qty, member: e.member, ucel: e.ucel, kat: e.kat }));
    const zbNet = {};
    zbWeapons.forEach(e => {
      if (!e.member) return;
      const k = e.member + '|' + e.item;
      if (!zbNet[k]) zbNet[k] = { member: e.member, item: e.item, vyber: 0, vklad: 0 };
      if (isVklad(e.typ)) zbNet[k].vklad += e.qty; else zbNet[k].vyber += e.qty;
    });
    const zbNevraceno = Object.values(zbNet).map(z => ({ ...z, outstanding: z.vyber - z.vklad })).filter(z => z.outstanding > 0).sort((a,b) => b.outstanding - a.outstanding);

    const drogyEv = ev.filter(e => e.sekce === 'Drogy');
    const weedEv  = ev.filter(e => e.sekce === 'Weed');
    const drugProd = {}, drugVyber = {}, drugZisk = {};
    drogyEv.forEach(e => {
      if (isVklad(e.typ)) { drugProd[e.item] = (drugProd[e.item]||0) + e.qty; }
      else { drugVyber[e.item] = (drugVyber[e.item]||0) + e.qty; drugZisk[e.item] = (drugZisk[e.item]||0) + e.hodnota; }
    });
    let weedProd = 0, weedVyber = 0, weedZisk = 0;
    weedEv.forEach(e => { if (isVklad(e.typ)) weedProd += e.qty; else { weedVyber += e.qty; weedZisk += e.hodnota; } });
    const chemSpotreba = {};
    ev.filter(e => e.sekce === 'Chemky' && !isVklad(e.typ)).forEach(e => { chemSpotreba[e.item] = (chemSpotreba[e.item]||0) + e.qty; });
    const variciAgg = {};
    [...drogyEv, ...weedEv].filter(e => isVklad(e.typ) && e.member).forEach(e => { variciAgg[e.member] = (variciAgg[e.member]||0) + e.qty; });
    const topVarici = Object.entries(variciAgg).map(([member, qty]) => ({ member, qty })).sort((a,b) => b.qty - a.qty).slice(0, 10);

    const vydaje = ucetEv.filter(e => e.typ === 'VÝDAJ').map(e => e.castka);
    const avgVydaj = vydaje.length ? vydaje.reduce((a,b)=>a+b,0)/vydaje.length : 0;
    const podezreleTransakce = ucetEv.filter(e => e.typ === 'VÝDAJ' && e.castka >= Math.max(5000, avgVydaj * 3))
      .sort((a,b) => b.ts - a.ts).slice(0, 20)
      .map(e => ({ cas: e.cas, member: e.member, castka: e.castka, valuta: e.valuta, pozn: e.pozn, duvod: `Velký výdaj (průměr ${Math.round(avgVydaj)})` }));

    const dluhAgg = {};
    [...drogyEv, ...weedEv].filter(e => !isVklad(e.typ) && e.member).forEach(e => {
      if (!dluhAgg[e.member]) dluhAgg[e.member] = { member: e.member, goodsValue: 0, deposited: 0 };
      dluhAgg[e.member].goodsValue += e.hodnota;
    });
    ucetEv.filter(e => e.typ === 'PŘÍJEM' && e.valuta === 'USD' && e.member).forEach(e => {
      if (!dluhAgg[e.member]) dluhAgg[e.member] = { member: e.member, goodsValue: 0, deposited: 0 };
      dluhAgg[e.member].deposited += e.castka;
    });
    const dluznici = Object.values(dluhAgg).map(d => ({ ...d, dluh: Math.round(d.goodsValue - d.deposited) }))
      .filter(d => d.dluh > 0).sort((a,b) => b.dluh - a.dluh);

    res.json({
      ok: true,
      generatedAt: sheets.timestamp(),
      recipe: WEED_PLANT,
      finance: { periods: finance, balanceTimeline, stockTimeline, topEarners, weeklyTrend, revenueByCategory, tips },
      aktivita: { members: aktivita, inactiveCount, total: aktivita.length },
      sklad: { stockList, topVklad, topVyber, predikce, podezrele: podezreleSklad, recent: recentMoves },
      zbrane: { topVyber: zbTopVyber, historie: zbHistorie, nevraceno: zbNevraceno },
      drogy: { drugProd, drugVyber, drugZisk, weedProd, weedVyber, weedZisk, chemSpotreba, topVarici },
      bezpecnost: { podezreleTransakce, dluznici },
    });
  } catch (e) {
    console.error('[BLACKBOOK]', e);
    res.json({ ok: false, error: e.message });
  }
});

// ── API — PROFIT CENTRUM ──
app.get('/api/profit-centrum', requireAuth, requireAccess('profit-centrum'), async (req, res) => {
  try {
    const [weedRows, drogyRows, ucetRows] = await Promise.all([
      sheets.getRows('Weed').catch(() => []),
      sheets.getRows('Drogy').catch(() => []),
      sheets.getRows('Účetnictví').catch(() => []),
    ]);

    const allUsers = db.prepare('SELECT * FROM users').all();
    const { map: nameMap } = buildNameMap(allUsers);
    const norm = (name) => normalizeName(name, nameMap);

    const parseCas = (cas) => {
      if (!cas) return 0;
      const s = cas.toString().trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(s).getTime() || 0;
      const m = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})/);
      if (m) return new Date(+m[3], +m[2]-1, +m[1], +m[4], +m[5], +m[6]).getTime();
      const m2 = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
      if (m2) return new Date(+m2[3], +m2[2]-1, +m2[1]).getTime();
      return 0;
    };

    const WEED_SELL = 150;
    const DROGY_P = {}; Object.entries(CONFIG.drogyCeny || {}).forEach(([k,v]) => DROGY_P[k] = v.prodej);
    const isVklad = (t) => t === 'VKLAD' || t === 'PŘÍJEM';
    const now = Date.now();
    const DAY = 86400000;
    const inWindow = (ts, days) => ts > 0 && (now - ts) <= days * DAY;

    const sales = [];
    for (let i = 1; i < drogyRows.length; i++) {
      const r = drogyRows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
      const typ = (r[1]||'').toUpperCase();
      if (isVklad(typ)) continue;
      const member = norm((r[6] && isNaN(r[6])) ? r[6] : (r[7] || r[6]));
      const qty = parseInt(r[3]) || 0;
      const item = r[2] || '?';
      sales.push({ ts: parseCas(r[0]), member, droga: item, qty, hodnota: (DROGY_P[item]||0) * qty });
    }
    for (let i = 1; i < weedRows.length; i++) {
      const r = weedRows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
      const typ = (r[1]||'').toUpperCase();
      if (isVklad(typ)) continue;
      const member = norm((r[6] && isNaN(r[6])) ? r[6] : (r[7] || r[6]));
      const qty = parseInt(r[3]) || 0;
      const item = r[2] || '?';
      const price = (CONFIG.weedCeny[item] && CONFIG.weedCeny[item].prodej) || WEED_SELL;
      sales.push({ ts: parseCas(r[0]), member, droga: item, qty, hodnota: price * qty });
    }

    const ucetEv = [];
    for (let i = 1; i < ucetRows.length; i++) {
      const r = ucetRows[i]; if (!r || !r.some(c => c && c.toString().trim())) continue;
      const member = norm(r[5]);
      const castka = parseFloat((r[2]||'0').toString().replace(',','.')) || 0;
      ucetEv.push({ ts: parseCas(r[0]), typ: (r[1]||'').toUpperCase(), member, castka, valuta: (r[3]||'USD').toUpperCase() });
    }

    const periodDays = { day: 1, week: 7, month: 30 };
    const emptyP = () => ({ prijem_usd: 0, vydaj_usd: 0, prijem_pesos: 0, vydaj_pesos: 0, trzby_sklad: 0 });
    const periods = { day: emptyP(), week: emptyP(), month: emptyP(), total: emptyP() };
    ucetEv.forEach(e => {
      const buckets = ['total'];
      Object.entries(periodDays).forEach(([k, d]) => { if (inWindow(e.ts, d)) buckets.push(k); });
      buckets.forEach(b => {
        const p = periods[b];
        const usd = e.valuta === 'USD';
        if (e.typ === 'PŘÍJEM') p[usd ? 'prijem_usd' : 'prijem_pesos'] += e.castka;
        else p[usd ? 'vydaj_usd' : 'vydaj_pesos'] += e.castka;
      });
    });
    sales.forEach(s => {
      const buckets = ['total'];
      Object.entries(periodDays).forEach(([k, d]) => { if (inWindow(s.ts, d)) buckets.push(k); });
      buckets.forEach(b => { periods[b].trzby_sklad += s.hodnota; });
    });
    Object.values(periods).forEach(p => { p.zisk = Math.round((p.prijem_usd - p.vydaj_usd) * 100) / 100; });

    function buildLeaderboards(days) {
      const inP = (ts) => days == null ? true : inWindow(ts, days);

      const dealerAgg = {};
      sales.filter(s => inP(s.ts) && s.member).forEach(s => {
        if (!dealerAgg[s.member]) dealerAgg[s.member] = { member: s.member, qty: 0, trzby: 0 };
        dealerAgg[s.member].qty += s.qty;
        dealerAgg[s.member].trzby += s.hodnota;
      });
      const dealers = Object.values(dealerAgg).sort((a, b) => b.trzby - a.trzby);

      const drugAgg = {};
      sales.filter(s => inP(s.ts)).forEach(s => {
        if (!drugAgg[s.droga]) drugAgg[s.droga] = { droga: s.droga, qty: 0, trzby: 0 };
        drugAgg[s.droga].qty += s.qty;
        drugAgg[s.droga].trzby += s.hodnota;
      });
      const drugs = Object.values(drugAgg).sort((a, b) => b.trzby - a.trzby);

      const memberAgg = {};
      ucetEv.filter(e => inP(e.ts) && e.member && e.valuta === 'USD').forEach(e => {
        if (!memberAgg[e.member]) memberAgg[e.member] = { member: e.member, prijem: 0, vydaj: 0 };
        if (e.typ === 'PŘÍJEM') memberAgg[e.member].prijem += e.castka;
        else memberAgg[e.member].vydaj += e.castka;
      });
      const members = Object.values(memberAgg).map(m => ({ ...m, net: m.prijem - m.vydaj })).sort((a, b) => b.net - a.net);

      return { dealers, drugs, members };
    }

    const leaderboards = {
      day: buildLeaderboards(1),
      week: buildLeaderboards(7),
      month: buildLeaderboards(30),
      total: buildLeaderboards(null),
    };

    res.json({ ok: true, generatedAt: sheets.timestamp(), periods, leaderboards });
  } catch (e) {
    console.error('[PROFIT-CENTRUM]', e);
    res.json({ ok: false, error: e.message });
  }
});


// ══════════════════════════════════════════════════════════════════════
// DASHBOARD (/home) — chybějící API endpointy
// ══════════════════════════════════════════════════════════════════════
// views/home.js na tyhle 4 endpointy volá `fetch(...)` už od dřívějška,
// ale žádný z nich v serveru vůbec neexistoval — proto vysílačka, jezdící
// ticker nedávné aktivity a Živý puls / Index Caledonie na dashboardu jen
// tiše nic nezobrazily (fetch dostal 404, catch(e){} chybu spolkl).

// ── VYSÍLAČKA — čtení existujícího Discord kanálu (CHANNEL_VYSILACKA) ──────
// discord.js už měl hotovou getVysilackaMessages() přesně pro tohle (bot si
// kanál generuje sám) — home.js na endpoint volal už dřív, jen v serveru
// nikdy nebyl. Bereme nejnovější zprávu: 1. řádek = frekvence, zbytek (pokud
// je) = platnost/poznámka. Pokud bot posílá jiný formát, dej vědět a
// parsování doladím přesně na tvar zprávy.
// Z textu zprávy bota vytáhne jen číslo frekvence (a krátké "Platí do …").
function parseVysilacka(text) {
  const out = { frekvence: null, platnost: '' };
  const withoutTimes = text.replace(/\d{1,2}:\d{2}/g, ' ');
  let m = withoutTimes.match(/frekvenc\w*\s*[:：]?[^0-9]{0,25}(\d{2,6}(?:[.,]\d{1,3})?)/i);
  if (!m) {
    const all = [...withoutTimes.matchAll(/\b(\d{3,6}(?:[.,]\d{1,3})?)\b/g)];
    if (all.length) m = all[all.length - 1];
  }
  if (m) out.frekvence = m[1];
  const v = text.match(/Plat[ií]\s+do\s+\**\s*([^*\n.]+)/i);
  if (v) out.platnost = 'Platí do ' + v[1].trim();
  return out;
}

app.get('/api/vysilacka/latest', requireAuth, async (req, res) => {
  if (!process.env.CHANNEL_VYSILACKA) {
    console.error('[VYSILACKA] Chybí env proměnná CHANNEL_VYSILACKA na Railway — bez ní se nemá odkud číst frekvence. Nastav ji na ID Discord kanálu, kam bot frekvenci píše.');
    return res.json({ ok: true, frekvence: null });
  }
  try {
    const messages = await discord.getVysilackaMessages(1);
    if (!messages || !messages.length) {
      console.error('[VYSILACKA] Discord API nevrátil žádné zprávy z CHANNEL_VYSILACKA (buď je kanál prázdný, nebo bot do něj nevidí — zkontroluj práva "View Channel" + "Read Message History" pro roli bota v tom kanálu).');
      return res.json({ ok: true, frekvence: null });
    }
    const msg = messages[0];
    // Bot může frekvenci posílat jako běžnou zprávu NEBO jako embed — čteme obojí.
    let text = msg.content || '';
    if (!text && Array.isArray(msg.embeds) && msg.embeds.length) {
      const e = msg.embeds[0];
      text = [e.title, e.description, ...(e.fields || []).map(f => `${f.name}: ${f.value}`)].filter(Boolean).join('\n');
    }
    if (!text) {
      console.error('[VYSILACKA] Poslední zpráva nemá ani "content", ani použitelný embed — typický příznak vypnutého "MESSAGE CONTENT INTENT" u bota. Zapni ho v Discord Developer Portal → tvoje aplikace → Bot → Privileged Gateway Intents → Message Content Intent, a ulož.');
      return res.json({ ok: true, frekvence: null });
    }
    // Zobrazujeme JEN vygenerované číslo frekvence (ne celou zprávu bota).
    const parsed = parseVysilacka(text);
    if (!parsed.frekvence) {
      console.error('[VYSILACKA] Ve zprávě se nepodařilo najít číslo frekvence:', text.slice(0, 300));
      return res.json({ ok: true, frekvence: null });
    }
    const frekvence = parsed.frekvence;
    const platnost = parsed.platnost || '';
    res.json({ ok: true, frekvence, platnost });
  } catch (e) {
    console.error('[VYSILACKA]', e.message);
    res.json({ ok: true, frekvence: null });
  }
});

// ── TICKER — jezdící pruh nedávné aktivity napříč sklady + účetnictvím ─────
app.get('/api/ticker', requireAuth, async (req, res) => {
  try {
    const [zbrane, weed, drogy, chemky, ucet] = await Promise.all([
      sheets.getRecentRows('Zbraně', 5).catch(() => []),
      sheets.getRecentRows('Weed', 5).catch(() => []),
      sheets.getRecentRows('Drogy', 5).catch(() => []),
      sheets.getRecentRows('Chemky', 5).catch(() => []),
      sheets.getRecentRows('Účetnictví', 5).catch(() => []),
    ]);
    const events = [
      ...zbrane.map(r => ({ cas: r[0] || '', text: `🔫 ${r[1] || ''} — ${r[2] || '?'} · ${r[5] || '—'}` })),
      ...weed.map(r => ({ cas: r[0] || '', text: `🌿 ${r[1] || ''} — ${r[2] || '?'} · ${r[6] || '—'}` })),
      ...drogy.map(r => ({ cas: r[0] || '', text: `💊 ${r[1] || ''} — ${r[2] || '?'} · ${r[6] || '—'}` })),
      ...chemky.map(r => ({ cas: r[0] || '', text: `⚗️ ${r[1] || ''} — ${r[2] || '?'} · ${r[4] || '—'}` })),
      ...ucet.map(r => {
        const sym = (r[3] || '') === 'USD' ? 'SAD ' : '₱';
        return { cas: r[0] || '', text: `${r[1] === 'PŘÍJEM' ? '💰' : '💸'} ${r[1] || ''} ${sym}${r[2] || ''} · ${r[5] || '—'}` };
      }),
    ];
    events.sort((a, b) => b.cas.localeCompare(a.cas));
    res.json({ ok: true, items: events.slice(0, 14).map(e => e.text) });
  } catch (e) {
    console.error('[TICKER]', e.message);
    res.json({ ok: true, items: [] });
  }
});

// ── CALEDONIA INDEX / ŽIVÝ PULS ─────────────────────────────────────────────
// Kompozitní skóre 0–100 z pokladny, skladu a podílu online členů. Váhy jsou
// orientační — klidně je dolaď, jakmile uvidíš reálná čísla organizace.
// deltaPct = změna oproti poslední uložené hodnotě z PŘEDCHOZÍHO dne (uloženo
// v CALEDONIA_INDEX_FILE), ne oproti minutě předtím.
const CALEDONIA_INDEX_FILE = path.join(DATA_DIR, 'caledonia-index-history.json');
function loadIndexHistory() { try { return JSON.parse(fs.readFileSync(CALEDONIA_INDEX_FILE, 'utf8')); } catch { return {}; } }
function saveIndexHistory(entry) { try { writeJsonAtomic(CALEDONIA_INDEX_FILE, entry); } catch (e) {} }

function computeCaledoniaIndex(skladCelkem, pokladnaUsd, activniPocet, celkemClenu) {
  const financeScore   = Math.min(100, (pokladnaUsd / 50000) * 100);
  const skladScore      = Math.min(100, (skladCelkem / 2000) * 100);
  const aktivitaScore  = celkemClenu > 0 ? Math.min(100, (activniPocet / celkemClenu) * 200) : 0;
  return Math.max(0, Math.min(100, Math.round(financeScore * 0.4 + skladScore * 0.3 + aktivitaScore * 0.3)));
}

app.get('/api/caledonia-index', requireAuth, async (req, res) => {
  try {
    const [{ zbrane, weed, drogy, chemky, ucet }, allUsers] = await Promise.all([
      buildSkladSummary(),
      Promise.resolve(db.prepare('SELECT * FROM users').all()),
    ]);
    const sumStock = (obj) => Object.values(obj || {}).filter(q => q > 0).reduce((a, b) => a + b, 0);
    const skladCelkem = sumStock(zbrane) + sumStock(weed) + sumStock(drogy) + sumStock(chemky);
    const celkemClenu = allUsers.length;
    const onlineNames = new Set();
    for (const client of sseClients) { if (client.albionIcName) onlineNames.add(client.albionIcName); }
    const activniPocet = onlineNames.size;
    const pokladnaUsd = ucet.usd || 0;
    const index = computeCaledoniaIndex(skladCelkem, pokladnaUsd, activniPocet, celkemClenu);

    const hist = loadIndexHistory();
    const todayKey = new Date().toISOString().slice(0, 10);
    let baseline;
    if (hist.lastDay !== todayKey) {
      baseline = hist.lastDay ? hist.lastValue : index; // první běh vůbec — porovnávej sám se sebou (delta 0)
      saveIndexHistory({ lastDay: todayKey, lastValue: index, prevDayValue: baseline });
    } else {
      baseline = hist.prevDayValue != null ? hist.prevDayValue : index;
      saveIndexHistory({ ...hist, lastValue: index });
    }
    const deltaPct = baseline > 0 ? Math.round(((index - baseline) / baseline) * 100) : 0;
    const health = index >= 70 ? 'Vynikající' : index >= 45 ? 'Stabilní' : index >= 25 ? 'Křehký' : 'Kritický';

    res.json({ ok: true, index, deltaPct, health, activniPocet, celkemClenu, pokladnaUsd, skladCelkem });
  } catch (e) {
    console.error('[CALEDONIA INDEX]', e.message);
    res.json({ ok: false, error: e.message });
  }
});

// ── MOJE HISTORIE — nedávná aktivita PŘIHLÁŠENÉHO člena (member dashboard) ──
// ── POTŘEBUJE POZORNOST — staff dashboard widget ────────────────────────────
// Discord už dřív uměl upozornit na nízké zásoby (checkNizkaZasoba), ale jen
// jako jednorázovou zprávu do kanálu — na webu nešlo zjistit "co teď hoří"
// bez otevření každé sekce Skladu zvlášť. Tenhle endpoint jen znovu použije
// existující buildSkladSummary()/loadThresholds()/loadNevyrizeneAkce().
app.get('/api/attention', requireAuth, requireAccess('sklad'), async (req, res) => {
  try {
    const [{ zbrane, weed, drogy, chemky }, thresholds] = await Promise.all([
      buildSkladSummary(),
      Promise.resolve(loadThresholds()),
    ]);
    const SEKCE_LABEL = { zbrane: 'Zbraně', weed: 'Weed', drogy: 'Drogy', chemky: 'Chemky' };
    const lowStock = [];
    for (const [key, data] of Object.entries({ zbrane, weed, drogy, chemky })) {
      const prah = thresholds[key];
      if (!prah) continue;
      for (const [polozka, qty] of Object.entries(data || {})) {
        if (qty > 0 && qty < prah) lowStock.push({ sekce: SEKCE_LABEL[key], polozka, qty, prah });
      }
    }
    lowStock.sort((a, b) => (a.qty / a.prah) - (b.qty / b.prah));
    const nevyrizeneCount = loadNevyrizeneAkce().filter(r => !r.vyrizeno).length;
    res.json({ ok: true, lowStock: lowStock.slice(0, 8), nevyrizeneCount });
  } catch (e) {
    console.error('[ATTENTION]', e.message);
    res.json({ ok: true, lowStock: [], nevyrizeneCount: 0 });
  }
});

app.get('/api/me/history', requireAuth, async (req, res) => {
  try {
    const icName = req.session.icName;
    const [zbraneRows, weedRows, drogyRows, chemkyRows, ucetRows] = await Promise.all([
      sheets.getRows('Zbraně').catch(() => []),
      sheets.getRows('Weed').catch(() => []),
      sheets.getRows('Drogy').catch(() => []),
      sheets.getRows('Chemky').catch(() => []),
      sheets.getRows('Účetnictví').catch(() => []),
    ]);
    const mine = (rows, ucolIdx, limit = 30) => rows.slice(1).filter(r => (r[ucolIdx] || '') === icName).slice(-limit).reverse();
    res.json({
      ok: true,
      zbrane: mine(zbraneRows, 5),
      weed: mine(weedRows, 6),
      drogy: mine(drogyRows, 6),
      chemky: mine(chemkyRows, 4),
      ucet: mine(ucetRows, 5),
    });
  } catch (e) {
    console.error('[ME HISTORY]', e.message);
    res.json({ ok: true, zbrane: [], weed: [], drogy: [], chemky: [], ucet: [] });
  }
});

app.get('/home', requireAuth, async (req, res) => {
  if (req.session.scope === 'legal') return res.send(renderLegalHome(req));
  try {
    const [zbrane, weed, drogy, chemky, ucet, recentUcet, recentZbrane, recentWeed, recentDrogy, recentChemky] = await Promise.all([
      sheets.getStockSummary('Zbraně').catch(() => ({})),
      sheets.getStockSummary('Weed').catch(() => ({})),
      sheets.getStockSummary('Drogy').catch(() => ({})),
      sheets.getStockSummary('Chemky').catch(() => ({})),
      sheets.getAccountingSummary().catch(() => ({ usd: 0, pesos: 0 })),
      sheets.getRecentRows('Účetnictví', 5).catch(() => []),
      sheets.getRecentRows('Zbraně', 3).catch(() => []),
      sheets.getRecentRows('Weed', 3).catch(() => []),
      sheets.getRecentRows('Drogy', 3).catch(() => []),
      sheets.getRecentRows('Chemky', 3).catch(() => []),
    ]);
    res.send(renderHome(req, { zbrane, weed, drogy, chemky, ucet, recentUcet, recentZbrane, recentWeed, recentDrogy, recentChemky }));
  } catch (e) {
    res.send(renderHome(req, { zbrane: {}, weed: {}, drogy: {}, chemky: {}, ucet: { usd: 0, pesos: 0 }, recentUcet: [], recentZbrane: [], recentWeed: [], recentDrogy: [], recentChemky: [] }));
  }
});

app.get('/dashboard', requireAuth, async (req, res) => res.redirect('/home'));


app.get('/sklad', requireAuth, requireAccess('sklad-view'), async (req, res) => {
  try {
    const { zbrane, weed, drogy, chemky, ucet, recentUcet } = await buildSkladSummary();
    const cenik = loadCenik();
    const katalog = loadKatalog();
    res.send(renderDashboard(req, { zbrane, weed, drogy, chemky, ucet, recentUcet, cenik, katalog }));
  } catch (e) {
    res.send(renderDashboard(req, { zbrane: {}, weed: {}, drogy: {}, chemky: {}, ucet: { usd: 0, pesos: 0 }, recentUcet: [], cenik: loadCenik(), katalog: loadKatalog() }));
  }
});

app.get('/weed-sazeni', requireAuth, (req, res) => res.send(renderWeedSazeni(req)));
app.get('/blackbook', requireAuth, requireAccess('blackbook'), (req, res) => res.send(renderBlackbook(req)));
app.get('/profit-centrum', requireAuth, requireAccess('profit-centrum'), (req, res) => res.send(renderProfitCentrum(req)));
app.get('/nastenska', requireAuth, requireAccess('nastenska'), (req, res) => res.send(renderNastenska(req)));
app.get('/kodex', requireAuth, (req, res) => res.send(renderKodex(req)));
app.get('/audit', requireAuth, requireAccess('audit'), (req, res) => res.send(renderAudit(req)));
app.get('/statistiky', requireAuth, requireAccess('statistiky'), (req, res) => res.send(renderStatistiky(req)));
app.get('/lore', requireAuth, (req, res) => res.send(renderLore(req)));
app.get('/hierarchy', requireAuth, (req, res) => res.send(renderHierarchy(req)));
app.get('/rodokmen', requireAuth, (req, res) => res.send(renderRodokmen(req)));
app.get('/prehled', requireAuth, (req, res) => res.send(renderPrehled(req)));
app.get('/vyznamenani', requireAuth, (req, res) => res.send(renderVyznamenani(req)));
app.get('/audit-me', requireAuth, (req, res) => res.send(renderAuditMe(req)));
// Informace o skupinách; původní poznámky zůstávají na /informace/puvodni
const SKUPINY_FILE = path.join(DATA_DIR, 'skupiny.json');
const nactiSkupiny = () => fs.existsSync(SKUPINY_FILE) ? JSON.parse(fs.readFileSync(SKUPINY_FILE, 'utf8')) : [];
const ulozSkupiny = d => { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(SKUPINY_FILE, JSON.stringify(d)); };
app.get('/informace/puvodni', requireAuth, (req, res) => res.send(renderInformace(req)));
app.get('/informace', requireAuth, requireAccess('informace'), (req, res) => res.send(require('./views/skupiny')(req)));
app.get('/api/skupiny', requireAuth, requireAccess('informace'), (req, res) => res.json({ ok: true, skupiny: nactiSkupiny() }));
app.post('/api/skupiny', requireAuth, requireAccess('informace'), (req, res) => {
  const b = req.body || {}, t = (v, max) => String(v || '').trim().slice(0, max);
  const g = {
    id: t(b.id, 40) || Date.now().toString(36),
    nazev: t(b.nazev, 80), vztah: ['pratelsky', 'obchodni', 'neutralni', 'nepratelsky'].includes(b.vztah) ? b.vztah : 'neutralni',
    cisla: t(b.cisla, 2000), podniky: t(b.podniky, 2000), poznamky: t(b.poznamky, 6000),
    fotky: (Array.isArray(b.fotky) ? b.fotky : []).filter(f => typeof f === 'string' && f.startsWith('data:image/jpeg;base64,') && f.length < 600000).slice(0, 6),
    upravil: req.session.icName, upraveno: new Date().toISOString(),
  };
  if (!g.nazev) return res.json({ ok: false, error: 'Chybí název skupiny' });
  const list = nactiSkupiny(), i = list.findIndex(x => x.id === g.id);
  if (i < 0) list.push(g); else list[i] = g;
  ulozSkupiny(list);
  res.json({ ok: true });
});
app.delete('/api/skupiny/:id', requireAuth, requireAccess('informace'), (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Mazat smí jen Founder/Council' });
  ulozSkupiny(nactiSkupiny().filter(x => x.id !== req.params.id));
  res.json({ ok: true });
});
app.get('/denik', requireAuth, (req, res) => res.send(renderDenik(req)));
app.get('/garaz', requireAuth, (req, res) => res.send(renderGaraz(req)));
app.get('/leaderboard', requireAuth, (req, res) => res.send(renderLeaderboard(req)));
app.get('/spis', requireAuth, requireAccess('spis'), (req, res) => {
  res.send(renderSpisy(req));
});
app.get('/bazar', requireAuth, requireAccess('bazar'), (req, res) => res.send(renderBazar(req)));
app.get('/mentoring', requireAuth, requireAccess('mentoring'), (req, res) => res.send(renderMentoring(req)));
app.get('/galerie', requireAuth, (req, res) => {
  if (req.session.isAssociate) return res.status(403).send('Galerie je dostupná od hodnosti Member. <a href="/home">Zpět</a>');
  res.send(renderGallery(req));
});

app.get('/albion-world*', requireAuth, (req, res) => res.redirect('/albion'));
app.get('/albion', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  const photo = (user && (user.card_photo || user.avatar_url)) || '/logo.png';
  res.send(renderAlbion(req, { photo, lastLoginAt: user?.last_login_at || null }));
});

// ── /API/HEALTH ──
app.get('/api/health', async (req, res) => {
  const status = { ok: true, timestamp: new Date().toISOString(), checks: {} };
  try {
    await sheets.getRows('Zbraně');
    status.checks.sheets = 'ok';
  } catch (e) { status.checks.sheets = 'error'; status.ok = false; }
  try {
    db.prepare('SELECT * FROM users WHERE id = ?').get(-1);
    status.checks.db = 'ok';
  } catch (e) { status.checks.db = 'error'; status.ok = false; }
  status.checks.discord = (process.env.DISCORD_TOKEN && process.env.GUILD_ID) ? 'configured' : 'not_configured';
  res.status(status.ok ? 200 : 503).json(status);
});

// ── GARBAGE COLLECTION OSAMOCENÝCH NAHRANÝCH SOUBORŮ ──
function gcOrphanedUploads() {
  try {
    const garageFiles = new Set(loadGarage().map(c => c.image && path.basename(c.image)).filter(Boolean));
    fs.readdirSync(GARAGE_UPLOADS_DIR).forEach(f => {
      if (!garageFiles.has(f)) { try { fs.unlinkSync(path.join(GARAGE_UPLOADS_DIR, f)); console.log('[GC] Smazán osamocený garage upload:', f); } catch (e) {} }
    });
  } catch (e) {}
  try {
    const allUsersGc = db.prepare('SELECT * FROM users').all();
    const cardFiles = new Set(allUsersGc.map(u => u.card_photo && path.basename(u.card_photo)).filter(Boolean));
    fs.readdirSync(CARD_UPLOADS_DIR).forEach(f => {
      if (!cardFiles.has(f)) { try { fs.unlinkSync(path.join(CARD_UPLOADS_DIR, f)); console.log('[GC] Smazán osamocený card upload:', f); } catch (e) {} }
    });
  } catch (e) {}
  try {
    const galleryFiles = new Set(loadGallery().map(i => i.image && path.basename(i.image)).filter(Boolean));
    fs.readdirSync(GALLERY_UPLOADS_DIR).forEach(f => {
      if (!galleryFiles.has(f)) { try { fs.unlinkSync(path.join(GALLERY_UPLOADS_DIR, f)); console.log('[GC] Smazán osamocený gallery upload:', f); } catch (e) {} }
    });
  } catch (e) {}
  try {
    const nemFiles = new Set(loadNemovitosti().flatMap(n => (n.images || []).map(p => path.basename(p))));
    fs.readdirSync(NEMOVITOSTI_UPLOADS_DIR).forEach(f => {
      if (!nemFiles.has(f)) { try { fs.unlinkSync(path.join(NEMOVITOSTI_UPLOADS_DIR, f)); console.log('[GC] Smazán osamocený nemovitosti upload:', f); } catch (e) {} }
    });
  } catch (e) {}
  try {
    const rodFiles = new Set(loadRodokmen().persons.map(p => p.foto && path.basename(p.foto)).filter(Boolean));
    fs.readdirSync(RODOKMEN_UPLOADS_DIR).forEach(f => {
      if (!rodFiles.has(f)) { try { fs.unlinkSync(path.join(RODOKMEN_UPLOADS_DIR, f)); console.log('[GC] Smazán osamocený rodokmen upload:', f); } catch (e) {} }
    });
  } catch (e) {}
  try {
    const bazarFiles = new Set(loadBazar().map(i => i.image && path.basename(i.image)).filter(Boolean));
    fs.readdirSync(BAZAR_UPLOADS_DIR).forEach(f => {
      if (!bazarFiles.has(f)) { try { fs.unlinkSync(path.join(BAZAR_UPLOADS_DIR, f)); console.log('[GC] Smazán osamocený bazar upload:', f); } catch (e) {} }
    });
  } catch (e) {}
}
setInterval(gcOrphanedUploads, 6 * 60 * 60 * 1000);
setTimeout(gcOrphanedUploads, 60 * 1000);

// ── RESERVE FUND — konfigurovatelná výše odvodu ─────────────────────────────
// Peníze z Reserve Fondu se zapisují do SAMOSTATNÉHO účetního listu
// 'Reserve Fond' (viz sheets.getAccountingSummary(sheetName)) — organizace
// vede dva oddělené bankovní účty a Reserve Fund se do hlavní pokladny
// ('Účetnictví', zobrazované na Dashboardu/Skladu/Blackbooku/Profit centru)
// vůbec nezapočítává.
const RESERVE_FUND_SHEET_NAME = 'Reserve Fond';
const RESERVE_FUND_CONFIG_FILE = path.join(DATA_DIR, 'reserve-fund-config.json');
const RESERVE_FUND_AMOUNT_DEFAULT = 5000;
function loadReserveFundConfig() {
  try {
    if (!fs.existsSync(RESERVE_FUND_CONFIG_FILE)) return { amount: RESERVE_FUND_AMOUNT_DEFAULT, enabled: true };
    const d = JSON.parse(fs.readFileSync(RESERVE_FUND_CONFIG_FILE, 'utf8'));
    return { amount: Number.isFinite(d.amount) && d.amount > 0 ? d.amount : RESERVE_FUND_AMOUNT_DEFAULT, enabled: d.enabled !== false };
  } catch { return { amount: RESERVE_FUND_AMOUNT_DEFAULT, enabled: true }; }
}
function saveReserveFundConfig(cfg) { try { writeJsonAtomic(RESERVE_FUND_CONFIG_FILE, cfg); } catch (e) { console.error('[RESERVE FUND CONFIG]', e.message); } }
function getReserveFundAmount() { return loadReserveFundConfig().amount; }
function reserveFundEnabled() { return loadReserveFundConfig().enabled; }

app.get('/api/reserve-fund/config', requireAuth, (req, res) => {
  res.json({ ok: true, amount: getReserveFundAmount(), enabled: reserveFundEnabled() });
});
app.put('/api/reserve-fund/config', requireAuth, requireAccess('audit'), (req, res) => {
  if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Výši Reserve Fondu smí měnit jen Founder/Council' });
  const cfg = loadReserveFundConfig();
  if (req.body.amount !== undefined) {
    const amount = parseInt(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return res.json({ ok: false, error: 'Neplatná částka (1–100 000)' });
    cfg.amount = amount;
  }
  if (req.body.enabled !== undefined) cfg.enabled = req.body.enabled === true || req.body.enabled === 'true';
  saveReserveFundConfig(cfg);
  broadcastSSE('reserveFundConfigUpdate', { amount: cfg.amount, enabled: cfg.enabled });
  res.json({ ok: true, amount: cfg.amount, enabled: cfg.enabled });
});

// Vrátí datum (YYYY-MM-DD) nejbližší neděle TOHOTO týdne
function getReserveWeekKey(date) {
  const d = date ? new Date(date) : new Date();
  const day = d.getDay();
  const diffToSunday = day === 0 ? 0 : 7 - day;
  const sunday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToSunday);
  return sunday.toISOString().slice(0, 10);
}

const RESERVE_FUND_FILE = path.join(DATA_DIR, 'reserve-fund.json');
function loadReserveFund() {
  try {
    if (!fs.existsSync(RESERVE_FUND_FILE)) {
      const seedWeek = getReserveWeekKey();
      const seedNow = new Date().toISOString();
      const seed = [
        { id: 'rf_seed_1', weekKey: seedWeek, icName: 'Sauvage Yildiz', amount: getReserveFundAmount(), paidAt: seedNow, signed: true, signedAt: seedNow },
        { id: 'rf_seed_2', weekKey: seedWeek, icName: 'Christopher Anthony Sinclair', amount: getReserveFundAmount(), paidAt: seedNow, signed: true, signedAt: seedNow },
      ];
      writeJsonAtomic(RESERVE_FUND_FILE, seed);
      return seed;
    }
    const d = JSON.parse(fs.readFileSync(RESERVE_FUND_FILE, 'utf8'));
    return Array.isArray(d) ? d : [];
  } catch { return []; }
}
function saveReserveFund(list) { try { writeJsonAtomic(RESERVE_FUND_FILE, list); } catch (e) { console.error('[RESERVE FUND]', e.message); } }

// Finance firmy Leopolds (druhý web, jen pro čtení)
app.get('/api/firma', requireAuth, async (req, res) => {
  const { LEOPOLDS_URL, SHARED_KEY } = process.env;
  if (!LEOPOLDS_URL || !SHARED_KEY) return res.json({ ok: false, error: 'Propojení ještě není nastavené' });
  try {
    const r = await fetch(LEOPOLDS_URL.replace(/\/+$/, '') + '/api/shared/finance', { headers: { 'x-shared-key': SHARED_KEY }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    res.set('Cache-Control', 'no-store').json(await r.json());
  } catch (e) {
    console.error('[FIRMA]', e.message);
    res.json({ ok: false, error: 'Web Leopolds teď neodpovídá' });
  }
});
app.get('/firma', requireAuth, (req, res) => {
  const { baseStyles } = require('./styles');
  const { renderNav } = require('./nav');
  res.send(`<!DOCTYPE html><html lang="cs"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Leopolds</title>${baseStyles()}</head><body>
  ${renderNav(req, 'firma')}
  <main><h1 class="page-title">Leopolds</h1><p class="page-sub" id="stav">Načítám…</p>
  <div class="card odvod-hero"><div class="odvod-sum" id="bilance">—</div><p>Bilance firmy: tržby a příjmy minus výdaje</p></div>
  <div class="card"><div class="card-title">Tento měsíc</div><div id="mesic"></div></div>
  <div class="card"><div class="card-title">Poslední pohyby</div><div id="pohyby"></div></div></main>
  <script>(()=>{
  const $=id=>document.getElementById(id), usd=n=>Number(n||0).toLocaleString('cs-CZ')+' $';
  const row=(a,b)=>{const d=document.createElement('div');d.className='odvod-row ok';[a,b].forEach(t=>{const s=document.createElement('span');s.textContent=t;d.append(s);});return d;};
  async function load(){
    const d=await fetch('/api/firma',{cache:'no-store'}).then(r=>r.json()).catch(()=>({ok:false,error:'Nepodařilo se načíst data'}));
    if(!d.ok){$('stav').textContent=d.error||'Data nejsou dostupná';return;}
    $('stav').textContent='Aktuální k '+new Date().toLocaleTimeString('cs-CZ');
    $('bilance').textContent=usd(d.balance);
    $('mesic').replaceChildren(row('Tržby',usd(d.month.rev)),row('Ostatní příjmy',usd(d.month.inc)),row('Výdaje',usd(d.month.out)));
    $('pohyby').replaceChildren(...d.moves.map(m=>row(m.date+' · '+(m.name||m.cat||''),(m.kind==='out'?'− ':'+ ')+usd(m.amount))));
  }
  load();setInterval(load,60000);})();</script></body></html>`);
});

app.get('/odvod', requireAuth, (req, res) => {
  const { baseStyles } = require('./styles');
  const { renderNav } = require('./nav');
  res.send(`<!DOCTYPE html><html lang="cs"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Odvod</title>${baseStyles()}</head><body>
  ${renderNav(req, 'odvod')}
  <main><h1 class="page-title">Odvod</h1><p class="page-sub">Týdenní příspěvek na rodinný účet.</p>
  <div class="card odvod-hero"><div id="castka" class="odvod-sum">…</div><p id="stav"></p><button id="pay" class="odvod-btn" hidden>Zaplatit a podepsat</button></div>
  <div class="card" id="sprava" hidden><div class="card-header"><span class="card-title">Správa odvodu</span></div>
    <p><button class="odvod-btn" id="prepnout"></button></p>
    <p><label>Týdenní částka ($) <input type="number" id="nova" min="1"></label> <button class="odvod-btn" id="ulozit">Uložit částku</button></p>
    <p><label>Skutečný stav účtu ($) <input type="number" id="zust" min="0"></label> <label>Za co <input id="duvod" maxlength="200" placeholder="např. nájem sídla"></label> <button class="odvod-btn" id="upravit">Upravit účet</button></p>
    <p id="hlaska"></p></div>
  <div class="card"><div class="card-header"><span class="card-title">Tento týden</span><span class="card-badge" id="pocet"></span></div><div id="lide"></div></div></main>
  <script>(()=>{
  const $=id=>document.getElementById(id), usd=n=>Number(n||0).toLocaleString('cs-CZ')+' $';
  async function load(){
    try{
      const d=await (await fetch('/api/reserve-fund',{cache:'no-store'})).json();
      $('castka').textContent=usd(d.amount);
      $('stav').textContent=(d.enabled===false?'Odvod je teď vypnutý.':d.exempt?'Odvod se tě netýká.':d.paidByMe?'Tento týden máš zaplaceno.':'Tento týden ještě nemáš zaplaceno.')+' Na rodinném účtu: '+usd(d.ucetReserve?.usd);
      $('pay').hidden=d.enabled===false||d.exempt||d.paidByMe;
      $('pocet').textContent=d.paidCount+' z '+d.totalCount;
      $('lide').replaceChildren(...d.members.map(m=>{const r=document.createElement('div');r.className='odvod-row'+(m.paid?' ok':'');const a=document.createElement('span'),b=document.createElement('span');a.textContent=m.icName;b.textContent=m.paid?'Zaplaceno':'Dluží';r.append(a,b);return r;}));
    }catch(e){$('stav').textContent='Data se nepodařilo načíst, obnov stránku.';}
  }
  $('pay').onclick=async()=>{
    $('pay').disabled=true;
    try{const d=await (await fetch('/api/reserve-fund/pay',{method:'POST'})).json();await load();if(!d.ok)$('stav').textContent=d.error;}
    catch(e){$('stav').textContent='Platbu se nepodařilo odeslat.';}
    $('pay').disabled=false;
  };
  async function posli(url,method,body){
    const d=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.json()).catch(()=>({ok:false}));
    $('hlaska').textContent=d.ok?'Uloženo.':(d.error||'Nepovedlo se uložit.');
    await sprava();await load();
  }
  async function sprava(){
    const a=await fetch('/api/reserve-fund/admin').then(r=>r.json()).catch(()=>null);
    if(!a||!a.ok)return;
    const c=await (await fetch('/api/reserve-fund/config',{cache:'no-store'})).json();
    $('sprava').hidden=false;$('nova').value=c.amount;
    $('prepnout').textContent=c.enabled?'Vypnout odvod':'Spustit odvod';
    $('prepnout').onclick=()=>posli('/api/reserve-fund/config','PUT',{enabled:!c.enabled});
  }
  $('ulozit').onclick=()=>posli('/api/reserve-fund/config','PUT',{amount:Number($('nova').value)});
  $('upravit').onclick=()=>posli('/api/reserve-fund/ucet','POST',{zustatek:$('zust').value,duvod:$('duvod').value});
  sprava();load();})();</script></body></html>`);
});

// Správa odvodu — stejné oprávnění jako přepínač v Auditu
app.get('/api/reserve-fund/admin', requireAuth, requireAccess('audit'), (req, res, next) => req.session.accessLevel === 1 ? next() : res.status(403).json({ ok: false, error: 'Jen Founder/Council' }), (req, res) => res.json({ ok: true }));
app.post('/api/reserve-fund/ucet', requireAuth, requireAccess('audit'), (req, res, next) => req.session.accessLevel === 1 ? next() : res.status(403).json({ ok: false, error: 'Jen Founder/Council' }), async (req, res) => {
  const cil = Number(req.body.zustatek);
  const duvod = String(req.body.duvod || '').trim().slice(0, 200);
  if (req.body.zustatek === '' || !Number.isFinite(cil) || cil < 0 || cil > 50_000_000) return res.json({ ok: false, error: 'Neplatná částka' });
  if (!duvod) return res.json({ ok: false, error: 'Napiš, za co se platilo nebo proč zůstatek měníš' });
  try {
    const rozdil = Math.round((cil - Number((await sheets.getAccountingSummary(RESERVE_FUND_SHEET_NAME)).usd)) * 100) / 100;
    if (!Number.isFinite(rozdil)) throw new Error('neznámý zůstatek');
    if (rozdil) {
      const typ = rozdil > 0 ? 'PŘÍJEM' : 'VÝDAJ';
      await sheets.appendRow(RESERVE_FUND_SHEET_NAME, [sheets.timestamp(), typ, Math.abs(rozdil), 'USD', duvod, req.session.icName]);
      await discord.notifyAudit(RESERVE_FUND_SHEET_NAME, req.session.icName, req.session.discordUsername, `${typ} — SAD ${Math.abs(rozdil)} | ${duvod}`).catch(() => {});
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('[ODVOD ÚČET]', e.message);
    res.status(502).json({ ok: false, error: 'Zápis do tabulky se nepovedl' });
  }
});

app.get('/api/reserve-fund', requireAuth, async (req, res) => {
  const weekKey = getReserveWeekKey();
  if (!reserveFundEnabled()) {
    // Reserve Fund je vypnutý: nikdo nic neplatí, nikdo nemá dluh
    const ucetOff = await sheets.getAccountingSummary(RESERVE_FUND_SHEET_NAME).catch(() => ({ usd: 0, pesos: 0 }));
    return res.json({ ok: true, enabled: false, weekKey, amount: getReserveFundAmount(), exempt: true, paidByMe: true, members: [], paidCount: 0, totalCount: 0, ucetReserve: ucetOff });
  }
  const list = loadReserveFund();
  const entriesThisWeek = list.filter(r => r.weekKey === weekKey);
  const paidSet = new Set(entriesThisWeek.map(r => r.icName));
  const allUsers = db.prepare('SELECT * FROM users').all();
  const members = allUsers.filter(u => u.ic_name && !u.is_associate && scopeFor(u.id, u.access_level || 3) === req.session.scope).map(u => ({ icName: u.ic_name, paid: paidSet.has(u.ic_name) }))
    .sort((a, b) => Number(a.paid) - Number(b.paid) || a.icName.localeCompare(b.icName, 'cs'));
  const ucetReserve = await sheets.getAccountingSummary(RESERVE_FUND_SHEET_NAME).catch(() => ({ usd: 0, pesos: 0 }));
  res.json({
    ok: true,
    weekKey,
    amount: getReserveFundAmount(),
    exempt: !!req.session.isAssociate,
    paidByMe: paidSet.has(req.session.icName),
    members,
    paidCount: members.filter(m => m.paid).length,
    totalCount: members.length,
    ucetReserve,
  });
});

app.post('/api/reserve-fund/pay', requireAuth, async (req, res) => {
  if (!reserveFundEnabled()) return res.json({ ok: false, error: 'Odvod je momentálně vypnutý — nic se neplatí.' });
  const weekKey = getReserveWeekKey();
  const list = loadReserveFund();
  if (list.some(r => r.weekKey === weekKey && r.icName === req.session.icName)) {
    return res.json({ ok: false, error: 'Za tento týden jsi odvod už zaplatil/a a podepsal/a.' });
  }

  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;
  const cas = sheets.timestamp();
  const amount = getReserveFundAmount();
  const poznamka = `Reserve Fund — týden do ${weekKey} — ${uzivatel}`;

  try {
    // Zapisuje se na SAMOSTATNÝ účet Reserve Fondu — ne do hlavního 'Účetnictví'
    // — takže tahle částka nikdy nevstoupí do hlavní pokladny organizace.
    // sheets.appendRow si list 'Reserve Fond' sám vytvoří, pokud v tabulce chybí.
    await sheets.appendRow(RESERVE_FUND_SHEET_NAME, [cas, 'PŘÍJEM', amount, 'USD', poznamka, uzivatel]);
  } catch (e) {
    console.error('[RESERVE FUND] Zápis do Sheets selhal:', e.message);
    return res.status(502).json({ ok: false, error: 'Zápis do účetní tabulky se nepovedl, zkus to prosím znovu.' });
  }

  await discord.notifyReserveFundZaplaceno(weekKey, uzivatel, discordUser).catch(() => {});
  await discord.notifyAudit(RESERVE_FUND_SHEET_NAME, uzivatel, discordUser, `PŘÍJEM — SAD ${amount} | ${poznamka}`);

  const entry = {
    id: `rf_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
    weekKey, icName: uzivatel, amount,
    paidAt: new Date().toISOString(), signed: true, signedAt: new Date().toISOString(),
  };
  list.push(entry);
  saveReserveFund(list);
  broadcastSSE('reserveFundUpdate', { weekKey, icName: uzivatel });

  res.json({ ok: true, entry });
});

// ── KUFR AUTA — nahlášení vkladu hotovosti (SAD) ──────────────────────────────
// Členi (level 3) nemají přístup na hlavní účet ('sklad' vyžaduje level <= 2) —
// peníze proto fyzicky nechávají v kufru auta a tady jen NAHLÁSÍ, že je tam
// vložili, ať má vedení potvrzení, že to opravdu udělal dotyčný člověk.
// Zapisuje se do SAMOSTATNÉHO listu 'Kufr' — nikdy ne do hlavní 'Účetnictví',
// takže se tím peníze na hlavní účet nepřipíšou samy od sebe. Senior Member
// a výš mají přímý přístup na hlavní účet (/api/ucet) a peníze z kufru na
// něj zapisují ručně, až je fyzicky vyzvednou.
const KUFR_SHEET_NAME = 'Kufr';

app.post('/api/kufr/vklad', requireAuth, async (req, res) => {
  const { castka } = req.body;
  const amount = parseFloat(castka);
  if (!isAmount(amount)) return res.json({ ok: false, error: 'Neplatná částka (max 1 000 000)' });

  const cas = sheets.timestamp();
  const uzivatel = req.session.icName;
  const discordUser = req.session.discordUsername;
  const poznamka = `Vklad do kufru auta — nahlásil/a ${uzivatel}`;

  try {
    // sheets.appendRow si list 'Kufr' sám vytvoří, pokud v tabulce chybí.
    await sheets.appendRow(KUFR_SHEET_NAME, [cas, 'VKLAD', amount, 'USD', poznamka, uzivatel]);
  } catch (e) {
    console.error('[KUFR] Zápis do Sheets selhal:', e.message);
    return res.status(502).json({ ok: false, error: 'Zápis se nepovedl, zkus to prosím znovu.' });
  }

  await discord.notifyAudit(KUFR_SHEET_NAME, uzivatel, discordUser, `VKLAD (kufr auta) — SAD ${amount}`);
  broadcastSSE('kufrUpdate', { castka: amount, uzivatel, cas });
  flagNevyrizeno('Vklad (kufr)', uzivatel, `SAD ${amount}`, cas);

  res.json({ ok: true });
});

// GET — seznam nevyřízených (a naposledy vyřízených) akcí pro vedení.
app.get('/api/nevyrizene', requireAuth, requireAccess('sklad'), (req, res) => {
  try {
    const list = loadNevyrizeneAkce();
    const nevyrizene = list.filter(r => !r.vyrizeno);
    const vyrizene = list.filter(r => r.vyrizeno).slice(0, 50);
    res.json({ ok: true, nevyrizene, vyrizene });
  } catch (e) {
    console.error('[NEVYRIZENE]', e.message);
    res.status(500).json({ ok: false, error: 'Načtení se nepodařilo' });
  }
});

// POST — přepnutí stavu (spárovat / vrátit zpět). requireAccess('sklad') = jen Senior Member a výš.
app.post('/api/nevyrizene/vyresit', requireAuth, requireAccess('sklad'), (req, res) => {
  const id = parseInt(req.body.id);
  if (!Number.isInteger(id)) return res.json({ ok: false, error: 'Neplatné ID' });
  const list = loadNevyrizeneAkce();
  const row = list.find(r => r.id === id);
  if (!row) return res.json({ ok: false, error: 'Záznam nenalezen' });
  row.vyrizeno = !row.vyrizeno;
  row.vyrizil = row.vyrizeno ? req.session.icName : null;
  row.vyrizeno_cas = row.vyrizeno ? sheets.timestamp() : null;
  saveNevyrizeneAkce(list);
  res.json({ ok: true, vyrizeno: row.vyrizeno });
});

const RESERVE_FUND_ALERT_FILE = path.join(DATA_DIR, 'reserve-fund-alert-sent.json');
function loadLastReserveAlertWeek() { try { return JSON.parse(fs.readFileSync(RESERVE_FUND_ALERT_FILE, 'utf8')).week || null; } catch { return null; } }
function saveLastReserveAlertWeek(week) { try { writeJsonAtomic(RESERVE_FUND_ALERT_FILE, { week }); } catch (e) {} }

function checkReserveFundAfterWeekend() {
  try {
    if (!reserveFundEnabled()) return;
    const now = new Date();
    if (now.getDay() === 0) return;
    const lastSundayKey = getReserveWeekKey(new Date(now.getTime() - 86400000));
    if (new Date(lastSundayKey).getTime() > now.getTime()) return;
    if (loadLastReserveAlertWeek() === lastSundayKey) return;

    const list = loadReserveFund();
    const paidSet = new Set(list.filter(r => r.weekKey === lastSundayKey).map(r => r.icName));
    const allUsers = db.prepare('SELECT * FROM users').all();
    const dluznici = allUsers.filter(u => u.ic_name && !u.is_associate && !paidSet.has(u.ic_name)).map(u => u.ic_name);

    if (dluznici.length) discord.notifyReserveFundDluznici(lastSundayKey, dluznici).catch(() => {});
    saveLastReserveAlertWeek(lastSundayKey);
  } catch (e) { console.error('[RESERVE FUND CHECK]', e.message); }
}
setInterval(checkReserveFundAfterWeekend, 30 * 60 * 1000);
setTimeout(checkReserveFundAfterWeekend, 20 * 1000);

// ── PŘIPOMÍNKY: sklizeň 30 minut předem, odvod v neděli od 18:00 ────────────
const ODVOD_PRIPOMINKA_FILE = path.join(DATA_DIR, 'odvod-pripominka.json');
let pripominkyBezi = false;
async function zkontrolujPripominky() {
  if (pripominkyBezi) return;
  pripominkyBezi = true;
  try {
    const now = Date.now();
    for (const t of loadWeedTimers()) {
      if (t.upozorneno || t.endsAt <= now || t.endsAt - now > 30 * 60 * 1000) continue;
      const u = db.findByIcName(t.createdBy);
      if (!(await discord.notifyWeedZraje(t, u && u.discord_id))) continue;
      const timers = loadWeedTimers();   // znovu načíst, mezitím se mohly změnit
      const x = timers.find(y => y.id === t.id);
      if (x) { x.upozorneno = true; saveWeedTimers(timers); }
    }

    const praha = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Prague' }));
    if (praha.getDay() !== 0 || praha.getHours() < 18 || !reserveFundEnabled()) return;
    const week = getReserveWeekKey();
    let last = null;
    try { last = JSON.parse(fs.readFileSync(ODVOD_PRIPOMINKA_FILE, 'utf8')).week; } catch {}
    if (last === week) return;
    const paid = new Set(loadReserveFund().filter(r => r.weekKey === week).map(r => r.icName));
    const dluzi = db.prepare('SELECT * FROM users').all().filter(u => u.ic_name && !u.is_associate && !paid.has(u.ic_name));
    if (dluzi.length && !(await discord.notifyOdvodPripominka(dluzi.map(u => u.ic_name), dluzi.map(u => u.discord_id).filter(Boolean), getReserveFundAmount()))) return;
    writeJsonAtomic(ODVOD_PRIPOMINKA_FILE, { week });
  } catch (e) { console.error('[PRIPOMINKY]', e.message); }
  finally { pripominkyBezi = false; }
}
setInterval(zkontrolujPripominky, 60 * 1000);

// ── AUTOMATICKÝ TÝDENNÍ SOUHRN BLACKBOOKU DO DISCORDU ───────────────────────
async function sendWeeklyBlackbookSummary() {
  try {
    const ucetRows = await sheets.getRows('Účetnictví').catch(() => []);
    const now = Date.now(), WEEK = 7 * 86400000;
    let income = 0, expense = 0, ops = 0;
    for (let i = 1; i < ucetRows.length; i++) {
      const r = ucetRows[i]; if (!r || !r[0]) continue;
      const ts = (() => { const s = (r[0] || '').toString(); const m = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})/); return m ? new Date(+m[3], +m[2]-1, +m[1], +m[4], +m[5], +m[6]).getTime() : 0; })();
      if (now - ts > WEEK || ts === 0) continue;
      ops++;
      const castka = parseFloat((r[2] || '0').replace(',', '.')) || 0;
      if ((r[1] || '').toUpperCase() === 'PŘÍJEM') income += castka; else expense += castka;
    }
    const allUsersWk = db.prepare('SELECT * FROM users').all();
    const inactiveCount = allUsersWk.filter(u => {
      const loginTs = u.last_login_at ? new Date(u.last_login_at).getTime() : 0;
      return !loginTs || (now - loginTs) > WEEK;
    }).length;
    await discord.notifyTydenniSouhrn({ income, expense, net: income - expense, ops, inactiveCount, totalMembers: allUsersWk.length });
  } catch (e) { console.error('[WEEKLY BLACKBOOK SUMMARY]', e.message); }
}

const WEEKLY_SUMMARY_FILE = path.join(DATA_DIR, 'weekly-summary-sent.json');
function loadLastWeeklySummarySent() { try { return JSON.parse(fs.readFileSync(WEEKLY_SUMMARY_FILE, 'utf8')).at || 0; } catch { return 0; } }
function saveLastWeeklySummarySent(ts) { try { writeJsonAtomic(WEEKLY_SUMMARY_FILE, { at: ts }); } catch (e) {} }

setInterval(() => {
  try {
    const now = new Date();
    const lastSent = loadLastWeeklySummarySent();
    if (now.getDay() === 1 && now.getHours() === 9 && (Date.now() - lastSent) > 6 * 86400000) {
      saveLastWeeklySummarySent(Date.now());
      sendWeeklyBlackbookSummary();
    }
  } catch (e) {}
}, 5 * 60 * 1000);


// ── GLOBÁLNÍ POJISTKA ────────────────────────────────────────────────────────
// Node 18+ defaultně ukončí celý proces při jakékoliv nezachycené promise
// rejection (přesně tohle shodilo server u /api/reserve-fund/pay). Tady se
// taková chyba jen zaloguje a server běží dál — jednotlivý neošetřený bug
// v jednom requestu tak už nikdy nesundá web pro všechny ostatní uživatele.
process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]', reason && reason.stack || reason);
});
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]', err && err.stack || err);
});

app.listen(PORT, () => console.log(`🌐 Albion web běží na http://localhost:${PORT}`));
