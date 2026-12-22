// styles.js — CALEDONIA PRIVATE NETWORK
// Redesign v6 — "Private Terminal": near-black base, deep wine secondary,
// crimson used only as a thin accent (lines, dots, small glows), old-gold
// for secondary text/labels, warm off-white for primary text. Serif for
// identity/headings, clean sans for UI. All existing CSS variable NAMES are
// kept 1:1 (--noir, --panel, --oxblood, --brass, --ivory, --border, etc.)
// so no view file needs to change to inherit the new look — only values
// changed, plus a handful of new utility classes for the redesigned pages
// (index card, pulse line, briefing block, timeline rows, quiet-list).

const LEDGER_EMPTY_ICONS = {
  default: `<rect x="3" y="2" width="58" height="44" rx="1" stroke="var(--border-brass)" stroke-width="1"/>
    <line x1="12" y1="14" x2="44" y2="14" stroke="var(--border)" stroke-width="1"/>
    <line x1="12" y1="22" x2="52" y2="22" stroke="var(--border)" stroke-width="1"/>
    <line x1="12" y1="30" x2="38" y2="30" stroke="var(--border)" stroke-width="1"/>
    <line x1="12" y1="38" x2="48" y2="38" stroke="var(--border)" stroke-width="1"/>`,
  photo: `<rect x="3" y="2" width="58" height="44" rx="1" stroke="var(--border-brass)" stroke-width="1"/>
    <circle cx="18" cy="16" r="5" stroke="var(--border)" stroke-width="1"/>
    <path d="M6 38 L22 24 L34 34 L44 22 L58 36" stroke="var(--border)" stroke-width="1" fill="none"/>`,
  people: `<circle cx="24" cy="16" r="7" stroke="var(--border-brass)" stroke-width="1"/>
    <path d="M10 40c0-8 6-13 14-13s14 5 14 13" stroke="var(--border)" stroke-width="1" fill="none"/>
    <circle cx="46" cy="18" r="5" stroke="var(--border)" stroke-width="1"/>
    <path d="M38 40c0-6 4-10 10-10" stroke="var(--border)" stroke-width="1" fill="none"/>`,
  stock: `<rect x="4" y="18" width="14" height="24" stroke="var(--border-brass)" stroke-width="1"/>
    <rect x="21" y="10" width="14" height="32" stroke="var(--border)" stroke-width="1"/>
    <rect x="38" y="24" width="14" height="18" stroke="var(--border)" stroke-width="1"/>`,
};

function ledgerEmpty(text, compact, variant) {
  return `<div class="ledger-empty${compact ? ' compact' : ''}">
    <svg viewBox="0 0 64 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      ${LEDGER_EMPTY_ICONS[variant] || LEDGER_EMPTY_ICONS.default}
    </svg>
    <div class="ledger-empty-text">${text}</div>
  </div>`;
}


// ── AKCENT PODLE STRÁNKY / SEKCE ─────────────────────────────────────────────
// Každá stránka (id = to, co view předává do renderNav(req, active)) a každá
// skupina navigace má svůj odstín (hue, 0–360). Sytost a jas se berou z
// aktuálního tématu, takže Caledonia/Obsidian i světlý režim zůstanou čitelné.
// Úpravy barev dělej JEN tady v tabulkách. `null` = výchozí barva tématu.
const SECTION_HUES = {   // klíč = id skupiny v nav.js
  dashboard: null, osobni: 36, evidence: 150, finance: 44,
  organizace: 210, komunita: 22, reference: 52, analytika: 205,
};
const PAGE_HUES = {      // klíč = `active` id stránky (přebíjí skupinu)
  // Záměrně jen zemité odstíny (zlatá, bronz, cihlová, olivová, zelená, teal, ocelová modrá) — žádná fialová/růžová.
  home: null, denik: 36,
  sklad: 150, 'weed-sazeni': 98, garaz: 28, nemovitosti: 205, mapa: 175,
  firma: 8, odvod: 44, blackbook: 352, 'profit-centrum': 122,
  nastenska: 195, informace: 215, hierarchy: 225, rodokmen: 20, navigator: 178,
  mentoring: 160, bazar: 38, galerie: 56, kodex: 60, lore: 24,
  audit: 352, history: 352, statistiky: 212, leaderboard: 42, achievements: 48,
  whiteboard: 188,
};
function buildAccentCss() {
  const rule = (sel, h) => {
    const dark  = `body:not(.light):has(${sel}){--sec:hsl(${h} 52% 66%);--sec-glow:hsl(${h} 52% 66% / .22);--oxblood-bright:hsl(${h} 50% 64%)!important;--oxblood:hsl(${h} 30% 22%)!important;--oxblood-faint:hsl(${h} 50% 64% / .11)!important;--oxblood-glow:hsl(${h} 50% 64% / .28)!important;--border-oxblood:hsl(${h} 50% 64% / .38)!important;--sec-solid:hsl(${h} 40% 29%);--sec-solid-hi:hsl(${h} 44% 39%)}`;
    const light = `body.light:has(${sel}){--sec:hsl(${h} 56% 30%);--sec-glow:hsl(${h} 56% 30% / .14);--oxblood-bright:hsl(${h} 56% 26%);--oxblood:hsl(${h} 45% 32%);--oxblood-faint:hsl(${h} 56% 26% / .08);--oxblood-glow:hsl(${h} 56% 26% / .16);--border-oxblood:hsl(${h} 56% 26% / .30);--sec-solid:hsl(${h} 48% 30%);--sec-solid-hi:hsl(${h} 50% 38%)}`;
    return dark + '\n      ' + light;
  };
  const out = [];
  for (const [id, h] of Object.entries(SECTION_HUES)) if (h != null) out.push(rule(`#appSidebar[data-section="${id}"]`, h));
  for (const [id, h] of Object.entries(PAGE_HUES))    if (h != null) out.push(rule(`#appSidebar[data-page="${id}"]`, h));
  return out.join('\n      ');
}
const ACCENT_CSS = buildAccentCss();

const REDESIGN_SHELL_CSS = String.raw`
      /* ═══ v10 · REPREZENTATIVNÍ A FUNKČNÍ VZHLED (sjednocuje všechny stránky) ═══════════════
         Překrývá v9 přes stejné třídy, takže se změní i stránky, které tu nejsou vyjmenované.
         Barvy: --sec (akcent stránky), --sec-solid (plná tlačítka), --oxblood-* (jemné odstíny). */
      body{--sec-solid:#6c5430;--sec-solid-hi:#86693a;--r-card:12px;--r-ctl:8px}
      body.light{--sec-solid:#7a6130;--sec-solid-hi:#93743a}
      *{scrollbar-width:thin;scrollbar-color:var(--border-brass) transparent}

      /* ── postranní panel ── */
      body .app-sidebar{border-right:0;padding:1.5rem .85rem 0;box-shadow:inset -1px 0 0 var(--border-oxblood),16px 0 46px rgba(0,0,0,.30)}
      body .sb-brand{padding:.2rem 0 1.5rem}
      body .sb-brand img{width:68px;height:68px;filter:drop-shadow(0 0 16px var(--sec-glow))}
      body .sb-brand-name{font-size:1.32rem;letter-spacing:.28em;font-weight:500}
      body .sb-brand-tag{font-size:.74rem;letter-spacing:.13em;color:var(--ivory-faint);text-align:center}
      body .sb-brand::after{left:8%;right:8%;background:linear-gradient(90deg,transparent,var(--border-brass),transparent)}
      body .sb-eyebrow{display:flex;align-items:center;gap:.7rem;font-size:.78rem;letter-spacing:.22em;color:var(--ivory-faint);padding:0 .8rem;margin:1.45rem 0 .4rem}
      body .sb-eyebrow::after{content:'';flex:1;height:1px;background:var(--border)}
      body .sb-eyebrow:first-of-type{margin-top:.2rem}
      body .app-sidebar .sb-link{position:relative;gap:.85rem;padding:.6rem .8rem;margin:2px 0;border:1px solid transparent;border-radius:9px;font-size:1.06rem;color:var(--ivory-dim);transition:background .15s,border-color .15s,color .15s}
      body .app-sidebar .sb-link svg{width:19px;height:19px;opacity:.72;transition:color .15s,opacity .15s}
      body .app-sidebar .sb-link:hover{background:rgba(255,255,255,.04);color:var(--ivory);transform:none}
      body.light .app-sidebar .sb-link:hover{background:rgba(0,0,0,.045)}
      body .app-sidebar .sb-link.active{color:var(--ivory);font-weight:600;background:linear-gradient(90deg,var(--oxblood-glow),var(--oxblood-faint));border-color:var(--border-oxblood);box-shadow:inset 3px 0 0 var(--sec)}
      body .app-sidebar .sb-link.active svg{color:var(--sec);opacity:1}
      body .app-sidebar .sb-link.active::after{content:'';position:absolute;right:.85rem;top:50%;width:6px;height:6px;background:var(--sec);transform:translateY(-50%) rotate(45deg)}
      body .app-sidebar .sb-bottom{margin-top:auto;padding-top:.8rem;border-top:1px solid var(--border)}
      body .app-sidebar .sb-version{font-size:.7rem;letter-spacing:.08em;line-height:1.5;opacity:.75}
      body .app-sidebar .sb-bottom::after{content:'';display:block;height:70px;margin:.7rem -.85rem 0;background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 64' preserveAspectRatio='none'><path d='M0 64V26h12V64zM15 64V38h12V64zM30 64V18h16V64zM38 18v-6M49 64V10h10V64zM54 10v-6M62 64V44h12V64zM77 64V26h16V64zM96 64V32h16V64zM115 64V44h12V64zM130 64V10h12V64zM144 64V50h22V64zM169 64V44h10V64zM182 64V38h10V64zM193 64V32h14V64zM210 64V32h22V64zM235 64V32h16V64z' fill='%23b8915a' fill-opacity='.9'/></svg>") center bottom/100% 100% no-repeat;opacity:.16;pointer-events:none}

`;

