// views/skupiny.js — informace o jiných skupinách
const { baseStyles } = require('../styles');
const { renderNav } = require('../nav');

module.exports = req => `<!DOCTYPE html><html lang="cs"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Informace</title>${baseStyles()}
<style>
.lista{display:flex;flex-wrap:wrap;gap:.6rem;margin:1.2rem 0}
.lista input,.lista button,dialog input,dialog select,dialog textarea,dialog button{font:inherit;color:var(--ivory);background:var(--panel3);border:1px solid var(--border-brass);border-radius:4px;padding:.55rem .8rem}
.lista button{cursor:pointer}.lista button.on{background:var(--brass);color:#000}
#hledat{flex:1;min-width:220px}
#karty{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:1.2rem}
.sk{background:var(--panel2);border:1px solid var(--border);border-top:4px solid var(--v);border-radius:6px;padding:1.2rem;cursor:pointer}
.sk h3{font-size:1.6rem;font-weight:500;margin:0}.sk small{color:var(--v);font-size:1rem}
.sk h4{margin:.9rem 0 .2rem;color:var(--brass-bright);font-size:.95rem}
.sk p{white-space:pre-wrap;margin:0;overflow-wrap:anywhere}
.sk img{width:100%;aspect-ratio:16/10;object-fit:cover;margin-top:.8rem;border-radius:4px}
dialog{width:min(640px,94vw);background:var(--panel);color:var(--ivory);border:1px solid var(--brass);border-radius:8px}
dialog label{display:block;margin:.7rem 0}dialog input,dialog select,dialog textarea{width:100%;box-sizing:border-box;margin-top:.25rem}
#nahledy img{width:100px;height:70px;object-fit:cover;margin:0 .4rem .4rem 0;cursor:pointer}
</style></head><body>
${renderNav(req, 'informace')}
<main>
  <h1 class="page-title">Informace</h1><p class="page-sub">Ostatní skupiny, kontakty a podniky. <a href="/informace/puvodni">Původní záznamy</a></p>
  <div class="lista"><input id="hledat" placeholder="Hledat název, číslo, podnik…"><span id="filtry"></span><button id="nova">+ Nová skupina</button></div>
  <div id="karty"></div>
  <dialog id="okno">
    <label>Název skupiny<input id="nazev" maxlength="80"></label>
    <label>Vztah<select id="vztah"></select></label>
    <label>Čísla a kontakty (jeden na řádek)<textarea id="cisla" rows="4" placeholder="Jméno – číslo – role"></textarea></label>
    <label>Legální podniky<textarea id="podniky" rows="3"></textarea></label>
    <label>Poznámky<textarea id="poznamky" rows="5"></textarea></label>
    <label>Fotky (max 6, kliknutím na náhled odebereš)<input type="file" id="soubory" accept="image/*" multiple></label>
    <div id="nahledy"></div><p id="chyba"></p>
    <button id="ulozit">Uložit</button> <button id="zavrit">Zavřít</button> <button id="smazat">Smazat</button>
  </dialog>
</main>
<script>
const VZTAHY={pratelsky:['Přátelský','#5FBF7F'],obchodni:['Obchodní','#D9AE5F'],neutralni:['Neutrální','#9AA0A6'],nepratelsky:['Nepřátelský','#E0574C']};
const $=id=>document.getElementById(id);
let data=[],filtr='',id='',fotky=[];
function el(tag,text){const e=document.createElement(tag);if(text)e.textContent=text;return e;}
function kresli(){
  const q=$('hledat').value.toLowerCase();
  const list=data.filter(g=>(!filtr||g.vztah===filtr)&&[g.nazev,g.cisla,g.podniky,g.poznamky].join(' ').toLowerCase().includes(q)).sort((a,b)=>a.nazev.localeCompare(b.nazev,'cs'));
  $('karty').replaceChildren(...(list.length?list.map(g=>{
    const k=el('article');k.className='sk';k.style.setProperty('--v',VZTAHY[g.vztah][1]);
    k.append(el('h3',g.nazev),el('small',VZTAHY[g.vztah][0]));
    if(g.fotky[0]){const i=el('img');i.src=g.fotky[0];k.append(i);}
    [['Kontakty',g.cisla],['Podniky',g.podniky],['Poznámky',g.poznamky]].forEach(([n,v])=>{if(v)k.append(el('h4',n),el('p',v.length>220?v.slice(0,220)+'…':v));});
    k.onclick=()=>otevri(g);return k;
  }):[el('p','Zatím tu nic není.')]));
}
function nahledy(){$('nahledy').replaceChildren(...fotky.map((f,n)=>{const i=el('img');i.src=f;i.onclick=()=>{fotky.splice(n,1);nahledy();};return i;}));}
function otevri(g){
  g=g||{vztah:'neutralni',fotky:[]};id=g.id||'';fotky=[...g.fotky];
  ['nazev','vztah','cisla','podniky','poznamky'].forEach(f=>$(f).value=g[f]||'');
  $('chyba').textContent='';$('soubory').value='';$('smazat').hidden=!id;nahledy();$('okno').showModal();
}
async function nacti(){const d=await (await fetch('/api/skupiny',{cache:'no-store'})).json();data=d.skupiny;kresli();}
$('soubory').onchange=async e=>{
  for(const f of [...e.target.files].slice(0,6-fotky.length)){
    const b=await createImageBitmap(f),m=Math.min(1,1100/Math.max(b.width,b.height)),c=el('canvas');
    c.width=b.width*m;c.height=b.height*m;c.getContext('2d').drawImage(b,0,0,c.width,c.height);
    fotky.push(c.toDataURL('image/jpeg',.75));
  }
  nahledy();
};
async function posli(url,opt){
  const d=await fetch(url,opt).then(r=>r.json()).catch(()=>({ok:false,error:'Nepodařilo se spojit se serverem'}));
  if(!d.ok){$('chyba').textContent=d.error||'Nepovedlo se';return;}
  $('okno').close();nacti();
}
$('ulozit').onclick=()=>posli('/api/skupiny',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,fotky,nazev:$('nazev').value,vztah:$('vztah').value,cisla:$('cisla').value,podniky:$('podniky').value,poznamky:$('poznamky').value})});
let potvrzeno=0;
$('smazat').onclick=()=>{if(Date.now()-potvrzeno>4000){potvrzeno=Date.now();$('chyba').textContent='Klikni na Smazat ještě jednou.';return;}posli('/api/skupiny/'+encodeURIComponent(id),{method:'DELETE'});};
$('zavrit').onclick=()=>$('okno').close();
$('nova').onclick=()=>otevri();
$('hledat').oninput=kresli;
[['','Vše'],...Object.entries(VZTAHY).map(([k,v])=>[k,v[0]])].forEach(([k,n])=>{
  const b=el('button',n);b.className=k?'':'on';
  b.onclick=()=>{filtr=k;[...$('filtry').children].forEach(x=>x.className=x===b?'on':'');kresli();};
  $('filtry').append(b,' ');if(k){const o=el('option',n);o.value=k;$('vztah').append(o);}
});
nacti();
</script></body></html>`;
