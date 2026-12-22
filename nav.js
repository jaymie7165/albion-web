// nav.js — CALEDONIA PRIVATE NETWORK · sidebar navigace
//
// Založeno vlevo (--sidebar-w), ne nahoře — odpovídá referenčnímu vzhledu.
// Founder/Council/Senior Member vidí SESKUPENOU navigaci (Dashboard/
// Evidence/Finance/Organization/Analytics + Nastavení/Odhlásit dole).
// Member/Associate vidí PLOCHÝ seznam bez skupin (jen položky, na které
// mají právo) — přesně podle schváleného návrhu.
//
// renderNav(req, active) má STEJNÝ podpis jako dřív — žádný view soubor se
// nemusí měnit. Globální JS funkce (showToast, ledgerEmptyHTML, atd.)
// zůstávají beze změny.

const { canAccess, DEPARTMENTS, departmentLabel } = require('./roles');
const { escapeHtml } = require('./utils');

const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>',
  sklad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/></svg>',
  firma: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M7 3v7M5 3v4.5a2 2 0 004 0V3M7 10v11"/><path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 7 0 2 1.1 3 3.5 3"/></svg>',
  odvod: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18"/></svg>',
  weed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2C9 6 8 9 8 12a4 4 0 0 0 8 0c0-3-1-6-4-10Z"/><path d="M12 12v10"/></svg>',
  timer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 2h6"/></svg>',
  garaz: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 13l2-6h14l2 6"/><rect x="2" y="13" width="20" height="6" rx="1"/><circle cx="7" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>',
  mapa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 4L3 6.5v13L9 17l6 2.5 6-2.5v-13L15 7 9 4z"/><path d="M9 4v13M15 7v12.5"/></svg>',
  nemovitosti: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>',
  deposit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="6" width="20" height="14" rx="1"/><path d="M2 10h20"/></svg>',
  reserve: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6h6v6"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
  hierarchy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="5" r="2.2"/><path d="M12 7.2V12M5 19v-2a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>',
  blackbook: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4h13a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3Z"/></svg>',
  profit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 17l6-6 4 4 8-8"/></svg>',
  nastenska: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/></svg>',
  rodokmen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="4.5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/><path d="M12 6.5V11M12 11H6v6M12 11h6v6"/></svg>',
  informace: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  denik: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 4h9a3 3 0 0 1 3 3v13H8a2 2 0 0 1-2-2z"/><path d="M6 18a2 2 0 0 1 2-2h10"/></svg>',
  mentoring: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="9" cy="7" r="3"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6"/></svg>',
  kodex: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>',
  lore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z"/></svg>',
  galerie: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="1"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  bazar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 8l1.5-4h13L20 8"/><path d="M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z"/></svg>',
  audit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  statistiky: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="10" width="4" height="10"/><rect x="10" y="5" width="4" height="15"/><rect x="17" y="13" width="4" height="7"/></svg>',
  leaderboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0Z"/></svg>',
  achievements: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="6"/><path d="M9 13.5 7 21l5-3 5 3-2-7.5"/></svg>',
  whiteboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20l4-4 4 4"/><path d="M7 12l3-3 3 2 4-4"/></svg>',
  navigator: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="9"/><path d="m8 16 2-6 6-2-2 6z"/></svg>',
  darkchat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-4-1L3 20l1.5-5.5A8.5 8.5 0 1 1 21 11.5Z"/></svg>',
  profil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-4 3.2-6.5 7-6.5s7 2.5 7 6.5"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>',
};

const _fs = require('fs');
const _path = require('path');
const HAS_OBSIDIAN_LOGO = (() => { try { return _fs.existsSync(_path.join(__dirname, 'public', 'logo-obsidian.png')); } catch (e) { return false; } })();

// Obsidiánový vzhled pro Nelegál: přebíjí paletu z styles.js (proměnné na body mají přednost před :root)
// a přepíše název „Caledonia“ → „Obsidian“ i v textech stránek, které se načítají později.
const OBSIDIAN_CSS = `
    html:root body, html:root body.light {
      --noir:#05060A; --panel:#0B0D13; --panel2:#10131B; --panel3:#161A25; --panel4:#1D2230;
      --oxblood:#2A3257; --oxblood-bright:#A3AEE6; --oxblood-glow:rgba(163,174,230,0.26); --oxblood-faint:rgba(163,174,230,0.10); --border-oxblood:rgba(163,174,230,0.36);
      --brass:#AEB7CB; --brass-bright:#E0E6F4; --brass-dim:rgba(224,230,244,0.22); --brass-faint:rgba(224,230,244,0.07); --brass-line:rgba(224,230,244,0.26);
      --amber:#8F99B8; --amber-bright:#B7C1E4;
      --ivory:#EEF0F7; --ivory-dim:#BCC2D2; --ivory-faint:#858B9E;
      --border:rgba(224,230,244,0.11); --border-hover:rgba(224,230,244,0.28); --border-brass:rgba(224,230,244,0.22);
      --input-bg:rgba(6,7,11,0.74); --seal-deep:#0B0E1E;
      --shadow:0 24px 64px rgba(0,0,0,0.62); --shadow-card:0 6px 26px rgba(0,0,0,0.5);
      background:#05060A;
      --cursor-arrow:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M4 2 L4 19.5 L8.6 15.4 L11.7 22.2 L14.4 21 L11.4 14.4 L17.6 14.2 Z' fill='%23A3AEE6' stroke='%230B0E1E' stroke-width='1.4' stroke-linejoin='round'/></svg>") 4 2, auto; --cursor-link:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M4 2 L4 19.5 L8.6 15.4 L11.7 22.2 L14.4 21 L11.4 14.4 L17.6 14.2 Z' fill='%23E0E6F8' stroke='%230B0E1E' stroke-width='1.4' stroke-linejoin='round'/></svg>") 4 2, pointer;
    }
    html:root body::before{background:radial-gradient(ellipse 70% 50% at 85% -5%,rgba(120,134,215,0.16),transparent 70%),radial-gradient(ellipse 55% 45% at 5% 105%,rgba(70,82,150,0.15),transparent 70%) !important}
    html:root body .sb-brand img{filter:${HAS_OBSIDIAN_LOGO ? 'none' : 'grayscale(1) contrast(1.15) brightness(1.15)'} drop-shadow(0 0 18px rgba(150,165,235,0.35))}
    html:root body .dash-statement::after,html:root body .rk-hero::after{filter:grayscale(1) brightness(1.2)}
  `;
const OBSIDIAN_JS = `
  (function(){
    var RULES=[[/Caledonia\\s*·\\s*VassClair/g,'Obsidian'],[/VassClair\\s*·\\s*Sinclair\\s*&\\s*Vass/g,'Private network'],[/CALEDONIA/g,'OBSIDIAN'],[/Caledonie/g,'Obsidian'],[/Caledonia/g,'Obsidian']];
    function fix(str){ for(var i=0;i<RULES.length;i++) str=str.replace(RULES[i][0],RULES[i][1]); return str; }
    function walk(root){
      var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null),n,list=[];
      while((n=w.nextNode())){ var p=n.parentNode&&n.parentNode.nodeName; if(p==='SCRIPT'||p==='STYLE'||p==='TEXTAREA') continue; if(/Caledonia|CALEDONIA|Caledonie/.test(n.nodeValue)) list.push(n); }
      list.forEach(function(t){ t.nodeValue=fix(t.nodeValue); });
    }
    document.title=fix(document.title);
    document.body.classList.add('obsidian');
    if(${HAS_OBSIDIAN_LOGO ? 'true' : 'false'}){ document.querySelectorAll('.sb-brand img').forEach(function(i){ i.src='/logo-obsidian.png'; }); }
    walk(document.body);
    var busy=false;
    new MutationObserver(function(){ if(busy) return; busy=true; setTimeout(function(){ walk(document.body); busy=false; },60); }).observe(document.body,{childList:true,subtree:true});
  })();
`;

