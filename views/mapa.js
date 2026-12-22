// views/mapa.js — interaktivní mapa GTA V (Leaflet, vlastní obrázek mapy)
//
// Mapa:   public/maps/gta5.jpg  (jeden obrázek; velikost se zjistí automaticky)
// Knihovna: public/vendor/leaflet/  (lokálně, žádné CDN)
// Data:   /api/map  (viz mapa-api.js)

const { baseStyles } = require('../styles');
const { renderNav } = require('../nav');

// Celý klientský kód je řetězec bez backticků a bez ${…}, aby šel bezpečně vložit do šablony.
const MAP_JS = String.raw`
(function(){
'use strict';
var CFG = window.__MAP__ || { level: 3, me: '' };
var IMG_URL = '/maps/gta5.jpg';
var W = 1896, H = 2576;
var CAL = { s: 0.2064, bx: 829.12, by: 1739.58, approx: true, anchors: [] };
var DATA = { pins: [], shapes: [] };
var NEM = [];
var map, overlay, pinLayer, shapeLayer, tmpLayer, calLayer;
var TILES = null;      // meta dlaždic (public/maps/tiles/meta.json) — když existuje, mapa se skládá z dlaždic
var tool = null, tmp = null, editMove = false, pendingRef = null, calib = null;
var hiddenCats = {}, showShapes = true, search = '';
var CAT = {
  nemovitost: { n: 'Nemovitost', g: '🏠', c: '#e3b04b' },
  garaz: { n: 'Garáž / parkování', g: '🚗', c: '#6fa8c9' },
  obchod: { n: 'Obchod / služba', g: '🏪', c: '#6fcb8e' },
  nebezpeci: { n: 'Nebezpečné místo', g: '⚠️', c: '#e0645c' },
  sraz: { n: 'Místo srazu', g: '📍', c: '#c58bd6' },
  poi: { n: 'Bod zájmu', g: '⭐', c: '#d4af78' },
  vlastni: { n: 'Vlastní', g: '●', c: '#9aa5b1' }
};
var HEX = /^#[0-9a-fA-F]{6}$/;

function $(id) { return document.getElementById(id); }
function h(tag, attrs, kids) {
  var e = document.createElement(tag);
  if (attrs) for (var k in attrs) {
    var v = attrs[k];
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  (kids || []).forEach(function (c) { if (c == null) return; e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
  return e;
}
function toast(m, err) { if (window.showToast) window.showToast(m, !!err); }
function fmtG(n) { return Math.round(n).toLocaleString('cs-CZ'); }
// Souřadnicový prostor mapy = „jednotky“ (výchozí 1896×2576), nezávislý na skutečném rozlišení obrázku/dlaždic.
// Osa Y míří dolů (lat = −y), takže řádky dlaždic odpovídají Leafletu a body/kalibrace zůstávají platné i po výměně mapy za ostřejší.
function toLL(x, y) { return L.latLng(-y, x); }
function fromLL(ll) { return { x: ll.lng, y: -ll.lat }; }
function bounds() { return L.latLngBounds([-H, 0], [0, W]); }
function focusZoom() { return Math.min(map.getMaxZoom(), map.getBoundsZoom(bounds()) + 2); }
function px2g(x, y) { return { x: (x - CAL.bx) / CAL.s, y: (CAL.by - y) / CAL.s }; }
function g2px(gx, gy) { return { x: CAL.s * gx + CAL.bx, y: CAL.by - CAL.s * gy }; }
function canEdit(it) { return CFG.level === 1 || it.pridal === CFG.me; }
function when(ts) { return ts ? new Date(ts).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' }) : ''; }
function api(method, url, body) {
  return fetch(url, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    .then(function (r) { return r.json(); });
}

// ── KALIBRACE: uniformní měřítko (px = s·gx + bx, py = by − s·gy), metoda nejmenších čtverců ──
function fitCalibration(a) {
  var n = a.length; if (n < 2) return null;
  var mgx = 0, mgy = 0, mpx = 0, mpy = 0;
  a.forEach(function (q) { mgx += q.gx; mgy += q.gy; mpx += q.px; mpy += q.py; });
  mgx /= n; mgy /= n; mpx /= n; mpy /= n;
  var num = 0, den = 0;
  a.forEach(function (q) { var dx = q.gx - mgx, dy = q.gy - mgy; num += dx * (q.px - mpx) - dy * (q.py - mpy); den += dx * dx + dy * dy; });
  if (den < 1e-6) return null;
  var s = num / den; if (!(s > 0)) return null;
  var bx = mpx - s * mgx, by = mpy + s * mgy, se = 0;
  a.forEach(function (q) { var gx = (q.px - bx) / s, gy = (by - q.py) / s; se += Math.pow(gx - q.gx, 2) + Math.pow(gy - q.gy, 2); });
  return { s: s, bx: bx, by: by, rms: Math.sqrt(se / n) };
}

// ── DATA ──────────────────────────────────────────────────────────────────────
function load() {
  return fetch('/api/map', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
    if (!d.ok) { toast(d.error || 'Mapu se nepodařilo načíst', true); return; }
    CFG.level = d.level; CFG.me = d.me;
    if (d.calibration) CAL = d.calibration;
    DATA.pins = d.pins || []; DATA.shapes = d.shapes || [];
    renderAll();
  }).catch(function (e) { toast('Chyba načtení mapy: ' + e.message, true); });
}
function loadNem() {
  return fetch('/api/nemovitosti', { cache: 'no-store' }).then(function (r) { return r.json(); })
    .then(function (d) { NEM = (d && d.items) || []; }).catch(function () { NEM = []; });
}
function nemById(id) { for (var i = 0; i < NEM.length; i++) if (NEM[i].id === id) return NEM[i]; return null; }

// ── VYKRESLENÍ ────────────────────────────────────────────────────────────────
function pinIcon(p) {
  var c = HEX.test(p.barva || '') ? p.barva : (CAT[p.kat] || CAT.poi).c;
  var g = (CAT[p.kat] || CAT.poi).g;
  return L.divIcon({ className: 'mp-ic', html: '<div class="mp-pin" style="--c:' + c + '"><i>' + g + '</i></div>', iconSize: [28, 36], iconAnchor: [14, 34], popupAnchor: [0, -30], tooltipAnchor: [14, -18] });
}
function coordRow(x, y) {
  var g = px2g(x, y);
  var txt = 'X ' + fmtG(g.x) + ' · Y ' + fmtG(g.y) + (CAL.approx ? ' (přibližně)' : '');
  return h('div', { class: 'mp-pop-coord' }, [
    h('span', { text: txt }),
    h('button', { type: 'button', class: 'mp-link', text: 'kopírovat', onclick: function () {
      var t = Math.round(g.x) + ', ' + Math.round(g.y);
      if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Souřadnice zkopírovány'); }); else toast(t);
    } })
  ]);
}
function pinPopup(p) {
  var box = h('div', { class: 'mp-pop' });
  box.appendChild(h('div', { class: 'mp-pop-title', text: p.nazev }));
  box.appendChild(h('div', { class: 'mp-pop-kat', text: (CAT[p.kat] || CAT.poi).n + (p.viditelnost === 'vedeni' ? ' · jen vedení' : '') }));
  if (p.popis) box.appendChild(h('div', { class: 'mp-pop-desc', text: p.popis }));
  if (p.ref && p.ref.type === 'nemovitost') {
    var n = nemById(p.ref.id);
    box.appendChild(n
      ? h('a', { class: 'mp-pop-ref', href: '/nemovitosti', text: '🏠 ' + n.nazev + (n.cena ? ' · $' + Math.round(n.cena).toLocaleString('cs-CZ') : '') })
      : h('div', { class: 'mp-pop-ref', text: '🏠 Propojená nemovitost (nedostupná)' }));
  }
  box.appendChild(coordRow(p.x, p.y));
  box.appendChild(h('div', { class: 'mp-pop-meta', text: 'Přidal ' + (p.pridal || '?') + (p.createdAt ? ' · ' + when(p.createdAt) : '') }));
  if (canEdit(p)) box.appendChild(h('div', { class: 'mp-pop-actions' }, [
    h('button', { type: 'button', class: 'mp-btn', text: 'Upravit', onclick: function () { map.closePopup(); openPinForm(p); } }),
    h('button', { type: 'button', class: 'mp-btn danger', text: 'Smazat', onclick: function () { delItem('pins', p); } })
  ]));
  return box;
}
function shapeInfo(s) {
  if (s.typ === 'circle') return 'Poloměr ' + fmtG(s.r / CAL.s) + ' m';
  var len = 0;
  for (var i = 1; i < s.body.length; i++) len += Math.hypot(s.body[i][0] - s.body[i - 1][0], s.body[i][1] - s.body[i - 1][1]);
  if (s.typ === 'polygon') len += Math.hypot(s.body[0][0] - s.body[s.body.length - 1][0], s.body[0][1] - s.body[s.body.length - 1][1]);
  return (s.typ === 'polygon' ? 'Obvod ' : 'Délka ') + fmtG(len / CAL.s) + ' m';
}
function shapePopup(s) {
  var box = h('div', { class: 'mp-pop' });
  box.appendChild(h('div', { class: 'mp-pop-title', text: s.nazev }));
  box.appendChild(h('div', { class: 'mp-pop-kat', text: { line: 'Čára', polygon: 'Oblast', circle: 'Kruh' }[s.typ] + ' · ' + shapeInfo(s) + (s.viditelnost === 'vedeni' ? ' · jen vedení' : '') }));
  if (s.popis) box.appendChild(h('div', { class: 'mp-pop-desc', text: s.popis }));
  box.appendChild(h('div', { class: 'mp-pop-meta', text: 'Přidal ' + (s.pridal || '?') + (s.createdAt ? ' · ' + when(s.createdAt) : '') }));
  if (canEdit(s)) box.appendChild(h('div', { class: 'mp-pop-actions' }, [
    h('button', { type: 'button', class: 'mp-btn', text: 'Upravit', onclick: function () { map.closePopup(); openShapeForm(s); } }),
    h('button', { type: 'button', class: 'mp-btn danger', text: 'Smazat', onclick: function () { delItem('shapes', s); } })
  ]));
  return box;
}
function visiblePin(p) { return !hiddenCats[p.kat] && (!search || (p.nazev + ' ' + (p.popis || '')).toLowerCase().indexOf(search) >= 0); }
function visibleShape(s) { return showShapes && (!search || (s.nazev + ' ' + (s.popis || '')).toLowerCase().indexOf(search) >= 0); }

var markers = {};
function renderMap() {
  pinLayer.clearLayers(); shapeLayer.clearLayers(); markers = {};
  DATA.shapes.filter(visibleShape).forEach(function (s) {
    var st = { color: HEX.test(s.barva) ? s.barva : '#e3b04b', weight: 3, opacity: 0.95, fillOpacity: 0.18 };
    var layer;
    if (s.typ === 'circle') layer = L.circle(toLL(s.body[0][0], s.body[0][1]), Object.assign({ radius: s.r }, st));
    else {
      var ll = s.body.map(function (q) { return toLL(q[0], q[1]); });
      layer = s.typ === 'polygon' ? L.polygon(ll, st) : L.polyline(ll, st);
    }
    layer.bindTooltip(s.nazev, { sticky: true, className: 'mp-tip' });
    layer.bindPopup(function () { return shapePopup(s); }, { className: 'mp-popup', maxWidth: 300 });
    layer.addTo(shapeLayer);
  });
  DATA.pins.filter(visiblePin).forEach(function (p) {
    var m = L.marker(toLL(p.x, p.y), { icon: pinIcon(p), draggable: !!(editMove && canEdit(p)), autoPan: true, riseOnHover: true });
    m.bindTooltip(p.nazev, { direction: 'top', className: 'mp-tip', offset: [0, -26] });
    m.bindPopup(function () { return pinPopup(p); }, { className: 'mp-popup', maxWidth: 300 });
    m.on('dragend', function () {
      var q = fromLL(m.getLatLng());
      api('PUT', '/api/map/pins/' + encodeURIComponent(p.id), { x: q.x, y: q.y }).then(function (d) {
        if (d.ok) { p.x = q.x; p.y = q.y; toast('Bod přesunut'); } else { toast(d.error || 'Přesun se nepodařil', true); m.setLatLng(toLL(p.x, p.y)); }
      });
    });
    m.addTo(pinLayer); markers[p.id] = m;
  });
}
function renderPanel() {
  var legend = $('mp-legend'); legend.textContent = '';
  Object.keys(CAT).forEach(function (k) {
    var cnt = DATA.pins.filter(function (p) { return p.kat === k; }).length;
    var id = 'mp-cat-' + k;
    var cb = h('input', { type: 'checkbox', id: id, checked: !hiddenCats[k] ? true : null, onchange: function () { hiddenCats[k] = !this.checked; renderMap(); renderList(); } });
    if (hiddenCats[k]) cb.checked = false;
    legend.appendChild(h('label', { class: 'mp-leg', for: id }, [cb, h('span', { class: 'mp-dot', style: 'background:' + CAT[k].c }), h('span', { text: CAT[k].g + ' ' + CAT[k].n }), h('em', { text: String(cnt) })]));
  });
  var scb = h('input', { type: 'checkbox', id: 'mp-shapes', onchange: function () { showShapes = this.checked; renderMap(); renderList(); } });
  scb.checked = showShapes;
  legend.appendChild(h('label', { class: 'mp-leg', for: 'mp-shapes' }, [scb, h('span', { class: 'mp-dot', style: 'background:#e3b04b;border-radius:2px' }), h('span', { text: '✏️ Kresby' }), h('em', { text: String(DATA.shapes.length) })]));
}
function renderList() {
  var box = $('mp-list'); box.textContent = '';
  var pins = DATA.pins.filter(visiblePin).sort(function (a, b) { return a.nazev.localeCompare(b.nazev, 'cs'); });
  var shapes = DATA.shapes.filter(visibleShape).sort(function (a, b) { return a.nazev.localeCompare(b.nazev, 'cs'); });
  if (!pins.length && !shapes.length) { box.appendChild(h('div', { class: 'mp-empty', text: DATA.pins.length || DATA.shapes.length ? 'Nic nenalezeno.' : 'Mapa je zatím prázdná — přidej první bod.' })); return; }
  pins.forEach(function (p) {
    box.appendChild(h('button', { type: 'button', class: 'mp-row', onclick: function () { focusPin(p); } }, [
      h('span', { class: 'mp-row-g', text: (CAT[p.kat] || CAT.poi).g }), h('span', { class: 'mp-row-n', text: p.nazev }), h('small', { text: (CAT[p.kat] || CAT.poi).n })
    ]));
  });
  shapes.forEach(function (s) {
    box.appendChild(h('button', { type: 'button', class: 'mp-row', onclick: function () { focusShape(s); } }, [
      h('span', { class: 'mp-row-g', text: { line: '〰', polygon: '⬠', circle: '◯' }[s.typ] }), h('span', { class: 'mp-row-n', text: s.nazev }), h('small', { text: shapeInfo(s) })
    ]));
  });
}
function renderBanner() {
  var b = $('mp-banner');
  b.hidden = !CAL.approx;
  b.textContent = CFG.level === 1
    ? 'Souřadnice na mapě jsou zatím jen přibližné. Spusť „Kalibrovat“ v levém panelu a zadej 2–3 body se známými herními souřadnicemi.'
    : 'Herní souřadnice na mapě jsou zatím přibližné (čeká se na kalibraci od vedení). Pozice bodů na mapě jsou správně.';
  var st = $('mp-cal-status');
  if (st) st.textContent = CAL.approx ? 'Kalibrace: přibližná' : 'Kalibrace: ' + (CAL.anchors || []).length + ' bodů' + (CAL.rms != null ? ', odchylka ≈ ' + fmtG(CAL.rms) + ' m' : '');
}
function renderAll() { renderMap(); renderPanel(); renderList(); renderBanner(); }

function focusPin(p) {
  map.flyTo(toLL(p.x, p.y), Math.max(map.getZoom(), focusZoom()), { duration: 0.6 });
  var m = markers[p.id]; if (m) setTimeout(function () { m.openPopup(); }, 650);
}
function focusShape(s) {
  var c = s.typ === 'circle' ? toLL(s.body[0][0], s.body[0][1]) : L.latLngBounds(s.body.map(function (q) { return toLL(q[0], q[1]); })).getCenter();
  map.flyTo(c, Math.max(map.getZoom(), focusZoom() - 1), { duration: 0.6 });
}

// ── FORMULÁŘE ─────────────────────────────────────────────────────────────────
function closeForm() { $('mp-modal').classList.remove('open'); $('mp-form').textContent = ''; }
function field(label, input) { return h('div', { class: 'form-group', style: 'margin-bottom:0.8rem' }, [h('label', { text: label }), input]); }
function openForm(title, sub, rows, onSave) {
  var f = $('mp-form'); f.textContent = '';
  f.appendChild(h('div', { class: 'modal-title', text: title }));
  if (sub) f.appendChild(h('div', { class: 'modal-subtitle', text: sub }));
  rows.forEach(function (r) { f.appendChild(r); });
  var err = h('div', { class: 'mp-err' });
  var save = h('button', { type: 'button', class: 'modal-btn-confirm', text: 'Uložit', onclick: function () {
    err.textContent = ''; save.disabled = true;
    Promise.resolve(onSave(err)).then(function (ok) { save.disabled = false; if (ok) closeForm(); }).catch(function (e) { save.disabled = false; err.textContent = e.message; });
  } });
  f.appendChild(err);
  f.appendChild(h('div', { class: 'modal-actions' }, [h('button', { type: 'button', class: 'modal-btn-cancel', text: 'Zrušit', onclick: closeForm }), save]));
  $('mp-modal').classList.add('open');
  var first = f.querySelector('input[type=text],textarea'); if (first) setTimeout(function () { first.focus(); }, 30);
}
function visSelect(cur) {
  if (CFG.level > 2) return null;
  var s = h('select', { id: 'f-vis' }, [h('option', { value: 'vsichni', text: 'Všichni členové' }), h('option', { value: 'vedeni', text: 'Jen vedení' })]);
  s.value = cur || 'vsichni'; return field('Viditelnost', s);
}
function openPinForm(p) {
  var editing = p && p.id;
  var kat = h('select', { id: 'f-kat' }, Object.keys(CAT).map(function (k) { return h('option', { value: k, text: CAT[k].g + ' ' + CAT[k].n }); }));
  kat.value = (p && p.kat) || 'poi';
  var nazev = h('input', { type: 'text', id: 'f-nazev', maxlength: '80', placeholder: 'Např. Sklad u přístavu' }); nazev.value = (p && p.nazev) || '';
  var popis = h('textarea', { id: 'f-popis', rows: '3', maxlength: '600' }); popis.value = (p && p.popis) || '';
  var useCol = h('input', { type: 'checkbox', id: 'f-usecol' }); useCol.checked = !!(p && p.barva);
  var col = h('input', { type: 'color', id: 'f-col' }); col.value = (p && p.barva) || (CAT[kat.value] || CAT.poi).c;
  var ref = h('select', { id: 'f-ref' }, [h('option', { value: '', text: '— bez propojení —' })].concat(NEM.map(function (n) { return h('option', { value: n.id, text: n.nazev }); })));
  ref.value = (p && p.ref && p.ref.id) || '';
  if (ref.value !== ((p && p.ref && p.ref.id) || '')) ref.value = '';
  var rows = [field('Název', nazev), field('Kategorie', kat), field('Popis (nepovinné)', popis),
    field('Barva', h('div', { style: 'display:flex;gap:0.6rem;align-items:center' }, [useCol, h('span', { text: 'vlastní barva', style: 'font-size:0.84rem;color:var(--ivory-dim)' }), col])),
    field('Propojit s nemovitostí', ref)];
  var vs = visSelect(p && p.viditelnost); if (vs) rows.push(vs);
  if (!editing && p && p.ref && p.ref.id) { ref.value = p.ref.id; kat.value = 'nemovitost'; var n0 = nemById(p.ref.id); if (n0 && !nazev.value) nazev.value = n0.nazev; }
  openForm(editing ? 'Upravit bod' : 'Nový bod', editing ? '' : 'Pozice: ' + (function () { var g = px2g(p.x, p.y); return 'X ' + fmtG(g.x) + ' · Y ' + fmtG(g.y) + (CAL.approx ? ' (přibližně)' : ''); })(), rows, function (err) {
    var body = { nazev: nazev.value.trim(), popis: popis.value.trim(), kat: kat.value, barva: useCol.checked ? col.value : null, ref: ref.value ? { type: 'nemovitost', id: ref.value } : null, x: p.x, y: p.y };
    if (vs) body.viditelnost = $('f-vis').value;
    if (!body.nazev) { err.textContent = 'Vyplň název bodu'; return false; }
    return api(editing ? 'PUT' : 'POST', editing ? '/api/map/pins/' + encodeURIComponent(p.id) : '/api/map/pins', body).then(function (d) {
      if (!d.ok) { err.textContent = d.error || 'Chyba'; return false; }
      toast(editing ? 'Bod upraven' : 'Bod přidán'); pendingRef = null; setTool(null); return load().then(function () { return true; });
    });
  });
}
function openShapeForm(s) {
  var editing = s && s.id;
  var nazev = h('input', { type: 'text', id: 'f-nazev', maxlength: '80', placeholder: 'Např. Trasa přepravy' }); nazev.value = (s && s.nazev) || '';
  var popis = h('textarea', { id: 'f-popis', rows: '3', maxlength: '600' }); popis.value = (s && s.popis) || '';
  var col = h('input', { type: 'color', id: 'f-col' }); col.value = (s && s.barva) || '#e3b04b';
  var rows = [field('Název', nazev), field('Popis (nepovinné)', popis), field('Barva', col)];
  var vs = visSelect(s && s.viditelnost); if (vs) rows.push(vs);
  openForm(editing ? 'Upravit kresbu' : 'Nová kresba', editing ? '' : shapeInfo(s), rows, function (err) {
    var body = { nazev: nazev.value.trim(), popis: popis.value.trim(), barva: col.value };
    if (vs) body.viditelnost = $('f-vis').value;
    if (!body.nazev) { err.textContent = 'Vyplň název'; return false; }
    if (!editing) { body.typ = s.typ; body.body = s.body; if (s.typ === 'circle') body.r = s.r; }
    return api(editing ? 'PUT' : 'POST', editing ? '/api/map/shapes/' + encodeURIComponent(s.id) : '/api/map/shapes', body).then(function (d) {
      if (!d.ok) { err.textContent = d.error || 'Chyba'; return false; }
      toast(editing ? 'Kresba upravena' : 'Kresba uložena'); setTool(null); return load().then(function () { return true; });
    });
  });
}
function delItem(kind, it) {
  if (!confirm('Smazat „' + it.nazev + '“?')) return;
  api('DELETE', '/api/map/' + kind + '/' + encodeURIComponent(it.id)).then(function (d) {
    if (d.ok) { map.closePopup(); toast('Smazáno'); load(); } else toast(d.error || 'Chyba', true);
  });
}

// ── NÁSTROJE ──────────────────────────────────────────────────────────────────
var HINTS = {
  pin: 'Klikni na mapu, kam bod patří.',
  line: 'Klikáním přidávej body čáry. Dvojklik nebo Enter = dokončit · Backspace = krok zpět · Esc = zrušit.',
  polygon: 'Klikáním obkresli oblast. Dvojklik nebo Enter = dokončit · Backspace = krok zpět · Esc = zrušit.',
  circle: 'Klikni na střed, pak na okraj kruhu. Esc = zrušit.',
  measure: 'Klikáním měř vzdálenost. Esc nebo Vymazat = nové měření.',
  calib: 'Klikni na místo se známými souřadnicemi a zadej je v panelu vlevo.'
};
function setTool(t) {
  tool = t; tmp = null; tmpLayer.clearLayers();
  document.querySelectorAll('.mp-tool').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tool') === t); });
  $('map').classList.toggle('mp-drawing', !!t);
  var hint = $('mp-hint');
  if (!t) { hint.hidden = true; if (map) map.doubleClickZoom.enable(); return; }
  if (map) map.doubleClickZoom.disable();
  hint.hidden = false; $('mp-hint-text').textContent = HINTS[t] || '';
  $('mp-hint-done').hidden = !(t === 'line' || t === 'polygon');
  $('mp-hint-clear').hidden = t !== 'measure';
  if (t === 'line' || t === 'polygon' || t === 'measure') tmp = { pts: [] };
  if (t === 'circle') tmp = { c: null };
}
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]) / CAL.s; }
function redrawTmp(mouse) {
  tmpLayer.clearLayers();
  if (!tmp || !tmp.pts) return;
  var pts = tmp.pts.slice(); if (mouse) pts.push(mouse);
  var ll = pts.map(function (q) { return toLL(q[0], q[1]); });
  var st = { color: tool === 'measure' ? '#6fa8c9' : '#e3b04b', weight: 3, dashArray: '7 5', fillOpacity: 0.15 };
  if (tool === 'polygon' && pts.length >= 3) L.polygon(ll, st).addTo(tmpLayer); else if (pts.length >= 2) L.polyline(ll, st).addTo(tmpLayer);
  tmp.pts.forEach(function (q) { L.circleMarker(toLL(q[0], q[1]), { radius: 4, color: '#fff', weight: 2, fillColor: '#e3b04b', fillOpacity: 1 }).addTo(tmpLayer); });
  if (tool === 'measure') {
    var total = 0, i;
    for (i = 1; i < tmp.pts.length; i++) total += dist(tmp.pts[i - 1], tmp.pts[i]);
    var live = mouse && tmp.pts.length ? dist(tmp.pts[tmp.pts.length - 1], mouse) : 0;
    $('mp-hint-text').textContent = tmp.pts.length ? 'Celkem ' + fmtG(total + live) + ' m' + (live ? ' (úsek ' + fmtG(live) + ' m)' : '') + (CAL.approx ? ' · přibližně' : '') : HINTS.measure;
  }
}
function finishDraw() {
  if (!tmp || !tmp.pts) return;
  if (tool === 'line' && tmp.pts.length >= 2) { var b = tmp.pts; setTool(null); openShapeForm({ typ: 'line', body: b }); }
  else if (tool === 'polygon' && tmp.pts.length >= 3) { var b2 = tmp.pts; setTool(null); openShapeForm({ typ: 'polygon', body: b2 }); }
  else toast(tool === 'line' ? 'Čára potřebuje alespoň 2 body' : 'Polygon potřebuje alespoň 3 body', true);
}
function onMapClick(e) {
  if (!tool) return;
  var p = fromLL(e.latlng);
  if (tool === 'pin') { var r = pendingRef; setTool(null); openPinForm({ x: p.x, y: p.y, ref: r }); return; }
  if (tool === 'line' || tool === 'polygon' || tool === 'measure') { tmp.pts.push([p.x, p.y]); redrawTmp(); return; }
  if (tool === 'circle') {
    if (!tmp.c) { tmp.c = [p.x, p.y]; return; }
    var rad = Math.hypot(p.x - tmp.c[0], p.y - tmp.c[1]); if (rad < 2) return;
    var c = tmp.c; setTool(null); openShapeForm({ typ: 'circle', body: [c], r: rad }); return;
  }
  if (tool === 'calib') calibClick(p);
}
function onMapMove(e) {
  var p = fromLL(e.latlng), g = px2g(p.x, p.y);
  $('mp-coords').textContent = 'X ' + fmtG(g.x) + ' · Y ' + fmtG(g.y) + (CAL.approx ? ' ≈' : '');
  if (!tool || !tmp) return;
  if (tmp.pts && tmp.pts.length) redrawTmp([p.x, p.y]);
  if (tool === 'circle' && tmp.c) {
    tmpLayer.clearLayers();
    L.circle(toLL(tmp.c[0], tmp.c[1]), { radius: Math.hypot(p.x - tmp.c[0], p.y - tmp.c[1]), color: '#e3b04b', weight: 3, dashArray: '7 5', fillOpacity: 0.15 }).addTo(tmpLayer);
    $('mp-hint-text').textContent = 'Poloměr ' + fmtG(Math.hypot(p.x - tmp.c[0], p.y - tmp.c[1]) / CAL.s) + ' m · klikni pro dokončení';
  }
}
function onMapDbl() {
  if (tool === 'line' || tool === 'polygon') {
    var q = tmp.pts;
    if (q.length >= 2 && Math.hypot(q[q.length - 1][0] - q[q.length - 2][0], q[q.length - 1][1] - q[q.length - 2][1]) < 3) q.pop();   // dvojklik přidal duplicitní bod
    finishDraw();
  }
}
function onKey(e) {
  var tag = (e.target && e.target.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  if (e.key === 'Escape') { if ($('mp-modal').classList.contains('open')) closeForm(); else { setTool(null); if (calib) endCalib(); } }
  else if (e.key === 'Enter' && (tool === 'line' || tool === 'polygon')) finishDraw();
  else if (e.key === 'Backspace' && tmp && tmp.pts && tmp.pts.length) { tmp.pts.pop(); redrawTmp(); e.preventDefault(); }
}

// ── KALIBRACE ─────────────────────────────────────────────────────────────────
function beginCalib() {
  calib = { anchors: [], pending: null };
  setTool('calib'); renderCalib();
}
function endCalib() { calib = null; calLayer.clearLayers(); setTool(null); $('mp-cal-body').textContent = ''; $('mp-cal-btn').hidden = false; }
function redrawCalMarkers() {
  calLayer.clearLayers();
  calib.anchors.forEach(function (a, i) { L.circleMarker(toLL(a.px, a.py), { radius: 7, color: '#fff', weight: 2, fillColor: '#6fa8c9', fillOpacity: 1 }).bindTooltip(String(i + 1), { permanent: true, direction: 'center', className: 'mp-calnum' }).addTo(calLayer); });
  if (calib.pending) L.circleMarker(toLL(calib.pending.x, calib.pending.y), { radius: 8, color: '#fff', weight: 2, fillColor: '#e0645c', fillOpacity: 1 }).addTo(calLayer);
}
function calibClick(p) { calib.pending = p; redrawCalMarkers(); renderCalib(); }
function renderCalib() {
  var box = $('mp-cal-body'); box.textContent = ''; $('mp-cal-btn').hidden = true;
  box.appendChild(h('div', { class: 'mp-cal-help', text: '1) Klikni na mapě na místo, jehož herní souřadnice znáš. 2) Zadej je níže a přidej bod. Potřebuješ aspoň 2 body, ideálně daleko od sebe (např. sever–jih).' }));
  calib.anchors.forEach(function (a, i) {
    var g = a;
    box.appendChild(h('div', { class: 'mp-cal-row' }, [
      h('span', { text: (i + 1) + '. X ' + fmtG(g.gx) + ' · Y ' + fmtG(g.gy) }),
      h('button', { type: 'button', class: 'mp-link', text: 'odebrat', onclick: function () { calib.anchors.splice(i, 1); redrawCalMarkers(); renderCalib(); } })
    ]));
  });
  if (calib.pending) {
    var gx = h('input', { type: 'number', step: 'any', id: 'cal-gx', placeholder: 'X' }), gy = h('input', { type: 'number', step: 'any', id: 'cal-gy', placeholder: 'Y' });
    box.appendChild(h('div', { class: 'mp-cal-form' }, [gx, gy, h('button', { type: 'button', class: 'mp-btn', text: 'Přidat bod', onclick: function () {
      var x = parseFloat(gx.value), y = parseFloat(gy.value);
      if (!isFinite(x) || !isFinite(y)) { toast('Zadej obě souřadnice (číslo)', true); return; }
      calib.anchors.push({ px: calib.pending.x, py: calib.pending.y, gx: x, gy: y }); calib.pending = null;
      redrawCalMarkers(); renderCalib();
    } })]));
  }
  var fit = fitCalibration(calib.anchors);
  if (fit) box.appendChild(h('div', { class: 'mp-cal-fit', text: 'Odchylka ≈ ' + fmtG(fit.rms) + ' m (čím menší, tím lepší). Měřítko: ' + (1 / fit.s).toFixed(2) + ' m/px.' }));
  box.appendChild(h('div', { class: 'mp-cal-actions' }, [
    h('button', { type: 'button', class: 'mp-btn', text: 'Zrušit', onclick: endCalib }),
    h('button', { type: 'button', class: 'mp-btn primary', text: 'Uložit kalibraci', disabled: fit ? null : true, onclick: function () {
      if (!fit) return;
      api('PUT', '/api/map/calibration', { s: fit.s, bx: fit.bx, by: fit.by, rms: fit.rms, anchors: calib.anchors, imageW: W, imageH: H }).then(function (d) {
        if (d.ok) { toast('Kalibrace uložena'); endCalib(); load(); } else toast(d.error || 'Chyba', true);
      });
    } })
  ]));
}

// ── ZÁKLAD MAPY ───────────────────────────────────────────────────────────────
function goto(gx, gy) {
  var p = g2px(gx, gy);
  if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) { toast('Souřadnice leží mimo mapu', true); return; }
  tmpLayer.clearLayers();
  L.marker(toLL(p.x, p.y), { icon: L.divIcon({ className: 'mp-ic', html: '<div class="mp-find"></div>', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(tmpLayer);
  map.flyTo(toLL(p.x, p.y), Math.max(map.getZoom(), focusZoom()), { duration: 0.7 });
  setTimeout(function () { if (!tool) tmpLayer.clearLayers(); }, 6000);
}
function applyTint(t) {
  var m = $('map'); m.classList.remove('mp-tint-dark', 'mp-tint-sepia', 'mp-tint-mono');
  if (t && t !== 'none') m.classList.add('mp-tint-' + t);
  try { localStorage.setItem('mapTint', t || 'none'); } catch (e) { /* ignorováno */ }
}
function initMap() {
  // Dlaždice: 1 jednotka mapy = K pixelů na zoomu 0; při maxZoom dlaždic je obrázek zobrazen 1:1.
  var crs = L.CRS.Simple, maxZ = 2;
  if (TILES) {
    var K = TILES.w / (W * Math.pow(2, TILES.maxZoom));
    crs = L.Util.extend({}, L.CRS.Simple, { transformation: new L.Transformation(K, 0, -K, 0) });
    maxZ = TILES.maxZoom + 1;
  }
  // zoomSnap 1 = zastavuje jen na celých úrovních, kde je mapa nejostřejší (zlomkové zoomy by dlaždice roztahovaly)
  map = L.map('map', { crs: crs, minZoom: -10, maxZoom: maxZ, zoomSnap: 1, zoomDelta: 1, wheelPxPerZoomLevel: 120, wheelDebounceTime: 40, attributionControl: false, zoomControl: false });
  var b = bounds();
  if (TILES) {
    overlay = L.tileLayer('/maps/tiles/{z}/{y}/{x}.' + (TILES.ext || 'jpg'), {
      tileSize: TILES.tile || 256, minNativeZoom: 0, maxNativeZoom: TILES.maxZoom, noWrap: true, bounds: b,
      className: 'mp-img', keepBuffer: 3, updateWhenZooming: false
    }).addTo(map);
  } else {
    overlay = L.imageOverlay(IMG_URL, b, { className: 'mp-img' }).addTo(map);
  }
  map.fitBounds(b);
  map.setMinZoom(map.getZoom() - 1);
  map.setMaxBounds(b.pad(0.4));
  L.control.zoom({ position: 'topright', zoomInTitle: 'Přiblížit', zoomOutTitle: 'Oddálit' }).addTo(map);
  shapeLayer = L.layerGroup().addTo(map); pinLayer = L.layerGroup().addTo(map); tmpLayer = L.layerGroup().addTo(map); calLayer = L.layerGroup().addTo(map);
  map.on('click', onMapClick); map.on('mousemove', onMapMove); map.on('dblclick', onMapDbl);
  document.addEventListener('keydown', onKey);
  window.GtaMap = { map: map, tiles: function () { return TILES; }, fitCalibration: fitCalibration, px2g: px2g, g2px: g2px, toLL: toLL, fromLL: fromLL, state: function () { return { CAL: CAL, DATA: DATA, tool: tool, W: W, H: H }; } };
}
function bindUi() {
  document.querySelectorAll('.mp-tool').forEach(function (b) { b.addEventListener('click', function () {
    var t = b.getAttribute('data-tool'); if (calib) endCalib(); pendingRef = null; setTool(tool === t ? null : t);
  }); });
  $('mp-hint-done').addEventListener('click', finishDraw);
  $('mp-hint-cancel').addEventListener('click', function () { if (calib) endCalib(); setTool(null); });
  $('mp-hint-clear').addEventListener('click', function () { tmp = { pts: [] }; tmpLayer.clearLayers(); $('mp-hint-text').textContent = HINTS.measure; });
  $('mp-search').addEventListener('input', function () { search = this.value.trim().toLowerCase(); renderMap(); renderList(); });
  $('mp-move').addEventListener('change', function () { editMove = this.checked; renderMap(); });
  $('mp-tint').addEventListener('change', function () { applyTint(this.value); });
  $('mp-reset').addEventListener('click', function () { map.fitBounds(bounds()); });
  $('mp-go-btn').addEventListener('click', function () {
    var x = parseFloat($('mp-gx').value), y = parseFloat($('mp-gy').value);
    if (!isFinite(x) || !isFinite(y)) { toast('Zadej X a Y', true); return; } goto(x, y);
  });
  $('mp-panel-toggle').addEventListener('click', function () { $('mp-panel').classList.toggle('open'); });
  $('mp-modal').addEventListener('click', function (e) { if (e.target === e.currentTarget) closeForm(); });
  var cb = $('mp-cal-btn'); if (cb) cb.addEventListener('click', beginCalib);
  var t = 'dark'; try { t = localStorage.getItem('mapTint') || 'dark'; } catch (e) { /* ignorováno */ }
  $('mp-tint').value = t; applyTint(t);
}
function handleQuery() {
  var q = new URLSearchParams(location.search);
  var nem = q.get('nem');
  if (nem) {
    var pin = DATA.pins.filter(function (p) { return p.ref && p.ref.type === 'nemovitost' && p.ref.id === nem; })[0];
    if (pin) focusPin(pin);
    else { pendingRef = { type: 'nemovitost', id: nem }; setTool('pin'); $('mp-hint-text').textContent = 'Klikni na mapu, kde se tato nemovitost nachází.'; }
  }
  var gx = parseFloat(q.get('gx')), gy = parseFloat(q.get('gy'));
  if (isFinite(gx) && isFinite(gy)) goto(gx, gy);
}
function ready() {
  initMap(); bindUi();
  Promise.all([loadNem(), load()]).then(function () {
    handleQuery();
    var es = window.evtSource || new EventSource('/api/events'), t = null;
    es.addEventListener('mapUpdate', function () { clearTimeout(t); t = setTimeout(load, 500); });
  });
}
function start() {
  // 1) dlaždice (ostré při přiblížení), 2) záloha: jeden obrázek public/maps/gta5.jpg
  fetch('/maps/tiles/meta.json', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    .then(function (meta) {
      if (meta && meta.w > 0 && meta.h > 0 && meta.baseW > 0 && meta.baseH > 0 && isFinite(meta.maxZoom)) {
        TILES = meta; W = meta.baseW; H = meta.baseH; ready(); return;
      }
      var img = new Image();
      img.onload = function () { W = img.naturalWidth || W; H = img.naturalHeight || H; ready(); };
      img.onerror = function () { $('map').textContent = 'Obrázek mapy se nenačetl (public/maps/gta5.jpg nebo public/maps/tiles).'; };
      img.src = IMG_URL;
    });
}
start();
})();
`;

