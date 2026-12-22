// garaz.js — Albion v3 · Heraldická garáž
 
const { baseStyles, ledgerEmpty } = require('../styles');
const { renderNav } = require('../nav');
 
function renderGaraz(req) {
  const canManage = req.session.accessLevel === 1; // jen Founder/Council smí mazat/upravovat vozy
  const me = JSON.stringify(req.session.icName || '').replace(/</g, '\\u003c'); // kdo je přihlášen (tuning smí i ten, kdo vůz přidal/koupil)
  return `<!DOCTYPE html><html lang="cs"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Caledonia — Garáž</title>
  ${baseStyles()}
  <style>
    .garage-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:1.6rem}
 
    .car-card{
      background:var(--panel2);border:1px solid var(--border);
      overflow:hidden;transition:border-color 0.2s,transform 0.2s;
      box-shadow:var(--shadow-card);position:relative;display:flex;flex-direction:column;
    }
    .car-card::before{content:'';position:absolute;top:0;left:0;width:14px;height:14px;border-top:1px solid var(--brass-dim);border-left:1px solid var(--brass-dim);z-index:2}
    .car-card::after{content:'';position:absolute;bottom:0;right:0;width:14px;height:14px;border-bottom:1px solid var(--brass-dim);border-right:1px solid var(--brass-dim);z-index:2}
    .car-card:hover{border-color:var(--border-brass);transform:translateY(-3px)}
 
    .car-photo{
      width:100%;aspect-ratio:16/10;background:var(--panel3);
      position:relative;overflow:hidden;flex-shrink:0;
      display:flex;align-items:center;justify-content:center;
    }
    .car-photo img{width:100%;height:100%;object-fit:cover;display:block}
    .car-photo-empty{
      display:flex;flex-direction:column;align-items:center;gap:0.5rem;
      color:var(--ivory-faint);font-family:var(--font-label);font-size:0.56rem;
      letter-spacing:0.12em;text-transform:uppercase;
    }
    .car-photo-empty svg{width:28px;height:28px;opacity:0.3}
 
    /* SPZ štítek — heraldický styl (vždy světlý štítek + tmavý text, nezávisle na tématu) */
    .car-plate{
      position:absolute;left:0.8rem;bottom:0.8rem;
      background:#EDE6D4;color:#15110C;
      font-family:var(--font-label);font-weight:700;font-size:0.88rem;letter-spacing:0.1em;
      padding:0.3rem 0.75rem;
      border:2px solid #15110C;
      box-shadow:0 4px 16px rgba(0,0,0,0.5);
    }
 
    .car-body{padding:1.3rem 1.4rem 1.4rem;display:flex;flex-direction:column;gap:0.6rem;flex:1}
    .car-name{font-family:var(--font-display);font-weight:600;font-style:italic;font-size:1.1rem;color:var(--ivory);line-height:1.2}
    .car-price{font-family:var(--font-display);font-size:0.95rem;color:var(--brass);font-weight:700;font-style:italic}
    .car-price .tag{font-family:var(--font-label);font-size:0.52rem;color:var(--ivory-faint);letter-spacing:0.1em;text-transform:uppercase;margin-left:0.4rem}
    .car-meta{display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:0.72rem;color:var(--ivory-faint);padding:0.3rem 0;border-top:1px solid var(--border)}
    .car-meta span:first-child{color:var(--brass);font-size:0.58rem;letter-spacing:0.1em;text-transform:uppercase;font-family:var(--font-label)}
    .car-purpose{font-family:var(--font-body);font-size:0.82rem;color:var(--ivory-dim);line-height:1.6;margin-top:0.2rem;flex:1;font-weight:300}
    .car-actions{display:flex;gap:0.5rem;margin-top:0.6rem}
    .car-action-btn{
      flex:1;padding:0.5rem;background:transparent;
      border:1px solid var(--border-brass);
      color:var(--ivory-dim);font-family:var(--font-label);font-size:0.56rem;
      letter-spacing:0.1em;text-transform:uppercase;cursor:pointer;
      transition:all 0.15s;
    }
    .car-action-btn:hover{border-color:var(--brass);color:var(--brass-bright)}
    .car-action-btn.danger:hover{border-color:var(--oxblood-bright);color:var(--oxblood-bright)}
 
    /* Upload zone */
    .upload-zone{
      border:1px solid var(--border-brass);
      padding:1.6rem;text-align:center;cursor:pointer;
      transition:border-color 0.2s,background 0.2s;position:relative;
      background:var(--input-bg);min-height:130px;
      display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.6rem;
      overflow:hidden;
    }
    .upload-zone:hover,.upload-zone.drag-over{border-color:var(--brass);background:var(--brass-faint)}
    .upload-zone svg{width:26px;height:26px;color:var(--ivory-faint);flex-shrink:0}
    .upload-zone-text{font-family:var(--font-label);font-size:0.58rem;letter-spacing:0.08em;text-transform:uppercase;color:var(--ivory-faint);line-height:1.8}
    .upload-zone-text strong{color:var(--brass)}
    .upload-preview{width:100%;height:100%;position:absolute;inset:0;object-fit:cover}
    .upload-clear{
      position:absolute;top:0.5rem;right:0.5rem;z-index:2;
      width:24px;height:24px;border-radius:50%;background:rgba(0,0,0,0.7);
      color:var(--ivory);border:1px solid rgba(255,255,255,0.2);cursor:pointer;
      display:none;align-items:center;justify-content:center;font-size:0.85rem;line-height:1;
    }
    .upload-zone.has-image .upload-clear{display:flex}
    .upload-zone.has-image .upload-zone-text,.upload-zone.has-image svg{display:none}
 
    /* ── TUNING ── */
    .car-breakdown{display:flex;gap:0.9rem;flex-wrap:wrap;font-family:var(--font-mono);font-size:0.74rem;color:var(--ivory-faint);margin-top:-0.2rem}
    .car-breakdown span:last-child{color:var(--sec,var(--oxblood-bright))}
    .tune-box{max-width:640px;max-height:92vh;overflow-y:auto}
    .tune-chips{display:flex;flex-wrap:wrap;gap:0.5rem;margin:0.4rem 0 1.1rem}
    .tune-chip{border:1px solid var(--border-brass);padding:0.35rem 0.7rem;font-family:var(--font-mono);font-size:0.78rem;color:var(--ivory-dim)}
    .tune-chip b{color:var(--ivory);margin-left:0.35rem}
    .tune-chip.total{border-color:var(--sec,var(--oxblood-bright));color:var(--sec,var(--oxblood-bright))}
    .tune-list{display:flex;flex-direction:column;border-top:1px solid var(--border);margin-bottom:1.1rem}
    .tune-row{display:grid;grid-template-columns:5.2rem 1fr auto auto;gap:0.7rem;align-items:baseline;padding:0.6rem 0.2rem;border-bottom:1px solid var(--border);font-size:0.86rem}
    .tune-date{font-family:var(--font-mono);font-size:0.74rem;color:var(--ivory-faint)}
    .tune-name small{display:block;color:var(--ivory-faint);font-size:0.74rem;margin-top:0.1rem}
    .tune-type{font-family:var(--font-label);font-size:0.7rem;letter-spacing:0.05em;text-transform:uppercase;padding:0.05rem 0.5rem;border:1px solid var(--border-brass);color:var(--ivory-dim);white-space:nowrap}
    .tune-type.vykon{color:#E3B04B;border-color:#E3B04B}.tune-type.vizual{color:#6FA8C9;border-color:#6FA8C9}
    .tune-price{font-family:var(--font-mono);color:var(--ivory);white-space:nowrap}
    .tune-del{background:none;border:0;color:var(--ivory-faint);cursor:pointer;font-size:0.95rem;padding:0 0.3rem}
    .tune-del:hover{color:#E0645C}
    .tune-photos{display:flex;gap:0.5rem;overflow-x:auto;padding-bottom:0.4rem;margin-bottom:1.1rem}
    .tune-photos a{flex:0 0 96px;display:block;position:relative}
    .tune-photos img{width:96px;height:62px;object-fit:cover;border:1px solid var(--border-brass);display:block}
    .tune-photos small{display:block;font-size:0.66rem;color:var(--ivory-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:96px}
    .tune-form{border-top:1px solid var(--border);padding-top:1rem}
    .tune-form h4{font-family:var(--font-display);font-size:1.05rem;color:var(--ivory);margin:0 0 0.7rem;font-weight:600}
    .tune-need{font-size:0.8rem;color:var(--ivory-dim);margin:0.3rem 0 0.9rem;line-height:1.5}
    .tune-need b{color:var(--sec,var(--oxblood-bright))}
    .tune-zone{min-height:96px}
    .tune-empty{color:var(--ivory-faint);font-style:italic;padding:0.8rem 0.2rem;font-size:0.86rem}
    @media(max-width:640px){.tune-row{grid-template-columns:1fr auto;grid-template-areas:'d p' 'n n' 't x'}.tune-row .tune-date{grid-area:d}.tune-row .tune-price{grid-area:p}.tune-row .tune-name{grid-area:n}.tune-row .tune-type{grid-area:t;justify-self:start}.tune-row .tune-del{grid-area:x;justify-self:end}}

    @media(max-width:640px){.garage-grid{grid-template-columns:1fr}}
  </style>
  </head><body>
  ${renderNav(req, 'garaz')}
  <main>
    <div class="page-header">
      <div>
        <div class="page-label">Caledonia — Majetek organizace</div>
        <h1 class="page-title">Garáž</h1>
        <p class="page-sub">Vozový park, SPZ, hodnota a určení každého vozu</p>
      </div>
      <button class="quick-btn primary" onclick="openCarModal()" style="flex-shrink:0">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:12px;height:12px"><path d="M12 5v14M5 12h14"/></svg>
        <span>Přidat vůz</span>
      </button>
    </div>
    <p class="folio-footnote"><strong>Vozový park.</strong> Každý záznam nese SPZ, model, cenu v San Andreas Dollars (PDM), kdo vůz pořídil a k čemu slouží. Záznamy vidí všichni členové.</p>
 
    <div id="garage-loading" class="ledger-loading">Načítám vozový park…</div>
    <div class="ls-toolbar">
        <label class="ls-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input type="search" id="lsq" placeholder="Hledat vůz, SPZ, majitele…" autocomplete="off"></label>
        <select id="lss" aria-label="Řazení"><option value="new">Nejnovější</option><option value="price-desc">Nejdražší</option><option value="price-asc">Nejlevnější</option><option value="name">Podle názvu</option></select>
        <span class="ls-count" id="lsc"></span>
      </div>
      <div id="garage-grid" class="garage-grid"></div>
  </main>
 
  <!-- Modal -->
  <div class="modal-overlay" id="carModal">
    <div class="modal-box" id="carModalBox" style="max-width:500px">
      <div class="modal-title" id="carModalTitle">Přidat vůz</div>
      <div class="modal-subtitle" id="carModalSub">Vyplň údaje. Fotku vlož přes Ctrl+V nebo nahraj ze souboru.</div>
 
      <div class="form-group" style="margin-bottom:1rem">
        <label>Fotka vozu</label>
        <div class="upload-zone" id="uploadZone" tabindex="0">
          <button type="button" class="upload-clear" id="uploadClear" onclick="clearCarImage(event)">✕</button>
          <img class="upload-preview" id="uploadPreview" style="display:none">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="1"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
          <div class="upload-zone-text"><strong>Klikni</strong> pro výběr &nbsp;·&nbsp; <strong>Ctrl+V</strong> screenshot</div>
        </div>
        <input type="file" id="carImageFile" accept="image/*" style="display:none">
      </div>
 
      <div class="form-row">
        <div class="form-group"><label>SPZ</label><input type="text" id="car-spz" placeholder="ABC 123" maxlength="12"></div>
        <div class="form-group"><label>Cena (SAD)</label><input type="number" id="car-cena" min="0" placeholder="250000"></div>
      </div>
      <div class="form-group" style="margin-bottom:0.85rem"><label>Model / název vozu</label><input type="text" id="car-nazev" placeholder="Obey Tailgater…"></div>
      <div class="form-group" style="margin-bottom:0.85rem"><label>Kdo vůz koupil</label><input type="text" id="car-kupil" placeholder="IC jméno"></div>
      <div class="form-group" style="margin-bottom:0.5rem"><label>K čemu slouží</label><textarea id="car-ucel" placeholder="Krátký popis…" rows="3"></textarea></div>
 
      <div class="modal-actions">
        <button class="modal-btn-cancel" onclick="closeCarModal()">Zrušit</button>
        <button class="modal-btn-confirm" id="carModalConfirmBtn" onclick="submitCar()">Uložit vůz</button>
      </div>
    </div>
  </div>
  <!-- Tuning modal -->
  <div class="modal-overlay" id="tuneModal">
    <div class="modal-box tune-box">
      <div class="modal-title" id="tuneTitle">Tuning</div>
      <div class="modal-subtitle" id="tuneSub"></div>
      <div class="tune-chips" id="tuneChips"></div>
      <div class="folio-label" style="margin-bottom:0.4rem">Zapsaný tuning</div>
      <div class="tune-list" id="tuneList"></div>
      <div class="folio-label" style="margin-bottom:0.5rem">Fotky vozu</div>
      <div class="tune-photos" id="tunePhotos"></div>
      <div class="tune-form" id="tuneForm"></div>
      <div class="modal-actions"><button class="modal-btn-cancel" onclick="closeTune()">Zavřít</button></div>
    </div>
  </div>
  <div class="toast" id="toast"></div>
 
  <script>
    var _garageHandlers={};
    window.openCarModal=function(){_garageHandlers.open&&_garageHandlers.open();};
    window.closeCarModal=function(){_garageHandlers.close&&_garageHandlers.close();};
    window.editCar=function(id){_garageHandlers.edit&&_garageHandlers.edit(id);};
    window.deleteCar=function(id){_garageHandlers.del&&_garageHandlers.del(id);};
    window.submitCar=function(){_garageHandlers.submit&&_garageHandlers.submit();};
    window.clearCarImage=function(e){_garageHandlers.clearImg&&_garageHandlers.clearImg(e);};
    window.openTune=function(id){_garageHandlers.tune&&_garageHandlers.tune(id);};
    window.closeTune=function(){_garageHandlers.tuneClose&&_garageHandlers.tuneClose();};
 
    document.addEventListener('DOMContentLoaded',function(){
      const CAN_MANAGE=${canManage};
      const ME=${me};
      let CARS=[],editingCarId=null,pendingImageData=null;
      function esc(s){return(s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
      function canTune(car){return CAN_MANAGE||(ME&&(car.pridal===ME||car.kupil===ME));}
      function tuneSum(car){return (car.tuning||[]).reduce(function(a,t){return a+(+t.cena||0);},0);}
      function fmtDate(d){if(!d)return '';var p=String(d).split('-');return p.length===3?((+p[2])+'. '+(+p[1])+'. '+p[0]):d;}
      function money(n){return '$'+Math.round(n||0).toLocaleString('cs-CZ');}
 
      function carCardHtml(car){
        const photo=car.image
          ?'<img src="'+esc(car.image)+'" alt="'+esc(car.nazev)+'" loading="lazy">'
          :'<div class="car-photo-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="1"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>Bez fotky</div>';
        return '<div class="car-card tilt-card">'+
          '<div class="tilt-glare"></div>'+
          '<div class="car-photo">'+photo+'<div class="car-plate">'+esc(car.spz)+'</div></div>'+
          '<div class="car-body">'+
            '<div class="car-name">'+esc(car.nazev)+'</div>'+
            '<div class="car-price">'+money((+car.cena||0)+tuneSum(car))+'<span class="tag">'+(tuneSum(car)?'celková hodnota · SAD':'PDM · SAD')+'</span></div>'+
            (tuneSum(car)?'<div class="car-breakdown"><span>Základ '+money(car.cena)+'</span><span>Tuning +'+money(tuneSum(car))+'</span></div>':'')+
            '<div class="car-meta"><span>Koupil</span><span>'+esc(car.kupil)+'</span></div>'+
            (car.ucel?'<div class="car-purpose">'+esc(car.ucel)+'</div>':'<div class="car-purpose" style="color:var(--ivory-faint);font-style:italic">Účel nezadán</div>')+
            '<div class="car-actions">'+
              '<button class="car-action-btn" onclick="openTune(&quot;'+esc(car.id)+'&quot;)">Tuning'+((car.tuning||[]).length?' ('+car.tuning.length+')':'')+'</button>'+
              (CAN_MANAGE?(
              '<button class="car-action-btn" onclick="editCar(&quot;'+esc(car.id)+'&quot;)">Upravit</button>'+
              '<button class="car-action-btn danger" onclick="deleteCar(&quot;'+esc(car.id)+'&quot;)">Smazat</button>'):'')+
            '</div>'+
          '</div>'+
        '</div>';
      }
 
      let lsQuery='',lsSort='new';
      function carValue(c){return (+c.cena||0)+tuneSum(c);}
      function visibleCars(){
        const q=lsQuery.trim().toLowerCase();
        let list=CARS.filter(c=>!q||[c.nazev,c.spz,c.kupil,c.pridal,c.ucel].join(' ').toLowerCase().indexOf(q)>=0);
        const by={'new':(a,b)=>(b.createdAt||0)-(a.createdAt||0),'price-desc':(a,b)=>carValue(b)-carValue(a),'price-asc':(a,b)=>carValue(a)-carValue(b),'name':(a,b)=>String(a.nazev).localeCompare(String(b.nazev),'cs')};
        return list.sort(by[lsSort]||by.new);
      }
      function renderGarage(){
        const grid=document.getElementById('garage-grid');
        const cnt=document.getElementById('lsc');
        if(!CARS.length){grid.innerHTML=ledgerEmptyHTML('Garáž je prázdná — žádný vůz nebyl dosud zapsán');if(cnt)cnt.textContent='';return;}
        const list=visibleCars();
        if(cnt)cnt.textContent=list.length+(list.length===1?' vůz':list.length<5?' vozy':' vozů')+' · hodnota '+money(list.reduce((a,c)=>a+carValue(c),0));
        grid.innerHTML=list.length?list.map(carCardHtml).join(''):ledgerEmptyHTML('Žádný vůz neodpovídá hledání');
      }
      (function lsBind(){
        const q=document.getElementById('lsq'),sel=document.getElementById('lss');
        if(q)q.addEventListener('input',function(){lsQuery=this.value;renderGarage();});
        if(sel)sel.addEventListener('change',function(){lsSort=this.value;renderGarage();});
      })();
 
      // 3D tilt-hover (#12) — delegovaný listener, funguje i pro nově vykreslené karty
      (function tiltDelegate(){
        const MAX=7;
        const grid=document.getElementById('garage-grid');
        grid.addEventListener('mousemove',(e)=>{
          const card=e.target.closest('.tilt-card');
          if(!card||!grid.contains(card))return;
          const r=card.getBoundingClientRect();
          const px=(e.clientX-r.left)/r.width, py=(e.clientY-r.top)/r.height;
          card.style.setProperty('--ry',((px-0.5)*MAX*2)+'deg');
          card.style.setProperty('--rx',(-(py-0.5)*MAX*2)+'deg');
          card.style.setProperty('--tz','4px');
          card.style.setProperty('--gx',(px*100)+'%');
          card.style.setProperty('--gy',(py*100)+'%');
          card.classList.remove('tilt-reset');
        });
        grid.addEventListener('mouseout',(e)=>{
          const card=e.target.closest('.tilt-card');
          if(!card)return;
          card.classList.add('tilt-reset');
          card.style.setProperty('--rx','0deg');card.style.setProperty('--ry','0deg');card.style.setProperty('--tz','0px');
        });
      })();
 
      async function loadGarage(){
        try{
          const res=await fetch('/api/garage',{cache:'no-store'});
          const data=await res.json();
          document.getElementById('garage-loading').style.display='none';
          CARS=data.cars||[];renderGarage();if(tuneCarId&&!tuneBusy)renderTune();
        }catch(e){document.getElementById('garage-loading').textContent='Chyba načtení: '+e.message;}
      }
 
      function resetCarForm(){
        ['car-spz','car-cena','car-nazev','car-kupil','car-ucel'].forEach(id=>document.getElementById(id).value='');
        pendingImageData=null;setUploadPreview(null);editingCarId=null;
      }
      function openCarModal(){if(window.albionPaper)window.albionPaper();resetCarForm();document.getElementById('carModalSub').textContent='Vyplň údaje. Fotku vlož přes Ctrl+V nebo nahraj ze souboru.';document.getElementById('carModalTitle').textContent='Přidat vůz';document.getElementById('carModalConfirmBtn').textContent='Uložit vůz';document.getElementById('carModal').classList.add('open');}
      function closeCarModal(){document.getElementById('carModal').classList.remove('open');}
      function editCar(id){
        if(window.albionPaper)window.albionPaper();
        const car=CARS.find(c=>c.id===id);if(!car)return;
        resetCarForm();editingCarId=id;
        document.getElementById('car-spz').value=car.spz||'';
        document.getElementById('car-cena').value=car.cena||'';
        document.getElementById('car-nazev').value=car.nazev||'';
        document.getElementById('car-kupil').value=car.kupil||'';
        document.getElementById('car-ucel').value=car.ucel||'';
        // Po úpravě je POVINNÁ nová fotka (bot s ní nahradí příspěvek na Discordu) — původní jen ukážeme ztlumeně
        if(car.image)setUploadPreview(car.image);
        pendingImageData=null;
        document.getElementById('carModalSub').textContent='Po každé úpravě vozu nahraj NOVOU fotku — bot s ní nahradí původní příspěvek na Discordu.';
        document.getElementById('carModalTitle').textContent='Upravit vůz';
        document.getElementById('carModalConfirmBtn').textContent='Uložit změny';
        document.getElementById('carModal').classList.add('open');
      }
      async function deleteCar(id){
        const car=CARS.find(c=>c.id===id);if(!car)return;
        if(!confirm('Smazat vůz '+car.spz+' ('+car.nazev+')?'))return;
        const res=await fetch('/api/garage/'+id,{method:'DELETE'});
        const data=await res.json();
        if(data.ok){showToast('Vůz odstraněn');loadGarage();}else showToast(data.error||'Chyba',true);
      }
 
      function setUploadPreview(src){
        const zone=document.getElementById('uploadZone');
        const img=document.getElementById('uploadPreview');
        if(src){img.src=src;img.style.display='block';zone.classList.add('has-image');}
        else{img.src='';img.style.display='none';zone.classList.remove('has-image');}
      }
      function clearCarImage(e){e.stopPropagation();pendingImageData=editingCarId?null:'';setUploadPreview(null);}
      function fileToDataUrl(file,cb){
        if(!file||!file.type||!file.type.startsWith('image/'))return;
        const reader=new FileReader();reader.onload=()=>cb(reader.result);reader.readAsDataURL(file);
      }
 

      // ── TUNING ─────────────────────────────────────────────────────────────
      const TYPES={vykon:'Výkon',vizual:'Vizuální',ostatni:'Ostatní'};
      let tuneCarId=null,tunePhoto=null,removeTid=null,tuneBusy=false;
      const tuneEl=(id)=>document.getElementById(id);
      function today(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}

      function renderTune(){
        const car=CARS.find(c=>c.id===tuneCarId);if(!car){closeTune();return;}
        const list=(car.tuning||[]).slice().sort((a,b)=>String(b.datum||'').localeCompare(String(a.datum||''))||(b.createdAt||0)-(a.createdAt||0));
        const sums={vykon:0,vizual:0,ostatni:0};list.forEach(t=>{sums[t.typ]=(sums[t.typ]||0)+(+t.cena||0);});
        tuneEl('tuneTitle').textContent=car.nazev+' · '+car.spz;
        tuneEl('tuneSub').textContent='Základní cena '+money(car.cena)+' — každý zápis tuningu zvyšuje hodnotu vozu';
        tuneEl('tuneChips').innerHTML=
          '<div class="tune-chip">Výkon<b>'+money(sums.vykon)+'</b></div>'+
          '<div class="tune-chip">Vizuální<b>'+money(sums.vizual)+'</b></div>'+
          '<div class="tune-chip">Ostatní<b>'+money(sums.ostatni)+'</b></div>'+
          '<div class="tune-chip total">Celková hodnota<b>'+money((+car.cena||0)+tuneSum(car))+'</b></div>';
        const mine=canTune(car);
        tuneEl('tuneList').innerHTML=list.length?list.map(t=>
          '<div class="tune-row"><span class="tune-date">'+esc(fmtDate(t.datum))+'</span>'+
          '<span class="tune-name">'+esc(t.nazev)+(t.poznamka||t.pridal?'<small>'+esc(t.poznamka||'')+(t.poznamka&&t.pridal?' · ':'')+(t.pridal?esc(t.pridal):'')+'</small>':'')+'</span>'+
          '<span class="tune-type '+esc(t.typ)+'">'+esc(TYPES[t.typ]||t.typ)+'</span>'+
          '<span class="tune-price">'+money(t.cena)+(mine?' <button class="tune-del" title="Odebrat" onclick="this.blur();window.__tuneRemove(&quot;'+esc(t.id)+'&quot;)">✕</button>':'')+'</span></div>'
        ).join(''):'<div class="tune-empty">Zatím žádný zapsaný tuning.</div>';
        const photos=(car.fotky||[]).slice().reverse();
        tuneEl('tunePhotos').innerHTML=photos.length?photos.map(f=>'<a href="'+esc(f.url)+'" target="_blank" rel="noopener"><img src="'+esc(f.url)+'" alt="" loading="lazy"><small>'+esc(f.popis||'')+'</small></a>').join(''):'<div class="tune-empty">Bez fotek.</div>';
        renderTuneForm(car,mine);
      }

      function renderTuneForm(car,mine){
        const f=tuneEl('tuneForm');
        if(!mine){f.innerHTML='<div class="tune-need">Tuning zapisuje Founder/Council nebo ten, kdo vůz přidal či koupil.</div>';return;}
        const removing=removeTid?(car.tuning||[]).find(t=>t.id===removeTid):null;
        const zone='<div class="upload-zone tune-zone'+(tunePhoto?' has-image':'')+'" id="tuneZone" tabindex="0">'+
          '<button type="button" class="upload-clear" id="tuneClear">✕</button>'+
          '<img class="upload-preview" id="tunePreview" style="display:'+(tunePhoto?'block':'none')+'"'+(tunePhoto?' src="'+tunePhoto+'"':'')+'>'+
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="1"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>'+
          '<div class="upload-zone-text"><strong>Klikni</strong> pro výběr &nbsp;·&nbsp; <strong>Ctrl+V</strong> screenshot</div></div>'+
          '<input type="file" id="tuneFile" accept="image/*" style="display:none">';
        if(removing){
          f.innerHTML='<h4>Odebrat tuning: '+esc(removing.nazev)+'</h4><div class="tune-need"><b>Nová fotka je povinná</b> — bot s ní nahradí příspěvek na Discordu.</div>'+zone+
            '<div class="modal-actions" style="margin-top:1rem"><button class="modal-btn-cancel" id="tuneCancelRemove">Zrušit</button><button class="modal-btn-confirm" id="tuneSubmit">Potvrdit odebrání</button></div>';
        }else{
          f.innerHTML='<h4>Zapsat tuning</h4>'+
            '<div class="form-row"><div class="form-group"><label>Co se upravilo</label><input type="text" id="tu-nazev" placeholder="Motor, neon, laky…" maxlength="80"></div>'+
            '<div class="form-group"><label>Cena (SAD)</label><input type="number" id="tu-cena" min="0" placeholder="40000"></div></div>'+
            '<div class="form-row"><div class="form-group"><label>Typ</label><select id="tu-typ"><option value="vykon">Výkon (motor, brzdy, převody…)</option><option value="vizual">Vizuální</option><option value="ostatni">Ostatní</option></select></div>'+
            '<div class="form-group"><label>Datum</label><input type="date" id="tu-datum" value="'+today()+'"></div></div>'+
            '<div class="form-group" style="margin-bottom:0.8rem"><label>Poznámka (nepovinné)</label><input type="text" id="tu-pozn" maxlength="200"></div>'+
            '<div class="tune-need"><b>Nová fotka vozu je povinná</b> — po uložení bot nahradí původní příspěvek na Discordu novým (se stavem tuningu a celkovou hodnotou).</div>'+zone+
            '<div class="modal-actions" style="margin-top:1rem"><button class="modal-btn-confirm" id="tuneSubmit">Uložit tuning</button></div>';
        }
        bindTuneZone();
        tuneEl('tuneSubmit').addEventListener('click',submitTune);
        const cr=tuneEl('tuneCancelRemove');if(cr)cr.addEventListener('click',()=>{removeTid=null;tunePhoto=null;renderTune();});
      }

      function setTunePhoto(d){
        tunePhoto=d;const z=tuneEl('tuneZone'),p=tuneEl('tunePreview');if(!z)return;
        if(d){p.src=d;p.style.display='block';z.classList.add('has-image');}else{p.removeAttribute('src');p.style.display='none';z.classList.remove('has-image');}
      }
      function bindTuneZone(){
        const z=tuneEl('tuneZone'),fi=tuneEl('tuneFile');
        z.addEventListener('click',(e)=>{if(e.target.id==='tuneClear')return;fi.click();});
        tuneEl('tuneClear').addEventListener('click',(e)=>{e.stopPropagation();setTunePhoto(null);});
        fi.addEventListener('change',(e)=>{fileToDataUrl(e.target.files&&e.target.files[0],setTunePhoto);});
        z.addEventListener('dragover',(e)=>{e.preventDefault();z.classList.add('drag-over');});
        z.addEventListener('dragleave',()=>z.classList.remove('drag-over'));
        z.addEventListener('drop',(e)=>{e.preventDefault();z.classList.remove('drag-over');fileToDataUrl(e.dataTransfer.files&&e.dataTransfer.files[0],setTunePhoto);});
      }
      document.addEventListener('paste',(e)=>{
        if(!tuneEl('tuneModal').classList.contains('open')||!tuneEl('tuneZone'))return;
        const items=e.clipboardData&&e.clipboardData.items;if(!items)return;
        for(const it of items){if(it.type&&it.type.startsWith('image/')){fileToDataUrl(it.getAsFile(),setTunePhoto);e.preventDefault();break;}}
      });

      async function submitTune(){
        if(tuneBusy)return;
        const car=CARS.find(c=>c.id===tuneCarId);if(!car)return;
        if(!tunePhoto)return showToast('Nahraj novou fotku vozu',true);
        let url,method,payload;
        if(removeTid){url='/api/garage/'+car.id+'/tuning/'+removeTid;method='DELETE';payload={image:tunePhoto};}
        else{
          const nazev=tuneEl('tu-nazev').value.trim(),cena=tuneEl('tu-cena').value;
          if(!nazev)return showToast('Vyplň, co se na voze upravilo',true);
          if(!cena||parseFloat(cena)<=0)return showToast('Vyplň platnou cenu tuningu',true);
          url='/api/garage/'+car.id+'/tuning';method='POST';
          payload={nazev:nazev,cena:cena,typ:tuneEl('tu-typ').value,datum:tuneEl('tu-datum').value||undefined,poznamka:tuneEl('tu-pozn').value.trim(),image:tunePhoto};
        }
        tuneBusy=true;const btn=tuneEl('tuneSubmit');btn.disabled=true;const old=btn.textContent;btn.textContent='Ukládám…';
        try{
          const res=await fetch(url,{method:method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
          const data=await res.json();
          if(data.ok){
            if(window.albionSealThud)window.albionSealThud();
            showToast((removeTid?'Tuning odebrán':'Tuning zapsán')+(data.discordOk===false?' — příspěvek na Discordu se nepodařilo obnovit':' · příspěvek na Discordu nahrazen'),data.discordOk===false);
            removeTid=null;tunePhoto=null;
            const i=CARS.findIndex(c=>c.id===car.id);if(i>=0&&data.car)CARS[i]=data.car;
            renderGarage();renderTune();
          }else showToast(data.error||'Chyba',true);
        }catch(e){showToast('Chyba sítě: '+e.message,true);}
        tuneBusy=false;const b2=tuneEl('tuneSubmit');if(b2){b2.disabled=false;b2.textContent=old;}
      }

      window.__tuneRemove=function(tid){removeTid=tid;tunePhoto=null;renderTune();};
      function openTune(id){if(window.albionPaper)window.albionPaper();tuneCarId=id;removeTid=null;tunePhoto=null;tuneEl('tuneModal').classList.add('open');renderTune();}
      function closeTune(){tuneEl('tuneModal').classList.remove('open');tuneCarId=null;removeTid=null;tunePhoto=null;}
      _garageHandlers.tune=openTune;_garageHandlers.tuneClose=closeTune;
      tuneEl('tuneModal').addEventListener('click',(e)=>{if(e.target===e.currentTarget)closeTune();});
      document.addEventListener('keydown',(e)=>{if(e.key==='Escape'&&tuneEl('tuneModal').classList.contains('open'))closeTune();});

      _garageHandlers.open=openCarModal;_garageHandlers.close=closeCarModal;
      _garageHandlers.edit=editCar;_garageHandlers.del=deleteCar;
      _garageHandlers.submit=submitCar;_garageHandlers.clearImg=clearCarImage;
 
      const uploadZone=document.getElementById('uploadZone');
      const carImageFile=document.getElementById('carImageFile');
      uploadZone.addEventListener('click',(e)=>{if(document.getElementById('carModal').classList.contains('open'))carImageFile.click();});
      carImageFile.addEventListener('change',(e)=>{const f=e.target.files&&e.target.files[0];fileToDataUrl(f,(d)=>{pendingImageData=d;setUploadPreview(d);});});
      uploadZone.addEventListener('dragover',(e)=>{e.preventDefault();uploadZone.classList.add('drag-over');});
      uploadZone.addEventListener('dragleave',()=>uploadZone.classList.remove('drag-over'));
      uploadZone.addEventListener('drop',(e)=>{e.preventDefault();uploadZone.classList.remove('drag-over');const f=e.dataTransfer.files&&e.dataTransfer.files[0];fileToDataUrl(f,(d)=>{pendingImageData=d;setUploadPreview(d);});});
      function handlePaste(e){const items=e.clipboardData&&e.clipboardData.items;if(!items)return;for(const item of items){if(item.type&&item.type.startsWith('image/')){const f=item.getAsFile();fileToDataUrl(f,(d)=>{pendingImageData=d;setUploadPreview(d);});e.preventDefault();break;}}}
      uploadZone.addEventListener('paste',handlePaste);
      document.addEventListener('paste',(e)=>{if(document.getElementById('carModal').classList.contains('open'))handlePaste(e);});
 
      async function submitCar(){
        const spz=document.getElementById('car-spz').value.trim();
        const cena=document.getElementById('car-cena').value;
        const nazev=document.getElementById('car-nazev').value.trim();
        const kupil=document.getElementById('car-kupil').value.trim();
        const ucel=document.getElementById('car-ucel').value.trim();
        if(!spz)return showToast('Vyplň SPZ vozu',true);
        if(!nazev)return showToast('Vyplň model / název',true);
        if(!cena||parseFloat(cena)<=0)return showToast('Vyplň platnou cenu',true);
        if(editingCarId&&!pendingImageData)return showToast('Po úpravě vozu nahraj novou fotku',true);
        const btn=document.getElementById('carModalConfirmBtn');
        btn.disabled=true;btn.textContent='Ukládám…';
        const payload={spz,cena,nazev,kupil,ucel};
        if(pendingImageData!==null)payload.image=pendingImageData;
        try{
          const url=editingCarId?'/api/garage/'+editingCarId:'/api/garage';
          const method=editingCarId?'PUT':'POST';
          const res=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
          const data=await res.json();
          if(data.ok){if(window.albionSealThud)window.albionSealThud();showToast((editingCarId?'Vůz upraven':'Vůz zapsán')+(data.discordOk===false?' — příspěvek na Discordu se nepodařilo obnovit':' · příspěvek na Discordu aktualizován'),data.discordOk===false);closeCarModal();loadGarage();}
          else showToast(data.error||'Chyba',true);
        }catch(e){showToast('Chyba sítě: '+e.message,true);}
        btn.disabled=false;btn.textContent=editingCarId?'Uložit změny':'Uložit vůz';
      }
 
      document.getElementById('carModal').addEventListener('click',(e)=>{if(e.target===e.currentTarget)closeCarModal();});
      document.addEventListener('keydown',(e)=>{if(e.key==='Escape'&&document.getElementById('carModal').classList.contains('open'))closeCarModal();});
 
      loadGarage();
      (window.evtSource||new EventSource('/api/events')).addEventListener('garageUpdate',()=>setTimeout(loadGarage,400));
    });
  </script>
  </body></html>`;
}
 
module.exports = { renderGaraz };
 
