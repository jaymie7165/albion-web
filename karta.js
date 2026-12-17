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
  const pozadi = await obrazek(`tile-${dlazdice}.jpg`);
  if (!pozadi) console.warn(`[KARTA] Chybí pozadí public/tile-${dlazdice}.jpg`);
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

module.exports = { vykresli };
