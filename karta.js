// Zápis do roomky vykreslený jako obrázková karta.
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');

GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'EBGaramond.ttf'), 'Garamond');

const W = 1000, P = 64;
const ZLATA = '#C9A45C', TEXT = '#EDE6D3', TLUMENA = '#A9A58E';
// Která dlaždice z public/ slouží jako pozadí pro kterou kategorii
const DLAZDICE = {
  zbrane: 'sklad', weed: 'sklad', drogy: 'sklad', chemky: 'sklad', cenik: 'sklad',
  ucetnictvi: 'odvod', garaz: 'garage', 'prehled-skladu': 'rodokmen',
};
const cisti = (s) => String(s || '')
  .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u200B]/gu, '')
  .replace(/\*\*|__|`|^> ?/gm, '')
  .trim();

function zalom(ctx, text, sirka) {
  const radky = [];
  for (const odstavec of cisti(text).split('\n')) {
    let radek = '';
    for (let slovo of odstavec.split(' ')) {
      while (ctx.measureText(slovo).width > sirka) slovo = slovo.slice(0, -2) + '…';
      const zkus = radek ? `${radek} ${slovo}` : slovo;
      if (ctx.measureText(zkus).width > sirka) { radky.push(radek); radek = slovo; }
      else radek = zkus;
    }
    radky.push(radek);
  }
  return radky;
}

async function obrazek(...cesta) {
  const soubor = path.join(__dirname, 'public', ...cesta);
  if (!fs.existsSync(soubor)) return null;
  try { return await loadImage(soubor); } catch { return null; }
}

// Obrázky kategorií (public/pruh-*.jpg): bez vlastního zlatého rámečku, ať se nezdvojuje.
const POZADI = { zbrane: 'zbrane', weed: 'konopi', drogy: 'drogy', chemky: 'chemky', garaz: 'vozy', ucetnictvi: 'finance' };
const pametObrazku = new Map();
async function obrazKategorie(klic) {
  const nazev = POZADI[klic];
  if (!nazev) return null;
  if (pametObrazku.has(nazev)) return pametObrazku.get(nazev);
  const img = await obrazek(`pruh-${nazev}.jpg`);
  let vysledek = null;
  if (img) {
    const ox = Math.round(img.width * 0.035), oy = Math.round(img.height * 0.06);
    vysledek = createCanvas(img.width - 2 * ox, img.height - 2 * oy);
    vysledek.getContext('2d').drawImage(img, -ox, -oy);
  }
  pametObrazku.set(nazev, vysledek);
  return vysledek;
}
function klicPodleNazvu(nazev) {
  const n = String(nazev || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/zbra|strel|arzen/.test(n)) return 'zbrane';
  if (/weed|kono|kanab/.test(n)) return 'weed';
  if (/drog/.test(n)) return 'drogy';
  if (/chem/.test(n)) return 'chemky';
  if (/gar|voz/.test(n)) return 'garaz';
  if (/ucet|pokl|financ|odvod|rezerv/.test(n)) return 'ucetnictvi';
  return null;
}

function zlato(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#8F6B2E'); g.addColorStop(0.45, '#F1DA9B'); g.addColorStop(1, '#A8823F');
  return g;
}

function kosoctverec(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
  ctx.closePath(); ctx.fill();
}

async function vykresli(embed, kategorie) {
  const m = createCanvas(W, 10).getContext('2d');
  const font = (v, styl = '') => `${styl} ${v}px Garamond`.trim();
  const prvky = [];
  const pis = (text, x, y, v, barva, styl, mezery = 0) => prvky.push({ text, x, y, v, barva, styl, mezery });

  // Hlavní údaj (položka nebo částka) a štítek s množstvím
  const pole = [...(embed.fields || [])];
  const vyjmi = (re) => { const i = pole.findIndex(f => re.test(cisti(f.name))); return i < 0 ? null : pole.splice(i, 1)[0]; };
  const polozka = vyjmi(/^Položka$/i);
  const mnozstvi = vyjmi(/^(Množství|Částka)$/i);
  const hlavni = polozka || mnozstvi;
  const vydej = embed.color === 0x6B1F24;

  // 1) rozvržení
  pis(cisti(embed.author?.name).toUpperCase(), P, 78, 19, TLUMENA, '', 4);
  let y = 126;
  m.font = font(34, 'bold');
  for (const r of zalom(m, embed.title, 660)) { pis(r, P, y, 34, 'zlato', 'bold', 2); y += 42; }
  const linka = y - 12;
  y += 24;
  let stitek = null;
  if (hlavni) {
    y += 40;
    m.font = font(68, 'bold');
    for (const r of zalom(m, hlavni.value, 640).slice(0, 2)) { pis(r, P, y, 68, TEXT, 'bold'); y += 70; }
    if (polozka && mnozstvi) {
      stitek = { text: `${vydej ? '−' : '+'} ${cisti(mnozstvi.value)}`, y: y - 40 };
      y += 40;
    }
  } else {
    m.font = font(26, 'italic');
    for (const r of zalom(m, embed.description, 640).slice(0, 4)) { pis(r, P, y, 26, TEXT, 'italic'); y += 34; }
  }
  y += 34;

  let sloupec = 0, rada = 0;
  const novaRada = () => { if (sloupec) { y += rada + 30; sloupec = 0; rada = 0; } };
  for (const f of pole) {
    const vedle = f.inline && !String(f.value).includes('\n');
    if (!vedle) novaRada();
    const x = P + sloupec * 330;
    m.font = font(29);
    const radky = zalom(m, f.value, vedle ? 305 : 700).slice(0, 25);
    pis(cisti(f.name).toUpperCase(), x, y, 16, '#C9A45C', '', 3);
    radky.forEach((r, i) => pis(r, x, y + 36 + i * 35, 29, TEXT));
    rada = Math.max(rada, 36 + (radky.length - 1) * 35);
    sloupec++;
    if (!vedle || sloupec === 2) novaRada();
  }
  novaRada();
  const H = Math.max(y + 80, 540);

  // 2) pozadí: obrázek kategorie vpravo, přechod do tmavé olivy
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#10130B';
  ctx.fillRect(0, 0, W, H);
  const dlazdice = DLAZDICE[kategorie] || 'sklad';
  const pozadi = (await obrazKategorie(kategorie)) || await obrazek(`tile-${dlazdice}.jpg`);
  if (!pozadi) console.warn(`[KARTA] Chybí pozadí pro ${kategorie}`);
  if (pozadi) {
    const k = Math.max(W / pozadi.width, H / pozadi.height);
    ctx.drawImage(pozadi, W - pozadi.width * k, (H - pozadi.height * k) / 2, pozadi.width * k, pozadi.height * k);
  }
  let g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(12,15,9,0.98)');
  g.addColorStop(0.45, 'rgba(12,15,9,0.82)');
  g.addColorStop(1, 'rgba(12,15,9,0.10)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(W / 2, H / 2, H / 3, W / 2, H / 2, W * 0.7);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.65)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 3) dvojitý mosazný rám s rohovými ozdobami
  ctx.strokeStyle = zlato(ctx, 0, 0, W, H);
  ctx.lineWidth = 3; ctx.strokeRect(16, 16, W - 32, H - 32);
  ctx.lineWidth = 1; ctx.strokeRect(27, 27, W - 54, H - 54);
  ctx.fillStyle = zlato(ctx, 0, 0, W, H);
  for (const x of [27, W - 27]) for (const yy of [27, H - 27]) kosoctverec(ctx, x, yy, 11);

  g = ctx.createLinearGradient(P, 0, P + 520, 0);
  g.addColorStop(0, '#E2C47F'); g.addColorStop(1, 'rgba(201,164,92,0)');
  ctx.fillStyle = g;
  ctx.fillRect(P + 16, linka, 500, 2);
  ctx.fillStyle = '#E2C47F';
  kosoctverec(ctx, P + 6, linka + 1, 6);

  const pecet = await obrazek('obsidian-seal.png');
  if (pecet) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 10;
    ctx.drawImage(pecet, W - 214, 46, 164, 164 * pecet.height / pecet.width);
    ctx.restore();
  }

  // 4) texty
  for (const p of prvky) {
    ctx.save();
    ctx.font = font(p.v, p.styl);
    ctx.letterSpacing = `${p.mezery}px`;
    ctx.fillStyle = p.barva === 'zlato' ? zlato(ctx, p.x, p.y - p.v, p.x + 500, p.y) : p.barva;
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }

  if (stitek) {
    ctx.font = font(34, 'bold');
    const sirka = ctx.measureText(stitek.text).width + 56;
    ctx.fillStyle = vydej ? '#5E1C22' : '#34421F';
    ctx.beginPath(); ctx.roundRect(P, stitek.y, sirka, 58, 29); ctx.fill();
    ctx.strokeStyle = zlato(ctx, P, stitek.y, P + sirka, stitek.y + 58); ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#F4EBD3';
    ctx.fillText(stitek.text, P + 28, stitek.y + 40);
  }

  ctx.font = font(18, 'italic');
  ctx.fillStyle = TLUMENA;
  const cas = new Date().toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' });
  ctx.fillText(`${cisti(embed.footer?.text)}  ·  ${cas}`, P, H - 50);
  return c.toBuffer('image/png');
}


// ── Dlouhá karta: inventura, přehled skladu, denní audit ────────────────────
function cisloSpisu() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('cs-CZ', {
    timeZone: 'Europe/Prague', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.month}${p.day}-${p.hour}${p.minute}`;
}