// Komponenty stránek — záměrně se NEuplatní na dashboardu (data-page="home")
const REDESIGN_CSS = String.raw`      /* ── hlavička stránky (hero) ── */
      body .page-header{min-height:178px;padding:2.2rem 2.4rem;border-radius:14px;border:1px solid var(--border-brass);align-items:center;gap:1.6rem;margin-bottom:1.8rem;overflow:hidden;
        background:linear-gradient(90deg,rgba(8,7,6,.93) 0%,rgba(8,7,6,.66) 46%,rgba(8,7,6,.34) 100%),radial-gradient(ellipse 55% 130% at 100% 0%,var(--oxblood-glow),transparent 70%),var(--page-hero,var(--hero)) center/cover,var(--panel);
        box-shadow:0 18px 44px rgba(0,0,0,.34)}
      body.light:not([data-page="home"]) .page-header{background:linear-gradient(90deg,rgba(246,241,230,.97) 0%,rgba(246,241,230,.78) 50%,rgba(246,241,230,.45) 100%),radial-gradient(ellipse 55% 130% at 100% 0%,var(--oxblood-glow),transparent 70%),var(--page-hero,var(--hero)) center/cover,var(--panel);box-shadow:0 12px 30px rgba(60,45,20,.14)}
      body:not([data-page="home"]) .page-header::after{display:none}
      body:not([data-page="home"]) .page-label{font-size:.82rem;letter-spacing:.2em;color:var(--sec);margin-bottom:.7rem}
      body:not([data-page="home"]) .page-title{display:flex;align-items:center;gap:1.1rem;font-size:clamp(2.2rem,4vw,3.3rem);font-weight:500;letter-spacing:.005em}
      body:not([data-page="home"]) .page-title::after{display:none}
      body:not([data-page="home"]) .pt-ic{flex:none;display:inline-flex;align-items:center;justify-content:center;width:58px;height:58px;border:1px solid var(--border-oxblood);border-radius:12px;background:var(--oxblood-faint);color:var(--sec)}
      body:not([data-page="home"]) .pt-ic svg{width:30px;height:30px;opacity:1}
      body:not([data-page="home"]) .page-sub{font-size:1.06rem;color:var(--ivory-dim);margin-top:.7rem;max-width:62ch;line-height:1.5}
      body:not([data-page="home"]) .folio-footnote{font-size:.98rem;line-height:1.7;max-width:78ch;border-left-color:var(--border-oxblood)}

      /* ── panely a karty ── */
      body .card,body:not([data-page="home"]) .panel-card,body:not([data-page="home"]) .dash-widget,body:not([data-page="home"]) .nav-card{border-radius:var(--r-card);background:linear-gradient(180deg,rgba(255,255,255,.022),transparent 42%),var(--panel2);box-shadow:0 12px 30px rgba(0,0,0,.26)}
      body.light:not([data-page="home"]) .card,body.light:not([data-page="home"]) .panel-card{background:var(--panel2);box-shadow:0 8px 22px rgba(60,45,20,.10)}
      body:not([data-page="home"]) .card::before,body:not([data-page="home"]) .panel-card::before{display:none}
      body:not([data-page="home"]) .card-title,body:not([data-page="home"]) .folio-label,body:not([data-page="home"]) .panel-list-label{font-size:.86rem;letter-spacing:.14em}
      body:not([data-page="home"]) .card-badge,body:not([data-page="home"]) .panel-badge{font-size:.78rem;letter-spacing:.08em}

      /* ── tlačítka ── */
      body .btn-submit,body:not([data-page="home"]) .quick-btn.primary,body:not([data-page="home"]) .modal-btn-confirm,body:not([data-page="home"]) .mp-btn.primary{background:linear-gradient(180deg,var(--sec-solid-hi),var(--sec-solid));color:#fff8ea;border:1px solid var(--sec);border-radius:var(--r-ctl);font-size:1.02rem;letter-spacing:.03em;font-weight:600;box-shadow:0 6px 16px rgba(0,0,0,.32),inset 0 1px 0 rgba(255,255,255,.14);text-transform:none}
      body:not([data-page="home"]) .btn-submit:hover,body:not([data-page="home"]) .quick-btn.primary:hover,body:not([data-page="home"]) .modal-btn-confirm:hover,body:not([data-page="home"]) .mp-btn.primary:hover{background:linear-gradient(180deg,var(--sec-solid-hi),var(--sec-solid));color:#fff;filter:brightness(1.12)}
      body:not([data-page="home"]) .quick-btn,body:not([data-page="home"]) .modal-btn-cancel,body:not([data-page="home"]) .car-action-btn,body:not([data-page="home"]) .nem-btn,body:not([data-page="home"]) .au-rb-btn,body:not([data-page="home"]) .mp-btn{border-radius:var(--r-ctl);font-size:.95rem;letter-spacing:.03em;text-transform:none;border-color:var(--border-brass)}
      body:not([data-page="home"]) .quick-btn.primary{padding:.7rem 1.3rem}
      body:not([data-page="home"]) .quick-btn:hover,body:not([data-page="home"]) .car-action-btn:hover,body:not([data-page="home"]) .nem-btn:hover,body:not([data-page="home"]) .mp-btn:hover{border-color:var(--sec);color:var(--ivory);background:var(--oxblood-faint)}
      body:not([data-page="home"]) .typ-btn{border-radius:var(--r-ctl);font-size:.92rem;letter-spacing:.04em;text-transform:none}
      body:not([data-page="home"]) .src-web,body:not([data-page="home"]) .src-bot{font-size:.76rem;letter-spacing:.06em;border-radius:5px}

      /* ── tabulky ── */
      body table{border:0;font-size:1rem}
      body:not([data-page="home"]) th{font-size:.95rem;letter-spacing:.01em;text-transform:none;font-weight:500;color:var(--ivory-dim);padding:.85rem 1rem;border-bottom:1px solid var(--border-brass);background:rgba(255,255,255,.025)}
      body.light:not([data-page="home"]) th{background:rgba(0,0,0,.03)}
      body:not([data-page="home"]) td{padding:.95rem 1rem;font-size:1rem;border-bottom:1px solid var(--border)}
      body:not([data-page="home"]) tr:hover td{background:var(--oxblood-faint);color:var(--ivory)}
      body:not([data-page="home"]) .table-wrap{border:1px solid var(--border);border-radius:10px;overflow:auto}
      body:not([data-page="home"]) .badge{font-size:.82rem;letter-spacing:.03em;text-transform:none;padding:.18rem .7rem;border-radius:7px;font-weight:600;background:rgba(255,255,255,.04)}
      body:not([data-page="home"]) .badge.vklad,body:not([data-page="home"]) .badge.prijem{background:rgba(95,168,117,.14)}
      body:not([data-page="home"]) .badge.vyber,body:not([data-page="home"]) .badge.vydaj{background:var(--oxblood-faint)}

      /* ── formuláře ── */
      body input[type=text],body:not([data-page="home"]) input[type=number],body:not([data-page="home"]) input[type=password],body:not([data-page="home"]) input[type=date],body:not([data-page="home"]) input[type=search],body:not([data-page="home"]) input[type=email],body:not([data-page="home"]) select,body:not([data-page="home"]) textarea{background:var(--panel);border:1px solid var(--border-brass);border-radius:var(--r-ctl);padding:.7rem .9rem;font-size:1.02rem;color:var(--ivory)}
      body:not([data-page="home"]) input,body:not([data-page="home"]) select,body:not([data-page="home"]) textarea,body:not([data-page="home"]) button{font-family:inherit}
      body:not([data-page="home"]) input:focus,body:not([data-page="home"]) select:focus,body:not([data-page="home"]) textarea:focus{border-color:var(--sec);box-shadow:0 0 0 3px var(--oxblood-faint);outline:none}
      body:not([data-page="home"]) .form-group label{font-size:.88rem;letter-spacing:.1em}

      /* ── okna ── */
      body .modal-overlay{background:rgba(5,4,3,.78);backdrop-filter:blur(4px)}
      body:not([data-page="home"]) .modal-box{border-radius:16px;border:1px solid var(--border-brass);border-top:1px solid var(--sec);box-shadow:0 34px 90px rgba(0,0,0,.65)}
      body:not([data-page="home"]) .modal-title{font-size:1.55rem;font-weight:500}
      body:not([data-page="home"]) .modal-subtitle{font-size:.98rem}

      /* ── SKLAD: hero se statistikami, panel kategorií ── */
      body .page-header.sk-hero{display:grid;grid-template-columns:minmax(0,1fr) auto}
      body:not([data-page="home"]) .sk-clock-row{display:flex;gap:1rem;align-items:baseline;margin-top:1rem;color:var(--ivory-faint)}
      body:not([data-page="home"]) .sk-clock-row .sklad-clock{font-family:var(--font-display);font-size:1.5rem;color:var(--ivory);font-variant-numeric:tabular-nums}
      body:not([data-page="home"]) .sk-clock-row .sklad-clock-date{font-size:.9rem;letter-spacing:.14em;text-transform:uppercase}
      body:not([data-page="home"]) .sk-stats{display:grid;grid-template-columns:repeat(3,minmax(128px,1fr));border:1px solid var(--border-brass);border-radius:14px;background:rgba(8,7,6,.62);backdrop-filter:blur(8px);overflow:hidden;min-width:min(100%,560px)}
      body.light:not([data-page="home"]) .sk-stats{background:rgba(255,255,255,.62)}
      body:not([data-page="home"]) .sk-stats .tally-cell{display:flex;flex-direction:column;align-items:center;gap:.1rem;padding:.95rem 1rem;text-align:center;background:transparent;border:0;border-right:1px solid var(--border);border-bottom:1px solid var(--border)}
      body:not([data-page="home"]) .sk-stats .tally-cell:nth-child(3n){border-right:0}
      body:not([data-page="home"]) .sk-stats .tally-cell:nth-child(n+4){border-bottom:0}
      body:not([data-page="home"]) .sk-stats .tally-cell:hover{background:var(--oxblood-faint)}
      body:not([data-page="home"]) .tally-cell-ic{color:var(--sec);margin-bottom:.15rem}
      body:not([data-page="home"]) .tally-cell-ic svg{width:24px;height:24px;display:block}
      body:not([data-page="home"]) .sk-stats .tally-cell-label{font-size:.88rem;letter-spacing:.02em;text-transform:none;color:var(--ivory-dim);margin:0}
      body:not([data-page="home"]) .sk-stats .tally-cell-val{font-size:1.55rem;font-style:normal;font-weight:500;color:var(--brass-bright)}
      body:not([data-page="home"]) .sk-unitnote{margin:0 0 1.5rem;padding:.75rem 1.1rem;border:1px solid var(--border);border-radius:10px;background:var(--panel2);font-size:.94rem;line-height:1.6;color:var(--ivory-dim)}
      body:not([data-page="home"]) .sk-unitnote strong{color:var(--ivory)}
      body:not([data-page="home"]) .sklad-shell{grid-template-columns:300px minmax(0,1fr);gap:1.4rem}
      body:not([data-page="home"]) .sklad-sidebar{background:var(--panel2);border:1px solid var(--border-brass);border-radius:var(--r-card);padding:0;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,.26)}
      body:not([data-page="home"]) .sklad-sidebar::before{content:'Kategorie';display:block;padding:1rem 1.2rem;font-size:1.3rem;font-weight:600;color:var(--ivory);border-bottom:1px solid var(--border-brass);background:rgba(255,255,255,.02)}
      body:not([data-page="home"]) .sklad-sidebar-item{display:flex;align-items:center;gap:.9rem;padding:.85rem 1.1rem;border-bottom:1px solid var(--border);border-left:3px solid transparent;transition:background .15s}
      body:not([data-page="home"]) .sklad-sidebar-item:hover{background:rgba(255,255,255,.035)}
      body:not([data-page="home"]) .sklad-sidebar-item.active{background:linear-gradient(90deg,var(--oxblood-glow),var(--oxblood-faint));border-left-color:var(--sec)}
      body:not([data-page="home"]) .sklad-sidebar-icon{width:36px;height:36px;border:0;background:transparent;color:var(--ivory-dim);font-size:1.15rem}
      body:not([data-page="home"]) .sklad-sidebar-item.active .sklad-sidebar-icon{color:var(--sec);border:0}
      body:not([data-page="home"]) .sklad-sidebar-label{font-family:var(--font-display);font-style:normal;font-weight:500;font-size:1.12rem;color:var(--ivory)}
      body:not([data-page="home"]) .sklad-sidebar-item.active .sklad-sidebar-label{color:var(--ivory)}
      body:not([data-page="home"]) .sklad-sidebar-sub{font-family:var(--font-body);font-size:.82rem;letter-spacing:0;color:var(--ivory-faint)}
      body:not([data-page="home"]) .sklad-sidebar-count{margin-left:auto;min-width:2.3rem;text-align:center;font-size:.92rem;color:var(--ivory-dim);background:var(--panel3);border:1px solid var(--border);border-radius:999px;padding:.12rem .65rem}
      body:not([data-page="home"]) .sklad-sidebar-item.active .sklad-sidebar-count{border-color:var(--border-oxblood);color:var(--ivory)}
      body:not([data-page="home"]) .sklad-sidebar-more-toggle{font-size:.82rem;letter-spacing:.06em;padding:.85rem 1.1rem}
      body:not([data-page="home"]) .panel-title{font-style:normal;font-weight:500;font-size:1.65rem}
      body:not([data-page="home"]) .panel-head{border-bottom-color:var(--border-brass)}
      body:not([data-page="home"]) .sklad-row{padding:.8rem .5rem;border-bottom:1px solid var(--border);font-size:1.04rem;transition:background .15s}
      body:not([data-page="home"]) .sklad-row:hover{background:var(--oxblood-faint)}
      body:not([data-page="home"]) .sk-badge{font-size:.78rem}
      body:not([data-page="home"]) .sk-chart{margin-top:1.6rem}
      body:not([data-page="home"]) .sk-chart-title{font-style:normal;font-weight:500}
      body:not([data-page="home"]) .sk-seg{border-radius:var(--r-ctl)}
      body:not([data-page="home"]) .sk-seg button{font-size:.92rem;letter-spacing:.03em;text-transform:none}

      /* ── seznamy: vyhledávání + řazení, karty vozů a nemovitostí ── */
      body .ls-toolbar{display:flex;flex-wrap:wrap;gap:.8rem;align-items:center;margin:0 0 1.5rem}
      body:not([data-page="home"]) .ls-search{position:relative;flex:1 1 320px;max-width:520px;display:block}
      body:not([data-page="home"]) .ls-search svg{position:absolute;left:.95rem;top:50%;width:18px;height:18px;transform:translateY(-50%);color:var(--ivory-faint);pointer-events:none}
      body:not([data-page="home"]) .ls-search input{width:100%;padding-left:2.7rem}
      body:not([data-page="home"]) .ls-toolbar select{width:auto;flex:none;min-width:180px}
      body:not([data-page="home"]) .ls-count{margin-left:auto;font-size:.98rem;color:var(--ivory-dim)}
      body:not([data-page="home"]) .sk-filter{max-width:none;flex:none;margin:0 0 .7rem}
      body:not([data-page="home"]) .car-card,body:not([data-page="home"]) .nem-card{padding:0;border-radius:14px;background:var(--panel2);border:1px solid var(--border);box-shadow:0 14px 34px rgba(0,0,0,.34);transition:transform .2s,border-color .2s,box-shadow .2s}
      body.light:not([data-page="home"]) .car-card,body.light:not([data-page="home"]) .nem-card{box-shadow:0 10px 26px rgba(60,45,20,.14)}
      body:not([data-page="home"]) .car-card::before,body:not([data-page="home"]) .car-card::after,body:not([data-page="home"]) .nem-card::before,body:not([data-page="home"]) .nem-card::after{display:none}
      body:not([data-page="home"]) .car-card:hover,body:not([data-page="home"]) .nem-card:hover{border-color:var(--border-oxblood);box-shadow:0 20px 44px rgba(0,0,0,.46)}
      body:not([data-page="home"]) .car-photo,body:not([data-page="home"]) .nem-photo{margin:0;border:0;border-radius:0;outline:0}
      body:not([data-page="home"]) .car-plate,body:not([data-page="home"]) .nem-postal{font-size:.92rem;letter-spacing:.1em;border-radius:6px}
      body:not([data-page="home"]) .car-body,body:not([data-page="home"]) .nem-body{padding:1.3rem 1.4rem 1.4rem;gap:.7rem}
      body:not([data-page="home"]) .car-name,body:not([data-page="home"]) .nem-name{font-style:normal;font-weight:500;font-size:1.5rem;line-height:1.15}
      body:not([data-page="home"]) .car-price,body:not([data-page="home"]) .nem-price{font-size:1.55rem;font-weight:500;font-style:normal;color:var(--brass-bright)}
      body:not([data-page="home"]) .car-price .tag{font-family:var(--font-body);font-size:.84rem;letter-spacing:.02em;text-transform:none;color:var(--ivory-faint)}
      body:not([data-page="home"]) .car-meta{font-family:var(--font-body);font-size:.98rem}
      body:not([data-page="home"]) .car-meta span:first-child{font-size:.8rem;letter-spacing:.08em}
      body:not([data-page="home"]) .car-breakdown{font-family:var(--font-body);font-size:.92rem}
      body:not([data-page="home"]) .car-purpose,body:not([data-page="home"]) .nem-desc{font-size:.98rem;font-weight:400;color:var(--ivory-dim)}
      body:not([data-page="home"]) .nem-meta{font-family:var(--font-body);font-size:.88rem}
      body:not([data-page="home"]) .nem-photo-count,body:not([data-page="home"]) .nem-vedeni-tag{font-size:.8rem}
      body:not([data-page="home"]) .car-actions,body:not([data-page="home"]) .nem-actions{gap:.5rem;margin-top:.6rem}
      body:not([data-page="home"]) .car-action-btn,body:not([data-page="home"]) .nem-btn{padding:.55rem .9rem;font-size:.94rem;flex:1}
      @media(max-width:640px){body:not([data-page="home"]) .page-header{padding:1.3rem 1.2rem;min-height:0;gap:1rem}body:not([data-page="home"]) .page-title{font-size:2rem;gap:.8rem}body:not([data-page="home"]) .pt-ic{width:44px;height:44px;border-radius:10px}body:not([data-page="home"]) .pt-ic svg{width:24px;height:24px}body:not([data-page="home"]) .page-sub{font-size:1rem}body:not([data-page="home"]) .sk-clock-row{margin-top:.6rem}}
      @media(max-width:1280px){body:not([data-page="home"]) .page-header.sk-hero{grid-template-columns:1fr}body:not([data-page="home"]) .sk-stats{min-width:0}}
      @media(max-width:980px){body:not([data-page="home"]) .sklad-shell{grid-template-columns:1fr}}
      @media(max-width:560px){body:not([data-page="home"]) .sk-stats{grid-template-columns:repeat(2,1fr)}body:not([data-page="home"]) .sk-stats .tally-cell:nth-child(3n){border-right:1px solid var(--border)}body:not([data-page="home"]) .sk-stats .tally-cell:nth-child(2n){border-right:0}body:not([data-page="home"]) .sk-stats .tally-cell:nth-child(n+4){border-bottom:1px solid var(--border)}body:not([data-page="home"]) .sk-stats .tally-cell:nth-child(n+5){border-bottom:0}}
`;

