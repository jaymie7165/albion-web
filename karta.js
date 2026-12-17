// Zápis do roomky vykreslený jako obrázková karta.
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');

GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'EBGaramond.ttf'), 'Garamond');

const W = 1000, P = 48;
const ZLATA = '#C9A45C', TEXT = '#EDE6D3', TLUMENA = '#A9A58E';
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

async function vykresli(embed, kategorie) {
  const m = createCanvas(W, 10).getContext('2d');
  const font = (v, tucne) => `${tucne ? 'bold ' : ''}${v}px Garamond`;

  // 1) rozvržení: nejdřív spočítat řádky, podle nich výšku karty
  const prvky = [];
  let y = 62;
  const pis = (text, x, dy, v, barva, tucne) => prvky.push({ text, x, y: dy, v, barva, tucne });
  pis(cisti(embed.author?.name), P, y, 22, TLUMENA);
  y += 52;
  m.font = font(40, true);
  for (const r of zalom(m, embed.title, W - 260)) { pis(r, P, y, 40, ZLATA, true); y += 46; }
  m.font = font(23);
  for (const r of zalom(m, embed.description, 660).slice(0, 4)) { pis(r, P, y, 23, TEXT); y += 30; }
  const linka = y + 2;
  y += 48;

  let sloupec = 0, vyskaRady = 0;
  for (const f of embed.fields || []) {
    const vedle = f.inline && !String(f.value).includes('\n');
    if (!vedle && sloupec) { y += vyskaRady + 36; sloupec = 0; vyskaRady = 0; }
    const x = P + sloupec * 302;
    const sirka = vedle ? 280 : W - 2 * P;
    const velke = /^(Položka|Množství|Částka)$/i.test(cisti(f.name));
    const v = velke ? 34 : 26, krok = v + 8;
    m.font = font(v, velke);
    const radky = zalom(m, f.value, sirka).slice(0, 25);
    pis(cisti(f.name).toUpperCase(), x, y, 17, TLUMENA);
    radky.forEach((r, i) => pis(r, x, y + 36 + i * krok, v, TEXT, velke));
    const h = 36 + (radky.length - 1) * krok + 10;
    vyskaRady = Math.max(vyskaRady, h);
    if (vedle && sloupec < 2) sloupec++;
    else { y += vyskaRady + 36; sloupec = 0; vyskaRady = 0; }
  }
  if (sloupec) y += vyskaRady + 36;
  const H = Math.max(y + 60, 380);

  // 2) kreslení
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#12150D';
  ctx.fillRect(0, 0, W, H);
  const pozadi = await obrazek('banners', `${kategorie}.png`);
  if (pozadi) {
    const meritko = Math.max(W / pozadi.width, H / pozadi.height);
    ctx.drawImage(pozadi, W - pozadi.width * meritko, (H - pozadi.height * meritko) / 2, pozadi.width * meritko, pozadi.height * meritko);
  }
  const stin = ctx.createLinearGradient(0, 0, W, 0);
  stin.addColorStop(0, 'rgba(14,17,10,0.97)');
  stin.addColorStop(0.6, 'rgba(14,17,10,0.88)');
  stin.addColorStop(1, 'rgba(14,17,10,0.55)');
  ctx.fillStyle = stin;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = ZLATA;
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.fillStyle = embed.color === 0x6B1F24 ? '#8E2F35' : ZLATA;   // vínový pruh = výdej
  ctx.fillRect(14, 14, 8, H - 28);
  ctx.fillRect(P, linka, 420, 1);

  const pecet = await obrazek('obsidian-seal.png');
  if (pecet) ctx.drawImage(pecet, W - 190, 36, 150, 150 * pecet.height / pecet.width);

  for (const p of prvky) {
    ctx.font = font(p.v, p.tucne);
    ctx.fillStyle = p.barva;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.font = font(18);
  ctx.fillStyle = TLUMENA;
  const cas = new Date().toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' });
  ctx.fillText(`${cisti(embed.footer?.text)}  ·  ${cas}`, P, H - 36);
  return c.toBuffer('image/png');
}

module.exports = { vykresli };
