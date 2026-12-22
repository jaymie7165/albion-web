// views/whiteboard.js — OBSIDIAN · Whiteboard (plánování akcí)
// Stránka je jen kostra; celá logika (kreslení, objekty, ukládání, sdílení) je v public/js/whiteboard.js.
// Přístup: Nelegál (a vedení). Legál sem server nepustí.

const { baseStyles } = require('../styles');
const { renderNav } = require('../nav');

function renderWhiteboard(req) {
  return `<!DOCTYPE html><html lang="cs"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Caledonia — Whiteboard</title>
  ${baseStyles()}
  <style>
    .wb-top{display:flex;gap:0.6rem;align-items:center;flex-wrap:wrap;margin-bottom:0.8rem}
    .wb-top select{width:auto;min-width:220px}
    .wb-btn{background:transparent;border:1px solid var(--border-brass,#555);color:var(--ivory-dim,#bbb);padding:0.55rem 0.9rem;font-family:var(--font-label,sans-serif);font-size:0.6rem;letter-spacing:0.12em;text-transform:uppercase;cursor:pointer;border-radius:6px}
    .wb-btn:hover{background:var(--brass-faint,rgba(255,255,255,.06));color:var(--ivory,#fff)}
    .wb-btn.primary{background:var(--oxblood,#444);border-color:var(--oxblood-bright,#aaa);color:var(--ivory,#fff)}
    .wb-btn.danger{border-color:var(--border-oxblood,#733);color:var(--oxblood-bright,#c66)}
    .wb-status{font-family:var(--font-mono,monospace);font-size:0.72rem;color:var(--ivory-faint,#888);margin-left:auto}
    .wb-status.ok{color:#6fcf8a}.wb-status.bad{color:var(--oxblood-bright,#d66)}
    .wb-wrap{position:relative;display:flex;gap:0.8rem;align-items:stretch}
    .wb-tools{display:flex;flex-direction:column;gap:0.35rem;padding:0.5rem;background:var(--panel2,#111);border:1px solid var(--border-brass,#555);border-radius:12px;align-self:flex-start;position:sticky;top:calc(var(--nav-h,0px) + 0.8rem)}
    .wb-tool{width:42px;height:42px;display:flex;align-items:center;justify-content:center;background:transparent;border:1px solid transparent;border-radius:9px;color:var(--ivory-dim,#bbb);font-size:1.15rem;cursor:pointer}
    .wb-tool:hover{background:var(--brass-faint,rgba(255,255,255,.06))}
    .wb-tool.on{background:var(--oxblood,#445);border-color:var(--oxblood-bright,#aaf);color:#fff}
    .wb-sep{height:1px;background:var(--border,#333);margin:0.25rem 0}
    .wb-main{flex:1;min-width:0}
    .wb-props{display:flex;gap:0.9rem;align-items:center;flex-wrap:wrap;padding:0.5rem 0.8rem;margin-bottom:0.6rem;background:var(--panel2,#111);border:1px solid var(--border-brass,#555);border-radius:10px}
    .wb-colors{display:flex;gap:0.3rem}
    .wb-col{width:22px;height:22px;border-radius:50%;border:2px solid var(--border,#444);cursor:pointer}
    .wb-col.on{border-color:var(--ivory,#fff);box-shadow:0 0 0 2px var(--oxblood-bright,#99f)}
    .wb-props label{font-family:var(--font-mono,monospace);font-size:0.68rem;color:var(--ivory-dim,#bbb);display:inline-flex;align-items:center;gap:0.4rem}
    .wb-props select,.wb-props input[type=checkbox]{width:auto;min-width:0}
    .wb-props select{padding:0.25rem 0.5rem}
    .wb-stage{position:relative;height:calc(100vh - 250px);min-height:420px;border:1px solid var(--border-brass,#555);border-radius:12px;overflow:hidden;touch-action:none;cursor:crosshair;background-color:#0d1017}
    .wb-stage.light{background-color:#f5f6f8}
    .wb-stage svg{width:100%;height:100%;display:block;user-select:none}
    .wb-stage.pan{cursor:grab}
    .wb-stage.grabbing{cursor:grabbing}
    .wb-hint{position:absolute;left:12px;bottom:10px;font-family:var(--font-mono,monospace);font-size:0.66rem;color:var(--ivory-faint,#888);background:rgba(0,0,0,.45);padding:0.3rem 0.6rem;border-radius:6px;pointer-events:none}
    .wb-zoom{position:absolute;right:12px;bottom:10px;display:flex;gap:0.3rem;align-items:center}
    .wb-zoom button{width:32px;height:32px;border-radius:8px;background:rgba(10,12,18,.85);border:1px solid var(--border-brass,#555);color:var(--ivory,#fff);cursor:pointer}
    .wb-zoom span{font-family:var(--font-mono,monospace);font-size:0.7rem;color:var(--ivory-dim,#bbb);min-width:44px;text-align:center;background:rgba(0,0,0,.45);padding:0.25rem;border-radius:6px}
    #wb-textedit{position:absolute;display:none;z-index:5}
    #wb-textedit textarea{background:rgba(0,0,0,.35);color:#fff;border:1px dashed #9aa6ff;border-radius:4px;padding:2px 4px;font-family:var(--font-body,sans-serif);resize:none;outline:none;overflow:hidden;line-height:1.25}
    .wb-drop{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(80,100,200,.18);border:2px dashed #9aa6ff;font-family:var(--font-display,serif);font-size:1.4rem;color:#fff;z-index:6;pointer-events:none}
    @media(max-width:760px){.wb-tools{flex-direction:row;flex-wrap:wrap;position:static}.wb-wrap{flex-direction:column}.wb-stage{height:60vh}}
    .wb-tabs{display:flex;gap:0.4rem;margin-bottom:0.8rem}
    .wb-tabs .wb-btn.on{background:var(--oxblood,#444);border-color:var(--oxblood-bright,#aaa);color:var(--ivory,#fff)}
    .wb-top[hidden],.wb-wrap[hidden],.wb-map[hidden]{display:none}
    .wb-map iframe{width:100%;height:calc(100vh - 250px);min-height:480px;border:1px solid var(--border-brass,#555);border-radius:12px;background:#0d1017;display:block}
    .wb-map p{font-family:var(--font-mono,monospace);font-size:0.68rem;color:var(--ivory-faint,#888);margin-top:0.5rem}
    .wb-map a{color:var(--ivory-dim,#bbb)}
  </style>
  </head><body>
  ${renderNav(req, 'whiteboard')}
  <main>
    <div class="page-header">
      <div>
        <div class="page-label">Caledonia · plánování</div>
        <h1 class="page-title">Whiteboard</h1>
        <p class="page-sub">Společná tabule na plánování akcí — kresli, piš, vkládej fotky. Ukládá se automaticky a změny ostatních se objeví samy.</p>
      </div>
    </div>

    <div class="wb-tabs">
      <button class="wb-btn on" type="button" data-tab="board">Tabule</button>
      <button class="wb-btn" type="button" data-tab="mapa">3D mapa</button>
    </div>

    <div class="wb-top">
      <select id="wb-board"></select>
      <button class="wb-btn primary" id="wb-new" type="button">+ Nová tabule</button>
      <button class="wb-btn" id="wb-rename" type="button">Přejmenovat</button>
      <button class="wb-btn" id="wb-export" type="button">⤓ Stáhnout PNG</button>
      <button class="wb-btn danger" id="wb-delete" type="button">Smazat tabuli</button>
      <span class="wb-status" id="wb-status">Načítám…</span>
    </div>

    <div class="wb-wrap">
      <div class="wb-tools" id="wb-tools"></div>
      <div class="wb-main">
        <div class="wb-props" id="wb-props"></div>
        <div class="wb-stage" id="wb-stage">
          <svg id="wb-svg" xmlns="http://www.w3.org/2000/svg"><g id="wb-world"><g id="wb-layer"></g><g id="wb-draft"></g><g id="wb-ui"></g></g></svg>
          <div id="wb-textedit"><textarea rows="1"></textarea></div>
          <div class="wb-drop" id="wb-drop">Pusť fotku sem</div>
          <div class="wb-hint">Kolečko = zoom · pravé/prostřední tlačítko nebo mezerník = posun · Ctrl+V = vložit fotku · Del = smazat · Ctrl+Z = zpět</div>
          <div class="wb-zoom"><button id="wb-zout" type="button">−</button><span id="wb-zlabel">100 %</span><button id="wb-zin" type="button">+</button><button id="wb-zfit" type="button" title="Zobrazit vše">⤢</button></div>
        </div>
      </div>
    </div>
    <div class="wb-map" id="wb-map" hidden>
      <iframe id="wb-mapframe" title="3D mapa GTA 5" data-src="https://electron-services.com/cs/tools/gta-5-map" allow="fullscreen" allowfullscreen></iframe>
      <p>Zdroj mapy: <a href="https://electron-services.com/cs/tools/gta-5-map" target="_blank" rel="noopener">Electron Services</a> (odkaz otevře mapu v novém okně). Na tabuli ji dostaneš snímkem obrazovky a Ctrl+V.</p>
    </div>
    <input type="file" id="wb-file" accept="image/*" style="display:none">
  </main>
  <div class="toast" id="toast"></div>
  <script src="/js/whiteboard.js"></script>
  <script>
  (function () {
    var map = document.getElementById('wb-map'), frame = document.getElementById('wb-mapframe');
    function show(tab) {
      var isMap = tab === 'mapa';
      map.hidden = !isMap;
      document.querySelector('.wb-top').hidden = isMap;
      document.querySelector('.wb-wrap').hidden = isMap;
      [].forEach.call(document.querySelectorAll('[data-tab]'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
      if (isMap && !frame.getAttribute('src')) frame.src = frame.getAttribute('data-src');
      history.replaceState(null, '', isMap ? '#mapa' : location.pathname + location.search);
    }
    [].forEach.call(document.querySelectorAll('[data-tab]'), function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-tab')); }); });
    // na záložce s mapou nesmí klávesy (Del, Ctrl+Z…) měnit skrytou tabuli
    window.addEventListener('keydown', function (e) { if (!map.hidden) e.stopPropagation(); }, true);
    // vložení snímku přepne zpět na tabuli
    window.addEventListener('paste', function (e) {
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) if (items[i].type.indexOf('image/') === 0) { show('board'); break; }
    }, true);
    if (location.hash === '#mapa') show('mapa');
  })();
  </script>
  </body></html>`;
}

module.exports = { renderWhiteboard };