const PAGE_TRANSITION_CSS = `
      /* ── PŘECHOD MEZI ZÁLOŽKAMI („Změna záložek“) ──────────────────────────
         Celoobrazovkový přechod z pseudo-elementů <html> (funguje ve všech prohlížečích):
         klik na odkaz → .tab-leaving (rychlé ztmavení) → nová stránka začíná jako
         .tab-arriving (stejný obraz) → .tab-reveal (rozplynutí). Barva = akcent cílové stránky. */
      html.tab-leaving::before,html.tab-arriving::before,html.tab-reveal::before,
      html.tab-leaving::after,html.tab-arriving::after,html.tab-reveal::after{position:fixed;inset:0;z-index:2147483000;pointer-events:none;display:flex;align-items:center;justify-content:center}
      html.tab-leaving::before,html.tab-arriving::before,html.tab-reveal::before{
        content:"◆";font-size:.62rem;color:hsl(var(--tab-h,38) 55% 62%);padding-top:92px;
        background:
          linear-gradient(90deg,transparent,hsl(var(--tab-h,38) 55% 62% / .9),transparent) center calc(50% - 38px)/min(430px,72vw) 1px no-repeat,
          linear-gradient(90deg,transparent,hsl(var(--tab-h,38) 55% 62% / .9),transparent) center calc(50% + 38px)/min(430px,72vw) 1px no-repeat,
          url(/logo.png) center calc(50% - 118px)/74px 74px no-repeat,
          radial-gradient(ellipse 46% 34% at 50% 50%,hsl(var(--tab-h,38) 60% 42% / .22),transparent 72%),
          rgba(9,8,6,var(--tab-veil,.8));backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px)}
      html.tab-leaving::after,html.tab-arriving::after,html.tab-reveal::after{
        content:"Změna záložek";font-family:var(--font-display,'Cormorant Garamond',serif);font-weight:500;font-size:clamp(1.8rem,4.2vw,2.7rem);
        letter-spacing:.02em;color:#f0e6d2;text-shadow:0 2px 24px rgba(0,0,0,.6)}
      html.tab-leaving::before,html.tab-leaving::after{animation:tabIn .16s ease-out both;pointer-events:auto}
      html.tab-reveal::before,html.tab-reveal::after{animation:tabOut .34s ease-in both}
      @keyframes tabIn{from{opacity:0}to{opacity:1}}
      @keyframes tabOut{from{opacity:1}to{opacity:0}}
      @media(prefers-reduced-motion:reduce){html.tab-leaving::before,html.tab-arriving::before,html.tab-reveal::before,html.tab-leaving::after,html.tab-arriving::after,html.tab-reveal::after{display:none}}
      /* lehký režim (slabší PC): přechod zůstává, jen kratší a bez zbytečných efektů */
      html.lite{--tab-veil:.94}
      html.lite.tab-leaving::before,html.lite.tab-arriving::before,html.lite.tab-reveal::before{backdrop-filter:none;-webkit-backdrop-filter:none}
      html.lite.tab-leaving::before,html.lite.tab-leaving::after{animation-duration:.1s}
      html.lite.tab-reveal::before,html.lite.tab-reveal::after{animation-duration:.2s}

      /* ── AKCENT PODLE STRÁNKY (--sec = barva aktuální sekce) ── */
      body{--sec:var(--oxblood-bright);--sec-glow:var(--oxblood-glow)}
      ${ACCENT_CSS}
      body .app-sidebar .sb-link.active{border-left-color:var(--sec)}
      body .app-sidebar .sb-link.active svg{color:var(--sec)}
      body .page-title::after{background:var(--sec)}
      body .page-header{border-bottom-color:var(--sec-glow)}
      body:not(.light):has(#appSidebar)::before{background:
        radial-gradient(ellipse 60% 38% at 88% -6%,var(--sec-glow),transparent 70%),
        radial-gradient(ellipse 50% 40% at 4% 106%,var(--sec-glow),transparent 72%),
        linear-gradient(112deg,transparent 31%,rgba(190,170,140,.09) 31.15%,transparent 31.5%),
        linear-gradient(64deg,transparent 57%,rgba(190,170,140,.07) 57.12%,transparent 57.4%),
        linear-gradient(148deg,transparent 72%,rgba(184,145,90,.11) 72.1%,transparent 72.35%),
        radial-gradient(ellipse at 70% 0,var(--panel3),transparent 60%)!important}
      body.light:has(#appSidebar)::before{background:radial-gradient(ellipse 70% 50% at 85% -5%,var(--sec-glow),transparent 70%),radial-gradient(ellipse 55% 45% at 5% 105%,var(--sec-glow),transparent 70%)}
      html.lite body:has(#appSidebar)::before{display:none!important}
`;

