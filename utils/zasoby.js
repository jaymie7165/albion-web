// Dlouhá zpráva se stavem skladu: kategorie oddělené obrázky.
const cfg = require('../config/config.js');
const sheets = require('./sheets.js');

const KATEGORIE = [
  ['zbrane', 'ZBRANĚ A STŘELIVO'], ['weed', 'KONOPÍ'], ['drogy', 'DROGY'], ['chemky', 'CHEMIKÁLIE'],
];
const BARVA = 0xB8915A;

function banner(nazev) {
  const web = (process.env.WEB_URL || '').replace(/\/$/, '');
  return web ? { color: BARVA, image: { url: `${web}/banners/${nazev}.png` } } : null;
}

function tabulka(stav) {
  const radky = Object.entries(stav)
    .filter(([, q]) => q > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([p, q]) => `${p.slice(0, 26)} `.padEnd(30 - String(q).length, '.') + ` ${q}`);
  let text = radky.join('\n') || 'Prázdno.';
  if (text.length > 850) text = text.slice(0, text.lastIndexOf('\n', 840)) + '\n…';
  return '```\n' + text + '\n```';
}

// Vrací dvojice [obrázek, tabulka] pro všechny kategorie.
async function embedyZasob(prahy = {}) {
  const stavy = await Promise.all(KATEGORIE.map(([k]) => sheets.getStockSummary(cfg.sheets[k], 2, 1, 3)));
  return KATEGORIE.flatMap(([klic, nazev], i) => {
    const celkem = Object.values(stavy[i]).reduce((s, v) => s + (v > 0 ? v : 0), 0);
    const varovani = prahy[klic] && celkem < prahy[klic] ? `\n**Pod minimem:** ${celkem} z ${prahy[klic]} ks` : '';
    return [banner(klic), { color: BARVA, title: nazev, description: tabulka(stavy[i]) + varovani }].filter(Boolean);
  });
}

module.exports = { embedyZasob };
