// obsidian.js — jedna databáze: záznamy + vazby. Vazba se ukládá jednou, zobrazí se na obou stranách.
const fs = require('fs');
const path = require('path');
const { baseStyles } = require('./styles');
const { renderNav } = require('./nav');
const { writeJsonAtomic } = require('./utils');

const TYPY = { osoba: 'OS', skupina: 'SK', podnik: 'PO', info: 'IN' };
const OVERENI = ['neovereno', 'castecne', 'overeno', 'vyvraceno'];

module.exports = function (app, { DATA_DIR, requireAuth, requireAccess }) {
  const FILE = path.join(DATA_DIR, 'obsidian.json');
  const FOTO = path.join(DATA_DIR, 'obsidian-uploads');
  const guard = [requireAuth, requireAccess('informace')];
  const t = (v, max) => String(v || '').trim().slice(0, max);
  const now = () => new Date().toISOString();
  const save = db => writeJsonAtomic(FILE, db);
  const noveId = (db, typ) => TYPY[typ] + '-' + String(++db.seq).padStart(4, '0');
  const log = (z, kdo, co) => { z.historie = [{ kdo, kdy: now(), co }, ...(z.historie || [])].slice(0, 100); z.upraveno = now(); };

  function ulozFoto(data) {
    if (typeof data !== 'string') return null;
    if (/^f_[\w]+\.jpg$/.test(data)) return data;
    const m = data.match(/^data:image\/jpeg;base64,(.+)$/);
    if (!m || data.length > 2000000) return null;
    fs.mkdirSync(FOTO, { recursive: true });
    const name = 'f_' + Date.now() + '_' + Math.floor(Math.random() * 1e6) + '.jpg';
    fs.writeFileSync(path.join(FOTO, name), Buffer.from(m[1], 'base64'));
    return name;
  }

  // Poškozený soubor schválně vyhodí chybu, aby se nepřepsal prázdnou databází.
  function load() {
    if (fs.existsSync(FILE)) return JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const db = { seq: 0, zaznamy: [], vazby: [] };
    const stare = path.join(DATA_DIR, 'skupiny.json');
    if (fs.existsSync(stare)) {
      for (const g of JSON.parse(fs.readFileSync(stare, 'utf8'))) {
        const z = { id: noveId(db, 'skupina'), typ: 'skupina', nazev: g.nazev, kategorie: g.vztah || '', stitky: [], overeni: 'neovereno',
          poznamky: [g.poznamky, g.cisla && 'Čísla:\n' + g.cisla, g.podniky && 'Podniky:\n' + g.podniky].filter(Boolean).join('\n\n'),
          fotky: (g.fotky || []).map(ulozFoto).filter(Boolean) };
        log(z, g.upravil || 'systém', 'Převedeno ze Skupin');
        db.zaznamy.push(z);
      }
      save(db);
    }
    return db;
  }

  app.get('/informace', ...guard, (req, res) => res.send(page(req)));
  app.get('/api/obsidian', ...guard, (req, res) => res.json({ ok: true, ...load() }));
  app.get('/api/obsidian/foto/:name', ...guard, (req, res) =>
    res.sendFile(path.join(FOTO, path.basename(req.params.name)), err => { if (err) res.status(404).end(); }));

  app.post('/api/obsidian/zaznam', ...guard, (req, res) => {
    const b = req.body || {}, db = load(), kdo = req.session.icName;
    let z = db.zaznamy.find(x => x.id === b.id);
    if (b.id && !z) return res.json({ ok: false, error: 'Záznam už neexistuje' });
    if (z && b.upraveno !== z.upraveno) return res.json({ ok: false, error: 'Záznam mezitím někdo upravil. Načti stránku znovu.' });
    if (!TYPY[z ? z.typ : b.typ] || !t(b.nazev, 100)) return res.json({ ok: false, error: 'Vyplň název' });
    const data = {
      nazev: t(b.nazev, 100), kategorie: t(b.kategorie, 40),
      stitky: t(b.stitky, 300).split(',').map(s => s.trim()).filter(Boolean),
      overeni: OVERENI.includes(b.overeni) ? b.overeni : 'neovereno',
      poznamky: t(b.poznamky, 10000),
      fotky: (Array.isArray(b.fotky) ? b.fotky : []).slice(0, 8).map(ulozFoto).filter(Boolean),
    };
    let co = 'Vytvořeno';
    if (z) co = 'Upraveno: ' + (Object.keys(data).filter(k => String(data[k]) !== String(z[k])).join(', ') || 'beze změny');
    else { z = { id: noveId(db, b.typ), typ: b.typ }; db.zaznamy.push(z); }
    Object.assign(z, data);
    log(z, kdo, co);
    save(db);
    res.json({ ok: true, id: z.id });
  });

  app.post('/api/obsidian/vazba', ...guard, (req, res) => {
    const b = req.body || {}, db = load();
    const a = db.zaznamy.find(x => x.id === b.a), c = db.zaznamy.find(x => x.id === b.b);
    const typ = t(b.typ, 60);
    if (!a || !c || a === c || !typ) return res.json({ ok: false, error: 'Vyber jiný záznam a vyplň typ vztahu' });
    if (db.vazby.some(v => v.typ.toLowerCase() === typ.toLowerCase() && v.a === a.id && v.b === c.id))
      return res.json({ ok: false, error: 'Tohle propojení už existuje' });
    db.vazby.push({ id: 'V' + Date.now().toString(36), a: a.id, b: c.id, typ, poznamka: t(b.poznamka, 1000), datum: t(b.datum, 10) });
    [a, c].forEach(z => log(z, req.session.icName, 'Propojeno: ' + a.nazev + ' (' + typ + ') ' + c.nazev));
    save(db);
    res.json({ ok: true });
  });

  app.delete('/api/obsidian/:druh/:id', ...guard, (req, res) => {
    const { druh, id } = req.params, db = load();
    if (druh === 'vazba') {
      const v = db.vazby.find(x => x.id === id);
      if (v) db.zaznamy.filter(z => z.id === v.a || z.id === v.b).forEach(z => log(z, req.session.icName, 'Zrušeno propojení: ' + v.typ));
      db.vazby = db.vazby.filter(x => x.id !== id);
    } else {
      if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Mazat záznamy smí jen Founder/Council' });
      db.zaznamy = db.zaznamy.filter(x => x.id !== id);
      db.vazby = db.vazby.filter(v => v.a !== id && v.b !== id);
    }
    save(db);
    res.json({ ok: true });
  });

  function page(req) {
    return `<!DOCTYPE html><html lang="cs"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Obsidian — Informace</title>${baseStyles()}
<style>
.ob-bar{display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:1rem}
.ob-bar input,.ob-bar select{width:auto;flex:1;min-width:150px}
.ob-b{background:transparent;border:1px solid var(--border-brass);color:var(--ivory);padding:.5rem .9rem;border-radius:var(--radius-sm);cursor:pointer;font-family:var(--font-label)}
.ob-b.on{border-color:var(--oxblood-bright);background:var(--oxblood-faint)}
.ob-row{display:flex;justify-content:space-between;gap:1rem;padding:.8rem 0;border-bottom:1px solid var(--border)}
.ob-row a{color:var(--brass-bright);cursor:pointer}
.ob-m{color:var(--ivory-faint);font-size:.82rem}
.ob h2{font-family:var(--font-display);color:var(--brass-bright);margin:1.6rem 0 .4rem}
.ob-txt{white-space:pre-wrap;line-height:1.7;margin-top:1rem}
.ob img{width:130px;height:130px;object-fit:cover;border-radius:var(--radius-sm);margin:.4rem .4rem 0 0}
.ob-f{display:grid;gap:.6rem;max-width:640px}
.ob-stage{position:relative;height:min(70vh,640px);border:1px solid var(--border-brass);border-radius:var(--radius-lg);overflow:hidden;
background:linear-gradient(115deg,transparent 40%,rgba(190,170,255,.07) 41%,transparent 62%),radial-gradient(ellipse at 50% 45%,#242038,#07060b 72%);box-shadow:var(--shadow)}
.ob-stage.mini{height:380px;margin-top:1rem}
.ob-stage svg{width:100%;height:100%;touch-action:none;display:block}
.ob-stage line{stroke:#8d80b8;stroke-opacity:.35;stroke-width:1.2;transition:.2s}
.ob-stage .e text{fill:#f0d9a8;font-size:11px;text-anchor:middle;opacity:0;pointer-events:none}
.ob-stage .e.hot line{stroke:#e8c083;stroke-opacity:1;stroke-width:2;stroke-dasharray:6 4;animation:tok 1s linear infinite}
.ob-stage .e.hot text,.ob-stage.mini .e text{opacity:1}
.ob-stage .n{cursor:pointer;transition:opacity .2s;outline:none}
.ob-stage .n text{fill:#f5efe6;font-size:12px;text-anchor:middle;paint-order:stroke;stroke:#07060b;stroke-width:3px}
.ob-stage .n path{fill:#12101b;stroke:currentColor;stroke-width:2;filter:drop-shadow(0 0 7px currentColor)}
.ob-stage .n:hover path,.ob-stage .n:focus path{fill:currentColor}
.ob-stage .dim{opacity:.12}
.ob-leg{position:absolute;left:14px;bottom:10px;display:flex;gap:14px;font-size:.75rem;pointer-events:none}
@keyframes tok{to{stroke-dashoffset:-20}}
@media(prefers-reduced-motion:reduce){.ob-stage .e.hot line{animation:none}}
.ob-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:.9rem}
.ob-card{display:block;background:var(--panel2);border:1px solid var(--border);border-top:3px solid var(--c);border-radius:var(--radius);padding:1rem;text-decoration:none;color:var(--ivory);transition:transform .18s,box-shadow .18s}
.ob-card:hover,.ob-card:focus-visible{transform:translateY(-3px);box-shadow:0 10px 30px -10px var(--c)}
.ob-card b{display:block;font-family:var(--font-display);font-size:1.3rem}
.ob .ob-card img{width:100%;height:150px}
</style></head><body>${renderNav(req, 'informace')}
<main><div class="page-header"><div><div class="page-label">Obsidian</div><h1 class="page-title">Informace</h1></div></div>
<div class="ob" id="ob">Načítám…</div></main>
<script>(${client})(${req.session.accessLevel === 1});</script></body></html>`;
  }
};

