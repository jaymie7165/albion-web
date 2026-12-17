// Jednotný vzhled zápisů Evelyn Ashcroft: rodinná kancelář + důvěrný spis.
// Stejný soubor je ve webu i v botovi (utils/obsidian-styl.js).
const AUTOR = 'OBSIDIAN  ·  Rodinná kancelář';
const ZLATA = 0xB8915A;   // příjmy a běžné zápisy
const VINOVA = 0x6B1F24;  // výdeje, výdaje, varování
const ODCHOZI = /VYBRÁNO|VÝBĚR|VÝDAJ|VÝDEJ|ODEBRÁNÍ|ZNIČENÍ|VYŘAZENÍ|SUSPENDACE|NEZAPLACENO|NÍZKÉ|SPOTŘEBA|NESROVNALOSTI|ODCHYLKA|ODCHOD/i;

function pecet() {
  if (process.env.OBSIDIAN_SEAL_URL) return process.env.OBSIDIAN_SEAL_URL;
  const web = (process.env.WEB_URL || '').replace(/\/$/, '');
  return web ? `${web}/obsidian-seal.png` : null;
}

const bezEmoji = (s) => String(s || '')
  .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
  .replace(/\(web\)/g, '')
  .replace(/\s{2,}/g, ' ')
  .trim();

function cisloSpisu() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('cs-CZ', {
    timeZone: 'Europe/Prague', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.month}${p.day}-${p.hour}${p.minute}`;
}

function stylizuj(embed) {
  const { caledonia, ...e } = embed;
  const nadpis = bezEmoji(e.title);
  if (e.description) e.description = e.description.replace(/(\*\*\. )(\p{Ll})/u, (_, a, b) => a + b.toUpperCase());
  e.author = { name: caledonia ? 'CALEDONIA  ·  Rodinná kancelář' : AUTOR };
  if (nadpis) e.title = nadpis.toUpperCase();
  e.color = caledonia ? 0x56682B : ODCHOZI.test(nadpis) ? VINOVA : ZLATA;
  if (e.fields) e.fields = e.fields.map(f => ({ ...f, name: bezEmoji(f.name) || '\u200B' }));
  const puvodni = e.footer?.text || '';
  const dodatek = /^(Zveřejnil|Přidáno)/.test(puvodni) ? `  ·  ${puvodni}` : '';
  e.footer = { text: `Spis č. ${cisloSpisu()}  ·  Důvěrné  ·  Zapsala E. Ashcroft${dodatek}` };
  if (pecet()) e.thumbnail = { url: pecet() };
  return e;
}

// Náhrada za helpers.buildChronicleEmbed v botovi.
function buildChronicleEmbed({ title, color, description, fields, footer, image }) {
  const { EmbedBuilder } = require('discord.js');
  return new EmbedBuilder(stylizuj({
    title, color, description,
    fields: fields || [],
    footer: footer ? { text: footer } : undefined,
    image: image ? { url: image } : undefined,
    timestamp: new Date().toISOString(),
  }));
}

module.exports = { stylizuj, buildChronicleEmbed };