const { PAGE_HUES, SECTION_HUES } = require('./styles');
const fs = require('fs');
const path = require('path');
// Volitelný obrázek do hlavičky stránky: public/heroes/<id stránky>.jpg (např. sklad.jpg). Když neexistuje, použije se výchozí.
const heroCache = new Map();
function heroFor(pageId) {
  if (!pageId || !/^[a-z0-9-]+$/.test(pageId)) return '';
  const c = heroCache.get(pageId);
  if (c && Date.now() - c.t < 60000) return c.v;
  let v = '';
  try { if (fs.existsSync(path.join(__dirname, 'public', 'heroes', pageId + '.jpg'))) v = '/heroes/' + pageId + '.jpg'; } catch (e) { /* ignorováno */ }
  heroCache.set(pageId, { t: Date.now(), v });
  return v;
}
const hueOf = (pageId, groupId) => { const h = PAGE_HUES[pageId] != null ? PAGE_HUES[pageId] : SECTION_HUES[groupId]; return h == null ? '' : h; };

function renderNav(req, active) {
  const ic = req.session.icName;
  const accessLevel = req.session.accessLevel || 3;
  const can = (pageId) => canAccess(accessLevel, pageId);
  const isAssociate = !!req.session.isAssociate;
  const isStaff = accessLevel <= 2; // Founder/Council/Senior Member → víc práv v Evidence/Financích

  // ── SESKUPENÁ NAVIGACE — STEJNÁ STRUKTURA PRO VŠECHNY ────────────────────
  // Dřív měli Member/Associate úplně jiný, plochý seznam bez skupin — a
  // chyběly v něm stránky, na které přitom měli přístup (Kodex, Historie,
  // Mentoring, Bazar, Galerie, Aktivita, Vyznamenání — vše level 3 =
  // dostupné každému, viz roles.js). Teď je struktura pro obě role stejná
  // (Dashboard/Evidence/Finance/Organizace/Analytika), liší se jen obsah
  // jednotlivých skupin podle canAccess(). Weed a Weed Timer byly dřív dvě
  // položky vedoucí na tutéž stránku — sloučeno do jedné ("Weed").
  let GROUPS = [
    { id: 'dashboard', label: 'Dashboard', links: [{ id: 'home', label: 'Dashboard', href: '/home', icon: ICONS.home }] },
    { id: 'osobni', label: 'Osobní', links: [{ id: 'denik', label: 'Deník', href: '/denik', icon: ICONS.denik }] },
    {
      id: 'evidence', label: 'Evidence',
      links: [
        isStaff && can('sklad-view') && { id: 'sklad', label: 'Sklad', href: '/sklad', icon: ICONS.sklad },
        { id: 'weed-sazeni', label: 'Weed', href: '/weed-sazeni', icon: ICONS.weed },
        { id: 'garaz', label: 'Garáž', href: '/garaz', icon: ICONS.garaz },
        can('nemovitosti') && { id: 'nemovitosti', label: 'Nemovitosti', href: '/nemovitosti', icon: ICONS.nemovitosti },
        can('mapa') && { id: 'mapa', label: 'Mapa', href: '/mapa', icon: ICONS.mapa },
      ].filter(Boolean),
    },
    {
      id: 'finance', label: 'Finance',
      links: [
        { id: 'firma', label: 'Leopolds', href: '/firma', icon: ICONS.firma },
        { id: 'odvod', label: 'Odvod', href: '/odvod', icon: ICONS.odvod },
        can('blackbook') && { id: 'blackbook', label: 'Blackbook', href: '/blackbook', icon: ICONS.blackbook },
        can('profit-centrum') && { id: 'profit-centrum', label: 'Profit centrum', href: '/profit-centrum', icon: ICONS.profit },
        !isStaff && { id: 'sklad', label: 'Reserve Fund', href: '/sklad', icon: ICONS.reserve },
        !isStaff && { id: 'deposit', label: 'Vklad', href: '/home#deposit', icon: ICONS.deposit },
      ].filter(Boolean),
    },
    {
      id: 'organizace', label: 'Organizace',
      links: [
        can('nastenska') && { id: 'nastenska', label: 'Nástěnka', href: '/nastenska', icon: ICONS.nastenska },
        can('informace') && { id: 'informace', label: 'Informace', href: '/informace', icon: ICONS.informace },
        { id: 'hierarchy', label: 'Hierarchie', href: '/hierarchy', icon: ICONS.hierarchy },
        { id: 'rodokmen', label: 'Rodokmen', href: '/rodokmen', icon: ICONS.rodokmen },
        { id: 'navigator', label: 'Rozcestník', href: '/prehled', icon: ICONS.navigator },
      ].filter(Boolean),
    },
    {
      id: 'komunita', label: 'Komunita',
      links: [
        { id: 'mentoring', label: 'Mentoring', href: '/mentoring', icon: ICONS.mentoring },
        can('bazar') && { id: 'bazar', label: 'Bazar', href: '/bazar', icon: ICONS.bazar },
        !isAssociate && { id: 'galerie', label: 'Galerie', href: '/galerie', icon: ICONS.galerie },
      ].filter(Boolean),
    },
    {
      id: 'reference', label: 'Reference',
      links: [
        { id: 'kodex', label: 'Kodex', href: '/kodex', icon: ICONS.kodex },
        { id: 'lore', label: 'Historie', href: '/lore', icon: ICONS.lore },
      ].filter(Boolean),
    },
    {
      id: 'analytika', label: 'Analytika',
      links: [
        can('audit') && { id: 'audit', label: 'Audit', href: '/audit', icon: ICONS.audit },
        !isStaff && { id: 'history', label: 'Moje aktivita', href: '/audit-me', icon: ICONS.history },
        can('statistiky') && { id: 'statistiky', label: 'Statistiky', href: '/statistiky', icon: ICONS.statistiky },
        { id: 'leaderboard', label: 'Aktivita', href: '/leaderboard', icon: ICONS.leaderboard },
        { id: 'achievements', label: 'Vyznamenání', href: '/vyznamenani', icon: ICONS.achievements },
      ].filter(Boolean),
    },
  ].filter(g => g.links.length);

  // ── PŘÍDĚL LEGÁL / NELEGÁL ──────────────────────────────────────────────
  const scope = (req.session && req.session.scope) || 'illegal';
  const isLegal = scope === 'legal';
  const LEGAL_IDS = ['home', 'denik', 'garaz', 'nemovitosti', 'rodokmen', 'odvod', 'firma'];
  if (isLegal) {
    GROUPS = GROUPS.map(g => Object.assign({}, g, { links: g.links.filter(l => LEGAL_IDS.includes(l.id)) })).filter(g => g.links.length);
  } else {
    const org = GROUPS.find(g => g.id === 'organizace');
    if (org) org.links.unshift({ id: 'whiteboard', label: 'Whiteboard', href: '/whiteboard', icon: ICONS.whiteboard });
  }

  const activeGroupId = (GROUPS.find(g => g.links.some(l => l.id === active)) || {}).id || '';

  const sidebarInner = GROUPS.map(g => `
        <div class="sb-eyebrow">${g.label}</div>
        ${g.links.map(l => `<a href="${l.href}" class="sb-link${l.id === active ? ' active' : ''}" data-hue="${hueOf(l.id, g.id)}">${l.icon}<span>${l.label}</span></a>`).join('')}
      `).join('');

  const mobileDrawerHtml = GROUPS.map(g => `<div class="md-group-label">${g.label}</div>${g.links.map(l => `<a href="${l.href}" class="${l.id === active ? 'active' : ''}" data-hue="${hueOf(l.id, g.id)}">${l.label}</a>`).join('')}`).join('');

  const obsidianBlock = ''; // vzhled Obsidianu řeší styles.js
  const obsidianScript = isLegal ? '' : `<script>${OBSIDIAN_JS}</script>`;
  return `
    ${obsidianBlock}
    <div class="app-sidebar" id="appSidebar" data-page="${escapeHtml(String(active || ''))}" data-section="${escapeHtml(activeGroupId)}" data-hero="${heroFor(String(active || ''))}">
      <a href="/home" class="sb-brand">
        <img src="/logo.png" alt="Caledonia">
        <div class="sb-brand-name">CALEDONIA</div>
        <div class="sb-brand-tag">VassClair · Sinclair &amp; Vass</div>
      </a>

      ${sidebarInner}

      <div class="sb-bottom">
        <a href="/profil" class="sb-link">${ICONS.settings}<span>Nastavení</span></a>
        <a href="/logout" class="sb-link">${ICONS.logout}<span>Odhlásit se</span></a>
        <div class="sb-version">CALEDONIA NETWORK SYSTEMS<br>v6.0 · secure</div>
      </div>
    </div>

    <!-- Slim top bar retained for utilities (search, theme, user, mobile burger) -->
    <nav class="app-topbar">
      <div class="topbar-left">
        <button class="nav-burger" id="navBurger" aria-label="Menu"><span></span><span></span><span></span></button>
      </div>
      <div class="topbar-groups" id="topbarGroups"></div>
      <div class="topbar-right" id="navRight">
        <button class="notif-bell" id="globalSearchBtn" title="Hledat" onclick="openGlobalSearch()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        </button>
        <div class="evelyn-widget" id="evelynWidget" title="Evelyn Ashcroft — Sekretariát Caledonie">
          <img src="/evelyn.png" class="evelyn-portrait" alt="" id="evelynImg" onerror="this.style.display='none';document.getElementById('evelynFallback').style.display='flex';">
          <div class="evelyn-portrait evelyn-portrait-placeholder" id="evelynFallback" style="display:none;width:26px;height:26px;border-radius:50%;border:1px solid var(--border-brass);align-items:center;justify-content:center">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="12" cy="8.5" r="3.4"/><path d="M5 20c0-4 3.2-6.5 7-6.5s7 2.5 7 6.5"/></svg>
          </div>
          <span class="evelyn-ping" id="evelynPing"></span>
        </div>
        <div class="evelyn-letter" id="evelynLetter">
          <div class="evelyn-letter-head">
            <div class="evelyn-letter-from"><span>Evelyn Ashcroft · Sekretariát</span></div>
            <div style="display:flex;align-items:center;gap:0.5rem">
              <button class="evelyn-letter-close" id="evelynSnoozeBtn" title="Dnes už nezobrazovat" style="font-size:0.85rem;background:none;border:none;color:var(--ivory-faint);cursor:pointer">🔕</button>
              <button class="evelyn-letter-close" id="evelynCloseBtn" title="Zavřít" style="background:none;border:none;color:var(--ivory-faint);cursor:pointer">✕</button>
            </div>
          </div>
          <div class="evelyn-letter-body" id="evelynLetterBody"><div class="ledger-loading">Evelyn píše zprávu…</div></div>
          <div class="evelyn-chat-row">
            <input type="text" id="evelynAskInput" placeholder="Zeptej se Evelyn…" maxlength="300">
            <button id="evelynAskBtn" title="Zeptat se">➤</button>
          </div>
        </div>
        <button class="notif-bell" id="notifBell" title="Oznámení" onclick="window.location='${can('nastenska') ? '/nastenska' : '/bazar'}'">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          <span class="notif-badge" id="notifBadge">0</span>
        </button>
        ${req.session.realAccessLevel === 1 ? `
        <div class="view-as-switcher" style="position:relative">
          <button class="nav-shortcut-hint" id="viewAsBtn" style="cursor:pointer;${(req.session.viewAsLevel || req.session.viewAsScope) ? 'border-color:var(--oxblood-bright);color:var(--oxblood-bright)' : ''}" title="Zobrazit jako">
            ${(!req.session.viewAsLevel && req.session.viewAsScope) ? 'Náhled: ' + ({ legal: 'Legál', illegal: 'Nelegál' }[req.session.viewAsScope]) : req.session.viewAsLevel ? 'Náhled: ' + (req.session.viewAsLevel === 2 ? ('Senior Member' + (req.session.viewAsDepartment ? ' — ' + (departmentLabel(req.session.viewAsDepartment) || '') : '')) : ({ 1: 'Founder/Council', 3: 'Member' }[req.session.viewAsLevel])) : 'Zobrazit jako'}
          </button>
          <div id="viewAsMenu" class="app-sidebar" style="position:absolute;top:120%;right:0;left:auto;bottom:auto;width:220px;padding:0.5rem;opacity:0;pointer-events:none;transition:opacity .15s;box-shadow:var(--shadow);max-height:70vh;overflow-y:auto">
            <a href="#" class="sb-link" onclick="setViewAs(null);return false">Vlastní role</a>
            <div class="sb-eyebrow" style="margin-top:0.5rem">Senior Member</div>
            <a href="#" class="sb-link" onclick="setViewAs(2,null);return false">— bez oddělení —</a>
            ${Object.entries(DEPARTMENTS).map(([key, d]) => `<a href="#" class="sb-link" onclick="setViewAs(2,'${key}');return false">${d.label}</a>`).join('')}
            <div class="sb-eyebrow" style="margin-top:0.5rem">Příděl webu</div>
            <a href="#" class="sb-link" onclick="setViewAsScope('legal');return false">Legál (Caledonia)</a>
            <a href="#" class="sb-link" onclick="setViewAsScope('illegal');return false">Nelegál (Obsidian)</a>
            <div class="sb-eyebrow" style="margin-top:0.5rem">Ostatní</div>
            <a href="#" class="sb-link" onclick="setViewAs(3,null);return false">Member/Associate</a>
          </div>
        </div>` : ''}
        <div class="theme-switcher" title="Přepnout téma">
          <button class="theme-dot-btn" id="td-dark" style="background:#070A04;border:1.5px solid #CBA45C" onclick="setTheme('dark')" title="Tmavý"></button>
          <button class="theme-dot-btn" id="td-light" style="background:#F3EFE7;border:1.5px solid #55672a" onclick="setTheme('light')" title="Světlý"></button>
        </div>
        <span class="nav-user">${escapeHtml(ic)}</span>
      </div>
    </nav>
    <div class="nav-overlay" id="navOverlay"></div>

    ${can('darkchat') ? `
    <button class="dc-bubble" id="dcBubble" title="Darkchat">
      ${ICONS.darkchat}
      <span class="dc-bubble-badge" id="dcBubbleBadge" style="display:none">0</span>
    </button>
    <div class="dc-panel" id="dcPanel">
      <div class="dc-panel-head">
        <span>Darkchat</span>
        <button id="dcPanelClose" title="Zavřít">✕</button>
      </div>
      <div class="dc-panel-log" id="dcPanelLog"><div class="ledger-loading">Načítám…</div></div>
      <div class="dc-panel-input-row">
        <textarea id="dcPanelInput" rows="1" placeholder="Napiš zprávu…"></textarea>
        <button class="dc-panel-send-btn" id="dcPanelSend" title="Odeslat">➤</button>
      </div>
    </div>` : ''}

    ${req.session.viewAsScope ? `<div style="background:var(--oxblood-faint);border-bottom:1px solid var(--border-oxblood);padding:0.5rem 2rem;text-align:center;font-family:var(--font-mono);font-size:0.7rem;color:var(--oxblood-bright);margin-left:var(--sidebar-w)">
      Náhled jako příděl: ${{ legal: 'Legál (Caledonia)', illegal: 'Nelegál (Obsidian)' }[req.session.viewAsScope]} — <a href="#" onclick="setViewAs(null);return false" style="color:var(--oxblood-bright)">ukončit náhled</a>
    </div>` : ''}

    ${req.session.viewAsLevel ? `<div style="background:var(--oxblood-faint);border-bottom:1px solid var(--border-oxblood);padding:0.5rem 2rem;text-align:center;font-family:var(--font-mono);font-size:0.7rem;color:var(--oxblood-bright);margin-left:var(--sidebar-w)">
      Náhled jako role: ${req.session.viewAsLevel === 2 ? ('Senior Member' + (req.session.viewAsDepartment ? ' — ' + (departmentLabel(req.session.viewAsDepartment) || '') : '')) : ({ 1: 'Founder/Council', 3: 'Member/Associate' })[req.session.viewAsLevel]} — <a href="#" onclick="setViewAs(null);return false" style="color:var(--oxblood-bright)">ukončit náhled</a>
    </div>` : ''}

    <div class="mobile-drawer" id="mobileDrawer">
      ${mobileDrawerHtml}
      <div class="md-utility" id="mobileUtility"></div>
    </div>

    <div class="modal-overlay" id="globalSearchModal">
      <div class="modal-box" style="max-width:520px;text-align:left">
        <div class="modal-title">Hledat v Caledonii</div>
        <input type="text" id="globalSearchInput" placeholder="Jméno člena, SPZ, nemovitost, bazar…" style="margin-bottom:1rem">
        <div id="globalSearchResults" style="max-height:320px;overflow-y:auto"></div>
        <div class="modal-actions"><button class="modal-btn-cancel" style="flex:1" onclick="closeGlobalSearch()">Zavřít</button></div>
      </div>
    </div>

    <script type="speculationrules">{"prefetch":[{"where":{"and":[{"href_matches":"/*"},{"not":{"href_matches":["/logout","/auth/*","/api/*","/login*","/register*"]}}]},"eagerness":"conservative"}]}</script>
    ${obsidianScript}
    <script>
      const navBurger = document.getElementById('navBurger');
      const navOverlay = document.getElementById('navOverlay');
      const mobileDrawer = document.getElementById('mobileDrawer');
      function closeMobileNav(){ navBurger.classList.remove('open'); mobileDrawer.classList.remove('mobile-open'); document.body.classList.remove('nav-locked'); }
      navBurger.addEventListener('click', () => {
        const willOpen = !mobileDrawer.classList.contains('mobile-open');
        navBurger.classList.toggle('open', willOpen);
        mobileDrawer.classList.toggle('mobile-open', willOpen);
        document.body.classList.toggle('nav-locked', willOpen);
      });
      navOverlay.addEventListener('click', closeMobileNav);
      window.addEventListener('resize', () => { if (window.innerWidth > 900) closeMobileNav(); });
      mobileDrawer.querySelectorAll('a[href]:not([href="#"])').forEach(a => a.addEventListener('click', closeMobileNav));

      (function(){
        const btn = document.getElementById('viewAsBtn');
        if (!btn) return;
        const menu = document.getElementById('viewAsMenu');
        btn.addEventListener('click', () => {
          const open = menu.style.opacity === '1';
          menu.style.opacity = open ? '0' : '1';
          menu.style.pointerEvents = open ? 'none' : 'all';
        });
        document.addEventListener('click', (e) => { if (!e.target.closest('.view-as-switcher')) { menu.style.opacity = '0'; menu.style.pointerEvents = 'none'; } });
      })();

      // ── THEMES — dark/light only, no "auto" ──
      const THEMES = ['dark','light'];
      let currentTheme = localStorage.getItem('albion_theme') || 'dark';
      function applyTheme(t) {
        if (t === 'auto') t = 'dark';
        currentTheme = t;
        localStorage.setItem('albion_theme', t);
        THEMES.forEach(c => document.body.classList.remove(c));
        if (t === 'light') document.body.classList.add('light');
        ['dark','light'].forEach(th => { const b = document.getElementById('td-' + th); if (b) b.classList.toggle('active', th === t); });
      }
      applyTheme(currentTheme);
      function setTheme(t) { applyTheme(t); }

      let newCount = 0;
      const evtSource = new EventSource('/api/events');
      window.evtSource = evtSource;
      function bumpBellBadge(){
        newCount++;
        const badge = document.getElementById('notifBadge');
        badge.textContent = newCount; badge.classList.add('visible');
        if (window.bumpUnread) window.bumpUnread();
      }
      evtSource.addEventListener('nastenska', (e) => { const d = JSON.parse(e.data); bumpBellBadge(); showToast('Oznámení: ' + d.title); });
      evtSource.addEventListener('skladUpdate', (e) => {
        const d = JSON.parse(e.data);
        const label = d.sekce === 'zbrane' ? 'Zbraně' : d.sekce === 'weed' ? 'Weed' : d.sekce === 'chemky' ? 'Chemky' : d.sekce === 'undo' ? 'Vráceno zpět' : 'Drogy';
        showToast(label + ' · ' + (d.polozka || d.odruda || d.droga || d.chemikalie) + ' — ' + d.uzivatel);
      });
      evtSource.addEventListener('ucetUpdate', (e) => { const d = JSON.parse(e.data); showToast('Finance · ' + d.typ + ' — ' + (d.valuta === 'USD' ? 'SAD ' : '₱') + d.castka); });
      evtSource.addEventListener('weedTimer', (e) => { const d = JSON.parse(e.data); if (d.action === 'add' && d.timer) showToast('Weed sázení · ' + d.timer.icName); });
      evtSource.addEventListener('bazarUpdate', (e) => { const d = JSON.parse(e.data); if (d.action === 'add') { bumpBellBadge(); showToast('Bazar · nová nabídka'); } else if (d.action === 'zajem') { bumpBellBadge(); showToast('Bazar · nový zájemce'); } });
      evtSource.addEventListener('mentoringUpdate', () => { bumpBellBadge(); showToast('Mentorský program · nová aktivita'); });
      evtSource.addEventListener('achievementUpdate', (e) => {
        const d = JSON.parse(e.data);
        bumpBellBadge();
        showToast('🏅 Vyznamenání uděleno — ' + d.label + ' pro ' + d.uzivatel);
        if (window.albionSound) window.albionSound.notification();
        if (window.rewardFlash) window.rewardFlash(document.getElementById('notifBell'));
      });

      let _toastQueue = [], _toastActive = false;
      function showToast(msg, isError) { _toastQueue.push({ msg, isError }); _processToastQueue(); }
      function _processToastQueue() {
        if (_toastActive || !_toastQueue.length) return;
        _toastActive = true;
        const { msg, isError } = _toastQueue.shift();
        let t = document.getElementById('toast');
        if (!t) { t = document.createElement('div'); t.id='toast'; document.body.appendChild(t); }
        t.className = 'toast' + (isError ? ' error' : '');
        t.innerHTML = '<div class="toast-icon">' + (isError ? '✕' : '✓') + '</div><div class="toast-body"><div class="toast-title">' + (isError ? 'Chyba' : 'Zaznamenáno') + '</div><div class="toast-msg"></div></div>';
        t.querySelector('.toast-msg').textContent = msg;
        void t.offsetWidth; t.classList.add('show');
        clearTimeout(t._timer);
        t._timer = setTimeout(() => { t.classList.remove('show'); setTimeout(() => { _toastActive = false; _processToastQueue(); }, 300); }, 3200);
      }
      window.showToast = showToast;

      window.ledgerEmptyHTML = function(text, compact, variant) {
        const ICONS_L = {
          default: '<rect x="3" y="2" width="58" height="44" rx="1" stroke="var(--border-brass)" stroke-width="1"/><line x1="12" y1="14" x2="44" y2="14" stroke="var(--border)" stroke-width="1"/><line x1="12" y1="22" x2="52" y2="22" stroke="var(--border)" stroke-width="1"/><line x1="12" y1="30" x2="38" y2="30" stroke="var(--border)" stroke-width="1"/><line x1="12" y1="38" x2="48" y2="38" stroke="var(--border)" stroke-width="1"/>',
          photo: '<rect x="3" y="2" width="58" height="44" rx="1" stroke="var(--border-brass)" stroke-width="1"/><circle cx="18" cy="16" r="5" stroke="var(--border)" stroke-width="1"/><path d="M6 38 L22 24 L34 34 L44 22 L58 36" stroke="var(--border)" stroke-width="1" fill="none"/>',
          people: '<circle cx="24" cy="16" r="7" stroke="var(--border-brass)" stroke-width="1"/><path d="M10 40c0-8 6-13 14-13s14 5 14 13" stroke="var(--border)" stroke-width="1" fill="none"/><circle cx="46" cy="18" r="5" stroke="var(--border)" stroke-width="1"/><path d="M38 40c0-6 4-10 10-10" stroke="var(--border)" stroke-width="1" fill="none"/>',
          stock: '<rect x="4" y="18" width="14" height="24" stroke="var(--border-brass)" stroke-width="1"/><rect x="21" y="10" width="14" height="32" stroke="var(--border)" stroke-width="1"/><rect x="38" y="24" width="14" height="18" stroke="var(--border)" stroke-width="1"/>',
        };
        return '<div class="ledger-empty' + (compact ? ' compact' : '') + '"><svg viewBox="0 0 64 48" fill="none">' + (ICONS_L[variant] || ICONS_L.default) + '</svg><div class="ledger-empty-text">' + text + '</div></div>';
      };
      window.skeletonRows = function(n, cols) {
        cols = cols || [1]; let html = '';
        for (let i=0;i<n;i++){ html += '<div class="skeleton-row">' + cols.map(w=>'<div class="skeleton skeleton-line" style="flex:'+w+'"></div>').join('') + '</div>'; }
        return html;
      };
      window.rewardFlash = function(el){
        if (!el) return;
        el.classList.remove('reward-flash','reward-pop'); void el.offsetWidth;
        el.classList.add('reward-flash','reward-pop');
        setTimeout(() => el.classList.remove('reward-flash','reward-pop'), 900);
      };

      // ── VÝKON: Lehký režim + pozastavení animací, když okno není aktivní (hraješ hru) ──
      (function perf(){
        const de = document.documentElement;
        let pref = null; try { pref = localStorage.getItem('lite'); } catch (e) {}
        const weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
        de.classList.toggle('lite', pref === '1' || (pref === null && weak));
        window.addEventListener('blur', () => de.classList.add('win-blur'));
        window.addEventListener('focus', () => de.classList.remove('win-blur'));
        if (!document.hasFocus()) de.classList.add('win-blur');
      })();

      // ── SPOTLIGHT — kurzorem tažená záře na kartách. Jeden delegovaný listener,
      // omezený na 1× za snímek, s uloženým rozměrem karty (dřív se při KAŽDÉM pohybu myši
      // přepočítávalo rozložení stránky, což na slabších PC sekalo myš). ──
      (function spotlight(){
        if (window.matchMedia && window.matchMedia('(hover:none)').matches) return;
        const SEL = '.card,.nav-card,.dash-widget,.badge-tile,.stat,.finance-tile,.panel-card,.timer-card,.gal-item,.rank-item,.recipe-plaque,.weed-stat,.lead-stat-big,.shortcut-card';
        let current = null, rect = null, raf = null, tgt = null, mx = 0, my = 0;
        document.addEventListener('mousemove', (e) => {
          if (document.documentElement.classList.contains('lite')) return;
          tgt = e.target; mx = e.clientX; my = e.clientY;
          if (raf) return;
          raf = requestAnimationFrame(() => {
            raf = null;
            const el = tgt && tgt.closest ? tgt.closest(SEL) : null;
            if (el !== current) {
              if (current) current.classList.remove('spotlight-on');
              current = el; rect = el ? el.getBoundingClientRect() : null;
              if (current) current.classList.add('spotlight-on');
            }
            if (el && rect) {
              el.style.setProperty('--sx', (mx - rect.left) + 'px');
              el.style.setProperty('--sy', (my - rect.top) + 'px');
            }
          });
        }, { passive: true });
        window.addEventListener('scroll', () => { rect = null; if (current) rect = current.getBoundingClientRect(); }, { passive: true, capture: true });
      })();

      // ── SCROLL REVEAL — jemné objevení karet, ne blikání. Jeden
      // IntersectionObserver pro celou stránku, žádný scroll listener. ──
      (function revealOnScroll(){
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        if (!('IntersectionObserver' in window)) return;
        const els = document.querySelectorAll('.card,.nav-card,.stat,.dash-widget,.badge-tile,.finance-tile,.gal-item,.rank-item,.recipe-plaque,.weed-stat,.lead-stat-big,.shortcut-card');
        if (!els.length) return;
        els.forEach(el => el.classList.add('reveal-pending'));
        const io = new IntersectionObserver((entries) => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              entry.target.classList.add('reveal-in');
              io.unobserve(entry.target);
            }
          });
        }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
        els.forEach(el => io.observe(el));
      })();

      (function favicon(){
        let unread = 0;
        const baseTitle = document.title;
        let blinkTimer = null, blinkOn = false;

        function renderFavicon() {
          const size = 64; const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
          const ctx = canvas.getContext('2d'); const img = new Image(); img.src = '/logo.png';
          img.onload = () => {
            ctx.drawImage(img, 0, 0, size, size);
            if (unread > 0) {
              ctx.beginPath(); ctx.fillStyle = '#8fa63a'; ctx.arc(size-14, 14, 14, 0, 2*Math.PI); ctx.fill();
              ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText(unread > 9 ? '9+' : String(unread), size-14, 15);
            }
            let link = document.querySelector("link[rel='icon']");
            if (!link) { link = document.createElement('link'); link.rel='icon'; document.head.appendChild(link); }
            link.href = canvas.toDataURL('image/png');
          };
        }

        // Blikání title baru v taskbaru — jen dokud je karta na pozadí.
        // Lidem, co se dívají přímo na kartu, by to jen otravovalo; cílem je
        // zachytit pohled koutkem oka, když je přes appku třeba GTA na celou
        // obrazovku. Jakmile se karta vrátí do popředí, blikání se zastaví.
        function stopBlink(){ clearInterval(blinkTimer); blinkTimer = null; document.title = baseTitle; }
        function startBlink(){
          if (blinkTimer || document.visibilityState === 'visible') return;
          blinkTimer = setInterval(() => {
            blinkOn = !blinkOn;
            document.title = blinkOn ? ('● Caledonia — ' + unread + ' nové') : baseTitle;
          }, 1200);
        }
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') stopBlink();
          else if (unread > 0) startBlink();
        });

        window.bumpUnread = function(){ unread++; renderFavicon(); if (document.visibilityState !== 'visible') startBlink(); };
        window.clearUnread = function(){ unread=0; renderFavicon(); stopBlink(); };
        renderFavicon();
      })();

      // ── SERVICE WORKER — podmínka pro nabídku instalace PWA (viz sw.js) ──
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }

      // Skutečný zvuk "pečetního bouchnutí" — dřív existoval jen lokálně ve
      // sklad.js (playSealThud), zatímco tenhle globální hák byl prázdný
      // no-op. Ostatní stránky (Nástěnka, Informace…) ho už volaly
      // optimisticky, jen z toho nikdy nic nebylo slyšet. Teď je to
      // jedna funkce pro celý web.
      window.albionSealThud = function(){
        try{
          window._albionAudioCtx = window._albionAudioCtx || new (window.AudioContext||window.webkitAudioContext)();
          const ctx = window._albionAudioCtx; if(ctx.state==='suspended') ctx.resume();
          const now = ctx.currentTime;
          const osc = ctx.createOscillator(); osc.type='sine'; osc.frequency.setValueAtTime(180,now); osc.frequency.exponentialRampToValueAtTime(48,now+0.16);
          const gain = ctx.createGain(); gain.gain.setValueAtTime(0.0001,now); gain.gain.exponentialRampToValueAtTime(0.5,now+0.012); gain.gain.exponentialRampToValueAtTime(0.0001,now+0.32);
          osc.connect(gain); const master=ctx.createGain(); master.gain.value=0.9; gain.connect(master); master.connect(ctx.destination); osc.start(now); osc.stop(now+0.34);
        }catch(e){}
      };
      // Sdílený krátký tón pro celý zvukový systém webu (žádné externí
      // soubory — vše syntetizované stejně jako albionSealThud výše).
      function albionTone(freq, start, dur, type, peak){
        const ctx = window._albionAudioCtx;
        const osc = ctx.createOscillator(); osc.type = type || 'sine'; osc.frequency.setValueAtTime(freq, start);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak || 0.28, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(start); osc.stop(start + dur + 0.02);
      }
      function albionEnsureCtx(){
        window._albionAudioCtx = window._albionAudioCtx || new (window.AudioContext || window.webkitAudioContext)();
        const ctx = window._albionAudioCtx; if (ctx.state === 'suspended') ctx.resume();
        return ctx;
      }
      // "Šustění papíru" — krátký filtrovaný šum, pro potvrzení zápisu do
      // skladu/účetnictví (sklad.js na tohle už dřív volal, jen z toho
      // nikdy nic nebylo slyšet).
      window.albionPaper = function(){
        try{
          const ctx = albionEnsureCtx(); const now = ctx.currentTime;
          const len = ctx.sampleRate * 0.16;
          const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
          const noise = ctx.createBufferSource(); noise.buffer = buffer;
          const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 2400; band.Q.value = 0.7;
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
          noise.connect(band); band.connect(gain); gain.connect(ctx.destination);
          noise.start(now); noise.stop(now + 0.16);
        }catch(e){}
      };
      window.albionSound = {
        // Potvrzení úspěšné akce (uložení, udělení odznaku…) — teplý dvojtón nahoru.
        success(){
          try{ const ctx = albionEnsureCtx(); const now = ctx.currentTime;
            albionTone(392.00, now, 0.14, 'triangle', 0.20);
            albionTone(523.25, now + 0.09, 0.22, 'triangle', 0.24);
          }catch(e){}
        },
        // Tichá "zvonková" notifikace — pro bell/SSE upozornění.
        notification(){
          try{ const ctx = albionEnsureCtx(); const now = ctx.currentTime;
            albionTone(660, now, 0.18, 'sine', 0.16);
          }catch(e){}
        },
        // Dokončený časovač (weed sázení apod.) — dva stejné tóny za sebou.
        timerDone(){
          try{ const ctx = albionEnsureCtx(); const now = ctx.currentTime;
            albionTone(587.33, now, 0.14, 'triangle', 0.22);
            albionTone(587.33, now + 0.22, 0.14, 'triangle', 0.22);
          }catch(e){}
        },
        // Přihlášení — jemná tříntónová fanfárka, ať nový den v Caledonii
        // začíná pocitem, ne jen "Uloženo".
        login(){
          try{ const ctx = albionEnsureCtx(); const now = ctx.currentTime;
            albionTone(261.63, now, 0.16, 'triangle', 0.16);
            albionTone(329.63, now + 0.1, 0.16, 'triangle', 0.18);
            albionTone(392.00, now + 0.2, 0.26, 'triangle', 0.22);
          }catch(e){}
        },
      };

      window.setViewAsScope=async function(scope){
        const res=await fetch('/api/admin/view-as-scope',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope})});
        const d=await res.json();
        if(d.ok)location.href='/home'; else if(window.showToast)showToast(d.error,true);
      };

      window.setViewAs=async function(level, department){
        const res=await fetch('/api/view-as',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({level, department: department||null})});
        const d=await res.json();
        if(d.ok)location.reload(); else if(window.showToast)showToast(d.error,true);
      };

      (function evelyn(){
        const letter=document.getElementById('evelynLetter');
        const widget=document.getElementById('evelynWidget');
        const body=document.getElementById('evelynLetterBody');
        const closeBtn=document.getElementById('evelynCloseBtn');
        const snoozeBtn=document.getElementById('evelynSnoozeBtn');
        const ping=document.getElementById('evelynPing');
        if(!letter||!widget||!body)return;
        const PAGE_ID = '${active || 'home'}';
        let shown=false, autoCloseTimer=null, briefCache=null;
        const SNOOZE_KEY = 'albion_evelyn_snooze_until';
        function isSnoozedToday(){ try{ const until = localStorage.getItem(SNOOZE_KEY); if(!until) return false; return new Date(until).toDateString() === new Date().toDateString(); }catch(e){ return false; } }
        function snoozeToday(){ try{ localStorage.setItem(SNOOZE_KEY, new Date().toISOString()); }catch(e){} closeLetter(); if(window.showToast) showToast('Evelyn se dnes už automaticky neozve'); }
        if(snoozeBtn) snoozeBtn.addEventListener('click',(e)=>{ e.stopPropagation(); snoozeToday(); });
        function esc(s){return (s==null?'':String(s)).replace(/</g,'&lt;');}
        function renderBrief(d){
          let html='<div style="font-family:var(--font-mono);font-size:0.62rem;color:var(--ivory-faint);margin-bottom:0.6rem">Doručeno '+new Date().toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'})+'</div>';
          html+='<div style="font-family:var(--font-display);font-size:1rem;color:var(--ivory);margin-bottom:0.6rem">'+esc(d.subject)+'</div>';
          (d.lines||[]).forEach(l=>{ html+='<div style="font-family:var(--font-body);font-size:0.8rem;color:var(--ivory-dim);line-height:1.6;margin-bottom:0.5rem">'+esc(l)+'</div>'; });
          if(d.tips&&d.tips.length){ html+='<div style="margin:0.7rem 0;padding:0.7rem 0.85rem;background:var(--oxblood-faint);border-left:2px solid var(--oxblood-bright)">'+d.tips.map(t=>'<div style="font-family:var(--font-mono);font-size:0.7rem;color:var(--ivory);line-height:1.6;padding:0.15rem 0">⚠ '+esc(t)+'</div>').join('')+'</div>'; }
          if(d.actions&&d.actions.length){ html+='<div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.9rem">'+d.actions.map(a=>'<a href="'+a.href+'" style="font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.08em;text-transform:uppercase;color:var(--ivory-dim);border:1px solid var(--border-brass);padding:0.4rem 0.75rem;text-decoration:none">'+esc(a.label)+'</a>').join('')+'</div>'; }
          html+='<div style="margin-top:0.9rem;padding-top:0.7rem;border-top:1px solid var(--border);font-family:var(--font-display);font-size:0.78rem;color:var(--ivory-faint)">— E. Ashcroft</div>';
          body.innerHTML=html;
        }
        function fetchBrief(){
          return fetch('/api/evelyn/brief?page='+encodeURIComponent(PAGE_ID)).then(r=>r.json()).then(d=>{
            if(!d.ok) throw new Error('no data');
            briefCache=d; renderBrief(d);
            if(d.tips&&d.tips.length) ping.classList.add('show');
            return d;
          }).catch(()=>{ body.innerHTML='<div style="font-family:var(--font-body);font-size:0.8rem;color:var(--ivory-dim)">Omlouvám se, momentálně nemám zprávu připravenou.</div>'; });
        }
        function openLetter(autoHideMs){ letter.classList.add('show'); shown=true; ping.classList.remove('show'); clearTimeout(autoCloseTimer); if(autoHideMs) autoCloseTimer=setTimeout(closeLetter,autoHideMs); }
        function closeLetter(){ letter.classList.remove('show'); shown=false; clearTimeout(autoCloseTimer); }
        function toggleLetter(){ if(shown){closeLetter();return;} openLetter(0); if(!briefCache) fetchBrief(); }
        widget.addEventListener('click',toggleLetter);
        closeBtn.addEventListener('click',(e)=>{e.stopPropagation();closeLetter();});
        document.addEventListener('click',(e)=>{ if(shown&&!e.target.closest('.evelyn-widget')&&!e.target.closest('.evelyn-letter'))closeLetter(); });
        setTimeout(()=>{ if(isSnoozedToday())return; fetchBrief().then(()=>{ openLetter(10000); }); },1000);

        // ── CHAT — Evelyn odpovídá na dotazy přímo v dopise, ne jen posílá
        // jednosměrné hlášení. Rozpoznávání je jednoduché klíčové slovo →
        // odpověď (viz /api/evelyn/ask v server.js), ne skutečné AI.
        const askInput = document.getElementById('evelynAskInput');
        const askBtn = document.getElementById('evelynAskBtn');
        async function askEvelyn(){
          const question = askInput.value.trim();
          if(!question) return;
          clearTimeout(autoCloseTimer); // dokud si člověk povídá, dopis se sám nezavře
          askBtn.disabled = true;
          const qaBlock = document.createElement('div');
          qaBlock.className = 'evelyn-qa';
          qaBlock.innerHTML = '<div class="evelyn-qa-q">Ty: '+esc(question)+'</div><div class="evelyn-qa-a">…</div>';
          body.appendChild(qaBlock);
          body.scrollTop = body.scrollHeight;
          askInput.value = '';
          try{
            const res = await fetch('/api/evelyn/ask', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ question }) });
            const d = await res.json();
            qaBlock.querySelector('.evelyn-qa-a').textContent = (d.ok && d.answer) ? d.answer : 'Momentálně ti nedokážu odpovědět.';
          }catch(e){
            qaBlock.querySelector('.evelyn-qa-a').textContent = 'Momentálně ti nedokážu odpovědět.';
          }
          body.scrollTop = body.scrollHeight;
          askBtn.disabled = false;
          askInput.focus();
        }
        if(askBtn) askBtn.addEventListener('click', askEvelyn);
        if(askInput) askInput.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ e.preventDefault(); askEvelyn(); } });
        if(askInput) askInput.addEventListener('click', (e)=>e.stopPropagation());
      })();

      (function globalSearch(){
        const modal=document.getElementById('globalSearchModal');
        const input=document.getElementById('globalSearchInput');
        const results=document.getElementById('globalSearchResults');
        if(!modal||!input||!results)return;
        let debounceT=null;
        function esc(s){return (s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
        const TYPE_LABEL={ 'člen':'Člen','vůz':'Vůz','nemovitost':'Nemovitost','bazar':'Bazar' };
        function renderResults(list){
          if(!list.length){ results.innerHTML='<div style="padding:1rem 0;color:var(--ivory-faint);font-family:var(--font-mono);font-size:0.78rem;text-align:center">Nic nenalezeno</div>'; return; }
          results.innerHTML=list.map(r=>{
            const inner='<span style="font-family:var(--font-label);font-size:0.48rem;letter-spacing:0.08em;text-transform:uppercase;color:var(--brass);border:1px solid var(--border-brass);padding:0.1rem 0.4rem;margin-right:0.6rem">'+(TYPE_LABEL[r.type]||r.type)+'</span>'+esc(r.label);
            return r.href ? '<a href="'+r.href+'" style="display:block;padding:0.6rem 0.2rem;border-bottom:1px solid var(--border);color:var(--ivory);text-decoration:none;font-size:0.84rem">'+inner+'</a>' : '<div style="padding:0.6rem 0.2rem;border-bottom:1px solid var(--border);color:var(--ivory);font-size:0.84rem">'+inner+'</div>';
          }).join('');
        }
        function doSearch(q){ if(q.trim().length<2){ results.innerHTML=''; return; } fetch('/api/search?q='+encodeURIComponent(q)).then(r=>r.json()).then(d=>{ if(d.ok) renderResults(d.results); }).catch(()=>{}); }
        input.addEventListener('input',()=>{ clearTimeout(debounceT); const q=input.value; debounceT=setTimeout(()=>doSearch(q),200); });
        window.openGlobalSearch=function(){ modal.classList.add('open'); input.value=''; results.innerHTML=''; setTimeout(()=>input.focus(),50); };
        window.closeGlobalSearch=function(){ modal.classList.remove('open'); };
        modal.addEventListener('click',(e)=>{ if(e.target===modal) closeGlobalSearch(); });
      })();

      // Hlavička stránky: ikona aktivní záložky před nadpisem + volitelný obrázek stránky
      (function pageChrome(){
        var sb=document.getElementById('appSidebar');
        if(sb&&sb.getAttribute('data-page')) document.body.setAttribute('data-page',sb.getAttribute('data-page'));
        if(sb&&sb.getAttribute('data-hero')) document.body.style.setProperty('--page-hero',"url('"+sb.getAttribute('data-hero')+"')");
        function run(){
          var t=document.querySelector('.page-title'), ic=document.querySelector('.app-sidebar .sb-link.active svg');
          if(t&&ic&&!t.querySelector('.pt-ic')){ var s=document.createElement('span'); s.className='pt-ic'; s.innerHTML=ic.outerHTML; t.insertBefore(s,t.firstChild); }
        }
        if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',run); else run();
      })();

      // Přechod mezi záložkami („Změna záložek“): odchod zde, příchod řeší skript v <head> (styles.js).
      // Vypíná se při prefers-reduced-motion a přes localStorage.tabAnim = 'off' (v lehkém režimu zůstává, je levný).
      (function tabChange(){
        var d=document.documentElement;
        function enabled(){
          try{
            if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
            if(localStorage.getItem('tabAnim')==='off') return false;
          }catch(e){}
          return true;
        }
        window.addEventListener('pageshow',function(e){ if(e.persisted) d.classList.remove('tab-leaving','tab-arriving','tab-reveal'); });
        document.addEventListener('click',function(e){
          if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey) return;
          var a=e.target.closest&&e.target.closest('a[href]'); if(!a) return;
          var href=a.getAttribute('href');
          if(!href||href.charAt(0)==='#'||href.indexOf('javascript:')===0||a.target==='_blank'||a.hasAttribute('download')) return;
          var url; try{url=new URL(href,location.href);}catch(err){return;}
          if(url.origin!==location.origin) return;
          if(url.pathname===location.pathname&&url.search===location.search) return;     // jen kotva / tatáž stránka
          if(/^\\/(logout|auth\\/|api\\/)/.test(url.pathname)||/-uploads\\//.test(url.pathname)) return;
          if(!enabled()) return;
          e.preventDefault();
          var hue=a.getAttribute('data-hue')||'';
          try{ sessionStorage.setItem('tabNav',JSON.stringify({t:Date.now(),h:hue})); }catch(err){}
          if(hue!=='') d.style.setProperty('--tab-h',hue);
          d.classList.add('tab-leaving');
          setTimeout(function(){ location.href=url.href; },170);
          setTimeout(function(){ d.classList.remove('tab-leaving'); },6000);       // pojistka, kdyby navigace selhala
        },false);
      })();

      (function darkchat(){
        const bubble = document.getElementById('dcBubble');
        const panel = document.getElementById('dcPanel');
        if(!bubble || !panel) return;
        const closeBtn = document.getElementById('dcPanelClose');
        const logEl = document.getElementById('dcPanelLog');
        const input = document.getElementById('dcPanelInput');
        const sendBtn = document.getElementById('dcPanelSend');
        const badge = document.getElementById('dcBubbleBadge');
        const ME_IC_NAME = ${JSON.stringify(ic)};
        let loaded = false, isOpen = false, unread = 0;
        const seenIds = new Set();

        function esc(s){return (s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
        function fmt(raw){
          let text = esc(raw || '');
          text = text.replace(/\\uE000([^\\uE001]*)\\uE001/g, '<span class="mention">@$1</span>');
          text = text.replace(/\`([^\`\\n]+)\`/g, '<code>$1</code>');
          text = text.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>');
          text = text.replace(/__([^_]+)__/g, '<u>$1</u>');
          text = text.replace(/\\*([^*\\n]+)\\*/g, '<em>$1</em>');
          return text.split('\\n').join('<br>');
        }
        function fmtTime(iso){
          try{ return new Date(iso).toLocaleTimeString('cs-CZ',{timeZone:'Europe/Prague',hour:'2-digit',minute:'2-digit'}); }catch(e){ return ''; }
        }
        function appendMsg(m){
          if(m.id && seenIds.has(m.id)) return;
          if(m.id) seenIds.add(m.id);
          const empty = logEl.querySelector('.dc-empty');
          if(empty) logEl.innerHTML = '';
          const isMe = m.author === ME_IC_NAME;
          const row = document.createElement('div');
          row.className = 'dc-msg' + (isMe ? ' me' : '');
          row.innerHTML = '<div class="dc-msg-meta">'+esc(m.author)+' · '+fmtTime(m.timestamp)+'</div><div class="dc-msg-bubble">'+fmt(m.content||'')+'</div>';
          logEl.appendChild(row);
          logEl.scrollTop = logEl.scrollHeight;
        }
        function setBadge(n){
          unread = n;
          if(n > 0){ badge.textContent = n > 9 ? '9+' : n; badge.style.display='flex'; }
          else badge.style.display = 'none';
        }
        async function loadHistory(){
          logEl.innerHTML = '<div class="ledger-loading">Načítám…</div>';
          try{
            const res = await fetch('/api/darkchat/history');
            const d = await res.json();
            logEl.innerHTML = '';
            if(!d.ok || !d.messages.length){ logEl.innerHTML = '<div class="dc-empty" style="color:var(--ivory-faint);font-family:var(--font-mono);font-size:0.72rem;text-align:center;padding:1rem 0">Zatím žádné zprávy</div>'; return; }
            d.messages.forEach(appendMsg);
            logEl.scrollTop = logEl.scrollHeight;
          }catch(e){ logEl.innerHTML = '<div style="color:var(--ivory-faint);font-family:var(--font-mono);font-size:0.72rem">Nelze načíst historii.</div>'; }
        }
        function openPanel(){
          panel.classList.add('open'); isOpen = true; setBadge(0);
          if(!loaded){ loaded = true; loadHistory(); }
          setTimeout(()=>input.focus(), 150);
        }
        function closePanel(){ panel.classList.remove('open'); isOpen = false; }
        bubble.addEventListener('click', ()=>{ isOpen ? closePanel() : openPanel(); });
        closeBtn.addEventListener('click', closePanel);
        document.addEventListener('click', (e)=>{ if(isOpen && !e.target.closest('.dc-panel') && !e.target.closest('.dc-bubble')) closePanel(); });

        async function send(){
          const content = input.value.trim();
          if(!content) return;
          sendBtn.disabled = true;
          try{
            const res = await fetch('/api/darkchat/send', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ content }) });
            const d = await res.json();
            if(d.ok){ input.value=''; input.style.height='auto'; }
            else if(window.showToast) showToast(d.error||'Odeslání selhalo', true);
          }catch(e){ if(window.showToast) showToast('Odeslání selhalo', true); }
          sendBtn.disabled = false;
        }
        sendBtn.addEventListener('click', send);
        input.addEventListener('keydown', (e)=>{ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); send(); } });
        input.addEventListener('input', function(){ this.style.height='auto'; this.style.height = Math.min(this.scrollHeight, 70)+'px'; });

        if(window.evtSource){
          window.evtSource.addEventListener('darkchatMessage', (e)=>{
            const d = JSON.parse(e.data);
            if(isOpen) appendMsg(d);
            else if(!d.id || !seenIds.has(d.id)) setBadge(unread+1);
          });
        }
      })();
    </script>
  `;
}

module.exports = { renderNav };
