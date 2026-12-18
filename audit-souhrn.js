// Audit: záznamy se během dne sbírají a ve 20:00 (Praha) odejdou jednou zprávou.
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic } = require('./utils');

const DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data');
const SOUBOR = path.join(DIR, 'audit-souhrn.json');
const HODINA = 20;

function nacti() {
  try { const d = JSON.parse(fs.readFileSync(SOUBOR, 'utf8')); return { den: d.den || null, polozky: d.polozky || [] }; }
  catch { return { den: null, polozky: [] }; }
}
function uloz(d) {
  try { fs.mkdirSync(DIR, { recursive: true }); writeJsonAtomic(SOUBOR, d); }
  catch (e) { console.error('[AUDIT SOUHRN]', e.message); }
}
function pridej(sekce, uzivatel, detail) {
  const d = nacti();
  d.polozky.push({ sekce, uzivatel: uzivatel || '—', detail: detail || '' });
  uloz(d);
}

const cislo = (n) => Math.round(n * 100) / 100;
function zkrat(radky, max = 1000) {
  let out = '';
  for (let i = 0; i < radky.length; i++) {
    if (out.length + radky[i].length > max - 30) return `${out}… a dalších ${radky.length - i}`;
    out += radky[i] + '\n';
  }
  return out || '—';
}

function sestav(polozky) {
  const sekce = {}, lide = {};
  for (const p of polozky) {
    lide[p.uzivatel] = (lide[p.uzivatel] || 0) + 1;
    const s = sekce[p.sekce] || (sekce[p.sekce] = { zbozi: {}, penize: {}, ostatni: [] });
    const [typ, ...zbytek] = p.detail.split(' — ');
    const text = zbytek.join(' — ');
    const smer = /^(VKLAD|PŘÍJEM)/.test(typ) ? 'plus' : /^(VÝBĚR|VÝDAJ)/.test(typ) ? 'minus' : null;
    const castka = text.match(/^(SAD |\$|₱)([\d.]+)/);
    const kusy = [...text.matchAll(/(?:^|, )([^,]+?) \((\d+) (?:ks|sáčků)\)/g)];
    if (smer && castka) {
      const mena = castka[1] === '₱' ? '₱' : '$';
      const m = s.penize[mena] || (s.penize[mena] = { plus: 0, minus: 0 });
      m[smer] += parseFloat(castka[2]);
    } else if (smer && kusy.length) {
      for (const [, nazev, pocet] of kusy) {
        const z = s.zbozi[nazev] || (s.zbozi[nazev] = { plus: 0, minus: 0 });
        z[smer] += Number(pocet);
      }
    } else {
      s.ostatni.push(`${p.uzivatel}: ${p.detail}`);
    }
  }

  const fields = Object.entries(sekce).map(([nazev, s]) => {
    const radky = [
      ...Object.entries(s.zbozi).map(([n, z]) => `**${n}**  ${[z.plus ? `+${z.plus}` : '', z.minus ? `−${z.minus}` : ''].filter(Boolean).join('  /  ')}`),
      ...Object.entries(s.penize).map(([m, v]) => `Příjem **${m}${cislo(v.plus)}**  ·  Výdaj **${m}${cislo(v.minus)}**`),
      ...s.ostatni,
    ];
    return { name: nazev, value: zkrat(radky) };
  }).slice(0, 8);
  fields.push({ name: 'Kdo zapisoval', value: zkrat(Object.entries(lide).sort((a, b) => b[1] - a[1]).map(([j, n]) => `${j}  (${n}×)`), 600) });

  const datum = new Date().toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' });
  const bez = (t) => t.replace(/\*\*/g, '');
  const tabulka = {
    title: `Denní uzávěrka  ·  ${datum}`,
    popis: `Uzavřený spis za uplynulých 24 hodin. Celkem zápisů: ${polozky.length}.`,
    kategorie: 'prehled-skladu',
    sekce: [
      ...Object.entries(sekce).map(([nazev, s]) => ({
        nazev,
        radky: [
          ...Object.entries(s.zbozi).map(([n, z]) => [n, [z.plus ? `+${z.plus}` : '', z.minus ? `−${z.minus}` : ''].filter(Boolean).join(' / ')]),
          ...Object.entries(s.penize).flatMap(([m, v]) => [[`Příjem ${m}`, `${m}${cislo(v.plus)}`], [`Výdaj ${m}`, `${m}${cislo(v.minus)}`]]),
          ...s.ostatni.map(o => [bez(o), '']),
        ],
      })),
      { nazev: 'Kdo zapisoval', radky: Object.entries(lide).sort((a, b) => b[1] - a[1]).map(([j, n]) => [j, `${n}×`]) },
    ],
  };
  const embed = {
    title: `Denní uzávěrka  ·  ${datum}`,
    description: `Dobrý večer. Předkládám uzavřený spis za uplynulých 24 hodin, celkem zápisů: **${polozky.length}**.`,
    fields,
    timestamp: new Date().toISOString(),
  };
  return { embed, tabulka };
}

let bezi = false;
function spust(odesli) {
  setInterval(async () => {
    if (bezi) return;
    bezi = true;
    try {
      const ted = new Date();
      const den = ted.toLocaleDateString('en-CA', { timeZone: 'Europe/Prague' });
      const hodina = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', hour12: false }).format(ted));
      const d = nacti();
      if (hodina < HODINA || d.den === den || !d.polozky.length) return;
      const n = d.polozky.length;
      if (await odesli(sestav(d.polozky))) uloz({ den, polozky: nacti().polozky.slice(n) });
    } catch (e) { console.error('[AUDIT SOUHRN]', e.message); }
    finally { bezi = false; }
  }, 60 * 1000);
}

module.exports = { pridej, spust, sestav };
