// obsidian.js — jedna databáze: záznamy + vazby. Vazba se ukládá jednou, zobrazí se na obou stranách.
const fs = require('fs');
const path = require('path');
const { baseStyles } = require('./styles');
const { renderNav } = require('./nav');
const { writeJsonAtomic } = require('./utils');

const TYPY = { osoba: 'OS', skupina: 'SK', podnik: 'PO', info: 'IN', udalost: 'UD' };
const OVERENI = ['neovereno', 'castecne', 'overeno', 'vyvraceno', 'zastarale'];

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
      poznamky: t(b.poznamky, 10000), datum: t(b.datum, 10), zdroj: t(b.zdroj, 200),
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

  app.post('/api/obsidian/spis', ...guard, (req, res) => {
    const b = req.body || {}, db = load(), z = db.zaznamy.find(x => x.id === b.id);
    if (!z || b.upraveno !== z.upraveno) return res.json({ ok: false, error: 'Záznam se mezitím změnil. Načti stránku znovu.' });
    const novy = !z.spis;
    z.spis = { cislo: novy ? (db.spisu = (db.spisu || 0) + 1) : z.spis.cislo,
      priorita: ['attention', 'important'].includes(b.priorita) ? b.priorita : 'standard',
      status: ['uzavreny', 'archiv'].includes(b.status) ? b.status : 'aktivni', zavery: t(b.zavery, 20000) };
    log(z, req.session.icName, (novy ? 'Založen spis' : 'Upraven spis') + ' (priorita ' + z.spis.priorita + ', ' + z.spis.status + ')');
    save(db);
    res.json({ ok: true });
  });

  app.post('/api/obsidian/hlavni', ...guard, (req, res) => {
    if (req.session.accessLevel !== 1) return res.status(403).json({ ok: false, error: 'Hlavní záznam smí měnit jen Founder/Council' });
    const db = load(), id = t((req.body || {}).id, 40), z = db.zaznamy.find(x => x.id === id);
    if (id && !(z && ['osoba', 'skupina', 'podnik'].includes(z.typ))) return res.json({ ok: false, error: 'Tenhle záznam nejde nastavit jako hlavní' });
    db.hlavni = z ? z.id : '';
    if (z) log(z, req.session.icName, 'Nastaveno jako hlavní záznam');
    save(db);
    res.json({ ok: true });
  });

  app.post('/api/obsidian/vazba', ...guard, (req, res) => {
    const b = req.body || {}, db = load();
    const a = db.zaznamy.find(x => x.id === b.a), c = db.zaznamy.find(x => x.id === b.b);
    const typ = t(b.typ, 60) || ({ spoluprace: 'Spolupráce', obchod: 'Obchodní vztah', konflikt: 'Konflikt' }[b.druh] || 'Neznámý vztah');
    if (!a || !c || a === c || !typ) return res.json({ ok: false, error: 'Vyber jiný záznam' });
    if (db.vazby.some(v => v.typ.toLowerCase() === typ.toLowerCase() && v.a === a.id && v.b === c.id))
      return res.json({ ok: false, error: 'Tohle propojení už existuje' });
    const druh = ['spoluprace', 'obchod', 'konflikt'].includes(b.druh) ? b.druh : 'neznamy';
    db.vazby.push({ id: 'V' + Date.now().toString(36), a: a.id, b: c.id, typ, druh, poznamka: t(b.poznamka, 1000), datum: t(b.datum, 10) });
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
      if (db.hlavni === id) db.hlavni = '';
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
.n.hlavni .ring{stroke:#f2c14e!important;stroke-width:5px!important;filter:drop-shadow(0 0 14px #f2c14e)}
.n.hlavni text:not(.s){fill:#f2c14e!important;font-weight:700}
.ob-row{display:flex;justify-content:space-between;gap:1rem;padding:.8rem 0;border-bottom:1px solid var(--border)}
.ob-row a{color:var(--brass-bright);cursor:pointer}
.ob-m{color:var(--ivory-faint);font-size:.82rem}
.ob h2{font-family:var(--font-display);color:var(--brass-bright);margin:1.6rem 0 .4rem}
.ob-txt{white-space:pre-wrap;line-height:1.7;margin-top:1rem}
.ob img{width:130px;height:130px;object-fit:cover;border-radius:var(--radius-sm);margin:.4rem .4rem 0 0}
.ob-f{display:grid;gap:.6rem;max-width:640px}
.ob-map{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:.8rem}
@media(max-width:900px){.ob-map{grid-template-columns:1fr}}
.ob-stage{position:relative;height:min(74vh,720px);border:1px solid var(--border-brass);border-radius:var(--radius);overflow:hidden;background:url('/obsidian-mapa.jpg') center/cover,radial-gradient(ellipse,#211a12,#060504 75%)}
.ob-stage.mini{height:420px;margin-top:1rem}
.ob-stage svg{width:100%;height:100%;touch-action:none;cursor:grab}
.mesto path{fill:none;stroke:#8a6d40;stroke-opacity:.22}.mesto .tepna{stroke-width:2;stroke-opacity:.32}
.e path{fill:none;stroke:currentColor;stroke-width:1.8;stroke-opacity:.6}
.e.konflikt .l,.e.neznamy .l{stroke-dasharray:8 6}
.e .tok{stroke-width:5;stroke-linecap:round;stroke-dasharray:1 70;stroke-opacity:1;filter:drop-shadow(0 0 5px currentColor);animation:tok 2.4s linear infinite}
.e text{fill:#fff0d0;font-size:12px;text-anchor:middle;opacity:0;paint-order:stroke;stroke:#000;stroke-width:4px}
.e.hot text{opacity:1}.e.hot path{stroke-width:3.5;stroke-opacity:1}
.n{cursor:pointer;outline:none;transition:opacity .25s}.n.dim{opacity:.12}
.n .ring{fill:#100c08;stroke:currentColor;stroke-width:2.5;filter:drop-shadow(0 0 10px currentColor)}
.n.stred .ring,.n:hover .ring,.n:focus .ring{stroke-width:4.5;filter:drop-shadow(0 0 22px currentColor)}
.n path{fill:currentColor}.n image{filter:contrast(1.1) saturate(.8)}
.n rect{fill:#0c0906;fill-opacity:.88}.n text{fill:#f7eedc;font-size:13px;text-anchor:middle;font-family:var(--font-display);font-weight:700}.n text.s{font-size:11px;opacity:.6;font-weight:400}
.n .radar{fill:none;stroke:currentColor;animation:radar 2.2s ease-out infinite}
@keyframes tok{to{stroke-dashoffset:-71}}
@keyframes radar{from{transform:scale(1);opacity:.9}to{transform:scale(2.6);opacity:0}}
@media(prefers-reduced-motion:reduce){.e .tok,.n .radar{display:none}}
.ob-leg,.ob-zoom,.ob-stav{position:absolute;background:rgba(10,8,5,.85);border-radius:var(--radius-sm);font-size:.75rem;color:#c9bfb4}
.ob-leg{left:12px;top:12px;display:grid;gap:3px;padding:.7rem .9rem;pointer-events:none}
.ob-zoom{right:12px;bottom:12px;display:grid}.ob-zoom .ob-b{color:#f7eedc}.ob-stav{left:12px;bottom:12px;padding:.4rem .7rem;max-width:70%}
.ob-side{border:1px solid var(--border-brass);border-top:3px solid var(--c);border-radius:var(--radius);padding:1rem;background:var(--panel)}
.ob .ob-side img{width:90px;height:90px;border-radius:50%;border:2px solid var(--c)}
.ob-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:.9rem}
.ob-card{display:block;background:var(--panel2);border:1px solid var(--border);border-top:3px solid var(--c);border-radius:var(--radius);padding:1rem;text-decoration:none;color:var(--ivory);transition:transform .18s,box-shadow .18s}
.ob-card:hover,.ob-card:focus-visible{transform:translateY(-3px);box-shadow:0 10px 30px -10px var(--c)}
.ob-card b{display:block;font-family:var(--font-display);font-size:1.3rem}
.ob .ob-card img{width:100%;height:150px}
.ds{max-width:860px;border:1px solid var(--border-brass);border-top:6px solid var(--p);border-radius:var(--radius);padding:clamp(1rem,4vw,2.5rem);background:var(--panel)}
.ds header{display:flex;gap:1.2rem;flex-wrap:wrap;align-items:center;border-bottom:3px double var(--border-brass);padding-bottom:1.2rem}
.ds h3{font-family:var(--font-display);font-size:2.3rem;margin:.2rem 0;color:var(--ivory)}
.razitko{margin-left:auto;transform:rotate(-9deg);border:3px double var(--p);color:var(--p);padding:.5rem 1.2rem;font-family:var(--font-display);font-size:1.8rem;font-weight:700;text-align:center}
.razitko small{display:block;font-size:.9rem}
.ds figure{display:inline-block;margin:0 .6rem .6rem 0;vertical-align:top;max-width:130px}
@media print{body *{visibility:hidden}.ds,.ds *{visibility:visible}.ds{position:absolute;left:0;top:0;width:100%}.ds button,.ob-noprint{display:none}}
</style></head><body>${renderNav(req, 'informace')}
<main><div class="page-header"><div><div class="page-label">Obsidian</div><h1 class="page-title">Informace</h1></div></div>
<div class="ob" id="ob">Načítám…</div></main>
<script>(${client})(${req.session.accessLevel === 1});</script></body></html>`;
  }
};

// Běží v prohlížeči.
function client(admin) {
  const TAB = { mapa: 'Mapa', osoba: 'Osoby', skupina: 'Skupiny', podnik: 'Podniky', vazby: 'Propojení', info: 'Informace', udalost: 'Události', spisy: 'Spisy' };
  const OV = { neovereno: 'Neověřeno', castecne: 'Částečně ověřeno', overeno: 'Ověřeno', vyvraceno: 'Vyvráceno', zastarale: 'Zastaralé' };
  const root = document.getElementById('ob');
  const BARVA = { osoba: '#e8c083', skupina: '#b7c96b', podnik: '#6fc7d9', info: '#c59cf0', udalost: '#ff9d6c' };
  const TVAR = { osoba: 'M0-15a15 15 0 1 1-.1 0Z', skupina: 'M0-19 16-9 16 9 0 19-16 9-16-9Z', podnik: 'M-14-14H14V14H-14Z', info: 'M0-18 16 0 0 18-16 0Z', udalost: 'M0-18 17 13H-17Z' };
  const JEDEN = { osoba: 'Osoba', skupina: 'Skupina', podnik: 'Podnik', info: 'Informace', udalost: 'Událost' };
  const DRUHY = { spoluprace: ['Spolupráce', '#58d68d'], obchod: ['Obchodní vztah', '#e8b95c'], konflikt: ['Konflikt', '#ff4d4d'], neznamy: ['Neznámý vztah', '#9a938a'] };
  const F = { ft: '', fv: '', fs: '' }, rucne = new Map(), kde = new Map(), pohled = { x: 0, y: 0, k: 0 };
  let vyber = '', db, tab = 'mapa', q = '', ov = '', fotky = [];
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
    const radky = tab === 'spisy'
      ? db.zaznamy.filter(z => z.spis && (!ov || z.overeni === ov) && (z.nazev + ' ' + cislo(z)).toLowerCase().includes(hledam))
          .sort((a, b) => Object.keys(PRIO).indexOf(b.spis.priorita) - Object.keys(PRIO).indexOf(a.spis.priorita))
          .map(z => '<a class="ob-card" style="--c:' + PRIO[z.spis.priorita][1] + '" href="#d/' + z.id + '"><span class="ob-m">' + cislo(z) + ', ' + PRIO[z.spis.priorita][0] + '</span><b>' + esc(z.nazev) + '</b><span class="ob-m">' + JEDEN[z.typ] + ', ' + STAV[z.spis.status] + '</span></a>')
      : tab === 'vazby'
      ? db.vazby.filter(v => (get(v.a).nazev + get(v.b).nazev + v.typ).toLowerCase().includes(hledam))
          .map(v => '<div class="ob-row"><span>' + link(get(v.a)) + ': <span class="ob-m">' + esc(v.typ) + ' →</span> ' + link(get(v.b)) + '</span><span class="ob-m">' + esc(v.datum) + '</span></div>')
      : db.zaznamy.filter(z => z.typ === tab && (!ov || z.overeni === ov) && [z.id, z.nazev, z.kategorie, z.stitky.join(' '), z.poznamky].join(' ').toLowerCase().includes(hledam))
          .sort((a, b) => (b.id === db.hlavni) - (a.id === db.hlavni) || a.nazev.localeCompare(b.nazev, 'cs'))
          .map(z => '<a class="ob-card" style="--c:' + BARVA[z.typ] + '" href="#' + z.id + '">' + (z.fotky[0] ? foto(z.fotky[0]) : '') + '<b>' + (z.id === db.hlavni ? '★ ' : '') + esc(z.nazev) + '</b><span class="ob-m">' +
            esc([z.kategorie, ...z.stitky].filter(Boolean).join(', ')) + '<br>' + OV[z.overeni] + ', propojení: ' + db.vazby.filter(v => v.a === z.id || v.b === z.id).length + '</span></a>');
    document.getElementById('list').className = tab === 'vazby' ? '' : 'ob-grid';
    document.getElementById('list').innerHTML = radky.join('') || '<p class="ob-m">Nic nenalezeno.</p>';
  }

  function show() {
    const h = location.hash.slice(1), z = get(h.replace('d/', ''));
    if (z) return h.startsWith('d/') ? dossier(z) : profil(z);
    root.innerHTML = '<div class="ob-bar">' + Object.keys(TAB).map(k => '<button class="ob-b' + (k === tab ? ' on' : '') + '" data-act="tab" data-arg="' + k + '">' + TAB[k] + '</button>').join('') +
      '</div><div class="ob-bar"><input type="text" id="q" placeholder="Hledat jméno, štítek, ID, text" value="' + esc(q) + '"><select id="ov"><option value="">Všechny stavy ověření</option>' + opts(OV, ov) + '</select>' +
      (tab === 'mapa' ? [['ft', 'Všechny typy', JEDEN], ['fv', 'Všechny vztahy', Object.fromEntries(Object.entries(DRUHY).map(([k, d]) => [k, d[0]]))], ['fs', 'Všechny štítky', Object.fromEntries(db.zaznamy.flatMap(o => o.stitky).map(x => [esc(x), esc(x)]))]]
        .map(([k, n, o]) => '<select data-f="' + k + '"><option value="">' + n + '</option>' + opts(o, F[k]) + '</select>').join('') + btn('reset', 'Reset filtrů') : '') + (['vazby', 'mapa', 'spisy'].includes(tab) ? '' : btn('novy', 'Přidat záznam')) + '</div><div id="list"></div>';
    document.getElementById('q').oninput = e => { q = e.target.value; seznam(); };
    document.getElementById('ov').onchange = e => { ov = e.target.value; seznam(); };
    root.querySelectorAll('[data-f]').forEach(x => { x.onchange = () => { F[x.dataset.f] = x.value; seznam(); }; });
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
    root.innerHTML = btn('zpet', 'Zpět na seznam') + '<h2>' + (z.id === db.hlavni ? '★ ' : '') + esc(z.nazev) + '</h2><div class="ob-m">' + z.id + ', ' + TAB[z.typ] + ', ' + OV[z.overeni] + '<br>' +
      esc([z.kategorie, ...z.stitky].filter(Boolean).join(', ')) + '</div><div>' + z.fotky.map(foto).join('') + '</div><div class="ob-txt">' + esc(z.poznamky) + '</div>' + (vazby.length ? '<div id="okoli"></div>' : '') + '<p>' +
      btn('upravit', 'Upravit', z.id) + (admin && ['osoba', 'skupina', 'podnik'].includes(z.typ) ? ' ' + (z.id === db.hlavni ? btn('hlavni', 'Zrušit jako hlavní', '') : btn('hlavni', '★ Nastavit jako hlavní', z.id)) : '') + (['osoba', 'skupina', 'podnik'].includes(z.typ) ? ' ' + btn('spis', z.spis ? 'Otevřít spis' : 'Založit spis', z.id) : '') + (admin ? ' ' + btn('smazat', 'Smazat záznam', z.id) : '') + '</p>' + skupiny +
      '<h2>Přidat propojení</h2><div class="ob-f"><select id="cil">' + cile + '</select>' +
      '<label><input type="checkbox" id="obr"> Roli má vybraný záznam (ne ' + esc(z.nazev) + ')</label>' +
      '<input type="text" id="vtyp" list="typy" placeholder="Role (nepovinné), např. člen, vedení, majitel"><datalist id="typy">' +
      ['člen', 'vedení', 'majitel', 'zaměstnanec', 'kontakt', 'rodina', 'partner', 'spojenec', 'nepřítel'].map(x => '<option value="' + x + '">').join('') +
      '</datalist><select id="vdruh">' + opts(Object.fromEntries(Object.entries(DRUHY).map(([k, d]) => [k, d[0]])), 'neznamy') + '</select><input type="date" id="vdat"><input type="text" id="vpoz" placeholder="Poznámka">' + btn('propojit', 'Propojit', z.id) + '</div>' +
      '<h2>Historie změn</h2>' + (z.historie || []).map(h => '<div class="ob-m">' + new Date(h.kdy).toLocaleString('cs-CZ') + ', ' + esc(h.kdo) + ': ' + esc(h.co) + '</div>').join('');
    if (vazby.length) {
      const ids = new Set([z.id, ...vazby.flatMap(v => [v.a, v.b])]);
      mapa(document.getElementById('okoli'), db.zaznamy.filter(o => ids.has(o.id)), '', z.id);
    }
  }

  const PRIO = { standard: ['Standard', '#9a938a'], attention: ['Attention', '#e8b95c'], important: ['Important', '#ff4d4d'] };
  const STAV = { aktivni: 'Aktivní spis', uzavreny: 'Uzavřený spis', archiv: 'Archivovaný spis' };
  const cislo = z => '#' + String(z.spis.cislo).padStart(5, '0');

  function dossier(z) {
    const s = z.spis || { priorita: 'standard', status: 'aktivni', zavery: '' };
    const vazby = db.vazby.filter(v => v.a === z.id || v.b === z.id).map(v => ({ v, o: get(v.a === z.id ? v.b : v.a) }));
    const typu = t => vazby.filter(x => x.o.typ === t);
    const prazdne = '<p class="ob-m">Zatím bez záznamu.</p>';
    const vztahy = t => typu(t).map(x => '<div class="ob-row"><span>' + link(x.o) + '<br><span class="ob-m">' + esc(get(x.v.a).nazev + ': ' + x.v.typ + ' (' + get(x.v.b).nazev + ') ' + x.v.poznamka) + '</span></span><span class="ob-m">' + esc(x.v.datum) + '</span></div>').join('') || prazdne;
    const zapisy = t => typu(t).map(x => x.o).sort((a, b) => (b.datum || '').localeCompare(a.datum || ''))
      .map(o => '<div class="ob-row"><span>' + link(o) + '<br><span class="ob-m">' + esc(o.poznamky) + '<br>Zdroj: ' + esc(o.zdroj || 'neuveden') + ', ' + OV[o.overeni] + '</span></span><span class="ob-m">' + esc(o.datum) + '</span></div>').join('') || prazdne;
    const podklady = [z, ...vazby.map(x => x.o)].flatMap(o => o.fotky.map(f => '<figure>' + foto(f) + '<figcaption class="ob-m">' + esc([o.nazev, o.zdroj, o.datum].filter(Boolean).join(', ')) + '</figcaption></figure>')).join('') || prazdne;
    const sekce = (n, html) => '<section><h2>' + n + '</h2>' + html + '</section>';
    root.innerHTML = '<p class="ob-noprint">' + btn('zpet', 'Zpět na seznam') + ' ' + btn('detail', 'Profil záznamu', z.id) + ' ' + btn('tisk', 'Tisk / PDF') + '</p>' +
      '<article class="ds" style="--p:' + PRIO[s.priorita][1] + '"><header>' + (z.fotky[0] ? foto(z.fotky[0]) : '') + '<div><div class="ob-m">Obsidian / Classified dossier</div><h3>' + esc(z.nazev) + '</h3><div class="ob-m">Dossier ID: ' + (z.spis ? cislo(z) : 'nový') + '<br>Status: ' + STAV[s.status] + '<br>Kategorie: ' + JEDEN[z.typ] + '</div></div><div class="razitko">Interní<small>' + PRIO[s.priorita][0] + '</small></div></header>' +
      sekce('Základní identifikace', '<div class="ob-m">' + z.id + ', ' + OV[z.overeni] + '<br>' + esc([z.kategorie, ...z.stitky].filter(Boolean).join(', ')) + '</div><div class="ob-txt">' + esc(z.poznamky) + '</div>') +
      sekce('Kontakty a vztahy', vztahy('osoba')) + sekce('Skupiny a příslušnost', vztahy('skupina')) + sekce('Podniky a obchodní vazby', vztahy('podnik')) +
      sekce('Získané informace', zapisy('info') + btn('note', 'Přidat informaci', z.id)) +
      sekce('Historie událostí', zapisy('udalost') + btn('udal', 'Přidat událost', z.id)) +
      sekce('Fotografie a dokumenty', podklady) +
      sekce('Interní poznámky a závěry', '<div class="ob-f"><label>Priorita<select id="sprio">' + opts(Object.fromEntries(Object.entries(PRIO).map(([k, p]) => [k, p[0]])), s.priorita) + '</select></label><label>Status<select id="sstav">' + opts(STAV, s.status) + '</select></label><textarea id="szav" rows="6">' + esc(s.zavery) + '</textarea>' + btn('spisuloz', 'Uložit spis', z.id) + '</div>') +
      sekce('Historie změn', (z.historie || []).map(h => '<div class="ob-m">' + new Date(h.kdy).toLocaleString('cs-CZ') + ', ' + esc(h.kdo) + ': ' + esc(h.co) + '</div>').join('')) + '</article>';
  }

  function mapa(el, zaznamy, hledam, stred) {
    const mini = !!stred;
    zaznamy = zaznamy.filter(z => mini || z.id === db.hlavni || ((!F.ft || z.typ === F.ft) && (!F.fs || z.stitky.includes(F.fs))));
    el.className = mini ? '' : 'ob-map';
    if (!zaznamy.length) { el.innerHTML = '<p class="ob-m">Mapa je prázdná. Uprav filtry, nebo přidej první záznam v záložce Osoby, Skupiny či Podniky.</p>'; return; }
    const ids = new Set(zaznamy.map(z => z.id));
    const E = db.vazby.filter(v => ids.has(v.a) && ids.has(v.b) && (mini || !F.fv || (v.druh || 'neznamy') === F.fv));
    const sousede = id => E.filter(e => e.a === id || e.b === id).map(e => e.a === id ? e.b : e.a);
    let c = stred || vyber;
    if (!ids.has(c)) c = ids.has(db.hlavni) ? db.hlavni : [...ids].sort((a, b) => sousede(b).length - sousede(a).length)[0];
    if (!mini) vyber = c;

    // Hlavní (jinak vybraný) uprostřed, další v kruzích podle vzdálenosti
    const m = !mini && ids.has(db.hlavni) ? db.hlavni : c;
    const vrstva = new Map([[m, 0]]), fronta = [m];
    for (const id of fronta) for (const s of sousede(id)) if (!vrstva.has(s)) { vrstva.set(s, Math.min(vrstva.get(id) + 1, 2)); fronta.push(s); }
    ids.forEach(id => { if (!vrstva.has(id)) vrstva.set(id, 3); });
    const cil = new Map([[m, [0, 0]]]);
    [1, 2, 3].forEach(r => {
      const k = [...ids].filter(id => vrstva.get(id) === r), R = [0, 230, 400, 540][r];
      k.forEach((id, i) => { const u = i / k.length * 6.283 - 1.571 + (r - 1) * 0.45; cil.set(id, [Math.cos(u) * R * 1.3, Math.sin(u) * R]); });
    });
    if (!mini) rucne.forEach((p, id) => id !== db.hlavni && cil.has(id) && cil.set(id, p));

    let seed = 7;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    let ulice = '', tepny = '';
    for (let i = 0; i < 1100; i++) {
      const x = Math.round(rnd() * 2000 - 850), y = Math.round(rnd() * 1400 - 700), d = Math.round(rnd() * 70 + 15);
      ulice += 'M' + x + ' ' + y + (rnd() < 0.5 ? 'l' + d + ' ' + d / 3 : 'l' + -d / 3 + ' ' + d);
    }
    for (let i = 0; i < 9; i++) tepny += 'M-850 ' + Math.round(rnd() * 1400 - 700) + 'C-300 ' + Math.round(rnd() * 1400 - 700) + ' 500 ' + Math.round(rnd() * 1400 - 700) + ' 1200 ' + Math.round(rnd() * 1400 - 700);

    const uzel = id => {
      const z = get(id), h = id === db.hlavni, r = h ? 58 : id === c ? 46 : 34, f = z.fotky[0];
      return '<g class="n' + (id === c ? ' stred' : '') + (h ? ' hlavni' : '') + '" data-id="' + id + '" tabindex="0" role="button" style="color:' + BARVA[z.typ] + '">' + (id === c ? '<circle class="radar" r="' + r + '"/>' : '') +
        '<circle class="ring" r="' + r + '"/>' + (f ? '<image href="/api/obsidian/foto/' + f + '" x="' + -r + '" y="' + -r + '" width="' + 2 * r + '" height="' + 2 * r + '" preserveAspectRatio="xMidYMid slice" style="clip-path:circle(47%)"/>' : '<path d="' + TVAR[z.typ] + '"/>') +
        '<rect x="-72" y="' + (r + 7) + '" width="144" height="38" rx="9"/><text y="' + (r + 23) + '">' + (h ? '★ ' : '') + esc(z.nazev.slice(0, 20)) + '</text><text class="s" y="' + (r + 38) + '">' + esc(z.kategorie || JEDEN[z.typ]) + '</text></g>';
    };
    const hrany = E.map(e => { const d = e.druh || 'neznamy'; return '<g class="e ' + d + '" style="color:' + DRUHY[d][1] + '"><path class="l"/><path class="tok"/><text>' + esc(e.typ) + '</text></g>'; }).join('');
    const svgHtml = '<svg><g class="mesto"><path d="' + ulice + '"/><path class="tepna" d="' + tepny + '"/></g>' + hrany + [...ids].map(uzel).join('') + '</svg>';

    const z = get(c);
    const pocet = t => sousede(c).filter(id => get(id).typ === t).length;
    const poznamky = sousede(c).map(get).filter(o => o.typ === 'info');
    el.innerHTML = mini ? '<div class="ob-stage mini">' + svgHtml + '</div>' :
      '<div class="ob-stage">' + svgHtml + '<div class="ob-leg">' + Object.keys(BARVA).map(k => '<span style="color:' + BARVA[k] + '">● ' + JEDEN[k] + '</span>').join('') +
      Object.values(DRUHY).map(d => '<span style="color:' + d[1] + '">— ' + d[0] + '</span>').join('') + '</div><div class="ob-zoom">' + btn('zoom', '+', 1.25) + btn('zoom', '−', 0.8) + btn('stred', '◎') + '</div>' +
      '<div class="ob-stav">Záznamů: ' + ids.size + ', propojení: ' + E.length + '. Poslední změna: ' + new Date(Math.max(...zaznamy.map(o => Date.parse(o.upraveno)))).toLocaleString('cs-CZ') + '</div></div>' +
      '<aside class="ob-side" style="--c:' + BARVA[z.typ] + '">' + (z.fotky[0] ? foto(z.fotky[0]) : '') + '<h2>' + esc(z.nazev) + '</h2><div class="ob-m">' + JEDEN[z.typ] + ', ' + OV[z.overeni] + '</div><p>' + esc(z.poznamky.slice(0, 180)) + '</p>' +
      ['osoba', 'skupina', 'podnik'].map(t => '<div class="ob-row"><span>' + TAB[t] + '</span><b>' + pocet(t) + '</b></div>').join('') +
      '<h2>Poznámky (' + poznamky.length + ') ' + btn('note', '+', c) + '</h2>' + poznamky.slice(0, 3).map(o => '<div class="ob-row"><span>' + link(o) + '<br><span class="ob-m">' + esc(o.poznamky.slice(0, 80)) + '</span></span></div>').join('') +
      '<p>' + btn('detail', 'Zobrazit detail', c) + '</p></aside>';

    const stage = mini ? el.firstChild : el.querySelector('.ob-stage'), svg = stage.querySelector('svg');
    const W = stage.clientWidth, H = stage.clientHeight;
    const view = mini ? { x: 0, y: 0, k: Math.min(1, W / 800, H / 620) } : pohled;
    view.k = view.k || Math.min(1.1, W / 850);
    const vb = () => svg.setAttribute('viewBox', [view.x - W / 2 / view.k, view.y - H / 2 / view.k, W / view.k, H / view.k].join(' '));
    const ns = [...svg.querySelectorAll('.n')], es = [...svg.querySelectorAll('.e')];
    const P = new Map([...cil].map(([id]) => [id, (!mini && kde.get(id)) || [0, 0]]));
    const kresli = () => {
      ns.forEach(g => g.setAttribute('transform', 'translate(' + P.get(g.dataset.id) + ')'));
      E.forEach((e, i) => {
        const a = P.get(e.a), b = P.get(e.b);
        es[i].querySelectorAll('path').forEach(p => p.setAttribute('d', 'M' + a + 'L' + b));
        const t = es[i].lastChild; t.setAttribute('x', (a[0] + b[0]) / 2); t.setAttribute('y', (a[1] + b[1]) / 2 - 6);
      });
      if (!mini) P.forEach((p, id) => kde.set(id, p));
    };
    const start = new Map(P), t0 = performance.now(), klid = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let tah = null;
    const anim = () => {
      const u = klid ? 1 : Math.min(1, (performance.now() - t0) / 700), k = 1 - Math.pow(1 - u, 3);
      cil.forEach((p, id) => { const s = start.get(id); P.set(id, [s[0] + (p[0] - s[0]) * k, s[1] + (p[1] - s[1]) * k]); });
      kresli();
      if (u < 1 && !tah && svg.isConnected) requestAnimationFrame(anim);
    };
    vb(); anim();

    const svit = id => {
      const okoli = id && new Set([id, ...sousede(id)]);
      E.forEach((e, i) => es[i].classList.toggle('hot', e.a === id || e.b === id));
      ns.forEach(g => { const o = get(g.dataset.id); g.classList.toggle('dim', id ? !okoli.has(o.id) : !!hledam && !(o.nazev + ' ' + o.id + ' ' + o.stitky.join(' ')).toLowerCase().includes(hledam)); });
    };
    const otevri = id => { if (mini) { location.hash = id; return; } vyber = id; rucne.clear(); Object.assign(view, { x: 0, y: 0 }); seznam(); };
    ns.forEach(g => {
      g.onpointerenter = g.onfocus = () => svit(g.dataset.id);
      g.onpointerleave = g.onblur = () => svit(null);
      g.onkeydown = e => { if (e.key === 'Enter') otevri(g.dataset.id); };
    });
    svg.onpointerdown = e => { const g = e.target.closest('.n'); svg.setPointerCapture(e.pointerId); tah = { id: g && g.dataset.id, x: e.clientX, y: e.clientY, pohyb: 0 }; };
    svg.onpointermove = e => {
      if (!tah) return;
      const dx = (e.clientX - tah.x) / view.k, dy = (e.clientY - tah.y) / view.k;
      tah.x = e.clientX; tah.y = e.clientY; tah.pohyb += Math.abs(dx) + Math.abs(dy);
      if (tah.id) { const p = P.get(tah.id), q2 = [p[0] + dx, p[1] + dy]; P.set(tah.id, q2); if (!mini) rucne.set(tah.id, q2); kresli(); }
      else { view.x -= dx; view.y -= dy; vb(); }
    };
    svg.onpointerup = () => { if (tah && tah.id && tah.pohyb < 5) otevri(tah.id); tah = null; };
    svg.onpointercancel = () => { tah = null; };
    mapa.zoom = f => { view.k = Math.max(0.3, Math.min(3, view.k * f)); vb(); };
    if (!mini) svg.onwheel = e => { e.preventDefault(); mapa.zoom(e.deltaY < 0 ? 1.12 : 0.89); };
    svit(null);
  }

  function formular(z) {
    formular.pripojit = '';
    fotky = [...(z.fotky || [])];
    const pole = (id, label, v) => '<label>' + label + '<input type="text" id="' + id + '" value="' + esc(v) + '"></label>';
    root.innerHTML = '<div class="ob-f">' + pole('nazev', 'Jméno nebo název', z.nazev) + pole('kat', 'Kategorie', z.kategorie) + pole('stit', 'Štítky (oddělené čárkou)', (z.stitky || []).join(', ')) +
      (['info', 'udalost'].includes(z.typ) ? '<label>Datum<input type="date" id="dat" value="' + esc(z.datum) + '"></label>' + pole('zdroj', 'Zdroj', z.zdroj) : '') + '<label>Ověření<select id="over">' + opts(OV, z.overeni) + '</select></label><label>Poznámky (kontakty, zaměstnání, zdroj)<textarea id="pozn" rows="8">' + esc(z.poznamky) + '</textarea></label>' +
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
    if (act === 'zrus') { formular.pripojit = ''; show(); }
    if (act === 'detail') location.hash = arg;
    if (act === 'hlavni') { const d = await api('/hlavni', 'POST', { id: arg }); if (d.ok) { vyber = ''; rucne.clear(); Object.assign(pohled, { x: 0, y: 0, k: 0 }); load(); } }
    if (act === 'spis') location.hash = 'd/' + arg;
    if (act === 'udal') { formular({ typ: 'udalost' }); formular.pripojit = arg; }
    if (act === 'tisk') print();
    if (act === 'spisuloz') {
      const d = await api('/spis', 'POST', { id: arg, upraveno: get(arg).upraveno, priorita: val('sprio'), status: val('sstav'), zavery: val('szav') });
      if (d.ok) load();
    }
    if (act === 'note') { formular({ typ: 'info' }); formular.pripojit = arg; }
    if (act === 'zoom') mapa.zoom(Number(arg));
    if (act === 'stred') { rucne.clear(); Object.assign(pohled, { x: 0, y: 0, k: 0 }); seznam(); }
    if (act === 'reset') { Object.assign(F, { ft: '', fv: '', fs: '' }); q = ov = ''; vyber = ''; rucne.clear(); Object.assign(pohled, { x: 0, y: 0, k: 0 }); show(); }
    if (act === 'novy') formular({ typ: tab });
    if (act === 'upravit') formular(get(arg));
    if (act === 'bezfoto') { fotky.splice(Number(arg), 1); formular.nahledy(); }
    if (act === 'ulozit') {
      const z = formular.puvodni;
      const d = await api('/zaznam', 'POST', { id: z.id, typ: z.typ, upraveno: z.upraveno, nazev: val('nazev'), kategorie: val('kat'), stitky: val('stit'), overeni: val('over'), poznamky: val('pozn'), datum: document.getElementById('dat') ? val('dat') : '', zdroj: document.getElementById('zdroj') ? val('zdroj') : '', fotky });
      if (d.ok) {
        if (formular.pripojit) await api('/vazba', 'POST', { a: d.id, b: formular.pripojit, typ: z.typ === 'udalost' ? 'událost' : 'poznámka' });
        if (!formular.pripojit) location.hash = d.id;
        formular.pripojit = ''; load();
      }
    }
    if (act === 'propojit') {
      const obr = document.getElementById('obr').checked, cil = val('cil');
      const d = await api('/vazba', 'POST', { a: obr ? cil : arg, b: obr ? arg : cil, typ: val('vtyp'), druh: val('vdruh'), datum: val('vdat'), poznamka: val('vpoz') });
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