function baseStyles() {
  return `
    <script>(function(){try{var d=document.documentElement,raw=sessionStorage.getItem('tabNav');if(!raw)return;sessionStorage.removeItem('tabNav');var o=JSON.parse(raw);if(!o||Date.now()-o.t>8000)return;if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;if(localStorage.getItem('tabAnim')==='off')return;if(o.h!=null&&o.h!=='')d.style.setProperty('--tab-h',o.h);d.classList.add('tab-arriving');var t0=Date.now();function go(){setTimeout(function(){d.classList.remove('tab-arriving');d.classList.add('tab-reveal');setTimeout(function(){d.classList.remove('tab-reveal');},420);},Math.max(0,240-(Date.now()-t0)));}if(document.readyState!=='loading')go();else document.addEventListener('DOMContentLoaded',go,{once:true});setTimeout(function(){d.classList.remove('tab-arriving');},5000);}catch(e){}})();</script>
    <link rel="icon" type="image/png" href="/logo.png">
    <link rel="apple-touch-icon" href="/logo.png">
    <link rel="manifest" href="/manifest.webmanifest">
    <meta name="theme-color" content="#070A04">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,500;1,600&family=Raleway:wght@300;400;500;600;700&family=Space+Mono:ital,wght@0,400;0,700&display=swap" rel="stylesheet">
    <style>
      *{margin:0;padding:0;box-sizing:border-box}

      :root{
        /* ══════════════════════════════════════════════════════════════
           CALEDONIA PRIVATE NETWORK — dark (default) · redesign v7
           Warmer charcoal-plum base (not near-black), brighter/more alive
           wine + gold accents, soft rounded corners throughout. Same
           family of colors as v6, deliberately lifted so it reads as
           inviting rather than cold — friendlier, still a dark theme.
           ══════════════════════════════════════════════════════════════ */
        --noir:#10150B;
        --panel:#171D10;
        --panel2:#1F2715;
        --panel3:#28331C;
        --panel4:#323E24;
        --oxblood:#56682B;
        --oxblood-bright:#B7C96B;
        --oxblood-glow:rgba(183,201,107,0.28);
        --oxblood-faint:rgba(183,201,107,0.12);
        --brass:#B9975E;
        --brass-bright:#E8C083;
        --brass-dim:rgba(232,192,131,0.22);
        --brass-faint:rgba(232,192,131,0.09);
        --brass-line:rgba(232,192,131,0.28);
        --amber:#CC9448;
        --amber-bright:#EBB868;
        --ivory:#F5EFE6;
        --ivory-dim:#C9BFB4;
        --ivory-faint:#928A82;
        --border:rgba(232,192,131,0.13);
        --border-hover:rgba(232,192,131,0.30);
        --border-brass:rgba(232,192,131,0.24);
        --border-oxblood:rgba(183,201,107,0.38);
        --input-bg:rgba(14,19,9,0.72);
        --shadow:0 24px 64px rgba(6,9,4,0.5);
        --shadow-card:0 6px 26px rgba(6,9,4,0.32);
        --nav-h:66px;
        --sidebar-w:236px;
        --radius-sm:8px;
        --radius:14px;
        --radius-lg:22px;
        --font-display:'Cormorant Garamond',serif;
        --font-label:'Raleway',sans-serif;
        --font-body:'Raleway',sans-serif;
        --font-mono:'Space Mono',monospace;

        /* legacy aliases — unchanged names, kept so no view needs edits */
        --ink:var(--noir);--ink-soft:var(--panel);--leather:var(--panel);
        --leather2:var(--panel2);--leather3:var(--panel3);--leather4:var(--panel4);
        --seal:var(--oxblood);--seal-bright:var(--oxblood-bright);--seal-glow:var(--oxblood-glow);
        --seal-deep:#1F2A0E;--blood:var(--oxblood-bright);--blood-glow:var(--oxblood-glow);
        --vellum:var(--ivory);--vellum-bright:var(--ivory);--text:var(--ivory);
        --text-dim:var(--ivory-dim);--text-muted:var(--ivory-faint);--text-label:var(--ivory-faint);
        --gold-dim:var(--brass-faint);--true-gold:var(--brass);--silver:var(--ivory-dim);
        --silver-dim:rgba(232,192,131,0.07);--silver-bright:var(--ivory);
        --bg:var(--noir);--bg-soft:var(--panel);--bg-mid:var(--panel2);
        --bg-card:var(--panel2);--bg-card2:var(--panel3);--bg-card3:var(--panel4);
        --gold:var(--brass);--border-silver:var(--border);--border-gold:var(--border-oxblood);
        --crimson:var(--oxblood);--crimson-light:var(--oxblood-bright);--crimson-glow:var(--oxblood-glow);
        --crimson-bright:var(--oxblood-bright);--money:#6FBF7E;
      }

      /* ── LIGHT — same restrained language, inverted. Old-gold + wine on
         warm paper, crimson still only an accent. Deliberately quiet, not
         the "krémový pergamen" NavajoWhite look this replaces. ── */
      body.light{
        --noir:#F3EFE7;
        --panel:#EAE3D6;
        --panel2:#E2D9C8;
        --panel3:#D8CCB6;
        --panel4:#CBBC9F;
        --oxblood:#5C6E26;
        --oxblood-bright:#566A1E;
        --oxblood-glow:rgba(86,106,30,0.16);
        --oxblood-faint:rgba(86,106,30,0.08);
        --brass:#7A5F2E;
        --brass-bright:#5B4520;
        --brass-dim:rgba(122,95,46,0.22);
        --brass-faint:rgba(122,95,46,0.09);
        --amber:#8A5A1E;
        --amber-bright:#6B4415;
        --ivory:#231C14;
        --ivory-dim:#4C4230;
        --ivory-faint:#6E624A;
        --border:rgba(122,95,46,0.18);
        --border-hover:rgba(122,95,46,0.34);
        --border-brass:rgba(122,95,46,0.28);
        --border-oxblood:rgba(86,106,30,0.30);
        --input-bg:rgba(255,252,246,0.9);
        --shadow:0 8px 32px rgba(30,20,10,0.12);
        --shadow-card:0 2px 12px rgba(30,20,10,0.08);
        background:var(--noir);color:var(--ivory);
      }
      body.light::before{
        background:radial-gradient(ellipse 70% 50% at 50% 0%, rgba(122,95,46,0.05), transparent 60%),
          radial-gradient(ellipse 60% 60% at 100% 100%, rgba(86,106,30,0.05), transparent 60%);
      }
      body.light::after{box-shadow:inset 0 0 16vw rgba(30,20,10,0.04)}
      body.light .app-topbar{background:rgba(234,227,214,0.96)}
      body.light .app-sidebar{background:var(--panel)}
      body.light select,body.light input[type=text],body.light input[type=number],body.light input[type=date],body.light input[type=password],body.light textarea{background:var(--input-bg);color:var(--ivory)}
      body.light .card,body.light .panel-card,body.light .dash-widget,body.light .dash-stat-card{background:var(--panel2)}
      body.light .modal-box{background:var(--panel2)}
      body.light ::-webkit-scrollbar-track{background:var(--panel)}
      body.light ::-webkit-scrollbar-thumb{background:var(--brass)}

      html{scroll-behavior:smooth}
      body{
        background:var(--noir);color:var(--ivory);font-family:var(--font-body);
        font-weight:300;font-size:14.5px;line-height:1.6;min-height:100vh;
        overflow-x:hidden;position:relative;animation:pageFadeIn 0.45s ease-out;
      }
      body::before{
        content:'';position:fixed;inset:-10%;z-index:0;pointer-events:none;
        background:radial-gradient(ellipse 50% 38% at 30% 8%, rgba(203,164,92,0.035), transparent 60%),
          radial-gradient(ellipse 46% 46% at 92% 92%, rgba(140,165,60,0.06), transparent 55%);
        background-size:140% 140%;
      }
      body::after{content:'';position:fixed;inset:0;z-index:0;pointer-events:none;box-shadow:inset 0 0 16vw rgba(0,0,0,0.7)}

      @keyframes pageFadeIn{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}
      @keyframes fadeReveal{0%{opacity:0;transform:translateY(4px)}100%{opacity:1;transform:translateY(0)}}
      .glitch-in{animation:fadeReveal 0.5s ease-out 1}

      @keyframes rewardPulse{0%{box-shadow:0 0 0 0 rgba(95,168,117,0.4)}60%{box-shadow:0 0 0 12px rgba(95,168,117,0)}100%{box-shadow:0 0 0 0 rgba(95,168,117,0)}}
      .reward-flash{animation:rewardPulse 0.8s ease-out 1}
      @keyframes rewardPop{0%{transform:scale(1)}35%{transform:scale(1.02)}100%{transform:scale(1)}}
      .reward-pop{animation:rewardPop 0.35s cubic-bezier(.34,1.2,.64,1) 1}

      ::-webkit-scrollbar{width:3px;height:3px}
      ::-webkit-scrollbar-track{background:var(--panel)}
      ::-webkit-scrollbar-thumb{background:var(--brass);border-radius:2px}

      /* ══════════════════════════════════════════════
         TOP BAR — quiet, thin bottom rule, no gradients
         ══════════════════════════════════════════════ */
      .app-topbar{
        background:rgba(6,9,4,0.92);border-bottom:1px solid var(--border);
        padding:0 1.8rem;display:flex;align-items:center;justify-content:space-between;gap:1.2rem;
        position:sticky;top:0;z-index:140;height:var(--nav-h);
      }
      /* Horní bar nesmí zasahovat do prostoru levého sidebaru — dřív kreslil
         přes celou šířku obrazovky a s vyšším z-indexem (200 > 150) tak
         "přejížděl" přes horní část sidebaru, kde je logo. Teď má nižší
         z-index NEŽ sidebar (viz .app-sidebar níže) a navíc mu vůbec
         nezasahuje do jeho šířky, takže logo je vždy celé vpředu. */
      .app-sidebar ~ .app-topbar{margin-left:var(--sidebar-w)}
      @media(max-width:980px){.app-sidebar ~ .app-topbar{margin-left:0}}
      .topbar-left{display:flex;align-items:center;gap:0.9rem;flex-shrink:0}
      /* rebrand: pečeť VassClair jako jemný vodoznak a olivová záře pozadí */
      .dash-statement::after{content:'';position:absolute;right:-30px;top:50%;width:330px;height:330px;transform:translateY(-50%);background:url('/seal.png') center/contain no-repeat;opacity:0.16;pointer-events:none}
      body::before{content:'';position:fixed;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(ellipse 70% 50% at 85% -5%,rgba(110,135,50,0.16),transparent 70%),radial-gradient(ellipse 55% 45% at 5% 105%,rgba(86,104,43,0.14),transparent 70%)}
      body.light::before{background:radial-gradient(ellipse 70% 50% at 85% -5%,rgba(110,135,50,0.12),transparent 70%)}
      .sb-brand img{filter:drop-shadow(0 0 18px rgba(140,165,60,0.28))}
      .nav-logo{font-family:var(--font-label);letter-spacing:0.06em;font-size:0.92rem;font-weight:600;text-transform:uppercase;text-decoration:none;color:var(--ivory);display:flex;align-items:center;gap:0.7rem;flex-shrink:0;transition:opacity 0.2s}
      .nav-logo:hover{opacity:0.8}
      .nav-logo-img{width:26px;height:26px;object-fit:contain;opacity:0.92}
      .nav-logo-text .b-red{color:var(--oxblood-bright)}
      .topbar-portal{display:flex;align-items:center;justify-content:center;width:24px;height:24px;border:1px solid var(--border-brass);color:var(--brass);flex-shrink:0;text-decoration:none;transition:border-color .2s,color .2s}
      .topbar-portal:hover{border-color:var(--brass-bright);color:var(--brass-bright)}
      .topbar-portal svg{width:12px;height:12px}

      .topbar-groups{display:flex;align-items:stretch;gap:0.1rem;height:100%;overflow-x:auto;flex:1;justify-content:center}
      .topbar-group{display:flex;align-items:center;height:100%;padding:0 1rem;position:relative;font-family:var(--font-label);font-size:0.6rem;letter-spacing:0.05em;text-transform:uppercase;font-weight:500;color:var(--ivory-faint);text-decoration:none;white-space:nowrap;transition:color .2s}
      .topbar-group:hover{color:var(--ivory)}
      .topbar-group.active{color:var(--brass-bright)}
      .topbar-group.active::after{content:'';position:absolute;left:0.9rem;right:0.9rem;bottom:0;height:1.5px;background:var(--oxblood-bright)}

      .topbar-right{display:flex;align-items:center;gap:0.65rem;flex-shrink:0}
      .nav-user{font-size:0.64rem;color:var(--ivory-faint);letter-spacing:0.03em;white-space:nowrap;font-family:var(--font-mono)}
      .nav-user strong{color:var(--ivory);font-weight:400;font-family:var(--font-label);letter-spacing:0.04em}
      .nav-logout{font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.05em;text-transform:uppercase;font-weight:500;color:var(--ivory-faint);text-decoration:none;padding:0.4rem 0.8rem;border:1px solid var(--border);transition:all 0.2s}
      .nav-logout:hover{color:var(--oxblood-bright);border-color:var(--border-oxblood)}
      .nav-shortcut-hint{font-family:var(--font-mono);font-size:0.56rem;color:var(--ivory-faint);border:1px solid var(--border);padding:0.2rem 0.5rem;cursor:default;opacity:0.5}

      .notif-bell{position:relative;cursor:pointer;background:none;border:none;color:var(--ivory-faint);padding:0.3rem;transition:color 0.2s;display:flex;align-items:center}
      .notif-bell svg{width:16px;height:16px}
      .notif-bell:hover{color:var(--brass-bright)}
      .notif-badge{position:absolute;top:-3px;right:-5px;background:var(--oxblood-bright);color:var(--ivory);font-size:0.48rem;min-width:13px;height:13px;border-radius:7px;display:none;align-items:center;justify-content:center;padding:0 3px;font-weight:700}
      .notif-badge.visible{display:flex}

      .nav-burger{display:none;flex-direction:column;justify-content:center;gap:5px;width:30px;height:30px;background:none;border:1px solid var(--border-brass);cursor:pointer;flex-shrink:0;padding:0;align-items:center}
      .nav-burger span{display:block;width:15px;height:1px;background:var(--brass);transition:transform 0.25s,opacity 0.2s}
      .nav-burger.open span:nth-child(1){transform:translateY(6px) rotate(45deg)}
      .nav-burger.open span:nth-child(2){opacity:0}
      .nav-burger.open span:nth-child(3){transform:translateY(-6px) rotate(-45deg)}

      .theme-switcher{display:flex;align-items:center;gap:6px}
      .theme-dot-btn{width:11px;height:11px;border-radius:50%;border:1.5px solid transparent;cursor:pointer;transition:transform 0.18s;flex-shrink:0;outline:none;padding:0}
      .theme-dot-btn:hover{transform:scale(1.25)}
      .theme-dot-btn.active{border-color:var(--ivory)!important}

      .nav-overlay{position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:190;opacity:0;pointer-events:none;transition:opacity 0.25s;backdrop-filter:blur(4px)}
      body.nav-locked{overflow:hidden}
      body.nav-locked .nav-overlay{opacity:1;pointer-events:all}
      .mobile-drawer{display:none;flex-direction:column;gap:0;position:fixed;top:var(--nav-h);left:0;right:0;bottom:0;background:rgba(6,9,4,0.98);border-top:1px solid var(--border);padding:0.5rem 0 1rem;overflow-y:auto;z-index:195;transform:translateY(-8px);opacity:0;pointer-events:none;transition:opacity 0.2s,transform 0.2s}
      .mobile-drawer.mobile-open{display:flex;opacity:1;pointer-events:all;transform:translateY(0)}
      .mobile-drawer .md-group-label{font-family:var(--font-label);font-size:0.5rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--brass);padding:0.9rem 1.4rem 0.4rem}
      .mobile-drawer a{display:block;padding:0.7rem 1.4rem;font-family:var(--font-display);font-size:1rem;color:var(--ivory-dim);text-decoration:none;border-bottom:1px solid var(--border)}
      .mobile-drawer a.active{color:var(--brass-bright)}
      .mobile-drawer .md-utility{display:flex;flex-wrap:wrap;gap:0.7rem 0.9rem;padding:1.1rem 1.4rem 0.4rem;border-top:1px solid var(--border);margin-top:0.6rem}
      @media(min-width:901px){.nav-overlay,body.nav-locked .nav-overlay{display:none}}
      @media(max-width:900px){.nav-burger{display:flex}.app-topbar{padding:0 1rem}.topbar-groups,.topbar-right{display:none}}

      /* ══════════════════════════════════════════════
         SIDEBAR — flat for members, grouped for staff.
         Active state = thin crimson line only, no fill blocks.
         ══════════════════════════════════════════════ */
      .app-sidebar{position:fixed;left:0;top:0;bottom:0;width:var(--sidebar-w);background:var(--panel);border-right:1px solid var(--border);padding:1.6rem 0.9rem 1.4rem;overflow-y:auto;z-index:210;display:flex;flex-direction:column}
      .sb-brand{display:flex;flex-direction:column;align-items:center;gap:0.4rem;padding:0.35rem 0 1.5rem;margin-bottom:0.3rem;text-decoration:none;position:relative}
      .sb-brand img{width:58px;height:58px;object-fit:contain;opacity:0.95;filter:drop-shadow(0 3px 8px rgba(0,0,0,0.5))}
      .sb-brand-name{font-family:var(--font-label);font-size:0.88rem;letter-spacing:0.06em;color:var(--ivory);font-weight:600;text-align:center;margin-top:0.05rem}
      .sb-brand-tag{font-family:var(--font-mono);font-size:0.48rem;letter-spacing:0.05em;color:var(--ivory-faint);text-transform:uppercase}
      .sb-brand::after{content:'';position:absolute;bottom:0;left:22%;right:22%;height:1px;background:var(--border-brass)}
      .sb-eyebrow{font-family:var(--font-label);font-size:0.62rem;letter-spacing:0.1em;text-transform:uppercase;color:var(--ivory-faint);padding:0 0.7rem;margin:1.8rem 0 0.7rem;font-weight:600}
      .sb-eyebrow:first-of-type{margin-top:0}
      /* Editorialní "rejstřík", ne aplikační tlačítka — žádné pozadí ani
         rámeček kolem položek. Aktivní stránka se pozná podle váhy a barvy
         písma, ne podle vybarveného boxu. */
      .app-sidebar .sb-link{display:flex;align-items:center;gap:0.7rem;padding:0.5rem 0.7rem;color:var(--ivory-dim);text-decoration:none;transition:color .15s,transform .15s;margin-bottom:0.1rem;font-family:var(--font-body);font-size:0.9rem;font-weight:400}
      .app-sidebar .sb-link:hover{color:var(--ivory);transform:translateX(3px)}
      .app-sidebar .sb-link.active{color:var(--oxblood-bright);font-weight:700}
      .app-sidebar .sb-link.active svg{opacity:1;color:var(--oxblood-bright)}
      .app-sidebar .sb-link svg{width:16px;height:16px;flex-shrink:0;opacity:0.55}
      .app-sidebar .sb-divider{height:1px;background:var(--border);margin:1.1rem 0.7rem}
      .app-sidebar .sb-bottom{margin-top:auto;padding-top:1rem;border-top:1px solid var(--border)}
      .app-sidebar .sb-version{font-family:var(--font-mono);font-size:0.5rem;color:var(--ivory-faint);padding:0.8rem 0.7rem 0;letter-spacing:0.04em}

      .app-sidebar ~ main{margin-left:var(--sidebar-w);max-width:calc(1440px + var(--sidebar-w))}
      @media(max-width:980px){.app-sidebar{display:none}.app-sidebar ~ main{margin-left:0;max-width:1440px}.app-topbar{display:none}}

      main{max-width:1440px;margin:0 auto;padding:2.4rem 2.4rem 5rem;position:relative;z-index:1}

      .page-header{margin-bottom:2.4rem;padding-bottom:1.5rem;border-bottom:1px solid var(--border);position:relative;display:flex;align-items:flex-end;justify-content:space-between;gap:2rem;overflow:hidden}
      .page-header::after{content:'';position:absolute;left:0;bottom:-1px;height:1px;width:100%;background:var(--border-brass);transform:scaleX(0);transform-origin:left;animation:pageHeaderDraw 0.8s cubic-bezier(.4,0,.2,1) 0.15s forwards}
      @keyframes pageHeaderDraw{to{transform:scaleX(1)}}
      .page-header>div:first-child{animation:pageHeaderRise 0.5s cubic-bezier(.4,0,.2,1) both}
      @keyframes pageHeaderRise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
      @media(prefers-reduced-motion:reduce){.page-header::after{animation:none;transform:scaleX(1)}.page-header>div:first-child{animation:none}}
      .page-label{font-family:var(--font-label);font-size:0.72rem;letter-spacing:0.04em;text-transform:uppercase;color:var(--brass);margin-bottom:0.8rem;font-weight:600}
      .page-title{font-family:var(--font-display);font-size:clamp(2rem,4vw,2.9rem);color:var(--ivory);font-weight:600;letter-spacing:0.01em;line-height:1.0}
      .page-sub{font-family:var(--font-body);color:var(--ivory-faint);margin-top:0.6rem;font-size:0.9rem;font-weight:400}

      .folio-footnote{font-family:var(--font-body);font-size:0.82rem;color:var(--ivory-dim);line-height:1.85;max-width:660px;margin:0 0 2.2rem;padding-left:1rem;border-left:1px solid var(--border);font-weight:300}
      .folio-footnote strong{color:var(--brass-bright);font-weight:500}

      /* ══════════════════════════════════════════════
         CARDS — thinner border, no corner ornaments,
         used sparingly (prefer plain sections + rules)
         ══════════════════════════════════════════════ */
      .card{background:var(--panel2);border:1px solid var(--border);padding:1.5rem;transition:border-color 0.2s,transform 0.15s;position:relative;border-radius:var(--radius);overflow:hidden}

      /* ══════════════════════════════════════════════
         SPOTLIGHT — soft glow that follows the cursor across
         every card-like surface. One delegated listener (see
         nav.js), pure CSS var + radial-gradient, cheap.
         ══════════════════════════════════════════════ */
      .card,.nav-card,.dash-widget,.badge-tile,.stat,.finance-tile,.panel-card,.timer-card,.gal-item,.rank-item,.recipe-plaque,.weed-stat,.lead-stat-big,.shortcut-card{position:relative;overflow:hidden}
      .card::before,.nav-card::before,.dash-widget::before,.badge-tile::before,.stat::before,.finance-tile::before,.panel-card::before,.timer-card::before,.gal-item::before,.rank-item::before,.recipe-plaque::before,.weed-stat::before,.lead-stat-big::before,.shortcut-card::before{
        content:'';position:absolute;inset:0;z-index:0;pointer-events:none;opacity:0;transition:opacity 0.4s ease;
        background:radial-gradient(circle 220px at var(--sx,50%) var(--sy,50%),rgba(232,192,131,0.10),transparent 70%);
      }
      .card.spotlight-on::before,.nav-card.spotlight-on::before,.dash-widget.spotlight-on::before,.badge-tile.spotlight-on::before,.stat.spotlight-on::before,.finance-tile.spotlight-on::before,.panel-card.spotlight-on::before,.timer-card.spotlight-on::before,.gal-item.spotlight-on::before,.rank-item.spotlight-on::before,.recipe-plaque.spotlight-on::before,.weed-stat.spotlight-on::before,.lead-stat-big.spotlight-on::before,.shortcut-card.spotlight-on::before{opacity:1}
      .card>*,.nav-card>*,.dash-widget>*,.badge-tile>*,.stat>*,.finance-tile>*,.panel-card>*,.timer-card>*,.rank-item>*,.recipe-plaque>*,.weed-stat>*,.lead-stat-big>*,.shortcut-card>*{position:relative;z-index:1}
      @media(hover:none){.card::before,.nav-card::before,.dash-widget::before,.badge-tile::before,.stat::before,.finance-tile::before,.panel-card::before,.timer-card::before,.gal-item::before,.rank-item::before,.recipe-plaque::before,.weed-stat::before,.lead-stat-big::before,.shortcut-card::before{display:none}}

      /* ══════════════════════════════════════════════
         KURZOR — klasický SYSTÉMOVÝ kurzor, jen v barvě webu.
         Dřív se kurzor kreslil JavaScriptem (a skutečný se schovával), takže při
         alt-tabu ze hry „seknul“ a zpožďoval se za myší. Systémový kurzor vykresluje
         přímo operační systém — žádný JS, žádné zpoždění.
         ══════════════════════════════════════════════ */
      :root{--cursor-arrow:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M4 2 L4 19.5 L8.6 15.4 L11.7 22.2 L14.4 21 L11.4 14.4 L17.6 14.2 Z' fill='%23B7C96B' stroke='%231F2A0E' stroke-width='1.4' stroke-linejoin='round'/></svg>") 4 2, auto;--cursor-link:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M4 2 L4 19.5 L8.6 15.4 L11.7 22.2 L14.4 21 L11.4 14.4 L17.6 14.2 Z' fill='%23E6F2A8' stroke='%231F2A0E' stroke-width='1.4' stroke-linejoin='round'/></svg>") 4 2, pointer}
      body.light{--cursor-arrow:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M4 2 L4 19.5 L8.6 15.4 L11.7 22.2 L14.4 21 L11.4 14.4 L17.6 14.2 Z' fill='%23566A1E' stroke='%23FFFFFF' stroke-width='1.4' stroke-linejoin='round'/></svg>") 4 2, auto;--cursor-link:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M4 2 L4 19.5 L8.6 15.4 L11.7 22.2 L14.4 21 L11.4 14.4 L17.6 14.2 Z' fill='%233F5014' stroke='%23FFFFFF' stroke-width='1.4' stroke-linejoin='round'/></svg>") 4 2, pointer}
      html,body{cursor:var(--cursor-arrow)}
      a,button,[onclick],label,select,summary,[role=button],.sb-link,.gal-item,.timer-card,.badge-tile,.nav-card,input[type=checkbox],input[type=radio],input[type=file]{cursor:var(--cursor-link)!important}
      input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]),textarea,[contenteditable]{cursor:text!important}

      /* ── VÝKON ──────────────────────────────────────────────────────────
         • když okno ztratí focus (hraješ hru), zastaví se dekorativní animace
         • „Lehký režim“ (Profil → Výkon) vypne animace, záře, stíny a blur úplně */
      html.win-blur *,html.win-blur *::before,html.win-blur *::after{animation-play-state:paused!important}
      html.lite *,html.lite *::before,html.lite *::after{animation:none!important;transition:none!important;box-shadow:none!important;text-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
      html.lite body::before,html.lite .dash-statement::after,html.lite .rk-hero::after{display:none!important}
      html.lite svg *,html.lite img{filter:none!important}

      .reveal-pending{opacity:0;transform:translateY(14px)}
      .reveal-in{opacity:1;transform:translateY(0);transition:opacity 0.55s ease,transform 0.55s ease}
      @media(prefers-reduced-motion:reduce){.reveal-pending{opacity:1;transform:none}}
      .card:hover{border-color:var(--border-brass)}
      .card-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:1.2rem;padding-bottom:0.8rem;border-bottom:1px solid var(--border)}
      .card-title{font-family:var(--font-label);font-size:0.78rem;letter-spacing:0.03em;text-transform:uppercase;color:var(--ivory);font-weight:600}
      .card-badge{font-family:var(--font-mono);font-size:0.52rem;letter-spacing:0.06em;text-transform:uppercase;color:var(--ivory-faint);background:var(--brass-faint);padding:0.18rem 0.55rem;border:1px solid var(--border)}

      /* ══════════════════════════════════════════════
         FORMS
         ══════════════════════════════════════════════ */
      .form-section{margin-top:1.4rem;padding-top:1.2rem;border-top:1px solid var(--border)}
      .form-row{display:grid;grid-template-columns:1fr 1fr;gap:0.8rem;margin-bottom:0.8rem}
      .form-group{display:flex;flex-direction:column;gap:0.4rem}
      label{font-family:var(--font-label);font-size:0.7rem;letter-spacing:0.06em;text-transform:uppercase;color:var(--brass);font-weight:600}
      select,input[type=text],input[type=number],input[type=password],input[type=date],textarea{
        background:var(--input-bg);border:1px solid var(--border-brass);color:var(--ivory);
        padding:0.7rem 0.95rem;font-family:var(--font-body);font-size:0.9rem;font-weight:400;
        width:100%;outline:none;transition:border-color 0.15s;appearance:none;-webkit-appearance:none;border-radius:var(--radius-sm);
      }
      textarea{resize:vertical;min-height:100px}
      select:focus,input:focus,textarea:focus{border-color:var(--brass)}

      /* ══════════════════════════════════════════════
         FOCUS & PRESS FEEDBACK — invisible to mouse users,
         consistent everywhere. Quiet by design (thin brass
         outline, no glow/fill) — same restraint as the rest
         of the system, just extended to keyboard interaction.
         ══════════════════════════════════════════════ */
      :focus-visible{outline:1.5px solid var(--brass-bright);outline-offset:2px}
      .btn-submit:focus-visible,.quick-btn:focus-visible,.nav-logout:focus-visible{outline-offset:1px}
      button:active,.btn-submit:active,.quick-btn:active,.fav-chip:active,.yt-chip:active,.typ-btn:active,.nav-card:active{transform:scale(0.98)}
      button,.btn-submit,.quick-btn,.fav-chip,.yt-chip,.typ-btn,.nav-card{transition:transform 0.1s ease,background 0.15s,color 0.15s,border-color 0.15s}
      select option{background:var(--panel2)}
      .btn-submit{background:transparent;color:var(--ivory);border:1px solid var(--oxblood-bright);border-radius:var(--radius-sm);padding:0.8rem 1.3rem;font-family:var(--font-label);font-size:0.72rem;letter-spacing:0.04em;text-transform:uppercase;font-weight:600;cursor:pointer;width:100%;margin-top:0.5rem;transition:background 0.15s,color 0.15s}
      .btn-submit:hover{background:var(--oxblood-bright);color:var(--noir)}

      .typ-toggle{display:flex;gap:0.5rem;margin-bottom:1rem}
      .typ-btn{flex:1;padding:0.6rem;background:transparent;border:1px solid var(--border);border-radius:var(--radius-sm);color:var(--ivory-faint);font-family:var(--font-label);font-size:0.72rem;letter-spacing:0.03em;text-transform:uppercase;font-weight:600;cursor:pointer;transition:color 0.15s,border-color 0.15s}
      .typ-btn:hover{color:var(--ivory);border-color:var(--border-brass)}
      .typ-btn.active-vklad{border-color:#5FA875;color:#7CC79A}
      .typ-btn.active-vyber{border-color:var(--border-oxblood);color:var(--oxblood-bright)}

      .info-box{background:var(--brass-faint);border:1px solid var(--border);border-radius:var(--radius-sm);padding:0.8rem 1rem;font-size:0.8rem;color:var(--ivory-dim);margin-top:0.8rem;display:none;font-family:var(--font-mono)}

      /* ══════════════════════════════════════════════
         STAT STRIP — separated rounded cards, not a hairline
         table grid (that 1px-gap trick reads exactly like a
         spreadsheet, which is the thing to move away from)
         ══════════════════════════════════════════════ */
      .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:0.9rem;margin-bottom:2rem}
      .stat{background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius);padding:1.5rem 1.3rem;text-align:center;transition:border-color 0.2s,transform 0.15s}
      .stat:hover{border-color:var(--border-brass);transform:translateY(-2px)}
      .stat-label{font-family:var(--font-label);font-size:0.66rem;letter-spacing:0.04em;text-transform:uppercase;color:var(--brass);margin-bottom:0.65rem}
      .stat-value{font-family:var(--font-display);font-size:1.7rem;font-weight:600;color:var(--ivory);line-height:1}
      .stat-sub{font-family:var(--font-mono);font-size:0.56rem;color:var(--ivory-faint);margin-top:0.45rem}

      .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:1.4rem}
      .sklad-row{display:flex;justify-content:space-between;align-items:center;padding:0.65rem 0.2rem;border-bottom:1px solid var(--border);font-size:0.84rem;border-radius:var(--radius-sm);transition:background 0.15s}
      .sklad-row:hover{background:var(--brass-faint)}
      .sklad-row:last-child{border-bottom:none}
      .sklad-row em{color:var(--brass);font-style:normal;margin-left:0.5rem;font-size:0.68rem;opacity:0.85;font-family:var(--font-mono)}

      .toast{position:fixed;bottom:1.4rem;right:1.4rem;display:flex;align-items:flex-start;gap:0.8rem;background:var(--panel3);border:1px solid var(--border);border-left:3px solid #5FA875;border-radius:var(--radius-sm);padding:0.85rem 1.2rem;transform:translateY(20px) scale(0.96);opacity:0;transition:transform 0.4s cubic-bezier(.34,1.56,.64,1),opacity 0.3s;z-index:999;max-width:340px;box-shadow:var(--shadow);pointer-events:none}
      .toast.show{transform:translateY(0) scale(1);opacity:1;pointer-events:auto}
      .toast.error{border-left-color:var(--oxblood-bright)}
      .toast-icon{flex:none;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:0.68rem;background:rgba(95,168,117,0.12);color:#7CC79A;border:1px solid rgba(95,168,117,0.3)}
      .toast.error .toast-icon{background:var(--oxblood-faint);color:var(--oxblood-bright);border-color:var(--border-oxblood)}
      .toast-body{display:flex;flex-direction:column;gap:0.1rem}
      .toast-title{font-family:var(--font-label);font-size:0.68rem;letter-spacing:0.02em;text-transform:uppercase;color:var(--ivory-dim)}
      .toast-msg{font-family:var(--font-body);font-size:0.8rem;color:var(--text);line-height:1.35}

      .table-wrap{overflow-x:auto}
      table{width:100%;border-collapse:collapse;font-size:0.82rem;border-top:1px solid var(--border);border-bottom:1px solid var(--border)}
      th{font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.04em;text-transform:uppercase;font-weight:500;color:var(--brass);padding:0.65rem 0.9rem;text-align:left;border-bottom:1px solid var(--border)}
      td{padding:0.6rem 0.9rem;border-bottom:1px solid var(--border);color:var(--ivory-dim);font-size:0.82rem}
      tr:last-child td{border-bottom:none}
      tr:hover td{background:var(--brass-faint);color:var(--ivory)}
      .badge{font-family:var(--font-label);font-size:0.52rem;padding:0.16rem 0.55rem;letter-spacing:0.08em;text-transform:uppercase;font-weight:500}
      .badge.vklad,.badge.prijem{color:#7CC79A;border:1px solid rgba(95,168,117,0.3)}
      .badge.vyber,.badge.vydaj{color:var(--oxblood-bright);border:1px solid var(--border-oxblood)}

      /* ══════════════════════════════════════════════
         NEW — Index card, Live Pulse, Briefing, Timeline
         ══════════════════════════════════════════════ */
      .index-card{background:var(--panel2);border:1px solid var(--border);padding:1.8rem 2rem}
      .index-eyebrow{font-family:var(--font-label);font-size:0.7rem;letter-spacing:0.06em;text-transform:uppercase;color:var(--brass);margin-bottom:0.8rem}
      .index-value{font-family:var(--font-display);font-size:4rem;font-weight:600;color:var(--ivory);line-height:1;display:flex;align-items:baseline;gap:0.8rem}
      .index-delta{font-family:var(--font-mono);font-size:0.85rem}
      .index-delta.up{color:#7CC79A}
      .index-delta.down{color:var(--oxblood-bright)}
      .index-health{margin-top:1.2rem;font-family:var(--font-label);font-size:0.56rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--ivory-faint)}
      .index-health strong{color:var(--brass-bright);display:block;margin-top:0.2rem;font-size:0.66rem;transition:color 0.3s ease}
      .index-health.status-excellent strong{color:#7CC79A}
      .index-health.status-fragile strong{color:var(--amber-bright)}
      .index-health.status-critical strong{color:var(--oxblood-bright)}

      .pulse-card{background:var(--panel2);border:1px solid var(--border);padding:1.4rem 1.6rem}
      .pulse-title{display:flex;align-items:center;gap:0.5rem;font-family:var(--font-label);font-size:0.56rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--ivory-faint);margin-bottom:0.9rem}
      .pulse-dot{width:6px;height:6px;border-radius:50%;background:var(--oxblood-bright);box-shadow:0 0 6px var(--oxblood-glow);animation:pulseDot 1.8s ease-in-out infinite}
      @keyframes pulseDot{0%,100%{opacity:0.5}50%{opacity:1}}
      .pulse-svg path{stroke:var(--oxblood-bright);stroke-width:1.4;fill:none;filter:drop-shadow(0 0 4px var(--oxblood-glow))}
      .pulse-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-top:1.2rem;padding-top:1.1rem;border-top:1px solid var(--border)}
      .pulse-stat-num{font-family:var(--font-display);font-size:1.3rem;color:var(--ivory);font-weight:600}
      .pulse-stat-label{font-family:var(--font-mono);font-size:0.52rem;color:var(--ivory-faint);letter-spacing:0.03em;margin-top:0.2rem}

      /* ══════════════════════════════════════════════
         DASHBOARD — asymetrická kompozice místo mřížky
         stejně velkých boxů (to je přesně ten "firemní
         nástroj" vzorec, kterému se chceme vyhnout).
         ══════════════════════════════════════════════ */
      .dash-lead{display:grid;grid-template-columns:1.5fr 1fr;gap:2.2rem;margin-bottom:1.8rem;align-items:stretch}
      @media(max-width:900px){.dash-lead{grid-template-columns:1fr}}
      .dash-lead-main{padding:0.2rem 0 0.2rem 1.7rem;border-left:2px solid var(--oxblood-bright);display:flex;flex-direction:column;justify-content:center}
      .lead-eyebrow{font-family:var(--font-label);font-size:0.68rem;letter-spacing:0.04em;text-transform:uppercase;color:var(--brass);margin-bottom:0.8rem}
      .lead-headline{font-family:var(--font-display);font-style:italic;font-weight:600;font-size:clamp(1.5rem,2.4vw,2.1rem);color:var(--ivory);line-height:1.2;margin-bottom:0.9rem}
      .lead-text{font-family:var(--font-body);font-size:0.94rem;color:var(--ivory-dim);line-height:1.75;margin-bottom:1.1rem;max-width:48ch}
      .lead-link{font-family:var(--font-label);font-size:0.72rem;letter-spacing:0.02em;color:var(--brass-bright);text-decoration:none;display:inline-flex;align-items:center;gap:0.4rem}
      .lead-link:hover{color:var(--ivory)}

      .dash-lead-stats{display:flex;flex-direction:column;gap:1rem;justify-content:center}
      .lead-stat-big{background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius);padding:1.3rem 1.5rem}
      .lead-stat-big.accent{border-color:var(--border-brass)}
      .lead-stat-big-label{font-family:var(--font-label);font-size:0.68rem;letter-spacing:0.03em;text-transform:uppercase;color:var(--brass);margin-bottom:0.5rem}
      .lead-stat-big-num{font-family:var(--font-display);font-weight:700;font-size:2.15rem;color:var(--ivory);line-height:1}
      .lead-stat-big.accent .lead-stat-big-num{color:var(--brass-bright)}

      .dash-secondary-strip{display:flex;gap:0;flex-wrap:wrap;margin-bottom:1.8rem;padding:1.1rem 1.4rem;background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius)}
      .sec-item{display:flex;flex-direction:column;gap:0.25rem;flex:1;min-width:150px;padding:0 1.3rem}
      .sec-item:first-child{padding-left:0}
      .sec-item+.sec-item{border-left:1px solid var(--border)}
      .sec-item-label{font-family:var(--font-label);font-size:0.64rem;text-transform:uppercase;letter-spacing:0.03em;color:var(--brass)}
      .sec-item-val{font-family:var(--font-mono);font-size:1.05rem;color:var(--ivory)}
      @media(max-width:640px){.dash-secondary-strip{flex-direction:column}.sec-item{border-left:none!important;padding-left:0!important;border-top:1px solid var(--border);padding-top:0.7rem}.sec-item:first-child{border-top:none;padding-top:0}}

      .dash-shortcuts-row{display:flex;gap:1rem;overflow-x:auto;padding-bottom:0.2rem;margin-bottom:1.8rem}
      .shortcut-card{flex:1;min-width:160px;background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius);padding:1.3rem 1.3rem;text-decoration:none;display:flex;flex-direction:column;gap:0.7rem;transition:border-color 0.2s,transform 0.15s}
      .shortcut-card:hover{border-color:var(--border-brass);transform:translateY(-2px)}
      .shortcut-card svg{width:22px;height:22px;color:var(--brass)}
      .shortcut-card-label{font-family:var(--font-label);font-size:0.82rem;color:var(--ivory);font-weight:600}
      .shortcut-card-sub{font-family:var(--font-mono);font-size:0.62rem;color:var(--ivory-faint)}

      /* ══════════════════════════════════════════════
         DASHBOARD JAKO LANDING PAGE — jeden obří moment,
         zbytek klidný a bez rámečků. Karty přežívají jen
         tam, kde je věc samostatný klepnutelný objekt.
         ══════════════════════════════════════════════ */
      .dash-statement{position:relative;overflow:hidden;background:linear-gradient(135deg,var(--oxblood),var(--seal-deep));border-radius:var(--radius-lg);padding:3.4rem 2.8rem;margin-bottom:2.2rem;position:relative;overflow:hidden}
      .dash-statement-eyebrow{font-family:var(--font-label);font-size:0.7rem;letter-spacing:0.06em;text-transform:uppercase;color:rgba(245,239,230,0.55);margin-bottom:1.1rem}
      .dash-statement-text{font-family:var(--font-display);font-style:italic;font-weight:600;font-size:clamp(1.7rem,3.2vw,2.7rem);color:var(--ivory);line-height:1.3;max-width:920px}
      .dash-statement-text strong{color:var(--brass-bright);font-style:normal}
      .dash-statement-link{margin-top:1.5rem;display:inline-flex;align-items:center;gap:0.4rem;font-family:var(--font-label);font-size:0.78rem;color:var(--ivory);border-bottom:1px solid rgba(245,239,230,0.35);padding-bottom:2px;text-decoration:none;transition:border-color 0.2s}
      .dash-statement-link:hover{border-color:var(--brass-bright);color:var(--brass-bright)}

      .dash-numbers-row{display:flex;gap:0;margin-bottom:2.2rem;flex-wrap:wrap}
      .dash-number{flex:1;min-width:150px;padding:0 1.7rem}
      .dash-number:first-child{padding-left:0}
      .dash-number+.dash-number{border-left:1px solid var(--border)}
      .dash-number-label{font-family:var(--font-label);font-size:0.66rem;letter-spacing:0.03em;text-transform:uppercase;color:var(--ivory-faint);margin-bottom:0.55rem}
      .dash-number-val{font-family:var(--font-display);font-weight:700;font-size:1.85rem;color:var(--ivory)}
      @media(max-width:640px){.dash-numbers-row{flex-direction:column;gap:1rem}.dash-number{border-left:none!important;padding-left:0!important;border-top:1px solid var(--border);padding-top:1rem}.dash-number:first-child{border-top:none;padding-top:0}}

      .dash-giant-links{display:flex;flex-wrap:wrap;column-gap:2.6rem;row-gap:0.8rem;margin-bottom:2.4rem;border-top:1px solid var(--border);border-bottom:1px solid var(--border);padding:1.7rem 0}
      .dash-giant-link{font-family:var(--font-display);font-weight:600;font-size:clamp(1.4rem,2.6vw,2rem);color:var(--ivory-dim);text-decoration:none;transition:color 0.2s;line-height:1.3}
      .dash-giant-link:hover{color:var(--oxblood-bright)}
      .dash-giant-link .sub{display:block;font-family:var(--font-mono);font-size:0.58rem;color:var(--ivory-faint);text-transform:uppercase;letter-spacing:0.04em;margin-top:0.25rem}

      .dash-section-label{font-family:var(--font-label);font-size:0.7rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--brass);margin-bottom:1.1rem}
      .dash-editorial-row{display:grid;grid-template-columns:56px 1fr auto;gap:1.2rem;padding:1rem 0;border-bottom:1px solid var(--border);align-items:baseline}
      .dash-editorial-row:first-child{border-top:1px solid var(--border)}

      .quiet-timeline{display:flex;flex-direction:column}
      .qt-row{display:grid;grid-template-columns:56px 1fr auto;gap:1rem;padding:0.85rem 0;border-bottom:1px solid var(--border);align-items:start}
      .qt-row:last-child{border-bottom:none}
      .qt-time{font-family:var(--font-mono);font-size:0.72rem;color:var(--ivory-faint);padding-top:0.1rem}
      .qt-main{min-width:0}
      .qt-title{font-family:var(--font-label);font-size:0.7rem;letter-spacing:0.04em;color:var(--ivory);margin-bottom:0.2rem}
      .qt-sub{font-family:var(--font-body);font-size:0.76rem;color:var(--ivory-faint);font-weight:300}
      .qt-amount{font-family:var(--font-mono);font-size:0.8rem;white-space:nowrap;padding-top:0.1rem}
      .qt-amount.pos{color:#7CC79A}
      .qt-amount.neg{color:var(--oxblood-bright)}

      .nav-card{display:block;background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius);padding:1.4rem 1.5rem;text-decoration:none;transition:border-color 0.2s,transform 0.15s}
      .nav-card:hover{border-color:var(--border-brass)}
      .nav-card-cat{font-family:var(--font-label);font-size:0.52rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--brass);margin-bottom:0.5rem}
      .nav-card-title{font-family:var(--font-display);font-size:1.15rem;color:var(--ivory);margin-bottom:0.4rem}
      .nav-card-desc{font-family:var(--font-body);font-size:0.78rem;color:var(--ivory-faint);line-height:1.6;font-weight:300}

      .cat-pill{display:inline-flex;align-items:center;gap:0.4rem;font-family:var(--font-label);font-size:0.5rem;letter-spacing:0.04em;text-transform:uppercase;padding:0.18rem 0.5rem 0.18rem 0.4rem;border:1px solid var(--border)}
      .cat-pill::before{content:'';width:5px;height:5px;border-radius:50%}
      .cat-pill.dulezite::before{background:var(--oxblood-bright)}
      .cat-pill.personalni::before{background:var(--brass-bright)}
      .cat-pill.provozni::before{background:#6FA8C9}
      .cat-pill.ostatni::before{background:var(--ivory-faint)}

      .badge-tile{background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius);padding:1.1rem 1rem;text-align:center;transition:border-color 0.2s,transform 0.15s}
      .badge-tile.earned{border-color:var(--border-brass)}
      .badge-tile.locked{opacity:0.35}
      .badge-tile-icon{font-size:1.4rem;margin-bottom:0.5rem}
      .badge-tile-label{font-family:var(--font-label);font-size:0.56rem;letter-spacing:0.04em;color:var(--ivory)}
      .badge-tile-cat{font-family:var(--font-mono);font-size:0.48rem;color:var(--ivory-faint);margin-top:0.3rem;text-transform:uppercase}

      .ledger-loading{display:flex;align-items:center;gap:0.6rem;color:var(--ivory-dim);font-family:var(--font-mono);font-size:0.78rem;padding:0.4rem 0}
      .ledger-loading::before{content:'';width:6px;height:6px;flex-shrink:0;background:var(--oxblood-bright);animation:ledgerPulse 1.3s ease-in-out infinite}
      @keyframes ledgerPulse{0%,100%{opacity:0.5}50%{opacity:1}}
      .ledger-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.8rem;padding:2.2rem 1.5rem;text-align:center}
      .ledger-empty svg{width:56px;height:42px;opacity:0.3;flex-shrink:0}
      .ledger-empty-text{font-family:var(--font-mono);font-size:0.74rem;color:var(--ivory-faint)}
      .ledger-empty.compact{padding:1rem 0.5rem;gap:0.5rem}
      .ledger-empty.compact svg{width:36px;height:27px}

      .folio-rule{height:1px;background:var(--border);margin:2.2rem 0}
      .folio-rule.tight{margin:1.2rem 0}
      .folio-label{font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.06em;text-transform:uppercase;color:var(--brass);font-weight:500;display:flex;align-items:center;gap:0.8em}
      .folio-label::after{content:'';flex:1;height:1px;background:var(--border);margin-top:1px}

      .modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:1000;display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transition:opacity 0.25s;backdrop-filter:blur(8px)}
      .modal-overlay.open{opacity:1;pointer-events:all}
      .modal-box{background:var(--panel2);border:1px solid var(--border);border-top:1.5px solid var(--oxblood-bright);padding:2.2rem;max-width:420px;width:90%;box-shadow:var(--shadow)}
      .modal-title{font-family:var(--font-display);font-size:1.15rem;font-weight:600;margin-bottom:0.5rem;color:var(--ivory)}
      .modal-subtitle{font-size:0.8rem;color:var(--ivory-dim);line-height:1.6;margin-bottom:1.5rem}
      .modal-detail{background:var(--panel3);border:1px solid var(--border);padding:0.8rem 1rem;margin-bottom:1.4rem;font-size:0.78rem;color:var(--ivory-dim);display:grid;grid-template-columns:auto 1fr;gap:0.3rem 1rem}
      .modal-detail dt{font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.04em;text-transform:uppercase;color:var(--brass)}
      .modal-detail dd{color:var(--ivory)}
      .modal-actions{display:flex;gap:0.6rem}
      .modal-btn-cancel{flex:1;padding:0.7rem;background:transparent;border:1px solid var(--border-brass);color:var(--ivory-faint);font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.04em;text-transform:uppercase;cursor:pointer}
      .modal-btn-confirm{flex:2;padding:0.7rem;background:var(--oxblood-bright);color:var(--noir);border:1px solid var(--oxblood-bright);font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.04em;text-transform:uppercase;font-weight:600;cursor:pointer}
      .modal-box.stamped{opacity:0.7}
      .seal-stamp{display:none}

      #rank-timeline{position:relative;padding-left:0.4rem}
      .rank-item{display:flex;gap:1.4rem;align-items:flex-start;padding:1.1rem 1.3rem;margin-bottom:0.9rem;background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius);position:relative;transition:border-color 0.2s,transform 0.15s}
      .rank-item:hover{border-color:var(--border-brass);transform:translateX(3px)}
      .rank-item:last-child{margin-bottom:0}
      .rank-num{font-family:var(--font-display);font-size:1.05rem;font-weight:600;color:var(--brass);min-width:2.9rem;height:2.9rem;flex-shrink:0;border:1px solid var(--border-brass);border-radius:50%;background:var(--panel3);display:flex;align-items:center;justify-content:center;z-index:1}
      .rank-item.founder .rank-num{color:var(--oxblood-bright);border-color:var(--border-oxblood);background:var(--oxblood-faint)}
      .rank-info h3{font-family:var(--font-display);font-size:1.1rem;color:var(--ivory);margin-bottom:0.2rem}
      .rank-info .rank-member{font-family:var(--font-label);font-size:0.72rem;color:var(--brass-bright);margin-bottom:0.4rem;font-weight:600}
      .rank-info p{font-family:var(--font-body);font-size:0.85rem;color:var(--ivory-dim);line-height:1.65}
      .rank-rights{margin-top:0.7rem;display:flex;flex-wrap:wrap;gap:0.4rem}
      .rank-right-tag{font-family:var(--font-label);font-size:0.62rem;letter-spacing:0.02em;padding:0.24rem 0.65rem;border:1px solid var(--border);border-radius:999px;color:var(--ivory-dim)}

      .stats-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:1.4rem}
      .stat-card{background:var(--panel2);border:1px solid var(--border);padding:1.5rem}
      .stat-card-header{display:flex;justify-content:space-between;margin-bottom:1rem;padding-bottom:0.8rem;border-bottom:1px solid var(--border)}
      .stat-card-name{font-family:var(--font-display);font-size:1.05rem;color:var(--ivory)}
      .stat-row{display:flex;justify-content:space-between;font-size:0.82rem;padding:0.3rem 0;color:var(--ivory-dim)}
      .stat-row strong{color:var(--ivory);font-weight:500}
      .stat-section-label{font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--brass);margin-top:0.8rem;margin-bottom:0.3rem;padding-top:0.6rem;border-top:1px solid var(--border)}

      .upload-zone{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.5rem;background:var(--panel3);border:1px dashed var(--border-brass);cursor:pointer;color:var(--ivory-faint);overflow:hidden;text-align:center}
      .upload-zone:hover{border-color:var(--brass);color:var(--ivory-dim)}
      .upload-zone svg{width:22px;height:22px;opacity:0.55}
      .upload-preview{position:absolute;inset:0;width:100%;height:100%}
      .upload-zone.has-image svg,.upload-zone.has-image .upload-zone-text{display:none}
      .upload-clear{position:absolute;top:0.3rem;right:0.3rem;z-index:2;width:20px;height:20px;background:rgba(0,0,0,0.6);color:var(--ivory);border:1px solid var(--border);cursor:pointer;display:none;align-items:center;justify-content:center;font-size:0.6rem}
      .upload-zone.has-image .upload-clear{display:flex}

      @media(max-width:768px){main{padding:1.4rem 1rem}.page-header{flex-direction:column;align-items:flex-start;gap:0.7rem}.form-row{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,1fr)}}
      @media(max-width:640px){.dash-shortcuts-row{flex-wrap:wrap}.shortcut-card{min-width:130px}}

      .skeleton{background:linear-gradient(90deg,var(--panel3) 25%,var(--panel4) 50%,var(--panel3) 75%);background-size:200% 100%;animation:skeletonShine 1.4s ease-in-out infinite}
      @keyframes skeletonShine{0%{background-position:200% 0}100%{background-position:-200% 0}}
      .skeleton-line{height:0.85rem;margin:0.45rem 0;border-radius:2px}
      .skeleton-row{display:flex;gap:0.8rem;padding:0.6rem 0;border-bottom:1px solid var(--border)}

      tr.rank-elite td{border-left:2px solid var(--brass-bright)}
      tr.rank-elite td:first-child{padding-left:calc(0.9rem - 2px)}
      .rank-elite-tag{font-family:var(--font-label);font-size:0.46rem;letter-spacing:0.06em;color:var(--brass-bright);border:1px solid var(--border-brass);padding:0.03rem 0.32rem;margin-left:0.35rem;text-transform:uppercase}

      /* ══════════════════════════════════════════════
         COMPATIBILITY LAYER — classes relied on by pages
         that keep their own markup as-is (Galerie, Trading
         karta, Blackbook, Evelyn widget) plus dash-widget
         used by the new Dashboard/History pages.
         ══════════════════════════════════════════════ */
      .quick-btn{display:inline-flex;align-items:center;gap:0.4rem;padding:0.55rem 1rem;background:transparent;border:1px solid var(--border-brass);color:var(--ivory-dim);font-family:var(--font-label);font-size:0.56rem;letter-spacing:0.04em;text-transform:uppercase;font-weight:500;text-decoration:none;transition:border-color .2s,color .2s;cursor:pointer}
      .quick-btn:hover{border-color:var(--brass);color:var(--brass-bright)}
      .quick-btn.primary{border-color:var(--oxblood-bright);color:var(--ivory)}
      .quick-btn.primary:hover{background:var(--oxblood-bright);color:var(--noir)}

      .dash-widget{background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius);padding:1.4rem 1.5rem}
      .dash-widget-title{font-family:var(--font-label);font-size:0.56rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--brass);margin-bottom:1rem;display:flex;align-items:center;justify-content:space-between}
      .dash-notice-card{background:var(--panel2);border:1px solid var(--border);border-left:2px solid var(--oxblood-bright);padding:1.4rem 1.5rem}
      .dash-notice-eyebrow{font-family:var(--font-label);font-size:0.52rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--brass);margin-bottom:0.6rem}
      .dash-notice-title{font-family:var(--font-display);font-size:1.05rem;color:var(--ivory);margin-bottom:0.5rem}
      .dash-notice-text{font-family:var(--font-body);font-size:0.8rem;color:var(--ivory-dim);line-height:1.6;font-weight:300}
      .dash-notice-btn{display:inline-flex;align-items:center;gap:0.4rem;margin-top:0.9rem;font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.04em;text-transform:uppercase;color:var(--brass-bright);text-decoration:none}

      .gal-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:1.3rem}
      .gal-item{background:var(--panel2);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;position:relative;transition:border-color 0.2s,transform 0.15s;cursor:pointer}
      .gal-item:hover{border-color:var(--border-brass);transform:translateY(-3px)}
      .gal-item .gal-img-wrap{overflow:hidden;aspect-ratio:4/3}
      .gal-item img{width:100%;height:100%;object-fit:cover;display:block;transition:transform 0.35s ease}
      .gal-item:hover img{transform:scale(1.06)}
      .gal-caption{padding:0.8rem 1rem 0.2rem;font-size:0.86rem;color:var(--ivory-dim)}
      .gal-meta{font-family:var(--font-mono);font-size:0.62rem;color:var(--ivory-faint);padding:0 1rem 0.8rem}
      .gal-del{position:absolute;top:0.6rem;right:0.6rem;background:rgba(0,0,0,0.55);color:#fff;border:none;width:28px;height:28px;border-radius:50%;cursor:pointer;z-index:2;font-size:0.85rem;transition:background 0.15s}
      .gal-del:hover{background:var(--oxblood-bright)}

      /* ── LIGHTBOX — plné prohlížení fotky přes celou obrazovku ── */
      .gal-lightbox{position:fixed;inset:0;background:rgba(6,9,4,0.92);z-index:998;display:none;align-items:center;justify-content:center;padding:3rem 1.5rem;flex-direction:column}
      .gal-lightbox.open{display:flex}
      .gal-lightbox img{max-width:min(90vw,1100px);max-height:70vh;object-fit:contain;border-radius:var(--radius);box-shadow:var(--shadow)}
      .gal-lightbox-caption{color:var(--ivory);font-family:var(--font-body);font-size:0.95rem;margin-top:1.1rem;text-align:center;max-width:640px}
      .gal-lightbox-meta{color:var(--ivory-faint);font-family:var(--font-mono);font-size:0.7rem;margin-top:0.4rem}
      .gal-lightbox-close{position:absolute;top:1.4rem;right:1.6rem;background:none;border:1px solid var(--border-brass);color:var(--ivory);width:38px;height:38px;border-radius:50%;font-size:1.1rem;cursor:pointer}
      .gal-lightbox-nav{position:absolute;top:50%;transform:translateY(-50%);background:none;border:1px solid var(--border-brass);color:var(--ivory);width:44px;height:44px;border-radius:50%;font-size:1.3rem;cursor:pointer;transition:background 0.15s}
      .gal-lightbox-nav:hover{background:var(--brass-faint)}
      .gal-lightbox-prev{left:1.6rem}
      .gal-lightbox-next{right:1.6rem}
      @media(max-width:640px){.gal-lightbox-nav{width:36px;height:36px}.gal-lightbox-prev{left:0.6rem}.gal-lightbox-next{right:0.6rem}}

      .trading-card{max-width:400px;margin:0 auto;background:var(--panel2);border:1px solid var(--border-brass);border-radius:var(--radius-lg);position:relative;overflow:hidden}
      .tc-header{background:var(--oxblood);padding:2rem 1.4rem 1.6rem;text-align:center;position:relative}
      .tc-avatar{width:112px;height:112px;border-radius:50%;border:2px solid var(--brass-bright);object-fit:cover;background:var(--panel3);margin:0 auto 0.8rem;display:block}
      .tc-name{font-family:var(--font-display);font-weight:600;font-size:1.35rem;color:var(--ivory)}
      .tc-discord{font-family:var(--font-mono);font-size:0.68rem;color:var(--ivory-dim);margin-top:0.25rem}
      .tc-body{padding:1.5rem 1.5rem 1.7rem}
      .tc-stat{display:flex;justify-content:space-between;padding:0.5rem 0;border-bottom:1px solid var(--border);font-size:0.82rem}
      .tc-badges{display:flex;flex-wrap:wrap;gap:0.4rem;margin-top:0.8rem}
      .tc-badge{display:flex;align-items:center;font-family:var(--font-label);font-size:0.54rem;padding:0.28rem 0.6rem;border:1px solid var(--border-brass);color:var(--brass-bright)}
      .tc-badge-icon{margin-right:0.3rem}
      .tc-foil-shine{display:none} /* redesign drops the foil-shine animation, kept as no-op so old markup doesn't error */
      .trading-card.card-foil-gold{border-color:var(--brass-bright)}
      .trading-card.card-foil-silver{border-color:#B7ACA0}

      .folio-spread{display:grid;grid-template-columns:1fr 260px;gap:2.2rem;align-items:start}
      .folio-panel + .folio-panel{margin-top:1.6rem}
      .marginalia{font-family:var(--font-mono);font-size:0.64rem;color:var(--ivory-faint);line-height:1.8;border-left:1px solid var(--border);padding-left:0.9rem}
      .marginalia .m-line{display:flex;justify-content:space-between;gap:1rem;padding:0.25rem 0;border-bottom:1px solid var(--border)}
      .marginalia .m-line .m-val{color:var(--ivory)}
      .manifest-row{display:flex;align-items:baseline;gap:0.5rem;padding:0.7rem 0;border-bottom:1px solid var(--border);font-size:0.86rem}
      .manifest-row .mr-name{color:var(--ivory);font-family:var(--font-display);flex-shrink:0}
      .manifest-row .mr-dots{flex:1;border-bottom:1px dotted var(--border-hover);transform:translateY(-0.3em)}
      .manifest-row .mr-val{font-family:var(--font-mono);color:var(--ivory-dim);font-size:0.78rem}
      .manifest-col-head{display:flex;justify-content:space-between;margin-bottom:0.7rem;padding-bottom:0.6rem;border-bottom:1px solid var(--border)}
      .manifest-col-title{font-family:var(--font-display);font-size:1rem;color:var(--ivory)}
      .manifest-col-count{font-family:var(--font-mono);font-size:0.7rem;color:var(--ivory-faint)}
      .manifest-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 2rem}

      .ledger-bar-row{display:grid;grid-template-columns:1fr 2.6fr auto;gap:1rem;align-items:baseline;padding:0.5rem 0;border-bottom:1px solid var(--border)}
      .ledger-bar-name{font-family:var(--font-display);font-size:0.86rem;color:var(--ivory);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ledger-bar-track{position:relative;height:1px;background:var(--border);align-self:center}
      .ledger-bar-fill{position:absolute;top:-1.5px;bottom:-1.5px;left:0;background:var(--oxblood-bright)}
      .ledger-bar-val{font-family:var(--font-mono);font-size:0.76rem;color:var(--ivory);text-align:right}

      .recommendation{display:flex;gap:0.9rem;padding:0.8rem 0;border-bottom:1px solid var(--border)}
      .recommendation-mark{font-family:var(--font-display);font-weight:700;width:1.5rem;height:1.5rem;display:flex;align-items:center;justify-content:center;border:1px solid currentColor;flex-shrink:0}
      .recommendation-cat{font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:0.25rem}
      .recommendation-text{font-size:0.82rem;color:var(--ivory);line-height:1.6}

      .report-figures{display:grid;grid-template-columns:repeat(4,1fr);gap:0;border-top:1px solid var(--border);border-bottom:1px solid var(--border);margin:1.4rem 0 2rem}
      .report-figure{padding:1.1rem 1.3rem;border-left:1px solid var(--border)}
      .report-figure:first-child{border-left:none}
      .report-figure-label{font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.05em;text-transform:uppercase;color:var(--brass);margin-bottom:0.5rem}
      .report-figure-net{font-family:var(--font-display);font-weight:600;font-size:1.35rem;line-height:1;margin-bottom:0.5rem}
      .report-figure-line{display:flex;justify-content:space-between;font-size:0.68rem;color:var(--ivory-dim);padding:0.1rem 0;font-family:var(--font-mono)}

      .cont-grid{display:grid;grid-template-columns:1fr 1fr;gap:1.6rem}
      @media(max-width:980px){.cont-grid{grid-template-columns:1fr}.folio-spread{grid-template-columns:1fr}.manifest-grid{grid-template-columns:1fr}}
      .cont-col-title{font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.05em;text-transform:uppercase;font-weight:600;margin-bottom:0.9rem;padding-bottom:0.6rem;border-bottom:1px solid var(--border)}
      .cont-entry{position:relative;background:var(--panel2);border:1px solid var(--border);padding:1rem 1.2rem;margin-bottom:0.8rem}
      .cont-entry.settled{opacity:0.55}
      .cont-entry-row{display:flex;justify-content:space-between;gap:1rem;margin-bottom:0.3rem}
      .cont-entry-who{font-family:var(--font-display);font-size:0.98rem;color:var(--ivory)}
      .cont-entry-amount{font-family:var(--font-mono);font-size:0.86rem}
      .cont-entry-reason{font-family:var(--font-body);font-size:0.78rem;color:var(--ivory-dim);margin-bottom:0.4rem;font-weight:300}
      .cont-entry-meta{display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:0.6rem;color:var(--ivory-faint)}
      .cont-entry-actions{margin-top:0.6rem;display:flex;gap:0.5rem}
      .cont-seal{display:none}
      .cont-btn-settle{padding:0.35rem 0.8rem;background:transparent;border:1px solid var(--border-brass);color:var(--ivory-dim);font-family:var(--font-label);font-size:0.5rem;letter-spacing:0.08em;text-transform:uppercase;cursor:pointer}
      .cont-btn-del{padding:0.35rem 0.6rem;background:transparent;border:1px solid var(--border-oxblood);color:var(--oxblood-bright);font-family:var(--font-label);font-size:0.5rem;cursor:pointer}

      .evelyn-widget{position:relative;display:flex;align-items:center;gap:0.5rem;cursor:pointer}
      .evelyn-portrait{width:26px;height:26px;border-radius:50%;border:1px solid var(--border-brass);object-fit:cover;background:var(--panel3);flex-shrink:0}
      .evelyn-bubble{display:none}
      .evelyn-ping{position:absolute;top:-2px;right:-2px;width:8px;height:8px;border-radius:50%;background:var(--oxblood-bright);border:1.5px solid var(--noir);opacity:0}
      .evelyn-ping.show{opacity:1}
      .evelyn-letter{position:fixed;top:calc(var(--nav-h) + 8px);right:1.4rem;z-index:250;width:min(360px,92vw);background:var(--panel2);border:1px solid var(--border);border-top:1.5px solid var(--oxblood-bright);opacity:0;transform:translateY(-8px);pointer-events:none;transition:opacity 0.25s,transform 0.25s}
      .evelyn-letter.show{opacity:1;transform:translateY(0);pointer-events:all}
      .evelyn-letter-head{display:flex;align-items:center;justify-content:space-between;gap:0.6rem;padding:0.7rem 0.9rem;border-bottom:1px solid var(--border)}
      .evelyn-letter-from{font-family:var(--font-label);font-size:0.56rem;letter-spacing:0.08em;text-transform:uppercase;color:var(--brass-bright)}
      .evelyn-letter-body{padding:1rem 1.1rem 1.1rem;max-height:58vh;overflow-y:auto}
      .evelyn-chat-row{display:flex;gap:0.5rem;padding:0.7rem 0.9rem;border-top:1px solid var(--border-brass)}
      .evelyn-chat-row input{flex:1;background:var(--input-bg);border:1px solid var(--border);color:var(--ivory);font-family:var(--font-body);font-size:0.8rem;padding:0.45rem 0.7rem}
      .evelyn-chat-row input:focus{outline:none;border-color:var(--brass)}
      .evelyn-chat-row button{flex:0 0 auto;width:34px;background:var(--oxblood);color:var(--ivory);border:1px solid var(--oxblood);cursor:pointer;font-size:0.85rem}
      .evelyn-chat-row button:disabled{opacity:0.5;cursor:default}
      .evelyn-qa{margin-top:0.9rem;padding-top:0.8rem;border-top:1px solid var(--border)}
      .evelyn-qa-q{font-family:var(--font-mono);font-size:0.7rem;color:var(--ivory-faint);margin-bottom:0.3rem}
      .evelyn-qa-a{font-family:var(--font-body);font-size:0.82rem;color:var(--ivory-dim);line-height:1.6;font-weight:300}
      @media(max-width:880px){.evelyn-letter{right:1rem;left:1rem;width:auto}}

      /* ── DARKCHAT — plovoucí bublina + panel na každé stránce ── */
      .dc-bubble{position:fixed;bottom:1.5rem;right:1.5rem;width:52px;height:52px;border-radius:50%;background:var(--oxblood);border:1px solid var(--oxblood-bright);color:var(--ivory);display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:400;box-shadow:0 4px 16px rgba(0,0,0,0.45);transition:transform 0.15s}
      .dc-bubble:hover{transform:scale(1.06)}
      .dc-bubble svg{width:24px;height:24px}
      .dc-bubble-badge{position:absolute;top:-3px;right:-3px;background:var(--brass-bright);color:#1a1108;font-family:var(--font-mono);font-weight:700;font-size:0.62rem;min-width:18px;height:18px;border-radius:9px;display:flex;align-items:center;justify-content:center;padding:0 4px;border:1.5px solid var(--noir)}
      .dc-panel{position:fixed;bottom:5.6rem;right:1.5rem;width:340px;max-width:calc(100vw - 2rem);height:460px;max-height:70vh;background:var(--panel2);border:1px solid var(--border-brass);display:flex;flex-direction:column;z-index:400;box-shadow:0 10px 36px rgba(0,0,0,0.55);opacity:0;pointer-events:none;transform:translateY(14px);transition:opacity 0.2s,transform 0.2s}
      .dc-panel.open{opacity:1;pointer-events:all;transform:translateY(0)}
      .dc-panel-head{display:flex;justify-content:space-between;align-items:center;padding:0.8rem 1rem;border-bottom:1px solid var(--border-brass);font-family:var(--font-label);font-size:0.62rem;letter-spacing:0.04em;text-transform:uppercase;color:var(--brass-bright)}
      .dc-panel-head button{background:none;border:none;color:var(--ivory-faint);cursor:pointer;font-size:0.85rem}
      .dc-panel-head button:hover{color:var(--ivory)}
      .dc-panel-log{flex:1;overflow-y:auto;padding:0.9rem 1rem;display:flex;flex-direction:column;gap:0.7rem}
      .dc-msg{max-width:85%}
      .dc-msg.me{align-self:flex-end;text-align:right}
      .dc-msg-meta{font-family:var(--font-mono);font-size:0.56rem;color:var(--ivory-faint);margin-bottom:0.2rem}
      .dc-msg-bubble{display:inline-block;background:var(--panel3);border:1px solid var(--border);padding:0.5rem 0.7rem;font-family:var(--font-body);font-size:0.8rem;color:var(--ivory-dim);line-height:1.5;text-align:left;font-weight:300}
      .dc-msg.me .dc-msg-bubble{background:var(--oxblood-faint);border-color:var(--border-oxblood);color:var(--ivory)}
      .dc-msg-bubble strong{color:var(--ivory);font-weight:600}
      .dc-msg-bubble em{font-style:italic}
      .dc-msg-bubble u{text-decoration:underline}
      .dc-msg-bubble code{font-family:var(--font-mono);font-size:0.82em;background:rgba(0,0,0,0.25);padding:0.05rem 0.35rem}
      .dc-msg-bubble .mention{color:var(--brass-bright);font-weight:600}
      .dc-panel-input-row{display:flex;gap:0.5rem;padding:0.7rem 0.8rem;border-top:1px solid var(--border-brass)}
      .dc-panel-input-row textarea{flex:1;resize:none;min-height:2.1rem;max-height:70px;background:var(--input-bg);border:1px solid var(--border);color:var(--ivory);font-family:var(--font-body);font-size:0.8rem;padding:0.4rem 0.6rem}
      .dc-panel-input-row textarea:focus{outline:none;border-color:var(--brass)}
      .dc-panel-send-btn{flex:0 0 auto;width:36px;background:var(--oxblood);color:var(--ivory);border:1px solid var(--oxblood);cursor:pointer;font-size:0.9rem}
      .dc-panel-send-btn:disabled{opacity:0.5;cursor:default}
      @media(max-width:480px){.dc-panel{right:0.6rem;left:0.6rem;width:auto;bottom:5.2rem}.dc-bubble{right:1rem;bottom:1rem}}

      .profil-tab-panel{display:none}
      .profil-tab-panel.active{display:block;animation:fadeReveal 0.3s ease-out 1}
      .report-nav{display:flex;flex-wrap:wrap;gap:0 1.8rem;margin-bottom:0.4rem;border-bottom:1px solid var(--border)}
      .report-nav-item{font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.04em;text-transform:uppercase;color:var(--ivory-faint);padding:0.65rem 0;cursor:pointer;background:none;border:none;border-bottom:1.5px solid transparent;transition:color 0.2s,border-color 0.2s;white-space:nowrap}
      .report-nav-item.active{color:var(--brass-bright);border-bottom-color:var(--oxblood-bright)}
      .report-section{display:none}
      .report-section.active{display:block;animation:fadeReveal 0.3s ease-out 1}

      /* ── v9: rodinný salon. Caledonia = lesní zeleň, Obsidian = kůže a mahagon ── */
      :root,body,body:not(.light){
        --font-display:'EB Garamond',Georgia,serif!important;--font-body:'EB Garamond',Georgia,serif!important;
        --font-label:'EB Garamond',Georgia,serif!important;--font-mono:'EB Garamond',Georgia,serif!important;
      }
      body:not(.light){--bg:var(--noir);--bg-soft:var(--panel);--bg-card:var(--panel2);--bg-card2:var(--panel3);--seal:var(--oxblood);--gold:var(--brass);--text:var(--ivory);--text-dim:var(--ivory-dim);--text-muted:var(--ivory-faint);
        --noir:#0B0D0B!important;--panel:#0F1612!important;--panel2:#131B16!important;--panel3:#1A241D!important;--panel4:#232F26!important;
        --oxblood:#2F4A38!important;--oxblood-bright:#D4AF78!important;--oxblood-faint:rgba(212,175,120,.11)!important;
        --brass:#B8915A!important;--brass-bright:#DDBB86!important;--ivory:#EFE6D6!important;--ivory-dim:#CBBFAB!important;--ivory-faint:#B0A38B!important;
        --border:rgba(184,145,90,.28)!important;--border-hover:rgba(221,187,134,.65)!important;--border-brass:rgba(184,145,90,.45)!important;
        --radius-sm:3px!important;--radius:6px!important;--radius-lg:8px!important;--hero:url('/hero-legal.jpg');
      }
      body[data-scope=illegal]:not(.light){
        --panel:#17100D!important;--panel2:#1C1310!important;--panel3:#261A15!important;--panel4:#31221B!important;
        --oxblood:#5A1F1C!important;--hero:url('/hero-illegal.jpg');
      }
      html body{font-size:16.5px;font-weight:400}
      body:not(.light),body[data-scope]:not(.light){background:#0B0A09!important}
      body:not(.light)::before,body[data-scope=illegal]:not(.light)::before{z-index:-1;background:
        linear-gradient(112deg,transparent 31%,rgba(190,170,140,.09) 31.15%,transparent 31.5%),
        linear-gradient(64deg,transparent 57%,rgba(190,170,140,.07) 57.12%,transparent 57.4%),
        linear-gradient(148deg,transparent 72%,rgba(184,145,90,.11) 72.1%,transparent 72.35%),
        radial-gradient(ellipse at 70% 0,var(--panel3),transparent 60%)!important}
      body .app-sidebar{background:linear-gradient(180deg,var(--panel2),var(--noir));border-right:1px solid var(--border-brass)}
      body .sb-brand-name{font-size:1.35rem;letter-spacing:.14em;font-weight:500;text-transform:uppercase}
      body .app-sidebar .sb-link{font-size:1.02rem;border-left:2px solid transparent}
      body .app-sidebar .sb-link.active{background:linear-gradient(90deg,var(--oxblood-faint),transparent);border-left-color:var(--brass-bright);color:var(--ivory)}
      body .page-header{position:relative;padding:3.2rem 2.2rem;border:1px solid var(--border-brass);border-radius:var(--radius);
        background:linear-gradient(90deg,var(--panel) 25%,rgba(0,0,0,.25)),var(--hero) center/cover,var(--panel)}
      body .page-title{font-family:var(--font-display);font-style:normal;font-weight:400;font-size:clamp(2.2rem,4.5vw,3.6rem);letter-spacing:0}
      body .page-title::after{content:'';display:block;width:64px;height:1px;margin-top:.9rem;background:var(--brass)}
      body .card,body .nav-card,body .dash-stat-card,body .modal-box{clip-path:none;border:1px solid var(--border);border-radius:var(--radius)}

      /* Vklad / výběr: nepřehlédnutelné */
      body .typ-btn{font-size:1.15rem;padding:1rem;font-weight:600;border-width:2px;opacity:.55}
      body .typ-btn.active-vklad,body .typ-btn.active-vyber{opacity:1;color:#fff;border-color:#fff}
      body .typ-btn.active-vklad{background:#1F7A45}
      body .typ-btn.active-vyber{background:#A32A22}
      body .typ-btn.active-vklad::before,body .typ-btn.active-vyber::before{content:'✓ '}
      body [data-mode]{color:#fff!important;border-color:#fff!important;font-size:1.1rem}
      body [data-mode=vklad]{background:#1F7A45!important}
      body [data-mode=vyber]{background:#A32A22!important}
      body [data-mode=vklad]::after{content:' — VKLAD do skladu'}
      body [data-mode=vyber]::after{content:' — VÝBĚR ze skladu'}
      .hodnota{margin-top:1.2rem;border:1px solid var(--border-brass);border-radius:var(--radius);padding:.8rem 1rem;background:var(--panel3)}
      .hodnota div{display:flex;justify-content:space-between;gap:1rem;padding:.25rem 0}
      .hodnota div:last-child{border-top:1px solid var(--border-brass);color:var(--brass-bright);font-size:1.25rem}

      /* Garáž a nemovitosti: katalog rodinného majetku */
      body .garage-grid,body .nem-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:1.8rem}
      body .car-card,body .nem-card{position:relative;overflow:hidden;padding:7px;background:var(--panel2);border:1px solid var(--border-brass);border-radius:4px;box-shadow:0 22px 44px rgba(0,0,0,.5);transition:border-color .25s}
      body .car-card::after,body .nem-card::after{content:'';position:absolute;inset:3px;border:1px solid var(--border);pointer-events:none}
      body .car-card:hover,body .nem-card:hover{border-color:var(--brass-bright)}
      body .car-photo,body .car-photo-empty,body .nem-photo,body .nem-photo-empty{width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;border-radius:2px}
      body .car-body,body .nem-body{padding:1.1rem 1rem .9rem}
      body .car-name,body .nem-name{font:500 1.7rem/1.15 var(--font-display);color:var(--ivory)}
      body .car-price,body .nem-price{font-size:1.45rem;color:var(--brass-bright);border-top:1px solid var(--border);padding-top:.6rem;margin-top:.6rem}
      body .car-plate,body .nem-postal{display:inline-block;border:1px solid var(--border-brass);padding:.1rem .7rem;letter-spacing:.12em;background:var(--noir)}

      /* výkon a čitelnost */
      html body{animation:none;font-size:17.5px}
      body::after{display:none!important}
      body *{backdrop-filter:none!important}
      body .nem-postal,body .car-plate{color:#F3E7CF!important;background:#000!important;opacity:1}

      /* úvodní stránka podle předlohy */
      body .dash-hero,body .salon-hero{min-height:380px;border:1px solid var(--border-brass);border-radius:var(--radius);background:linear-gradient(90deg,rgba(8,9,8,.92) 20%,rgba(8,9,8,.2)),var(--hero) center/cover,linear-gradient(120deg,var(--panel),var(--panel4))}
      body .salon-hero{display:flex;flex-direction:column;justify-content:center;padding:2.5rem}
      .salon-hero h1{font:400 clamp(2.6rem,5vw,4.4rem)/1.05 var(--font-display);max-width:12ch}
      .salon-hero p{font-style:italic;font-size:1.2rem;margin-top:1.2rem;color:var(--ivory-dim)}
      .salon-staty,.salon-dlazdice{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:1rem;margin-top:1rem}
      .salon-staty div{border:1px solid var(--border-brass);background:var(--panel2);padding:1.1rem 1.4rem;color:var(--ivory-dim)}
      .salon-staty b{display:block;font-weight:500;font-size:1.9rem;color:var(--ivory)}
      .salon-dlazdice a{display:flex;flex-direction:column;justify-content:flex-end;min-height:200px;padding:1.2rem;text-decoration:none;border:1px solid var(--border-brass);color:var(--ivory);font-size:1.45rem;background:radial-gradient(circle at 70% 20%,var(--panel4),var(--noir) 75%)}
      .salon-dlazdice a:hover{border-color:var(--brass-bright)}
      .salon-dlazdice small{font-size:.95rem;color:var(--ivory-faint)}
      body .salon-dlazdice a{background:linear-gradient(transparent 50%,rgba(0,0,0,.85)),var(--foto) center/cover,radial-gradient(circle at 70% 20%,var(--panel4),var(--noir) 75%)}
${PAGE_TRANSITION_CSS}
${REDESIGN_SHELL_CSS}
${REDESIGN_CSS}
    </style>
    <script>document.addEventListener('DOMContentLoaded',()=>{
      const mark=()=>document.querySelectorAll('.typ-btn').forEach(b=>{
        const mode=b.classList.contains('active-vklad')?'vklad':b.classList.contains('active-vyber')?'vyber':null;
        if(!mode)return;
        for(let el=b.parentElement;el&&el!==document.body;el=el.parentElement){
          const ok=[...el.querySelectorAll('button')].find(x=>/potvrdit/i.test(x.textContent));
          if(ok){if(ok.dataset.mode!==mode)ok.dataset.mode=mode;break;}
        }
      });
      mark();document.addEventListener('click',()=>setTimeout(mark,30));
      if(location.pathname!=='/sklad')return;
      const CENY={'Metamfetamin':1200,'Extáze':800};
      const usd=n=>n.toLocaleString('cs-CZ')+' $';
      const row=(a,b)=>{const d=document.createElement('div');[a,b].forEach(t=>{const s=document.createElement('span');s.textContent=t;d.append(s);});return d;};
      async function hodnoty(){
        const data=await fetch('/api/sklad/summary',{cache:'no-store'}).then(r=>r.json()).catch(()=>null);
        if(!data||!data.ok)return;
        const heads=[...document.querySelectorAll('body *')].filter(e=>!e.children.length&&e.textContent.trim().toLowerCase()==='stav skladu');
        heads.forEach(h=>{
          const col=h.parentElement;col.querySelector('.hodnota')?.remove();
          const text=col.textContent, hits=k=>Object.keys(data[k]||{}).filter(n=>text.includes(n)).length;
          const sekce=hits('weed')>hits('drogy')?'weed':hits('drogy')?'drogy':null;
          if(!sekce)return;
          let celkem=0,kusy=0;const box=document.createElement('div');box.className='hodnota';
          Object.entries(data[sekce]).filter(([,q])=>q>0).forEach(([n,q])=>{
            const cena=sekce==='weed'?150:CENY[n];kusy+=q;celkem+=(cena||0)*q;
            box.append(row(n+', '+q+' sáčků'+(cena?' × '+usd(cena):''),cena?usd(cena*q):'bez ceny'));
          });
          box.append(row('Na skladě '+kusy+' sáčků',usd(celkem)));col.append(box);
        });
      }
      hodnoty();setInterval(hodnoty,60000);
    });</script>
  `;
}

