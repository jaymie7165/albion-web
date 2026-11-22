// public/js/whiteboard.js — OBSIDIAN · Whiteboard
// Interaktivní tabule (SVG): pero, čáry, šipky, tvary, text, poznámky, fotky, posun/zoom, výběr + přesun + změna velikosti,
// zpět/znovu, automatické ukládání na server a sdílení mezi uživateli (polling každé 3 s, slučování podle časové značky).
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var COLORS = ['#f1f3fa', '#14161c', '#ff5d5d', '#ff9f43', '#ffd93d', '#5fd68a', '#4fd1e8', '#6c8cff', '#a37bff', '#ff7ac6'];
  var TOOLS = [
    ['select', '⬉', 'Výběr (V)'], ['hand', '✋', 'Posun plátna (H)'], ['pen', '✎', 'Pero (P)'], ['line', '╱', 'Čára (L)'], ['arrow', '➜', 'Šipka (A)'],
    ['rect', '▭', 'Obdélník (R)'], ['ellipse', '◯', 'Elipsa (E)'], ['text', 'T', 'Text (T)'], ['note', '🗒', 'Poznámka (N)'], ['image', '🖼', 'Fotka (I)'], ['erase', '⌫', 'Guma (X)']
  ];
  var KEYS = { v: 'select', h: 'hand', p: 'pen', l: 'line', a: 'arrow', r: 'rect', e: 'ellipse', t: 'text', n: 'note', i: 'image', x: 'erase' };

  var S = {
    boards: [], bid: null, name: '', version: 0, objs: {}, dirty: {}, sel: null, tool: 'select',
    color: COLORS[0], sw: 3, fs: 26, fill: false, light: false, v: { x: 0, y: 0, k: 1 },
    undo: [], redo: [], saving: false, saveTimer: null, space: false, G: null, pendingImgPos: null
  };

  function esc(s) { return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function toast(m, err) { if (window.showToast) window.showToast(m, !!err); }
  function api(method, url, body) {
    return fetch(url, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }).then(function (r) { return r.json(); });
  }
  function uid() { return 'o_' + Date.now().toString(36) + Math.floor(Math.random() * 1e8).toString(36); }
  function clone(o) { return o ? JSON.parse(JSON.stringify(o)) : null; }
  function status(t, cls) { var el = $('wb-status'); el.textContent = t; el.className = 'wb-status' + (cls ? ' ' + cls : ''); }
  function live() { return Object.keys(S.objs).map(function (k) { return S.objs[k]; }).filter(function (o) { return !o.del; }).sort(function (a, b) { return (a.z || a.u || 0) - (b.z || b.u || 0); }); }

  // ───────────── souřadnice a pohled ─────────────
  var svg, world, layer, draft, ui, stage;
  function rect() { return svg.getBoundingClientRect(); }
  function toWorld(e) { var r = rect(); return { x: (e.clientX - r.left) / S.v.k + S.v.x, y: (e.clientY - r.top) / S.v.k + S.v.y }; }
  function setView() {
    world.setAttribute('transform', 'scale(' + S.v.k + ') translate(' + (-S.v.x) + ' ' + (-S.v.y) + ')');
    var g = 28 * S.v.k;
    stage.style.backgroundImage = 'radial-gradient(circle,' + (S.light ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.12)') + ' 1px,transparent 1.4px)';
    stage.style.backgroundSize = g + 'px ' + g + 'px';
    stage.style.backgroundPosition = (-S.v.x * S.v.k) + 'px ' + (-S.v.y * S.v.k) + 'px';
    $('wb-zlabel').textContent = Math.round(S.v.k * 100) + ' %';
    renderUI();
  }
  function zoomAt(cx, cy, factor) {
    var r = rect(), k0 = S.v.k, k1 = Math.max(0.1, Math.min(6, k0 * factor));
    var wx = (cx - r.left) / k0 + S.v.x, wy = (cy - r.top) / k0 + S.v.y;
    S.v.k = k1; S.v.x = wx - (cx - r.left) / k1; S.v.y = wy - (cy - r.top) / k1; setView();
  }

  // ───────────── geometrie objektů ─────────────
  function wrapNote(o) {
    var max = Math.max(4, Math.floor(((o.w || 160) - 20) / ((o.fs || 20) * 0.56))), out = [];
    String(o.txt || '').split('\n').forEach(function (par) {
      var words = par.split(/\s+/), line = '';
      words.forEach(function (w) { if ((line + ' ' + w).trim().length > max && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); });
      out.push(line);
    });
    return out;
  }
  function bbox(o) {
    if (o.t === 'path') {
      var p = o.pts || [], x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (var i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
      var pad = (o.sw || 3) / 2 + 2; return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
    }
    if (o.t === 'line' || o.t === 'arrow') {
      var a = Math.min(o.x1, o.x2), b = Math.min(o.y1, o.y2), pd = (o.sw || 3) / 2 + 6;
      return { x: a - pd, y: b - pd, w: Math.abs(o.x2 - o.x1) + 2 * pd, h: Math.abs(o.y2 - o.y1) + 2 * pd };
    }
    if (o.t === 'text') {
      var lines = String(o.txt || '').split('\n'), fs = o.fs || 26, mx = 1;
      lines.forEach(function (l) { mx = Math.max(mx, l.length); });
      return { x: o.x, y: o.y, w: Math.max(30, mx * fs * 0.58), h: lines.length * fs * 1.25 };
    }
    return { x: o.x, y: o.y, w: o.w, h: o.h };
  }
  function distSeg(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) : 0;
    var cx = x1 + t * dx, cy = y1 + t * dy; return Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
  }
  function hit(p) {
    var tol = 8 / S.v.k, arr = live();
    for (var i = arr.length - 1; i >= 0; i--) {
      var o = arr[i], b = bbox(o);
      if (o.t === 'path') {
        var q = o.pts, lim = Math.max(tol, (o.sw || 3) / 2 + 3);
        if (q.length === 2 && Math.abs(q[0] - p.x) < lim && Math.abs(q[1] - p.y) < lim) return o;
        for (var j = 0; j + 3 < q.length; j += 2) if (distSeg(p.x, p.y, q[j], q[j + 1], q[j + 2], q[j + 3]) <= lim) return o;
      } else if (o.t === 'line' || o.t === 'arrow') {
        if (distSeg(p.x, p.y, o.x1, o.y1, o.x2, o.y2) <= Math.max(tol, (o.sw || 3) / 2 + 3)) return o;
      } else if ((o.t === 'rect' || o.t === 'ellipse') && !o.fill) {
        var inside = p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol;
        var inner = p.x > b.x + tol && p.x < b.x + b.w - tol && p.y > b.y + tol && p.y < b.y + b.h - tol;
        if (inside && !inner) return o;
      } else if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return o;
    }
    return null;
  }

  // ───────────── vykreslení objektů ─────────────
  function pathD(pts) {
    if (!pts || pts.length < 2) return '';
    if (pts.length === 2) return 'M' + pts[0] + ' ' + pts[1] + ' l0.01 0.01';
    var d = 'M' + pts[0] + ' ' + pts[1];
    if (pts.length <= 4) return d + ' L' + pts[2] + ' ' + pts[3];
    for (var i = 2; i < pts.length - 2; i += 2) { var mx = (pts[i] + pts[i + 2]) / 2, my = (pts[i + 1] + pts[i + 3]) / 2; d += ' Q' + pts[i] + ' ' + pts[i + 1] + ' ' + mx + ' ' + my; }
    return d + ' L' + pts[pts.length - 2] + ' ' + pts[pts.length - 1];
  }
  function elFor(o) {
    var c = esc(o.c || '#f1f3fa'), sw = o.sw || 3, fillAttr = o.fill ? ' fill="' + esc(o.fill) + '" fill-opacity="0.22"' : ' fill="none"';
    switch (o.t) {
      case 'path': return '<path d="' + pathD(o.pts) + '" fill="none" stroke="' + c + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"/>';
      case 'line': return '<line x1="' + o.x1 + '" y1="' + o.y1 + '" x2="' + o.x2 + '" y2="' + o.y2 + '" stroke="' + c + '" stroke-width="' + sw + '" stroke-linecap="round"/>';
      case 'arrow': {
        var ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1), hl = 12 + sw * 2.2, a1 = ang + Math.PI * 0.86, a2 = ang - Math.PI * 0.86;
        return '<line x1="' + o.x1 + '" y1="' + o.y1 + '" x2="' + o.x2 + '" y2="' + o.y2 + '" stroke="' + c + '" stroke-width="' + sw + '" stroke-linecap="round"/>' +
          '<path d="M' + (o.x2 + hl * Math.cos(a1)) + ' ' + (o.y2 + hl * Math.sin(a1)) + ' L' + o.x2 + ' ' + o.y2 + ' L' + (o.x2 + hl * Math.cos(a2)) + ' ' + (o.y2 + hl * Math.sin(a2)) + '" fill="none" stroke="' + c + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"/>';
      }
      case 'rect': return '<rect x="' + o.x + '" y="' + o.y + '" width="' + o.w + '" height="' + o.h + '" rx="6"' + fillAttr + ' stroke="' + c + '" stroke-width="' + sw + '"/>';
      case 'ellipse': return '<ellipse cx="' + (o.x + o.w / 2) + '" cy="' + (o.y + o.h / 2) + '" rx="' + Math.abs(o.w / 2) + '" ry="' + Math.abs(o.h / 2) + '"' + fillAttr + ' stroke="' + c + '" stroke-width="' + sw + '"/>';
      case 'text': {
        var fs = o.fs || 26, ls = String(o.txt || '').split('\n');
        return '<text x="' + o.x + '" y="' + (o.y + fs) + '" font-size="' + fs + '" fill="' + c + '" font-family="sans-serif">' + ls.map(function (l, i) { return '<tspan x="' + o.x + '" dy="' + (i ? fs * 1.25 : 0) + '">' + esc(l || ' ') + '</tspan>'; }).join('') + '</text>';
      }
      case 'note': {
        var nfs = o.fs || 20, lines = wrapNote(o);
        return '<rect x="' + o.x + '" y="' + o.y + '" width="' + o.w + '" height="' + o.h + '" rx="4" fill="' + esc(o.fill || '#ffe27a') + '" stroke="rgba(0,0,0,0.25)"/>' +
          '<text x="' + (o.x + 10) + '" y="' + (o.y + 10 + nfs) + '" font-size="' + nfs + '" fill="#1b1b1b" font-family="sans-serif">' + lines.map(function (l, i) { return '<tspan x="' + (o.x + 10) + '" dy="' + (i ? nfs * 1.25 : 0) + '">' + esc(l || ' ') + '</tspan>'; }).join('') + '</text>';
      }
      case 'image': return '<image href="' + esc(o.src) + '" x="' + o.x + '" y="' + o.y + '" width="' + o.w + '" height="' + o.h + '" preserveAspectRatio="none"/>';
    }
    return '';
  }
  function renderObj(o) {
    var id = 'o_' + o.id, old = document.getElementById(id);
    if (!o || o.del) { if (old) old.remove(); return; }
    var html = '<g id="' + id + '">' + elFor(o) + '</g>';
    if (old) { var t = document.createElementNS('http://www.w3.org/2000/svg', 'g'); t.innerHTML = html; old.replaceWith(t.firstChild); }
    else layer.insertAdjacentHTML('beforeend', html);
  }
  function renderAll() {
    layer.innerHTML = live().map(function (o) { return '<g id="o_' + o.id + '">' + elFor(o) + '</g>'; }).join('');
    renderUI();
  }
  function handlesOf(o) {
    if (o.t === 'line' || o.t === 'arrow') return [{ n: 'p1', x: o.x1, y: o.y1 }, { n: 'p2', x: o.x2, y: o.y2 }];
    if (o.t === 'rect' || o.t === 'ellipse' || o.t === 'image' || o.t === 'note') return [{ n: 'br', x: o.x + o.w, y: o.y + o.h }];
    return [];
  }
  function renderUI() {
    var o = S.sel && S.objs[S.sel];
    if (!o || o.del) { ui.innerHTML = ''; return; }
    var b = bbox(o), k = S.v.k, s = '<rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '" fill="none" stroke="#9aa6ff" stroke-width="' + (1.5 / k) + '" stroke-dasharray="' + (6 / k) + ' ' + (4 / k) + '"/>';
    handlesOf(o).forEach(function (h) { s += '<rect x="' + (h.x - 5 / k) + '" y="' + (h.y - 5 / k) + '" width="' + (10 / k) + '" height="' + (10 / k) + '" fill="#9aa6ff" stroke="#fff" stroke-width="' + (1 / k) + '"/>'; });
    ui.innerHTML = s;
  }

  // ───────────── změny, undo/redo, ukládání ─────────────
  function tomb(before) { return { id: before.id, t: before.t, del: true, u: Date.now() }; }
  function applyState(id, state, fallbackBefore) {
    var o = state ? clone(state) : tomb(fallbackBefore);
    o.u = Date.now(); S.objs[id] = o; S.dirty[id] = 1;
    if (S.sel === id && o.del) S.sel = null;
    renderObj(o);
  }
  function commit(items, noUndo) {
    items.forEach(function (it) { applyState(it.id, it.after, it.before); });
    if (!noUndo) { S.undo.push(items); if (S.undo.length > 100) S.undo.shift(); S.redo = []; }
    renderUI(); saveSoon();
  }
  function doUndo() { var e = S.undo.pop(); if (!e) return; e.forEach(function (it) { applyState(it.id, it.before, it.after); }); S.redo.push(e); renderUI(); saveSoon(); }
  function doRedo() { var e = S.redo.pop(); if (!e) return; e.forEach(function (it) { applyState(it.id, it.after, it.before); }); S.undo.push(e); renderUI(); saveSoon(); }
  function addObj(o) { o.id = o.id || uid(); o.z = Date.now(); commit([{ id: o.id, before: null, after: o }]); return o; }

  function saveSoon() { status('Neuloženo…'); clearTimeout(S.saveTimer); S.saveTimer = setTimeout(saveNow, 700); }
  function applyRemote(changes) {
    var changed = false;
    (changes || []).forEach(function (c) {
      if (S.dirty[c.id]) return;
      var l = S.objs[c.id];
      if (!l || (c.u || 0) > (l.u || 0)) { S.objs[c.id] = c; changed = true; if (S.sel === c.id && c.del) S.sel = null; }
    });
    if (changed) renderAll();
  }
  function saveNow() {
    if (S.saving || !S.bid) return;
    var ids = Object.keys(S.dirty); if (!ids.length) { status('Uloženo ✓', 'ok'); return; }
    var sent = {}, objects = ids.map(function (id) { sent[id] = S.objs[id].u; return S.objs[id]; });
    S.saving = true; status('Ukládám…');
    api('POST', '/api/whiteboard/boards/' + S.bid + '/save', { objects: objects, baseVersion: S.version }).then(function (d) {
      S.saving = false;
      if (!d.ok) { status('Chyba ukládání — zkouším znovu', 'bad'); setTimeout(saveNow, 3000); return; }
      ids.forEach(function (id) { if (S.objs[id] && S.objs[id].u === sent[id]) delete S.dirty[id]; });
      S.version = Math.max(S.version, d.version);
      applyRemote(d.changes);
      if (Object.keys(S.dirty).length) saveSoon(); else status('Uloženo ✓', 'ok');
    }).catch(function () { S.saving = false; status('Offline — zkouším znovu', 'bad'); setTimeout(saveNow, 3000); });
  }
  function poll() {
    if (!S.bid || S.saving || S.G || document.hidden || Object.keys(S.dirty).length) return;
    api('GET', '/api/whiteboard/boards/' + S.bid + '/changes?since=' + S.version).then(function (d) {
      if (!d.ok) return;
      if (d.version > S.version) { applyRemote(d.changes); S.version = d.version; }
    }).catch(function () {});
  }

  // ───────────── editor textu ─────────────
  var editing = null;
  function openEditor(o, isNew) {
    closeEditor(true);
    var box = $('wb-textedit'), ta = box.querySelector('textarea'), k = S.v.k, r = rect();
    var fs = (o.fs || (o.t === 'note' ? 20 : 26)) * k;
    var left = (o.x - S.v.x) * k + (o.t === 'note' ? 10 * k : 0), top = (o.y - S.v.y) * k + (o.t === 'note' ? 10 * k : 0);
    box.style.display = 'block'; box.style.left = left + 'px'; box.style.top = top + 'px';
    ta.style.fontSize = fs + 'px'; ta.style.color = o.t === 'note' ? '#1b1b1b' : (o.c || '#fff');
    ta.style.background = o.t === 'note' ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.3)';
    ta.style.width = (o.t === 'note' ? Math.max(60, (o.w - 20) * k) : Math.max(160, 260 * k)) + 'px';
    ta.value = o.txt || ''; autosize(ta); editing = { o: clone(o), isNew: isNew };
    setTimeout(function () { ta.focus(); ta.select(); }, 0);
  }
  function autosize(ta) { ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 2) + 'px'; }
  function closeEditor(silent) {
    if (!editing) return;
    var box = $('wb-textedit'), ta = box.querySelector('textarea'), e = editing; editing = null;
    box.style.display = 'none';
    var txt = ta.value.replace(/\s+$/, '');
    if (e.isNew) { if (txt) { var o = e.o; o.txt = txt; if (o.t === 'text') { /* šířka podle textu */ } addObj(o); S.sel = o.id; renderUI(); } }
    else {
      var cur = S.objs[e.o.id]; if (!cur || cur.del) return;
      if (!txt) commit([{ id: cur.id, before: clone(cur), after: null }]);
      else if (txt !== cur.txt) { var n = clone(cur); n.txt = txt; commit([{ id: cur.id, before: clone(cur), after: n }]); }
    }
  }

  // ───────────── gesta myši ─────────────
  function dragCreate(p) {
    var t = S.tool, base = { t: t, c: S.color, sw: S.sw, u: Date.now() };
    if (t === 'pen') { base.t = 'path'; base.pts = [p.x, p.y]; }
    else if (t === 'line' || t === 'arrow') { base.x1 = p.x; base.y1 = p.y; base.x2 = p.x; base.y2 = p.y; }
    else { base.x = p.x; base.y = p.y; base.w = 0; base.h = 0; if (S.fill) base.fill = S.color; }
    return base;
  }
  function onDown(e) {
    if (e.target && e.target.closest && e.target.closest('#wb-textedit')) return;
    if (editing) closeEditor();
    var p = toWorld(e), tool = S.tool;
    if (e.button === 1 || e.button === 2 || tool === 'hand' || S.space) { S.G = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: S.v.x, vy: S.v.y }; stage.classList.add('grabbing'); capture(e); return; }
    if (e.button !== 0 && e.button !== undefined) return;
    if (tool === 'select') {
      var cur = S.sel && S.objs[S.sel];
      if (cur && !cur.del) {
        var hs = handlesOf(cur), tol = 12 / S.v.k;
        for (var i = 0; i < hs.length; i++) if (Math.abs(hs[i].x - p.x) < tol && Math.abs(hs[i].y - p.y) < tol) { S.G = { type: 'resize', h: hs[i].n, id: cur.id, before: clone(cur) }; capture(e); return; }
      }
      var h = hit(p);
      if (h) { S.sel = h.id; S.G = { type: 'move', id: h.id, sx: p.x, sy: p.y, before: clone(h), moved: false }; renderUI(); capture(e); }
      else { S.sel = null; renderUI(); S.G = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: S.v.x, vy: S.v.y }; capture(e); }
      return;
    }
    if (tool === 'erase') { S.G = { type: 'erase', done: {} }; eraseAt(p); capture(e); return; }
    if (tool === 'text') { openEditor({ id: uid(), t: 'text', x: p.x, y: p.y, c: S.color, fs: S.fs, txt: '' }, true); return; }
    if (tool === 'note') { var nf = (S.color === COLORS[0] || S.color === COLORS[1]) ? '#ffe27a' : S.color; openEditor({ id: uid(), t: 'note', x: p.x - 90, y: p.y - 60, w: 180, h: 140, fill: nf, fs: 20, txt: '' }, true); return; }
    if (tool === 'image') { S.pendingImgPos = p; $('wb-file').click(); return; }
    S.G = { type: 'draw', obj: dragCreate(p), start: p }; capture(e); drawDraft();
  }
  function capture(e) { try { svg.setPointerCapture(e.pointerId); } catch (x) {} }
  function eraseAt(p) {
    var h = hit(p); if (h && !S.G.done[h.id]) { S.G.done[h.id] = clone(h); applyState(h.id, null, h); renderUI(); }
  }
  function drawDraft() { draft.innerHTML = S.G && S.G.obj ? elFor(normalized(S.G.obj)) : ''; }
  function normalized(o) {
    if (o.t === 'rect' || o.t === 'ellipse') { var c = clone(o); if (c.w < 0) { c.x += c.w; c.w = -c.w; } if (c.h < 0) { c.y += c.h; c.h = -c.h; } return c; }
    return o;
  }
  function onMove(e) {
    var G = S.G; if (!G) return;
    var p = toWorld(e);
    if (G.type === 'pan') { S.v.x = G.vx - (e.clientX - G.sx) / S.v.k; S.v.y = G.vy - (e.clientY - G.sy) / S.v.k; setView(); return; }
    if (G.type === 'draw') {
      var o = G.obj;
      if (o.t === 'path') { var n = o.pts.length; if (Math.abs(p.x - o.pts[n - 2]) + Math.abs(p.y - o.pts[n - 1]) > 1.5 / S.v.k) o.pts.push(p.x, p.y); }
      else if (o.t === 'line' || o.t === 'arrow') { o.x2 = p.x; o.y2 = p.y; if (e.shiftKey) { var dx = Math.abs(p.x - o.x1), dy = Math.abs(p.y - o.y1); if (dx > dy * 2) o.y2 = o.y1; else if (dy > dx * 2) o.x2 = o.x1; } }
      else { o.w = p.x - G.start.x; o.h = p.y - G.start.y; if (e.shiftKey) { var m = Math.max(Math.abs(o.w), Math.abs(o.h)); o.w = Math.sign(o.w || 1) * m; o.h = Math.sign(o.h || 1) * m; } }
      drawDraft(); return;
    }
    if (G.type === 'move') {
      var o2 = S.objs[G.id], b = G.before, dx2 = p.x - G.sx, dy2 = p.y - G.sy; if (!o2) return;
      if (Math.abs(dx2) + Math.abs(dy2) > 2 / S.v.k) G.moved = true;
      if (o2.t === 'path') o2.pts = b.pts.map(function (v, i) { return v + (i % 2 ? dy2 : dx2); });
      else if (o2.t === 'line' || o2.t === 'arrow') { o2.x1 = b.x1 + dx2; o2.x2 = b.x2 + dx2; o2.y1 = b.y1 + dy2; o2.y2 = b.y2 + dy2; }
      else { o2.x = b.x + dx2; o2.y = b.y + dy2; }
      renderObj(o2); renderUI(); return;
    }
    if (G.type === 'resize') {
      var o3 = S.objs[G.id], b3 = G.before;
      if (G.h === 'p1') { o3.x1 = p.x; o3.y1 = p.y; } else if (G.h === 'p2') { o3.x2 = p.x; o3.y2 = p.y; }
      else {
        o3.w = Math.max(20, p.x - o3.x);
        o3.h = o3.t === 'image' ? o3.w * (b3.h / b3.w) : Math.max(20, p.y - o3.y);
      }
      renderObj(o3); renderUI(); return;
    }
    if (G.type === 'erase') eraseAt(p);
  }
  function onUp() {
    var G = S.G; if (!G) return; S.G = null; stage.classList.remove('grabbing');
    if (G.type === 'draw') {
      var o = normalized(G.obj); draft.innerHTML = '';
      var tiny = (o.t === 'rect' || o.t === 'ellipse') ? (o.w < 4 && o.h < 4) : ((o.t === 'line' || o.t === 'arrow') ? Math.abs(o.x2 - o.x1) + Math.abs(o.y2 - o.y1) < 4 : false);
      if (tiny) return;
      addObj(o); if (o.t !== 'path') { S.sel = o.id; setTool('select'); renderUI(); }
    } else if (G.type === 'move') {
      var cur = S.objs[G.id]; if (G.moved && cur) commit([{ id: G.id, before: G.before, after: clone(cur) }]);
    } else if (G.type === 'resize') {
      var c2 = S.objs[G.id]; if (c2) commit([{ id: G.id, before: G.before, after: clone(c2) }]);
    } else if (G.type === 'erase') {
      var items = Object.keys(G.done).map(function (id) { return { id: id, before: G.done[id], after: null }; });
      if (items.length) { S.undo.push(items); S.redo = []; saveSoon(); }
    }
  }

  // ───────────── fotky ─────────────
  function uploadImage(file, pos) {
    if (!file || !file.type || file.type.indexOf('image/') !== 0) return;
    status('Nahrávám fotku…');
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 1600, k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        var url = c.toDataURL(file.type === 'image/png' && file.size < 600000 ? 'image/png' : 'image/jpeg', 0.86);
        api('POST', '/api/whiteboard/upload', { image: url }).then(function (d) {
          if (!d.ok) { status('Fotka se nenahrála', 'bad'); return toast(d.error || 'Nahrání selhalo', true); }
          var w = Math.min(420, c.width), h = w * c.height / c.width, r = rect();
          var cx = pos ? pos.x : (r.width / 2) / S.v.k + S.v.x, cy = pos ? pos.y : (r.height / 2) / S.v.k + S.v.y;
          var o = addObj({ t: 'image', x: cx - w / 2, y: cy - h / 2, w: w, h: h, src: d.url });
          S.sel = o.id; setTool('select'); renderUI();
        }).catch(function () { status('Fotka se nenahrála', 'bad'); });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  // ───────────── export PNG ─────────────
  function exportPng() {
    var arr = live(); if (!arr.length) return toast('Tabule je prázdná', true);
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    arr.forEach(function (o) { var b = bbox(o); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
    var pad = 40, W = Math.ceil(x1 - x0 + 2 * pad), H = Math.ceil(y1 - y0 + 2 * pad), sc = Math.min(2, 6000 / Math.max(W, H));
    status('Připravuji PNG…');
    var body = arr.map(elFor).join('');
    var imgs = arr.filter(function (o) { return o.t === 'image'; });
    Promise.all(imgs.map(function (o) {
      return fetch(o.src).then(function (r) { return r.blob(); }).then(function (b) { return new Promise(function (res) { var f = new FileReader(); f.onload = function () { res([o.src, f.result]); }; f.readAsDataURL(b); }); }).catch(function () { return [o.src, '']; });
    })).then(function (pairs) {
      pairs.forEach(function (pr) { body = body.split('href="' + esc(pr[0]) + '"').join('href="' + pr[1] + '"'); });
      var bg = S.light ? '#f5f6f8' : '#0d1017';
      var s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(W * sc) + '" height="' + Math.round(H * sc) + '" viewBox="' + (x0 - pad) + ' ' + (y0 - pad) + ' ' + W + ' ' + H + '"><rect x="' + (x0 - pad) + '" y="' + (y0 - pad) + '" width="' + W + '" height="' + H + '" fill="' + bg + '"/>' + body + '</svg>';
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas'); c.width = Math.round(W * sc); c.height = Math.round(H * sc);
        c.getContext('2d').drawImage(img, 0, 0);
        var a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = (S.name || 'whiteboard').replace(/[^a-z0-9]+/gi, '_') + '.png'; document.body.appendChild(a); a.click(); a.remove();
        status('Uloženo ✓', 'ok');
      };
      img.onerror = function () { status('Export se nepodařil', 'bad'); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
    });
  }

  // ───────────── ovládací prvky ─────────────
  function setTool(t) {
    S.tool = t;
    [].forEach.call(document.querySelectorAll('.wb-tool[data-tool]'), function (b) { b.classList.toggle('on', b.getAttribute('data-tool') === t); });
    stage.classList.toggle('pan', t === 'hand');
    if (t !== 'select') { S.sel = null; renderUI(); }
  }
  function applyProp(key, val) {
    S[key] = val;
    var o = S.sel && S.objs[S.sel]; if (!o || o.del) return;
    var n = clone(o);
    if (key === 'color') { n.c = val; if (o.fill && o.t !== 'note') n.fill = val; }
    else if (key === 'sw') n.sw = val;
    else if (key === 'fs' && (o.t === 'text' || o.t === 'note')) n.fs = val;
    else if (key === 'fill' && (o.t === 'rect' || o.t === 'ellipse')) { n.fill = val ? o.c : ''; }
    else return;
    commit([{ id: o.id, before: clone(o), after: n }]);
  }
  function buildTools() {
    $('wb-tools').innerHTML = TOOLS.map(function (t) { return '<button class="wb-tool' + (t[0] === S.tool ? ' on' : '') + '" data-tool="' + t[0] + '" title="' + t[2] + '" type="button">' + t[1] + '</button>'; }).join('') +
      '<div class="wb-sep"></div><button class="wb-tool" id="wb-undo" title="Zpět (Ctrl+Z)" type="button">↶</button><button class="wb-tool" id="wb-redo" title="Znovu (Ctrl+Y)" type="button">↷</button>' +
      '<button class="wb-tool" id="wb-dup" title="Duplikovat (Ctrl+D)" type="button">⧉</button><button class="wb-tool" id="wb-front" title="Do popředí" type="button">⇪</button><button class="wb-tool" id="wb-del" title="Smazat (Del)" type="button">🗑</button>';
    $('wb-props').innerHTML =
      '<div class="wb-colors">' + COLORS.map(function (c) { return '<span class="wb-col' + (c === S.color ? ' on' : '') + '" data-col="' + c + '" style="background:' + c + '"></span>'; }).join('') + '</div>' +
      '<label>Tloušťka <select id="wb-sw">' + [1, 3, 6, 10].map(function (w) { return '<option value="' + w + '"' + (w === S.sw ? ' selected' : '') + '>' + w + ' px</option>'; }).join('') + '</select></label>' +
      '<label>Text <select id="wb-fs">' + [[18, 'S'], [26, 'M'], [36, 'L'], [54, 'XL']].map(function (w) { return '<option value="' + w[0] + '"' + (w[0] === S.fs ? ' selected' : '') + '>' + w[1] + '</option>'; }).join('') + '</select></label>' +
      '<label><input type="checkbox" id="wb-fill"> Vyplnit tvary</label>' +
      '<label><input type="checkbox" id="wb-light"' + (S.light ? ' checked' : '') + '> Světlý podklad</label>';
  }
  function selObj() { var o = S.sel && S.objs[S.sel]; return o && !o.del ? o : null; }

  function loadBoards(selectId) {
    return api('GET', '/api/whiteboard/boards').then(function (d) {
      if (!d.ok) { status('Nelze načíst tabule', 'bad'); return; }
      S.boards = d.boards;
      if (!S.boards.length) return api('POST', '/api/whiteboard/boards', { name: 'První tabule' }).then(function (c) { S.boards = [c.board]; return openBoard(c.board.id); });
      var last = selectId || localStorage.getItem('wb_last');
      var id = S.boards.some(function (b) { return b.id === last; }) ? last : S.boards[0].id;
      return openBoard(id);
    });
  }
  function fillSelect() {
    $('wb-board').innerHTML = S.boards.map(function (b) { return '<option value="' + esc(b.id) + '"' + (b.id === S.bid ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('');
  }
  function openBoard(id) {
    return api('GET', '/api/whiteboard/boards/' + id).then(function (d) {
      if (!d.ok) return toast(d.error || 'Tabuli se nepodařilo načíst', true);
      S.bid = id; S.name = d.board.name; S.version = d.version; S.objs = {}; S.dirty = {}; S.sel = null; S.undo = []; S.redo = [];
      d.objects.forEach(function (o) { S.objs[o.id] = o; });
      try { localStorage.setItem('wb_last', id); } catch (e) {}
      if (!S.boards.some(function (b) { return b.id === id; })) S.boards.push(d.board);
      fillSelect(); renderAll(); fitAll(true); status('Uloženo ✓', 'ok');
    });
  }
  function fitAll(quiet) {
    var arr = live(); if (!arr.length) { S.v = { x: -60, y: -60, k: 1 }; setView(); return; }
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    arr.forEach(function (o) { var b = bbox(o); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
    var r = rect(), pad = 60, k = Math.max(0.1, Math.min(1.5, Math.min((r.width - 2 * pad) / (x1 - x0 || 1), (r.height - 2 * pad) / (y1 - y0 || 1))));
    S.v.k = k; S.v.x = x0 - (r.width / k - (x1 - x0)) / 2; S.v.y = y0 - (r.height / k - (y1 - y0)) / 2; setView();
  }

  function init() {
    svg = $('wb-svg'); world = $('wb-world'); layer = $('wb-layer'); draft = $('wb-draft'); ui = $('wb-ui'); stage = $('wb-stage');
    try { S.light = localStorage.getItem('wb_light') === '1'; } catch (e) {}
    stage.classList.toggle('light', S.light);
    buildTools(); setTool('select'); setView();

    svg.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    svg.addEventListener('dblclick', function (e) {
      var o = hit(toWorld(e)); if (o && (o.t === 'text' || o.t === 'note')) { S.sel = o.id; renderUI(); openEditor(o, false); }
    });
    stage.addEventListener('wheel', function (e) { e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });
    $('wb-zin').addEventListener('click', function () { var r = rect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.2); });
    $('wb-zout').addEventListener('click', function () { var r = rect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.2); });
    $('wb-zfit').addEventListener('click', function () { fitAll(); });

    var ta = $('wb-textedit').querySelector('textarea');
    ta.addEventListener('input', function () { autosize(ta); });
    ta.addEventListener('blur', function () { closeEditor(); });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); ta.blur(); } e.stopPropagation(); });

    document.addEventListener('click', function (e) {
      var t = e.target; if (!t.closest) return;
      var tb = t.closest('[data-tool]'); if (tb) return setTool(tb.getAttribute('data-tool'));
      var cl = t.closest('[data-col]'); if (cl) { [].forEach.call(document.querySelectorAll('.wb-col'), function (x) { x.classList.toggle('on', x === cl); }); return applyProp('color', cl.getAttribute('data-col')); }
      if (t.closest('#wb-undo')) return doUndo(); if (t.closest('#wb-redo')) return doRedo();
      if (t.closest('#wb-del')) { var o = selObj(); if (o) commit([{ id: o.id, before: clone(o), after: null }]); return; }
      if (t.closest('#wb-dup')) { var d = selObj(); if (d) { var n = clone(d); n.id = uid(); n.z = Date.now(); ['x', 'x1', 'x2', 'y', 'y1', 'y2'].forEach(function (k) { if (typeof n[k] === 'number') n[k] += 24; }); if (n.pts) n.pts = n.pts.map(function (v) { return v + 24; }); commit([{ id: n.id, before: null, after: n }]); S.sel = n.id; renderUI(); } return; }
      if (t.closest('#wb-front')) { var f = selObj(); if (f) { var nf = clone(f); nf.z = Date.now(); commit([{ id: f.id, before: clone(f), after: nf }]); renderAll(); } return; }
    });
    $('wb-props').addEventListener('change', function (e) {
      var t = e.target;
      if (t.id === 'wb-sw') applyProp('sw', parseInt(t.value)); else if (t.id === 'wb-fs') applyProp('fs', parseInt(t.value));
      else if (t.id === 'wb-fill') applyProp('fill', t.checked);
      else if (t.id === 'wb-light') { S.light = t.checked; stage.classList.toggle('light', S.light); try { localStorage.setItem('wb_light', S.light ? '1' : '0'); } catch (x) {} setView(); }
    });

    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') { S.space = true; stage.classList.add('pan'); e.preventDefault(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? doRedo() : doUndo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); return doRedo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); var b = $('wb-dup'); if (b) b.click(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { var o = selObj(); if (o) { e.preventDefault(); commit([{ id: o.id, before: clone(o), after: null }]); } return; }
      if (e.key === 'Escape') { S.sel = null; renderUI(); return; }
      if (!e.ctrlKey && !e.metaKey && KEYS[e.key.toLowerCase()]) setTool(KEYS[e.key.toLowerCase()]);
    });
    document.addEventListener('keyup', function (e) { if (e.code === 'Space') { S.space = false; stage.classList.toggle('pan', S.tool === 'hand'); } });

    document.addEventListener('paste', function (e) {
      var items = e.clipboardData && e.clipboardData.items; if (!items) return;
      for (var i = 0; i < items.length; i++) if (items[i].type && items[i].type.indexOf('image/') === 0) { uploadImage(items[i].getAsFile(), null); e.preventDefault(); break; }
    });
    $('wb-file').addEventListener('change', function (e) { var f = e.target.files && e.target.files[0]; uploadImage(f, S.pendingImgPos); e.target.value = ''; S.pendingImgPos = null; });
    var drop = $('wb-drop');
    stage.addEventListener('dragover', function (e) { e.preventDefault(); drop.style.display = 'flex'; });
    stage.addEventListener('dragleave', function () { drop.style.display = 'none'; });
    stage.addEventListener('drop', function (e) { e.preventDefault(); drop.style.display = 'none'; var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) uploadImage(f, toWorld(e)); });

    $('wb-board').addEventListener('change', function () { openBoard(this.value); });
    $('wb-new').addEventListener('click', function () {
      var name = window.prompt('Název nové tabule:', 'Nová akce'); if (!name) return;
      api('POST', '/api/whiteboard/boards', { name: name }).then(function (d) { if (d.ok) { S.boards.push(d.board); openBoard(d.board.id); } else toast(d.error, true); });
    });
    $('wb-rename').addEventListener('click', function () {
      var name = window.prompt('Nový název tabule:', S.name); if (!name || !S.bid) return;
      api('PUT', '/api/whiteboard/boards/' + S.bid, { name: name }).then(function (d) { if (d.ok) { S.name = name; var b = S.boards.filter(function (x) { return x.id === S.bid; })[0]; if (b) b.name = name; fillSelect(); } else toast(d.error, true); });
    });
    $('wb-delete').addEventListener('click', function () {
      if (!S.bid || !window.confirm('Opravdu smazat tabuli „' + S.name + '“ včetně všeho na ní?')) return;
      api('DELETE', '/api/whiteboard/boards/' + S.bid).then(function (d) {
        if (!d.ok) return toast(d.error, true);
        S.boards = S.boards.filter(function (x) { return x.id !== S.bid; }); S.bid = null;
        if (S.boards.length) openBoard(S.boards[0].id); else loadBoards();
      });
    });
    $('wb-export').addEventListener('click', exportPng);
    window.addEventListener('beforeunload', function (e) { if (Object.keys(S.dirty).length) { e.preventDefault(); e.returnValue = ''; } });
    window.addEventListener('resize', renderUI);

    setInterval(poll, 3000);
    loadBoards();
    window.__wb = { S: S, commit: commit, addObj: addObj, doUndo: doUndo, doRedo: doRedo, hit: hit, bbox: bbox, elFor: elFor, saveNow: saveNow, applyRemote: applyRemote };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