// Běží v prohlížeči.
function client(admin) {
  const TAB = { mapa: 'Mapa', osoba: 'Osoby', skupina: 'Skupiny', podnik: 'Podniky', vazby: 'Propojení', info: 'Informace' };
  const OV = { neovereno: 'Neověřeno', castecne: 'Částečně ověřeno', overeno: 'Ověřeno', vyvraceno: 'Vyvráceno' };
  const root = document.getElementById('ob');
  const BARVA = { osoba: '#e8c083', skupina: '#b7c96b', podnik: '#6fc7d9', info: '#c59cf0' };
  const TVAR = { osoba: 'M0-15a15 15 0 1 1-.1 0Z', skupina: 'M0-19 16-9 16 9 0 19-16 9-16-9Z', podnik: 'M-14-14H14V14H-14Z', info: 'M0-18 16 0 0 18-16 0Z' };
  let db, tab = 'mapa', q = '', ov = '', fotky = [];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const get = id => db.zaznamy.find(z => z.id === id);
  const link = z => '<a href="#' + z.id + '">' + esc(z.nazev) + '</a>';
  const btn = (act, text, arg) => '<button type="button" class="ob-b" data-act="' + act + '" data-arg="' + esc(arg || '') + '">' + text + '</button>';
  const opts = (o, sel) => Object.keys(o).map(k => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + o[k] + '</option>').join('');
  const foto = f => '<img alt="" src="' + (f.startsWith('data:') ? f : '/api/obsidian/foto/' + f) + '">';
  const val = id => document.getElementById(id).value;

  async function api(url, method, body) {
    const r = await fetch('/api/obsidian' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    const d = await r.json();
    if (!d.ok) alert(d.error || 'Akce se nepovedla');
    return d;
  }
  async function load() { db = await api('', 'GET'); if (db.ok) show(); }

  function seznam() {
    const hledam = q.toLowerCase();
    if (tab === 'mapa') return mapa(document.getElementById('list'), db.zaznamy.filter(z => !ov || z.overeni === ov), hledam);
    const radky = tab === 'vazby'
      ? db.vazby.filter(v => (get(v.a).nazev + get(v.b).nazev + v.typ).toLowerCase().includes(hledam))
          .map(v => '<div class="ob-row"><span>' + link(get(v.a)) + ': <span class="ob-m">' + esc(v.typ) + ' →</span> ' + link(get(v.b)) + '</span><span class="ob-m">' + esc(v.datum) + '</span></div>')
      : db.zaznamy.filter(z => z.typ === tab && (!ov || z.overeni === ov) && [z.id, z.nazev, z.kategorie, z.stitky.join(' '), z.poznamky].join(' ').toLowerCase().includes(hledam))
          .sort((a, b) => a.nazev.localeCompare(b.nazev, 'cs'))
          .map(z => '<a class="ob-card" style="--c:' + BARVA[z.typ] + '" href="#' + z.id + '">' + (z.fotky[0] ? foto(z.fotky[0]) : '') + '<b>' + esc(z.nazev) + '</b><span class="ob-m">' +
            esc([z.kategorie, ...z.stitky].filter(Boolean).join(', ')) + '<br>' + OV[z.overeni] + ', propojení: ' + db.vazby.filter(v => v.a === z.id || v.b === z.id).length + '</span></a>');
    document.getElementById('list').className = tab === 'vazby' ? '' : 'ob-grid';
    document.getElementById('list').innerHTML = radky.join('') || '<p class="ob-m">Nic nenalezeno.</p>';
  }

  function show() {
    const z = get(location.hash.slice(1));
    if (z) return profil(z);
    root.innerHTML = '<div class="ob-bar">' + Object.keys(TAB).map(k => '<button class="ob-b' + (k === tab ? ' on' : '') + '" data-act="tab" data-arg="' + k + '">' + TAB[k] + '</button>').join('') +
      '</div><div class="ob-bar"><input type="text" id="q" placeholder="Hledat jméno, štítek, ID, text" value="' + esc(q) + '"><select id="ov"><option value="">Všechny stavy ověření</option>' + opts(OV, ov) + '</select>' +
      (tab === 'vazby' || tab === 'mapa' ? '' : btn('novy', 'Přidat záznam')) + '</div><div id="list"></div>';
    document.getElementById('q').oninput = e => { q = e.target.value; seznam(); };
    document.getElementById('ov').onchange = e => { ov = e.target.value; seznam(); };
    seznam();
  }

  function profil(z) {
    const vazby = db.vazby.filter(v => v.a === z.id || v.b === z.id);
    const skupiny = Object.keys(TAB).filter(k => BARVA[k]).map(k => {
      const r = vazby.map(v => ({ v, o: get(v.a === z.id ? v.b : v.a) })).filter(x => x.o.typ === k)
        .map(x => '<div class="ob-row"><span>' + link(x.o) + '<br><span class="ob-m">' + esc(get(x.v.a).nazev + ': ' + x.v.typ + ' (' + get(x.v.b).nazev + ')') +
          (x.v.datum ? ', ' + esc(x.v.datum) : '') + '<br>' + esc(x.v.poznamka) + '</span></span>' + btn('zrusit', 'Zrušit', x.v.id) + '</div>').join('');
      return r && '<h2>' + TAB[k] + '</h2>' + r;
    }).join('');
    const cile = db.zaznamy.filter(o => o.id !== z.id).map(o => '<option value="' + o.id + '">' + esc(o.nazev) + ' (' + TAB[o.typ] + ')</option>').join('');
    root.innerHTML = btn('zpet', 'Zpět na seznam') + '<h2>' + esc(z.nazev) + '</h2><div class="ob-m">' + z.id + ', ' + TAB[z.typ] + ', ' + OV[z.overeni] + '<br>' +
      esc([z.kategorie, ...z.stitky].filter(Boolean).join(', ')) + '</div><div>' + z.fotky.map(foto).join('') + '</div><div class="ob-txt">' + esc(z.poznamky) + '</div>' + (vazby.length ? '<div id="okoli"></div>' : '') + '<p>' +
      btn('upravit', 'Upravit', z.id) + (admin ? ' ' + btn('smazat', 'Smazat záznam', z.id) : '') + '</p>' + skupiny +
      '<h2>Přidat propojení</h2><div class="ob-f"><select id="cil">' + cile + '</select>' +
      '<label><input type="checkbox" id="obr"> Roli má vybraný záznam (ne ' + esc(z.nazev) + ')</label>' +
      '<input type="text" id="vtyp" list="typy" placeholder="Role, např. člen, vedení, majitel"><datalist id="typy">' +
      ['člen', 'vedení', 'majitel', 'zaměstnanec', 'kontakt', 'rodina', 'partner', 'spojenec', 'nepřítel'].map(x => '<option value="' + x + '">').join('') +
      '</datalist><input type="date" id="vdat"><input type="text" id="vpoz" placeholder="Poznámka">' + btn('propojit', 'Propojit', z.id) + '</div>' +
      '<h2>Historie změn</h2>' + (z.historie || []).map(h => '<div class="ob-m">' + new Date(h.kdy).toLocaleString('cs-CZ') + ', ' + esc(h.kdo) + ': ' + esc(h.co) + '</div>').join('');
    if (vazby.length) {
      const ids = new Set([z.id, ...vazby.flatMap(v => [v.a, v.b])]);
      mapa(document.getElementById('okoli'), db.zaznamy.filter(o => ids.has(o.id)), '', z.id);
    }
  }

  function mapa(el, zaznamy, hledam, stred) {
    el.className = 'ob-stage' + (stred ? ' mini' : '');
    if (!zaznamy.length) { el.innerHTML = '<p style="color:#f5efe6;padding:2rem">Mapa je zatím prázdná. Přidej první záznam v záložce Osoby, Skupiny nebo Podniky.</p>'; return; }
    const W = el.clientWidth, H = el.clientHeight;
    const N = zaznamy.map((z, i) => ({ z, x: W / 2 + Math.cos(i * 2.4) * (40 + i * 6), y: H / 2 + Math.sin(i * 2.4) * (40 + i * 6), vx: 0, vy: 0, fix: z.id === stred }));
    N.filter(n => n.fix).forEach(n => { n.x = W / 2; n.y = H / 2; });
    const byId = new Map(N.map(n => [n.z.id, n]));
    const E = db.vazby.filter(v => byId.has(v.a) && byId.has(v.b)).map(v => ({ v, a: byId.get(v.a), b: byId.get(v.b) }));
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' + E.map(e => '<g class="e"><line/><text>' + esc(e.v.typ) + '</text></g>').join('') +
      N.map(n => '<g class="n" tabindex="0" role="link" style="color:' + BARVA[n.z.typ] + '"><path d="' + TVAR[n.z.typ] + '"/><text y="34">' + esc(n.z.nazev) + '</text></g>').join('') +
      '</svg><div class="ob-leg">' + Object.keys(BARVA).map(k => '<span style="color:' + BARVA[k] + '">' + TAB[k] + '</span>').join('') + '</div>';
    const svg = el.firstChild, ns = svg.querySelectorAll('.n'), es = svg.querySelectorAll('.e');
    const sedi = n => !hledam || (n.z.nazev + ' ' + n.z.id + ' ' + n.z.stitky.join(' ')).toLowerCase().includes(hledam);
    const svit = n => {
      const okoli = new Set([n]);
      E.forEach((e, i) => { const hot = n && (e.a === n || e.b === n); es[i].classList.toggle('hot', !!hot); if (hot) okoli.add(e.a).add(e.b); });
      N.forEach((m, i) => ns[i].classList.toggle('dim', n ? !okoli.has(m) : !sedi(m)));
    };
    const kresli = () => {
      N.forEach((n, i) => ns[i].setAttribute('transform', 'translate(' + n.x + ',' + n.y + ')'));
      E.forEach((e, i) => {
        const l = es[i].firstChild, t = es[i].lastChild;
        l.setAttribute('x1', e.a.x); l.setAttribute('y1', e.a.y); l.setAttribute('x2', e.b.x); l.setAttribute('y2', e.b.y);
        t.setAttribute('x', (e.a.x + e.b.x) / 2); t.setAttribute('y', (e.a.y + e.b.y) / 2);
      });
    };
    const krok = () => {
      N.forEach((a, i) => N.slice(i + 1).forEach(b => {
        const dx = a.x - b.x || 1, dy = a.y - b.y || 1, d2 = Math.max(dx * dx + dy * dy, 400), f = 2600 / d2;
        a.vx += dx * f / 10; a.vy += dy * f / 10; b.vx -= dx * f / 10; b.vy -= dy * f / 10;
      }));
      E.forEach(({ a, b }) => {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 130) * 0.008 / d;
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      });
      N.forEach(n => {
        if (n.fix) { n.vx = n.vy = 0; return; }
        n.vx = (n.vx + (W / 2 - n.x) * 0.002) * 0.85; n.vy = (n.vy + (H / 2 - n.y) * 0.002) * 0.85;
        n.x = Math.max(40, Math.min(W - 40, n.x + n.vx)); n.y = Math.max(30, Math.min(H - 50, n.y + n.vy));
      });
    };
    let zbyva = 260, bezi = false, tah = null;
    const anim = () => { bezi = zbyva-- > 0 && svg.isConnected; if (!bezi) return; krok(); kresli(); requestAnimationFrame(anim); };
    const spust = k => { zbyva = k; if (!bezi) anim(); };
    ns.forEach((g, i) => {
      const n = N[i];
      g.onpointerenter = g.onfocus = () => svit(n);
      g.onpointerleave = g.onblur = () => { if (!tah) svit(null); };
      g.onkeydown = e => { if (e.key === 'Enter') location.hash = n.z.id; };
      g.onpointerdown = e => { g.setPointerCapture(e.pointerId); tah = { x: e.clientX, y: e.clientY, pohyb: false }; n.fix = true; };
      g.onpointermove = e => {
        if (!tah) return;
        if (Math.hypot(e.clientX - tah.x, e.clientY - tah.y) > 5) tah.pohyb = true;
        if (tah.pohyb) { const r = svg.getBoundingClientRect(); n.x = e.clientX - r.left; n.y = e.clientY - r.top; spust(80); }
      };
      g.onpointerup = () => { if (tah && !tah.pohyb) location.hash = n.z.id; tah = null; n.fix = n.z.id === stred; };
      g.onpointercancel = () => { tah = null; n.fix = n.z.id === stred; };
    });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { for (let i = 0; i < 260; i++) krok(); kresli(); } else spust(260);
    svit(null);
  }

  function formular(z) {
    fotky = [...(z.fotky || [])];
    const pole = (id, label, v) => '<label>' + label + '<input type="text" id="' + id + '" value="' + esc(v) + '"></label>';
    root.innerHTML = '<div class="ob-f">' + pole('nazev', 'Jméno nebo název', z.nazev) + pole('kat', 'Kategorie', z.kategorie) + pole('stit', 'Štítky (oddělené čárkou)', (z.stitky || []).join(', ')) +
      '<label>Ověření<select id="over">' + opts(OV, z.overeni) + '</select></label><label>Poznámky (kontakty, zaměstnání, zdroj)<textarea id="pozn" rows="8">' + esc(z.poznamky) + '</textarea></label>' +
      '<label>Fotografie<input type="file" id="soubory" accept="image/*" multiple></label><div id="nahledy"></div><div>' + btn('ulozit', 'Uložit záznam', z.id) + ' ' + btn('zrus', 'Zahodit změny') + '</div></div>';
    const nahledy = () => { document.getElementById('nahledy').innerHTML = fotky.map((f, i) => foto(f) + btn('bezfoto', 'Odebrat', i)).join(''); };
    nahledy();
    formular.nahledy = nahledy;
    formular.puvodni = z;
    document.getElementById('soubory').onchange = async e => {
      for (const s of e.target.files) {
        const img = await createImageBitmap(s), k = Math.min(1, 1400 / Math.max(img.width, img.height));
        const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        fotky.push(c.toDataURL('image/jpeg', 0.82));
      }
      nahledy();
    };
  }

  root.onclick = async e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, arg = el.dataset.arg;
    if (act === 'tab') { tab = arg; show(); }
    if (act === 'zpet') { location.hash = ''; }
    if (act === 'zrus') show();
    if (act === 'novy') formular({ typ: tab });
    if (act === 'upravit') formular(get(arg));
    if (act === 'bezfoto') { fotky.splice(Number(arg), 1); formular.nahledy(); }
    if (act === 'ulozit') {
      const z = formular.puvodni;
      const d = await api('/zaznam', 'POST', { id: z.id, typ: z.typ, upraveno: z.upraveno, nazev: val('nazev'), kategorie: val('kat'), stitky: val('stit'), overeni: val('over'), poznamky: val('pozn'), fotky });
      if (d.ok) { location.hash = d.id; load(); }
    }
    if (act === 'propojit') {
      const obr = document.getElementById('obr').checked, cil = val('cil');
      const d = await api('/vazba', 'POST', { a: obr ? cil : arg, b: obr ? arg : cil, typ: val('vtyp'), datum: val('vdat'), poznamka: val('vpoz') });
      if (d.ok) load();
    }
    if ((act === 'zrusit' || act === 'smazat') && confirm('Opravdu odstranit?')) {
      const d = await api((act === 'zrusit' ? '/vazba/' : '/zaznam/') + arg, 'DELETE');
      if (d.ok) { if (act === 'smazat') location.hash = ''; load(); }
    }
  };
  window.onhashchange = show;
  load();
}