const cislo = (v) => parseFloat(String(v).replace(/[^\d.,-]/g, '').replace(',', '.'));

// t = { author, title, popis, sekce: [{ nazev, radky: [[popisek, hodnota]], poznamka }], footer }
async function vykresliTabulku(t) {
  const IW = W - 2 * P, R = 52, BH = 130, SH = 64;
  const m = createCanvas(W, 10).getContext('2d');
  const font = (v, styl = '') => `${styl} ${v}px Garamond`.trim();
  const bloky = [];
  const maHlavicku = !t.bezHlavicky;
  let y = 52, linka = 0;
  if (maHlavicku) {
  y = 78;
  bloky.push({ typ: 'text', text: cisti(t.author || 'OBSIDIAN · Rodinná kancelář').toUpperCase(), x: P, y, v: 19, barva: TLUMENA, mezery: 4 });
  y = 128;
  m.font = font(36, 'bold');
  for (const r of zalom(m, t.title, 740)) { bloky.push({ typ: 'text', text: r, x: P, y, v: 36, barva: 'zlato', styl: 'bold', mezery: 2 }); y += 44; }
  linka = y - 12;
  y += 22;
  m.font = font(25, 'italic');
  if (t.popis) for (const r of zalom(m, t.popis, 700).slice(0, 5)) { bloky.push({ typ: 'text', text: r, x: P, y, v: 25, barva: TEXT, styl: 'italic' }); y += 33; }
  y += 34;
  }

  const sekce = [];
  for (const s of (t.sekce || []).slice(0, 14)) {
    const klic = klicPodleNazvu(s.nazev);
    const obraz = klic ? await obrazKategorie(klic) : null;
    let radky = (s.radky || []).slice(0, 300);
    if (radky.length > 40) radky = [...radky.slice(0, 39), [`… a dalších ${radky.length - 39}`, '']];
    const cisla = radky.map(([, h]) => cislo(h));
    const maxi = s.maxi || Math.max(...cisla.filter(n => !isNaN(n) && n > 0), 0);
    const soucetKs = ('soucetKs' in s) ? s.soucetKs : (radky.length > 1 && radky.every(([, h]) => /ks\s*$/.test(String(h))) ? cisla.reduce((a, b) => a + (isNaN(b) ? 0 : b), 0) : null);
    const sec = { nazev: cisti(s.nazev), obraz, y, radky, cisla, maxi, soucetKs, poznamka: s.poznamka };
    y += (obraz ? BH : SH) + 10 + radky.length * R + 8;
    if (soucetKs !== null) y += 50;
    if (s.poznamka) y += 38;
    y += 44;
    sekce.push(sec);
  }
  const H = Math.max(y + (t.bezPaticky ? 12 : 70), t.sekce && t.sekce.length ? 0 : 200);

  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#14180E'); g.addColorStop(1, '#0B0D07');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(W / 2, 0, 20, W / 2, 0, 700);
  g.addColorStop(0, 'rgba(201,164,92,0.14)'); g.addColorStop(1, 'rgba(201,164,92,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = zlato(ctx, 0, 0, W, H);
  ctx.lineWidth = 3; ctx.strokeRect(16, 16, W - 32, H - 32);
  ctx.lineWidth = 1; ctx.strokeRect(27, 27, W - 54, H - 54);
  ctx.fillStyle = zlato(ctx, 0, 0, W, H);
  for (const x of [27, W - 27]) for (const yy of [27, H - 27]) kosoctverec(ctx, x, yy, 11);
  if (maHlavicku) {
    g = ctx.createLinearGradient(P, 0, P + 520, 0);
    g.addColorStop(0, '#E2C47F'); g.addColorStop(1, 'rgba(201,164,92,0)');
    ctx.fillStyle = g; ctx.fillRect(P + 16, linka, 520, 2);
    ctx.fillStyle = '#E2C47F'; kosoctverec(ctx, P + 6, linka + 1, 6);
  }
  const pecet = maHlavicku ? await obrazek('obsidian-seal.png') : null;
  if (pecet) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    ctx.drawImage(pecet, W - 214, 44, 150, 150 * pecet.height / pecet.width);
    ctx.restore();
  }
  const text = (tx, x, yy, v, barva, styl = '', mezery = 0, zarovnani = 'left') => {
    ctx.save();
    ctx.font = font(v, styl);
    ctx.letterSpacing = `${mezery}px`;
    ctx.textAlign = zarovnani;
    ctx.fillStyle = barva === 'zlato' ? zlato(ctx, x, yy - v, x + 500, yy) : barva;
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    ctx.fillText(tx, x, yy);
    ctx.restore();
  };
  for (const b of bloky) text(b.text, b.x, b.y, b.v, b.barva, b.styl, b.mezery);

  for (const s of sekce) {
    // pruh s obrázkem kategorie
    const vyska = s.obraz ? BH : SH;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(P, s.y, IW, vyska, 6); ctx.clip();
    ctx.fillStyle = '#10130B'; ctx.fillRect(P, s.y, IW, vyska);
    if (s.obraz) {
      const k = Math.max(IW / s.obraz.width, vyska / s.obraz.height);
      ctx.drawImage(s.obraz, P + (IW - s.obraz.width * k) / 2, s.y + (vyska - s.obraz.height * k) / 2, s.obraz.width * k, s.obraz.height * k);
      let gp = ctx.createLinearGradient(P, 0, P + IW, 0);
      gp.addColorStop(0, 'rgba(10,12,7,0.82)'); gp.addColorStop(0.55, 'rgba(10,12,7,0.18)'); gp.addColorStop(1, 'rgba(10,12,7,0)');
      ctx.fillStyle = gp; ctx.fillRect(P, s.y, IW, vyska);
      gp = ctx.createLinearGradient(0, s.y + vyska * 0.45, 0, s.y + vyska);
      gp.addColorStop(0, 'rgba(10,12,7,0)'); gp.addColorStop(1, 'rgba(10,12,7,0.80)');
      ctx.fillStyle = gp; ctx.fillRect(P, s.y, IW, vyska);
    }
    ctx.restore();
    ctx.strokeStyle = zlato(ctx, P, s.y, P + IW, s.y + vyska);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(P, s.y, IW, vyska, 6); ctx.stroke();
    text(s.nazev.toUpperCase(), P + 28, s.y + vyska - (s.obraz ? 26 : 20), 42, 'zlato', 'bold', 4);
    if (s.radky.length) text(`${s.radky.length} ${s.radky.length === 1 ? 'položka' : s.radky.length < 5 ? 'položky' : 'položek'}`, P + IW - 26, s.y + vyska - (s.obraz ? 28 : 22), 25, '#D8CFB5', 'italic', 0, 'right');

    // záznamy: pruhované řádky s ukazatelem podle množství
    let yy = s.y + vyska + 10;
    s.radky.forEach(([popisek, hodnota], i) => {
      if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,0.045)'; ctx.fillRect(P, yy, IW, R); }
      const n = s.cisla[i];
      if (s.maxi > 0 && !isNaN(n) && n > 0 && s.radky.length > 1 && /ks\s*$/.test(String(hodnota))) {
        ctx.fillStyle = 'rgba(201,164,92,0.16)';
        ctx.fillRect(P, yy, Math.max(IW * n / s.maxi, 14), R);
        ctx.fillStyle = 'rgba(201,164,92,0.55)';
        ctx.fillRect(P, yy, 4, R);
      }
      const v = cisti(hodnota);
      ctx.font = font(35, 'bold');
      const sv = ctx.measureText(v).width;
      ctx.font = font(35);
      let lab = cisti(popisek);
      while (ctx.measureText(lab).width > IW - sv - 60 && lab.length > 3) lab = lab.slice(0, -2).trimEnd() + '…';
      text(lab, P + 20, yy + 37, 35, TEXT);
      if (v) text(v, P + IW - 20, yy + 37, 35, v.startsWith('−') ? '#E39A91' : v.startsWith('+') ? '#C5D79A' : '#F4EBD3', 'bold', 0, 'right');
      ctx.fillStyle = 'rgba(201,164,92,0.14)'; ctx.fillRect(P, yy + R - 1, IW, 1);
      yy += R;
    });
    yy += 8;
    if (s.soucetKs !== null) {
      ctx.fillStyle = 'rgba(201,164,92,0.35)'; ctx.fillRect(P, yy, IW, 1);
      text('CELKEM', P + 20, yy + 36, 23, '#C9A45C', '', 4);
      text(`${s.soucetKs.toLocaleString('cs-CZ')} ks`, P + IW - 20, yy + 38, 36, 'zlato', 'bold', 0, 'right');
      yy += 50;
    }
    if (s.poznamka) { text(cisti(s.poznamka), P + 20, yy + 28, 26, '#E39A91', 'italic'); }
  }

  if (!t.bezPaticky) {
  ctx.font = font(18, 'italic');
  ctx.fillStyle = TLUMENA;
  const cas = new Date().toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' });
  ctx.fillText(`${cisti(t.footer) || `Spis č. ${cisloSpisu()}  ·  Důvěrné  ·  Zapsala E. Ashcroft`}  ·  ${cas}`, P, H - 50);
  }
  return c.toBuffer('image/png');
}

