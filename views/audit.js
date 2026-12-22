// audit.js — Albion v3

const { baseStyles } = require('../styles');
const { renderNav } = require('../nav');

function renderAudit(req) {
  return `<!DOCTYPE html><html lang="cs"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Caledonia — Audit</title>
  ${baseStyles()}
  <style>
    .ucet-souhrn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:1rem;margin-bottom:2rem}
    .ucet-card{background:var(--panel2);border:1px solid var(--border-brass);padding:1.3rem 1.5rem;position:relative}
    .ucet-card::before{content:'';position:absolute;top:0;left:0;width:10px;height:10px;border-top:1px solid var(--brass-dim);border-left:1px solid var(--brass-dim)}
    .ucet-card-name{font-family:var(--font-display);font-weight:600;font-style:italic;font-size:0.95rem;margin-bottom:0.8rem;color:var(--ivory)}
    .ucet-card-row{display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:0.74rem;color:var(--ivory-faint);padding:0.22rem 0;border-bottom:1px solid var(--border)}
    .ucet-card-row:last-child{border-bottom:none}
    .src-web{font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.1em;color:var(--oxblood-bright);border:1px solid var(--border-oxblood);padding:0.12rem 0.45rem}
    .src-bot{font-family:var(--font-label);font-size:0.54rem;letter-spacing:0.1em;color:var(--ivory-faint);border:1px solid var(--border);padding:0.12rem 0.45rem}
    #audit-pager button,#jr-pager button{flex:none;width:auto;min-width:130px}
    .au-tabs{display:flex;gap:0.5rem;margin:0 0 1.4rem;flex-wrap:wrap}
    .au-tab{background:transparent;border:1px solid var(--border-brass);color:var(--ivory-dim);padding:0.55rem 1.2rem;font-family:var(--font-label);font-size:0.8rem;letter-spacing:0.06em;text-transform:uppercase;cursor:pointer}
    .au-tab.active{border-color:var(--sec,var(--oxblood-bright));color:var(--sec,var(--oxblood-bright));background:var(--oxblood-faint)}
    .au-badge{font-family:var(--font-label);font-size:0.68rem;letter-spacing:0.06em;padding:0.05rem 0.5rem;border:1px solid;margin-left:0.5rem;white-space:nowrap}
    .au-badge.rb{color:#6FA8C9;border-color:#6FA8C9}.au-badge.rbd{color:var(--ivory-faint);border-color:var(--border-brass)}
    .au-rb-btn{background:transparent;border:1px solid var(--border-brass);color:var(--ivory-dim);padding:0.25rem 0.7rem;font-family:var(--font-label);font-size:0.72rem;letter-spacing:0.05em;text-transform:uppercase;cursor:pointer;white-space:nowrap}
    .au-rb-btn:hover{border-color:#E0645C;color:#E0645C}
    .jr-entry{border:1px solid var(--border);margin-bottom:0.6rem;background:var(--panel2)}
    .jr-head{display:flex;flex-wrap:wrap;gap:0.4rem 1rem;align-items:center;padding:0.7rem 1rem;cursor:pointer}
    .jr-head:hover{background:var(--oxblood-faint)}
    .jr-time{font-family:var(--font-mono);font-size:0.78rem;color:var(--ivory-faint)}
    .jr-file{font-family:var(--font-label);font-size:0.74rem;letter-spacing:0.06em;text-transform:uppercase;color:var(--sec,var(--oxblood-bright))}
    .jr-actor{font-family:var(--font-display);font-style:italic;color:var(--ivory)}
    .jr-route{font-family:var(--font-mono);font-size:0.72rem;color:var(--ivory-faint);flex:1;min-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .jr-ops{padding:0.2rem 1rem 0.9rem;border-top:1px solid var(--border);display:none}
    .jr-entry.open .jr-ops{display:block}
    .jr-op{display:grid;grid-template-columns:5.5rem 1fr;gap:0.2rem 0.8rem;padding:0.45rem 0;border-bottom:1px dashed var(--border);font-size:0.84rem}
    .jr-op:last-child{border-bottom:none}
    .jr-kind{font-family:var(--font-label);font-size:0.7rem;letter-spacing:0.05em;text-transform:uppercase}
    .jr-kind.add{color:#6FBF52}.jr-kind.remove{color:#E0645C}.jr-kind.replace{color:#E3B04B}
    .jr-path{color:var(--ivory-dim);word-break:break-word}
    .jr-val{grid-column:2;font-family:var(--font-mono);font-size:0.76rem;color:var(--ivory-faint);word-break:break-word}
    .jr-val .old{color:#E0645C;text-decoration:line-through;text-decoration-color:rgba(224,100,92,.5)}.jr-val .new{color:#6FBF52}
    .rb-conf{margin-top:0.8rem;padding:0.7rem 0.9rem;border:1px solid #E0645C;color:#E0645C;font-size:0.82rem;line-height:1.5}
    .rb-conf ul{margin:0.4rem 0 0 1.1rem;padding:0}
    .sekce-badge{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:1px solid;font-family:var(--font-label);font-size:0.58rem;font-weight:600;flex-shrink:0;margin-right:0.5rem}
  </style>
  </head><body>
  ${renderNav(req, 'audit')}
  <main>
    <div class="page-header">
      <div>
        <div class="page-label">Organizace Caledonia</div>
        <h1 class="page-title">Audit</h1>
        <p class="page-sub">Záznam všech akcí s porovnáním před → po a možností vrátit chybný zápis</p>
      </div>
    </div>
    <p class="folio-footnote"><strong>Audit.</strong> Chronologicky seřazené záznamy všech akcí v systému — vklady, výběry, finanční pohyby i jejich autoři. Filtruj podle sekce nebo hledej textem.</p>

    <div class="au-tabs" role="tablist">
      <button class="au-tab active" id="tab-sheets" onclick="auditTab('sheets')">Záznamy (sklad, účetnictví)</button>
      <button class="au-tab" id="tab-journal" onclick="auditTab('journal')">Změny dat (garáž, nemovitosti, ceník, mapa…)</button>
    </div>

    <div id="ucet-souhrn-wrap" style="display:none;margin-bottom:2rem">
      <div class="folio-label" style="margin-bottom:1rem">Účetnictví — souhrn per člen</div>
      <div class="ucet-souhrn-grid" id="ucet-souhrn-grid"></div>
    </div>

    <div class="card" id="sheets-card">
      <div style="display:flex;gap:0.8rem;margin-bottom:1.2rem;flex-wrap:wrap;align-items:center">
        <div style="position:relative;flex:1;min-width:220px;max-width:340px">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="position:absolute;left:0.75rem;top:50%;transform:translateY(-50%);width:13px;height:13px;color:var(--ivory-faint);pointer-events:none"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="text" id="audit-search" placeholder="Hledat jméno nebo detail…" style="padding-left:2.1rem">
        </div>
        <span id="audit-result-count" style="font-family:var(--font-mono);font-size:0.64rem;color:var(--ivory-faint)"></span>
      </div>
      <div style="display:flex;gap:0.4rem;margin-bottom:1.5rem;flex-wrap:wrap;align-items:center">
        <button class="typ-btn active-vklad" onclick="filterAudit('vse')" id="filter-vse" style="flex:none;padding:0.4rem 1rem">Vše</button>
        <button class="typ-btn" onclick="filterAudit('Zbraně')" id="filter-zbrane" style="flex:none;padding:0.4rem 1rem">Zbraně</button>
        <button class="typ-btn" onclick="filterAudit('Weed')" id="filter-weed" style="flex:none;padding:0.4rem 1rem">Weed</button>
        <button class="typ-btn" onclick="filterAudit('Drogy')" id="filter-drogy" style="flex:none;padding:0.4rem 1rem">Drogy</button>
        <button class="typ-btn" onclick="filterAudit('Chemky')" id="filter-chemky" style="flex:none;padding:0.4rem 1rem">Chemky</button>
        <button class="typ-btn" onclick="filterAudit('Účetnictví')" id="filter-ucet" style="flex:none;padding:0.4rem 1rem">Účetnictví</button>
        <span style="margin-left:auto;font-family:var(--font-label);font-size:0.8rem;letter-spacing:0.06em;color:var(--ivory-dim);display:flex;align-items:center;gap:0.6rem">
          <span style="display:inline-block;width:6px;height:6px;background:var(--oxblood-bright)"></span>Web
          <span style="display:inline-block;width:6px;height:6px;background:var(--ivory-faint)"></span>Bot
        </span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Čas</th><th>Zdroj</th><th>Sekce</th><th>Typ</th><th>Člen</th><th>Detail</th><th>Před → Po</th><th></th></tr></thead>
          <tbody id="audit-body"></tbody>
        </table>
      </div>
    </div>
    <div class="card" id="journal-card" style="display:none">
      <p style="font-size:0.86rem;color:var(--ivory-dim);line-height:1.6;margin:0 0 1rem">Každá změna dat v sledovaných částech webu (kdo, kdy, co přesně se změnilo). Změnu lze vrátit, pokud se data na dotčených místech od té doby nezměnila — jinak vrať nejdřív novější změny. Smazané fotky se nevrací.</p>
      <div style="display:flex;gap:0.8rem;margin-bottom:1rem;flex-wrap:wrap;align-items:center">
        <select id="jr-file" style="max-width:260px"></select>
        <span id="jr-count" style="font-family:var(--font-mono);font-size:0.72rem;color:var(--ivory-faint)"></span>
      </div>
      <div id="jr-list"></div>
      <div id="jr-pager" style="display:flex;justify-content:space-between;align-items:center;margin-top:1rem;font-family:var(--font-mono);font-size:0.72rem;color:var(--ivory-faint)"></div>
    </div>
  </main>

  <div class="modal-overlay" id="rbModal">
    <div class="modal-box" style="max-width:560px">
      <div class="modal-title" id="rbTitle">Vrátit změnu</div>
      <div class="modal-subtitle" id="rbSub"></div>
      <div id="rbBody"></div>
      <div class="modal-actions">
        <button class="modal-btn-cancel" onclick="closeRb()">Zrušit</button>
        <button class="modal-btn-confirm" id="rbConfirm">Vrátit</button>
      </div>
    </div>
  </div>

  <script>
    let allEvents=[],ucetSouhrn={},activeFilter='vse',searchTerm='',eliteMembers=[];
    let auditOffset=0,auditTotal=0;
    const AUDIT_LIMIT=200;

    // Skeleton řádky místo holého textu "Načítám…" — vypadá o dost svižněji.
    document.getElementById('audit-body').innerHTML =
      '<tr><td colspan="8">'+skeletonRows(8,[1,1,1,1,1,2,1,1])+'</td></tr>';

    async function loadAudit(){
      const res=await fetch('/api/audit?limit='+AUDIT_LIMIT+'&offset='+auditOffset,{cache:'no-store'});
      const data=await res.json();
      allEvents=data.events||[];ucetSouhrn=data.ucetSouhrn||{};eliteMembers=data.elite||[];
      auditTotal=data.total||allEvents.length;
      applyAuditFilters();renderUcetSouhrn();renderAuditPager();
    }

    function renderAuditPager(){
      let pager=document.getElementById('audit-pager');
      if(!pager){
        pager=document.createElement('div');
        pager.id='audit-pager';
        pager.style.cssText='display:flex;justify-content:space-between;align-items:center;margin-top:1rem;font-family:var(--font-mono);font-size:0.72rem;color:var(--ivory-faint)';
        const tableWrap=document.querySelector('.table-wrap');
        tableWrap.insertAdjacentElement('afterend',pager);
      }
      const from=auditOffset+1,to=Math.min(auditOffset+AUDIT_LIMIT,auditTotal);
      pager.innerHTML =
        '<button class="modal-btn-cancel" style="padding:0.4rem 0.9rem"'+(auditOffset<=0?' disabled':'')+' onclick="auditPagePrev()">← Novější</button>'+
        '<span>'+(auditTotal?(from+'–'+to+' z '+auditTotal+' záznamů'):'0 záznamů')+'</span>'+
        '<button class="modal-btn-cancel" style="padding:0.4rem 0.9rem"'+((auditOffset+AUDIT_LIMIT)>=auditTotal?' disabled':'')+' onclick="auditPageNext()">Starší →</button>';
    }
    function auditPagePrev(){ auditOffset=Math.max(0,auditOffset-AUDIT_LIMIT); loadAudit(); }
    function auditPageNext(){ auditOffset+=AUDIT_LIMIT; loadAudit(); }
    window.auditPagePrev=auditPagePrev; window.auditPageNext=auditPageNext;

    function renderUcetSouhrn(){
      const users=Object.keys(ucetSouhrn);
      const wrap=document.getElementById('ucet-souhrn-wrap');
      const grid=document.getElementById('ucet-souhrn-grid');
      if(!users.length){wrap.style.display='none';return;}
      wrap.style.display='block';
      grid.innerHTML=users.map(uz=>{
        const s=ucetSouhrn[uz];
        const netUsd=s.prijem_usd-s.vydaj_usd,netPesos=s.prijem_pesos-s.vydaj_pesos;
        return '<div class="ucet-card">'+
          '<div class="ucet-card-name">'+esc(uz)+'</div>'+
          (s.prijem_usd||s.vydaj_usd?
            '<div class="ucet-card-row"><span>Příjem USD</span><span style="color:#6FBF52">$'+s.prijem_usd.toLocaleString('cs-CZ')+'</span></div>'+
            '<div class="ucet-card-row"><span>Výdaj USD</span><span style="color:var(--oxblood-bright)">$'+s.vydaj_usd.toLocaleString('cs-CZ')+'</span></div>'+
            '<div class="ucet-card-row"><span>Net USD</span><span style="color:'+(netUsd>=0?'#6FBF52':'var(--oxblood-bright)')+'">'+(netUsd>=0?'+':'')+'$'+Math.round(netUsd).toLocaleString('cs-CZ')+'</span></div>':'')+
          (s.prijem_pesos||s.vydaj_pesos?
            '<div class="ucet-card-row"><span>Příjem Pesos</span><span style="color:#6FBF52">₱'+s.prijem_pesos.toLocaleString('cs-CZ')+'</span></div>'+
            '<div class="ucet-card-row"><span>Net Pesos</span><span style="color:'+(netPesos>=0?'#6FBF52':'var(--oxblood-bright)')+'">₱'+Math.round(netPesos).toLocaleString('cs-CZ')+'</span></div>':'')+
        '</div>';
      }).join('');
    }

    function esc(s){return (s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
    function fmtNum(n){return (Math.round(n*100)/100).toLocaleString('cs-CZ');}

    function renderTable(events){
      const tbody=document.getElementById('audit-body');
      if(!events.length){tbody.innerHTML='<tr><td colspan="8" style="padding:1.5rem">'+ledgerEmptyHTML('Žádné záznamy',true)+'</td></tr>';return;}
      const SEKCE={
        'Zbraně':{letter:'🔫',color:'var(--brass)'},
        'Weed':{letter:'🌿',color:'#7A9A4A'},
        'Drogy':{letter:'💊',color:'var(--oxblood-bright)'},
        'Chemky':{letter:'⚗️',color:'#6FA8C9'},
        'Účetnictví':{letter:'💰',color:'var(--brass-bright)'},
      };
      tbody.innerHTML=events.map(e=>{
        const typCls=e.typ==='VKLAD'||e.typ==='PŘÍJEM'?'vklad':'vyber';
        const src=e.source==='web'?'<span class="src-web">WEB</span>':'<span class="src-bot">BOT</span>';
        const mono=SEKCE[e.sekce]||{letter:'?',color:'var(--ivory-faint)'};
        const badge='<span class="sekce-badge" style="border-color:'+mono.color+';color:'+mono.color+'">'+mono.letter+'</span>';
        const isElite=eliteMembers.includes(e.uzivatel);
        const diffCell=e.diff?'<td style="white-space:nowrap;font-family:var(--font-mono);font-size:0.78rem"><span style="color:var(--ivory-faint)">'+esc(e.diff.what)+':</span> '+fmtNum(e.diff.before)+' → <b style="color:'+(e.diff.after>=e.diff.before?'#6FBF52':'#E0645C')+'">'+fmtNum(e.diff.after)+'</b></td>':'<td></td>';
        const badge2=e.rollbackOf?'<span class="au-badge rb">VRÁCENÍ</span>':(e.rolledBack?'<span class="au-badge rbd">VRÁCENO</span>':'');
        const actCell='<td>'+(e.rollbackable?'<button class="au-rb-btn" data-sheet="'+esc(e.sekce)+'" data-row="'+esc(e.row)+'" data-key="'+esc(e.key)+'">Vrátit</button>':'')+'</td>';
        return '<tr'+(isElite?' class="rank-elite"':'')+(e.rolledBack?' style="opacity:.55"':'')+'>'+
          '<td style="white-space:nowrap;color:var(--ivory-faint);font-family:var(--font-mono);font-size:0.78rem">'+esc(e.cas)+'</td>'+
          '<td>'+src+'</td>'+
          '<td style="display:flex;align-items:center">'+badge+esc(e.sekce)+'</td>'+
          '<td><span class="badge '+typCls+'">'+esc(e.typ)+'</span></td>'+
          '<td style="color:var(--ivory);font-family:var(--font-display);font-style:italic">'+esc(e.uzivatel)+(isElite?'<span class="rank-elite-tag">★</span>':'')+'</td>'+
          '<td style="color:var(--ivory-dim)">'+esc(e.detail)+badge2+'</td>'+
          diffCell+actCell+
        '</tr>';
      }).join('');
    }

    function applyAuditFilters(){
      let filtered=activeFilter==='vse'?allEvents:allEvents.filter(e=>e.sekce===activeFilter);
      if(searchTerm){const q=searchTerm.toLowerCase();filtered=filtered.filter(e=>(e.uzivatel||'').toLowerCase().includes(q)||(e.detail||'').toLowerCase().includes(q));}
      renderTable(filtered);
      const countEl=document.getElementById('audit-result-count');
      if(countEl)countEl.textContent=searchTerm?(filtered.length+' / '+allEvents.length+' záznamů'):'';
    }

    function filterAudit(sekce){
      activeFilter=sekce;
      document.querySelectorAll('[id^=filter-]').forEach(b=>b.className='typ-btn');
      const map={'vse':'filter-vse','Zbraně':'filter-zbrane','Weed':'filter-weed','Drogy':'filter-drogy','Chemky':'filter-chemky','Účetnictví':'filter-ucet'};
      const btn=document.getElementById(map[sekce]);
      if(btn)btn.className='typ-btn active-vklad';
      applyAuditFilters();
      document.getElementById('ucet-souhrn-wrap').style.display=(sekce==='vse'||sekce==='Účetnictví')?'block':'none';
    }

    let _searchDebounce=null;
    document.getElementById('audit-search').addEventListener('input',(e)=>{
      clearTimeout(_searchDebounce);
      _searchDebounce=setTimeout(()=>{searchTerm=e.target.value.trim();applyAuditFilters();},150);
    });


    // ── MODAL "Vrátit" ─────────────────────────────────────────────────────
    let rbAction=null,rbBusy=false;
    function openRb(title,sub,bodyHtml,label,action){
      document.getElementById('rbTitle').textContent=title;document.getElementById('rbSub').textContent=sub||'';
      document.getElementById('rbBody').innerHTML=bodyHtml||'';
      const b=document.getElementById('rbConfirm');b.textContent=label||'Vrátit';b.disabled=false;rbAction=action;
      document.getElementById('rbModal').classList.add('open');
    }
    function closeRb(){document.getElementById('rbModal').classList.remove('open');rbAction=null;}
    window.closeRb=closeRb;
    document.getElementById('rbConfirm').addEventListener('click',async()=>{
      if(!rbAction||rbBusy)return;rbBusy=true;const b=document.getElementById('rbConfirm');b.disabled=true;b.textContent='Vracím…';
      try{await rbAction();}catch(e){showToast('Chyba: '+e.message,true);}
      rbBusy=false;b.disabled=false;b.textContent='Vrátit';
    });
    document.getElementById('rbModal').addEventListener('click',(e)=>{if(e.target===e.currentTarget)closeRb();});
    document.addEventListener('keydown',(e)=>{if(e.key==='Escape')closeRb();});

    // ── Vrácení řádku (Sheets) ─────────────────────────────────────────────
    document.getElementById('audit-body').addEventListener('click',(ev)=>{
      const btn=ev.target.closest('.au-rb-btn');if(!btn)return;
      const sheet=btn.dataset.sheet,row=parseInt(btn.dataset.row,10),key=btn.dataset.key;
      const e=allEvents.find(x=>x.sekce===sheet&&String(x.row)===String(row)&&x.key===key);if(!e)return;
      const dir=(e.typ==='VKLAD'||e.typ==='PŘÍJEM')?'odebere':'vrátí zpět';
      openRb('Vrátit záznam','Přidá se protizápis; původní řádek zůstane v tabulce.',
        '<p style="font-size:0.9rem;line-height:1.6;color:var(--ivory-dim)"><b style="color:var(--ivory)">'+esc(e.sekce)+' · '+esc(e.typ)+'</b><br>'+esc(e.detail)+'<br><span style="color:var(--ivory-faint)">'+esc(e.cas)+' · '+esc(e.uzivatel)+'</span></p>'+
        (e.diff?'<p style="font-size:0.86rem;color:var(--ivory-dim)">Stav „'+esc(e.diff.what)+'“ se vrátí z <b>'+fmtNum(e.diff.after)+'</b> o tento záznam ('+dir+').</p>':''),
        'Vrátit záznam',async()=>{
          const res=await fetch('/api/audit/rollback-row',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sheet,row,key})});
          const d=await res.json();
          if(d.ok){closeRb();showToast('Záznam vrácen');setTimeout(loadAudit,600);}
          else document.getElementById('rbBody').insertAdjacentHTML('beforeend','<div class="rb-conf">'+esc(d.error||'Chyba')+'</div>');
        });
    });

    // ── Záložky ────────────────────────────────────────────────────────────
    function auditTab(t){
      const j=t==='journal';
      document.getElementById('tab-sheets').classList.toggle('active',!j);document.getElementById('tab-journal').classList.toggle('active',j);
      document.getElementById('sheets-card').style.display=j?'none':'';
      document.getElementById('journal-card').style.display=j?'':'none';
      document.getElementById('ucet-souhrn-wrap').style.display=(!j&&Object.keys(ucetSouhrn).length&&(activeFilter==='vse'||activeFilter==='Účetnictví'))?'block':'none';
      if(j)loadJournal();
    }
    window.auditTab=auditTab;

    // ── Žurnál změn dat ────────────────────────────────────────────────────
    let jOffset=0,jTotal=0,jFile='',jEntries=[];const J_LIMIT=60;
    function fmtVal(v){
      if(v===undefined)return '—';
      if(v&&v.__big)return '[velká hodnota, '+v.size+' znaků]';
      let s=typeof v==='string'?'„'+v+'“':JSON.stringify(v);
      if(s===undefined)return '—';
      return s.length>160?s.slice(0,157)+'…':s;
    }
    function opHtml(o){
      const kind={add:'přidáno',remove:'odebráno',replace:'změněno'}[o.op]||o.op;
      let val='';
      if(o.op==='replace')val='<span class="old">'+esc(fmtVal(o.old))+'</span> → <span class="new">'+esc(fmtVal(o.new))+'</span>';
      else if(o.op==='add')val='<span class="new">'+esc(fmtVal(o.new))+'</span>';
      else val='<span class="old">'+esc(fmtVal(o.old))+'</span>';
      return '<div class="jr-op"><span class="jr-kind '+esc(o.op)+'">'+esc(kind)+'</span><span class="jr-path">'+esc(o.path)+'</span><span class="jr-val">'+val+'</span></div>';
    }
    function renderJournal(){
      const box=document.getElementById('jr-list');
      if(!jEntries.length){box.innerHTML=ledgerEmptyHTML('Zatím žádné zaznamenané změny',true);}
      else box.innerHTML=jEntries.map((e,i)=>{
        const when=new Date(e.ts).toLocaleString('cs-CZ',{timeZone:'Europe/Prague'});
        const badges=(e.rollbackOf?'<span class="au-badge rb">VRÁCENÍ</span>':'')+(e.rolledBack?'<span class="au-badge rbd">VRÁCENO</span>':'')+(e.truncated?'<span class="au-badge rbd">ZKRÁCENO</span>':'');
        const canRb=e.kind==='json'&&!e.nr&&!e.rolledBack;
        const n=e.opsTotal||0;
        const body=e.kind==='manual'?'<div class="jr-op"><span class="jr-kind replace">akce</span><span class="jr-path">'+esc(e.summary||'')+'</span></div>':(e.ops||[]).map(opHtml).join('');
        return '<div class="jr-entry" data-i="'+i+'"><div class="jr-head"><span class="jr-time">'+esc(when)+'</span><span class="jr-file">'+esc(e.label||e.file)+'</span><span class="jr-actor">'+esc(e.actor)+'</span>'+
          '<span class="jr-route">'+esc(e.route||'')+'</span><span style="font-family:var(--font-mono);font-size:0.76rem;color:var(--ivory-dim)">'+(e.kind==='manual'?'ruční akce':(n+' '+(n===1?'změna':n<5?'změny':'změn')))+'</span>'+badges+
          (canRb?'<button class="au-rb-btn" data-i="'+i+'">Vrátit</button>':'')+'</div><div class="jr-ops">'+body+'</div></div>';
      }).join('');
      document.getElementById('jr-count').textContent=jTotal+' záznamů';
      const from=jTotal?jOffset+1:0,to=Math.min(jOffset+J_LIMIT,jTotal);
      document.getElementById('jr-pager').innerHTML=
        '<button class="modal-btn-cancel" style="padding:0.4rem 0.9rem"'+(jOffset<=0?' disabled':'')+' id="jr-prev">← Novější</button><span>'+from+'–'+to+' z '+jTotal+'</span>'+
        '<button class="modal-btn-cancel" style="padding:0.4rem 0.9rem"'+((jOffset+J_LIMIT)>=jTotal?' disabled':'')+' id="jr-next">Starší →</button>';
      const pv=document.getElementById('jr-prev'),nx=document.getElementById('jr-next');
      if(pv)pv.onclick=()=>{jOffset=Math.max(0,jOffset-J_LIMIT);loadJournal();};
      if(nx)nx.onclick=()=>{jOffset+=J_LIMIT;loadJournal();};
    }
    async function loadJournal(){
      try{
        const res=await fetch('/api/audit/journal?limit='+J_LIMIT+'&offset='+jOffset+'&file='+encodeURIComponent(jFile),{cache:'no-store'});
        const d=await res.json();
        if(!d.ok){document.getElementById('jr-list').innerHTML='<div style="color:var(--ivory-faint);padding:1rem">'+esc(d.error||'Chyba')+'</div>';return;}
        jEntries=d.entries||[];jTotal=d.total||0;
        const sel=document.getElementById('jr-file');
        if(!sel.options.length){sel.innerHTML='<option value="">Všechny sekce</option>'+(d.files||[]).map(f=>'<option value="'+esc(f.file)+'">'+esc(f.label)+'</option>').join('');sel.value=jFile;}
        renderJournal();
      }catch(e){document.getElementById('jr-list').textContent='Chyba načtení: '+e.message;}
    }
    document.getElementById('jr-file').addEventListener('change',(e)=>{jFile=e.target.value;jOffset=0;loadJournal();});
    document.getElementById('jr-list').addEventListener('click',(ev)=>{
      const btn=ev.target.closest('.au-rb-btn');
      if(btn){
        const e=jEntries[parseInt(btn.dataset.i,10)];if(!e)return;
        openRb('Vrátit změnu','Obnoví se původní hodnoty — pokud se data od té doby nezměnila.',
          '<p style="font-size:0.88rem;color:var(--ivory-dim);line-height:1.6"><b style="color:var(--ivory)">'+esc(e.label)+'</b> · '+esc(e.actor)+' · '+esc(new Date(e.ts).toLocaleString('cs-CZ',{timeZone:'Europe/Prague'}))+'</p><div style="max-height:260px;overflow:auto">'+(e.ops||[]).slice(0,25).map(opHtml).join('')+'</div>'+((e.ops||[]).length>25?'<p style="color:var(--ivory-faint);font-size:0.78rem">… a další změny</p>':''),
          'Vrátit změnu',async()=>{
            const res=await fetch('/api/audit/journal/'+encodeURIComponent(e.id)+'/rollback',{method:'POST'});
            const d=await res.json();
            if(d.ok){closeRb();showToast('Změna vrácena ('+(d.label||'')+')');loadJournal();}
            else{
              const old=document.querySelector('#rbBody .rb-conf');if(old)old.remove();
              document.getElementById('rbBody').insertAdjacentHTML('beforeend','<div class="rb-conf">'+esc(d.error||'Chyba')+(d.conflicts?'<ul>'+d.conflicts.map(c=>'<li>'+esc(c.path)+' ('+esc(c.reason)+')</li>').join('')+'</ul>':'')+'</div>');
            }
          });
        return;
      }
      const head=ev.target.closest('.jr-head');if(head)head.parentElement.classList.toggle('open');
    });

    loadAudit();
    const evtSrc=new EventSource('/api/events');
    ['skladUpdate','ucetUpdate'].forEach(ev=>evtSrc.addEventListener(ev,()=>setTimeout(loadAudit,2000)));
    ['garageUpdate','nemovitostiUpdate','mapUpdate','skladUpdate','ucetUpdate'].forEach(ev=>evtSrc.addEventListener(ev,()=>{if(document.getElementById('journal-card').style.display!=='none')setTimeout(loadJournal,1500);}));
  </script>
  </body></html>`;
}

module.exports = { renderAudit };