// Statistiky a dlaždice na úvodní stránce (obě sekce)
function rodinnyPrehled(dlazdice, obsidian) {
  const { CHEMKY_CENY } = require('./constants');
  return `<div class="salon-staty">
    ${obsidian ? '<div>Stav firmy Obsidian<b id="s-firma">…</b></div><div>Hodnota skladu<b id="s-sklad">…</b></div>' : '<div>Rodinný účet<b id="s-ucet">…</b></div><div>Nemovitosti<b id="s-nem">…</b></div>'}<div>Vozy v garáži<b id="s-car">…</b></div></div>
  <div class="salon-dlazdice">${dlazdice.map(d => `<a href="${d[0]}" style="--foto:url('/tile-${d[0] === '/garaz' ? 'garage' : d[0].slice(1)}.jpg')">${d[1]}<small>${d[2]}</small></a>`).join('')}</div>
  <script>(()=>{
    const nacti=(url,id,fn)=>{const el=document.getElementById(id);if(el)fetch(url).then(r=>r.json()).then(d=>{el.textContent=fn(d);}).catch(()=>{el.textContent='—';});};
    const n=v=>Number(v||0).toLocaleString('cs-CZ'), CH=${JSON.stringify(CHEMKY_CENY)};
    nacti('/api/sklad/summary','s-firma',d=>n(d.ucet.usd)+' $ · ₱'+n(d.ucet.pesos));
    nacti('/api/sklad/summary','s-sklad',d=>{
      let usd=0,pesos=0;
      Object.values(d.weed).forEach(q=>usd+=Math.max(q,0)*150);
      usd+=Math.max(d.drogy['Metamfetamin']||0,0)*1200+Math.max(d.drogy['Extáze']||0,0)*800;
      Object.entries(d.chemky).forEach(([k,q])=>{const p=CH[k];if(p&&q>0){if(p.mena==='sad')usd+=q*p.cena;else pesos+=q*p.cena;}});
      return n(usd)+' $ · ₱'+n(pesos);
    });
    const pocet=d=>(Array.isArray(d)?d:Object.values(d).find(Array.isArray)).length;
    nacti('/api/reserve-fund','s-ucet',d=>Number(d.ucetReserve.usd).toLocaleString('cs-CZ')+' $');
    nacti('/api/nemovitosti','s-nem',pocet);
    nacti('/api/garage','s-car',pocet);
  })();</script>`;
}

module.exports = { baseStyles, ledgerEmpty, rodinnyPrehled, PAGE_HUES, SECTION_HUES };