// Více širokých obrázků místo jednoho vysokého: Discord vysoké obrázky v chatu zmenšuje.
async function vykresliStranky(t) {
  const MAX = 7;
  const casti = [];
  for (const s of t.sekce || []) {
    const radky = s.radky || [];
    const cisla = radky.map(([, h]) => cislo(h));
    const maxi = Math.max(...cisla.filter(n => !isNaN(n) && n > 0), 0);
    const celkem = radky.length > 1 && radky.every(([, h]) => /ks\s*$/.test(String(h))) ? cisla.reduce((a, b) => a + (isNaN(b) ? 0 : b), 0) : null;
    if (radky.length <= MAX) { casti.push({ ...s, maxi, soucetKs: celkem }); continue; }
    for (let i = 0; i < radky.length; i += MAX) {
      const posledni = i + MAX >= radky.length;
      casti.push({ nazev: i ? `${s.nazev} (pokračování)` : s.nazev, radky: radky.slice(i, i + MAX), maxi, poznamka: posledni ? s.poznamka : null, soucetKs: posledni ? celkem : null });
    }
  }
  const out = [await vykresliTabulku({ author: t.author, title: t.title, popis: t.popis, sekce: [], bezPaticky: true })];
  for (let i = 0; i < casti.length; i++) {
    out.push(await vykresliTabulku({ sekce: [casti[i]], bezHlavicky: true, bezPaticky: i < casti.length - 1, footer: t.footer }));
  }
  return out;
}

module.exports = { vykresli, vykresliTabulku, vykresliStranky };
