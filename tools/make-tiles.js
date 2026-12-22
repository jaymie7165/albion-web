#!/usr/bin/env node
// tools/make-tiles.js — vyrobí dlaždice mapy (public/maps/tiles) z libovolně velkého obrázku
//
// Použití (jednorázově, na tvém počítači — na server se nahrají jen hotové dlaždice):
//   npm i --no-save sharp
//   node tools/make-tiles.js cesta/k/mape.jpg                 (výchozí: 2× zvětšení + doostření)
//   node tools/make-tiles.js cesta/k/mape.jpg --upscale 1     (zdroj už je dost velký, nezvětšovat)
//
// Volby: --upscale N (1–4, výchozí 2) · --quality Q (výchozí 88) · --out SLOŽKA (výchozí public/maps/tiles)
//        --base-w 1896 --base-h 2576  (souřadnicový prostor mapy — NEMĚNIT, jinak se posunou body na mapě)
//
// Co to dělá: obrázek (volitelně zvětšený Lanczosem + jemně doostřený) rozřeže na pyramidu 256px dlaždic
// (z/y/x.jpg) a zapíše meta.json. Mapa v prohlížeči pak načítá jen dlaždice, které jsou zrovna vidět,
// takže může být zdroj klidně 10 000+ px široký. Zdroj s větším rozlišením = ostřejší mapa při přiblížení;
// zvětšení (upscale) detail nepřidá, jen zlepší vyhlazení.

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith('--') && !/^\d+(\.\d+)?$/.test(a));
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
if (!input || !fs.existsSync(input)) {
  console.error('Chybí vstupní obrázek.\nPoužití: node tools/make-tiles.js cesta/k/mape.jpg [--upscale 2] [--quality 88] [--out public/maps/tiles]');
  process.exit(1);
}
const upscale = Math.min(4, Math.max(1, parseFloat(opt('upscale', '2'))));
const quality = Math.min(100, Math.max(50, parseInt(opt('quality', '88'), 10)));
const out = path.resolve(opt('out', path.join(__dirname, '..', 'public', 'maps', 'tiles')));
const baseW = parseInt(opt('base-w', '1896'), 10), baseH = parseInt(opt('base-h', '2576'), 10);

(async () => {
  const meta = await sharp(input, { limitInputPixels: false }).metadata();
  console.log(`Zdroj: ${meta.width}×${meta.height}px`);
  const aspect = meta.width / meta.height, baseAspect = baseW / baseH;
  if (Math.abs(aspect / baseAspect - 1) > 0.005) {
    console.warn(`POZOR: poměr stran zdroje (${aspect.toFixed(4)}) se liší od mapy na webu (${baseAspect.toFixed(4)}). ` +
      'Pokud jde o jiný výřez mapy, body a kalibrace na webu se posunou.');
  }
  const W = Math.round(meta.width * upscale), H = Math.round(meta.height * upscale);
  const px = await sharp(input, { limitInputPixels: false }).extract({ left: 0, top: 0, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  const background = { r: px[0], g: px[1], b: px[2] };

  let pipe = sharp(input, { limitInputPixels: false }).removeAlpha();
  if (upscale !== 1) pipe = pipe.resize({ width: W, height: H, kernel: 'lanczos3' }).sharpen({ sigma: 0.8, m1: 0.5, m2: 1.0 });
  const buf = await pipe.toBuffer();
  console.log(`Výsledek: ${W}×${H}px, tvořím dlaždice…`);

  const tmp = out + '.tmp';
  fs.rmSync(tmp, { recursive: true, force: true });
  await sharp(buf, { limitInputPixels: false }).jpeg({ quality }).tile({ size: 256, layout: 'google', background }).toFile(tmp);
  fs.rmSync(path.join(tmp, 'blank.png'), { force: true });
  fs.rmSync(path.join(path.dirname(out), 'vips-properties.xml'), { force: true });
  const levels = fs.readdirSync(tmp).filter((d) => /^\d+$/.test(d)).map(Number).sort((a, b) => a - b);
  const maxZoom = levels[levels.length - 1];
  fs.rmSync(out, { recursive: true, force: true });
  fs.renameSync(tmp, out);
  fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify({
    w: W, h: H, tile: 256, maxZoom, baseW, baseH, ext: 'jpg', source: path.basename(input), upscale, createdAt: new Date().toISOString(),
  }, null, 2));
  let n = 0; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : n++));
  walk(out);
  console.log(`Hotovo: ${n} souborů v ${out} (úrovně 0–${maxZoom}). Nahraj složku public/maps/tiles na server.`);
})().catch((e) => { console.error('Chyba:', e.message); process.exit(1); });