function renderMapa(req) {
  const level = req.session.accessLevel || 3;
  const cfg = JSON.stringify({ level, me: req.session.icName || '' }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html lang="cs"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Caledonia — Mapa</title>
  ${baseStyles()}
  <link rel="stylesheet" href="/vendor/leaflet/leaflet.css">
  <style>
    body .page-header{min-height:112px;padding:1.3rem 2rem;margin-bottom:1rem}
    body .pt-ic{width:46px;height:46px}
    body .page-title{font-size:2.4rem}
    body .mp-leg{text-transform:none;letter-spacing:0;font-size:1rem}
    .mp-banner{margin:0 0 1rem;padding:0.7rem 1rem;border:1px solid #E3B04B;color:#E3B04B;font-size:0.86rem;line-height:1.5}
    .mp-wrap{display:grid;grid-template-columns:330px 1fr;gap:1rem;height:calc(100vh - 290px);min-height:560px}
    .mp-panel{background:var(--panel2);border:1px solid var(--border);overflow-y:auto;padding:1rem;display:flex;flex-direction:column;gap:1rem}
    .mp-sec-t{font-family:var(--font-label);font-size:0.8rem;letter-spacing:0.08em;text-transform:uppercase;color:var(--sec,var(--oxblood-bright));margin-bottom:0.5rem}
    .mp-panel input[type=text],.mp-panel input[type=number],.mp-panel select{width:100%}
    .mp-legend{display:flex;flex-direction:column;gap:0.25rem}
    .mp-leg{display:flex;align-items:center;gap:0.5rem;font-size:0.84rem;color:var(--ivory-dim);cursor:pointer}
    .mp-leg em{margin-left:auto;font-style:normal;font-family:var(--font-mono);font-size:0.74rem;color:var(--ivory-faint)}
    .mp-dot{width:10px;height:10px;border-radius:50%;flex:0 0 auto}
    .mp-list{display:flex;flex-direction:column;max-height:260px;overflow-y:auto;border:1px solid var(--border)}
    .mp-row{display:grid;grid-template-columns:1.6rem 1fr auto;gap:0.5rem;align-items:center;text-align:left;background:transparent;border:0;border-bottom:1px solid var(--border);padding:0.45rem 0.6rem;color:var(--ivory);cursor:pointer;font-size:0.86rem}
    .mp-row:hover{background:var(--oxblood-faint)}
    .mp-row small{color:var(--ivory-faint);font-size:0.72rem}
    .mp-empty{padding:0.8rem;color:var(--ivory-faint);font-size:0.84rem}
    .mp-goto{display:grid;grid-template-columns:1fr 1fr auto;gap:0.4rem}
    .mp-btn{background:transparent;border:1px solid var(--border-brass);color:var(--ivory-dim);padding:0.4rem 0.8rem;font-family:var(--font-label);font-size:0.74rem;letter-spacing:0.05em;text-transform:uppercase;cursor:pointer}
    .mp-btn:hover{border-color:var(--sec,var(--oxblood-bright));color:var(--sec,var(--oxblood-bright))}
    .mp-btn.danger:hover{border-color:#E0645C;color:#E0645C}
    .mp-btn.primary{border-color:var(--sec,var(--oxblood-bright));color:var(--sec,var(--oxblood-bright))}
    .mp-btn:disabled{opacity:.4;cursor:not-allowed}
    .mp-link{background:none;border:0;color:var(--sec,var(--oxblood-bright));cursor:pointer;font-size:0.78rem;padding:0;text-decoration:underline}
    .mp-stage{position:relative;border:1px solid var(--border-brass);background:#0b2f56;min-height:420px}
    #map{position:absolute;inset:0;background:#0b2f56;font-family:var(--font-body)}
    .leaflet-container{z-index:0;background:#0b2f56}
    #map.mp-drawing{cursor:crosshair}
    #map.mp-drawing .leaflet-interactive{cursor:crosshair}
    .mp-tint-dark .mp-img{filter:brightness(.74) saturate(.92) contrast(1.05)}
    .mp-tint-sepia .mp-img{filter:sepia(.75) brightness(.85) contrast(1.05)}
    .mp-tint-mono .mp-img{filter:grayscale(1) brightness(.8) contrast(1.1)}
    .mp-tools{position:absolute;top:10px;left:10px;z-index:500;display:flex;flex-wrap:wrap;gap:6px;max-width:calc(100% - 70px)}
    .mp-tool{background:rgba(14,12,10,.88);border:1px solid var(--border-brass);color:var(--ivory-dim);padding:0.45rem 0.75rem;font-family:var(--font-label);font-size:0.74rem;letter-spacing:0.04em;cursor:pointer;backdrop-filter:blur(4px)}
    .mp-tool:hover{color:var(--ivory)}
    .mp-tool.active{background:var(--sec,var(--oxblood-bright));color:#12100c;border-color:var(--sec,var(--oxblood-bright))}
    .mp-hint{position:absolute;left:50%;transform:translateX(-50%);bottom:46px;z-index:500;background:rgba(14,12,10,.92);border:1px solid var(--sec,var(--oxblood-bright));padding:0.55rem 0.9rem;font-size:0.84rem;color:var(--ivory);display:flex;gap:0.8rem;align-items:center;max-width:calc(100% - 24px);flex-wrap:wrap;justify-content:center}
    .mp-hint[hidden],.mp-btn[hidden],.mp-banner[hidden]{display:none}
    .mp-coords{position:absolute;left:10px;bottom:10px;z-index:500;background:rgba(14,12,10,.85);border:1px solid var(--border-brass);padding:0.3rem 0.7rem;font-family:var(--font-mono);font-size:0.78rem;color:var(--ivory-dim)}
    .mp-ic{background:none;border:0}
    .mp-pin{width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--c);border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;margin:2px}
    .mp-pin i{transform:rotate(45deg);font-style:normal;font-size:13px;line-height:1}
    .mp-find{width:26px;height:26px;border-radius:50%;border:3px solid #E0645C;box-shadow:0 0 0 4px rgba(224,100,92,.3);animation:mpPulse 1.2s infinite}
    @keyframes mpPulse{50%{box-shadow:0 0 0 12px rgba(224,100,92,0)}}
    .mp-tip{background:rgba(14,12,10,.92);color:var(--ivory);border:1px solid var(--border-brass);border-radius:0;box-shadow:none;font-size:0.8rem}
    .mp-tip::before{display:none}
    .mp-calnum{background:none;border:0;box-shadow:none;color:#12100c;font-weight:700;font-size:11px;padding:0}
    .mp-calnum::before{display:none}
    .mp-popup .leaflet-popup-content-wrapper{background:var(--panel2);color:var(--ivory);border:1px solid var(--border-brass);border-radius:0}
    .mp-popup .leaflet-popup-tip{background:var(--panel2)}
    .mp-popup .leaflet-popup-content{margin:12px 14px;font-family:var(--font-body)}
    .mp-pop-title{font-family:var(--font-display);font-size:1.1rem;font-weight:600;font-style:italic}
    .mp-pop-kat{font-size:0.74rem;color:var(--sec,var(--oxblood-bright));text-transform:uppercase;letter-spacing:0.05em;margin:0.1rem 0 0.5rem}
    .mp-pop-desc{font-size:0.86rem;color:var(--ivory-dim);line-height:1.5;margin-bottom:0.5rem;white-space:pre-wrap}
    .mp-pop-ref{display:block;font-size:0.84rem;color:var(--ivory);margin-bottom:0.5rem}
    .mp-pop-coord{font-family:var(--font-mono);font-size:0.76rem;color:var(--ivory-dim);display:flex;gap:0.6rem;align-items:center}
    .mp-pop-meta{font-size:0.72rem;color:var(--ivory-faint);margin-top:0.3rem}
    .mp-pop-actions{display:flex;gap:0.5rem;margin-top:0.7rem}
    .mp-err{color:#E0645C;font-size:0.84rem;min-height:1.2em;margin-top:0.4rem}
    .mp-cal-help{font-size:0.8rem;color:var(--ivory-dim);line-height:1.5;margin-bottom:0.6rem}
    .mp-cal-row{display:flex;justify-content:space-between;gap:0.6rem;font-family:var(--font-mono);font-size:0.78rem;padding:0.25rem 0;border-bottom:1px dashed var(--border)}
    .mp-cal-form{display:grid;grid-template-columns:1fr 1fr auto;gap:0.4rem;margin:0.6rem 0}
    .mp-cal-fit{font-size:0.8rem;color:var(--ivory-dim);margin:0.5rem 0}
    .mp-cal-actions{display:flex;gap:0.5rem;justify-content:flex-end;margin-top:0.6rem}
    .mp-panel-toggle{display:none}
    @media(max-width:900px){
      .mp-wrap{grid-template-columns:1fr;height:auto}
      .mp-stage{height:68vh;min-height:360px}
      .mp-panel{display:none}.mp-panel.open{display:flex}
      .mp-panel-toggle{display:inline-flex;margin-bottom:0.8rem}
      .mp-tool{padding:0.5rem 0.65rem}
    }
  </style>
  </head><body>
  ${renderNav(req, 'mapa')}
  <main>
    <div class="page-header">
      <div>
        <div class="page-label">Caledonia — Evidence</div>
        <h1 class="page-title">Mapa</h1>
        <p class="page-sub">San Andreas — body, trasy, oblasti a měření vzdáleností. Změny vidí všichni okamžitě.</p>
      </div>
    </div>
    <div class="mp-banner" id="mp-banner" hidden></div>
    <button type="button" class="mp-btn mp-panel-toggle" id="mp-panel-toggle">☰ Panel mapy</button>
    <div class="mp-wrap">
      <aside class="mp-panel" id="mp-panel">
        <div>
          <input type="text" id="mp-search" placeholder="Hledat bod nebo kresbu…" autocomplete="off">
        </div>
        <div>
          <div class="mp-sec-t">Vrstvy</div>
          <div class="mp-legend" id="mp-legend"></div>
        </div>
        <div>
          <div class="mp-sec-t">Body a kresby</div>
          <div class="mp-list" id="mp-list"></div>
        </div>
        <div>
          <div class="mp-sec-t">Jít na souřadnice</div>
          <div class="mp-goto"><input type="number" step="any" id="mp-gx" placeholder="X"><input type="number" step="any" id="mp-gy" placeholder="Y"><button type="button" class="mp-btn" id="mp-go-btn">Jít</button></div>
        </div>
        <div>
          <div class="mp-sec-t">Zobrazení</div>
          <select id="mp-tint"><option value="dark">Ztmavená (výchozí)</option><option value="none">Původní barvy</option><option value="sepia">Sépie</option><option value="mono">Černobílá</option></select>
          <label class="mp-leg" style="margin-top:0.6rem"><input type="checkbox" id="mp-move"> <span>Přesouvat vlastní body tažením</span></label>
        </div>
        ${level === 1 ? `<div>
          <div class="mp-sec-t">Kalibrace souřadnic</div>
          <div id="mp-cal-status" style="font-size:0.82rem;color:var(--ivory-dim);margin-bottom:0.5rem"></div>
          <button type="button" class="mp-btn" id="mp-cal-btn">Kalibrovat</button>
          <div id="mp-cal-body"></div>
        </div>` : '<div id="mp-cal-status" hidden></div>'}
      </aside>
      <div class="mp-stage">
        <div id="map"></div>
        <div class="mp-tools">
          <button type="button" class="mp-tool" data-tool="pin">📍 Bod</button>
          <button type="button" class="mp-tool" data-tool="line">〰 Čára</button>
          <button type="button" class="mp-tool" data-tool="polygon">⬠ Oblast</button>
          <button type="button" class="mp-tool" data-tool="circle">◯ Kruh</button>
          <button type="button" class="mp-tool" data-tool="measure">📏 Měřit</button>
          <button type="button" class="mp-tool" id="mp-reset">⤢ Celá mapa</button>
        </div>
        <div class="mp-hint" id="mp-hint" hidden>
          <span id="mp-hint-text"></span>
          <button type="button" class="mp-btn primary" id="mp-hint-done" hidden>Dokončit</button>
          <button type="button" class="mp-btn" id="mp-hint-clear" hidden>Vymazat</button>
          <button type="button" class="mp-btn" id="mp-hint-cancel">Zrušit</button>
        </div>
        <div class="mp-coords" id="mp-coords">X – · Y –</div>
      </div>
    </div>
  </main>

  <div class="modal-overlay" id="mp-modal"><div class="modal-box" id="mp-form" style="max-width:480px"></div></div>
  <div class="toast" id="toast"></div>

  <script>window.__MAP__=${cfg};</script>
  <script src="/vendor/leaflet/leaflet.js"></script>
  <script>${MAP_JS}</script>
  </body></html>`;
}

module.exports = { renderMapa };
