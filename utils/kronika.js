// utils/kronika.js  — EVELYN ASHCROFT EDITION
//
// Automatická "Kronika organizace" — jednou za 3 dny (ve 20:00, Europe/Prague)
// Evelyn sama sestaví krátké vyprávění o tom, co se v Caledonii událo od
// posledního zápisu. Nejde o žádný slash příkaz — běží čistě na cronu.
//
// Jak se počítá "co je nového": mezi jednotlivými Kronikami si Evelyn do
// vlastního listu "KronikaStav" v Google Sheets uloží aktuální počty
// zápisů a stav pokladny. Při dalším běhu porovná nové hodnoty s tímhle
// uloženým stavem — rozdíl je to, co se stalo za poslední 3 dny. Díky
// tomu není potřeba parsovat datumy ani řešit časová pásma řádek po
// řádku, a stav navíc přežije i restart/redeploy bota (je v Sheets, ne
// v paměti kontejneru).
//
// NOVĚ: kromě registrů (zbraně/weed/drogy/chemky/účetnictví) Kronika
// (3denní i měsíční) sleduje i kanál #kronika-udalosti
// (cfg.channels.kronikaUdalosti) — staff tam píše krátké zápisy pro
// věci, které se mají v Kronice objevit (úmrtí postav, velké RP
// události...). Stejný princip jako u registrů: od poslední Kroniky si
// bot vezme jen NOVÉ zprávy (podle uloženého ID poslední zpracované
// zprávy) a zařadí je doslovně do sekce "Významné události" s vlastním
// Evelyniným úvodem před celou sekcí.

const cron = require('node-cron');
const cfg = require('../config/config.js');
const sheets = require('./sheets.js');
const { buildChronicleEmbed } = require('./obsidian-styl.js');
const { CALEDONIA, nahodna, timestamp, rozlouceni } = require('./helpers.js');

// Kotva — od tohoto dne (Europe/Prague, kalendářně) se počítá cyklus 3 dnů.
const KOTVA_ROK = 2026, KOTVA_MESIC = 7, KOTVA_DEN = 4; // 4. 7. 2026

function dnySeStartu() {
  const anchorUTC = Date.UTC(KOTVA_ROK, KOTVA_MESIC - 1, KOTVA_DEN);
  const dnesPraha = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Prague' }); // "YYYY-MM-DD"
  const [y, m, d] = dnesPraha.split('-').map(Number);
  const dnesUTC = Date.UTC(y, m - 1, d);
  return Math.round((dnesUTC - anchorUTC) / 86400000);
}

function jeDenNaKroniku() {
  const dny = dnySeStartu();
  return dny >= 0 && dny % 3 === 0;
}

// ── Uložený stav mezi běhy (list "KronikaStav") ─────────────────────────
// Poslední sloupec ("PosledniUdalostId") drží ID poslední zpracované
// zprávy z #kronika-udalosti — díky tomu bot pokaždé ví, odkud číst dál.
const HLAVICKA = ['Kdy', 'Zbraně', 'Weed', 'Drogy', 'Chemky', 'Účetnictví', 'USD', 'Pesos', 'PosledniUdalostId'];

async function nactiPredchoziStav() {
  try {
    const rows = await sheets.getRows(cfg.sheets.kronikaStav, 'A2:I2');
    if (!rows || !rows.length) return null;
    const [, zbrane, weed, drogy, chemky, ucet, usd, pesos, posledniUdalostId] = rows[0];
    return {
      zbrane: parseInt(zbrane) || 0,
      weed: parseInt(weed) || 0,
      drogy: parseInt(drogy) || 0,
      chemky: parseInt(chemky) || 0,
      ucet: parseInt(ucet) || 0,
      usd: parseFloat(usd) || 0,
      pesos: parseFloat(pesos) || 0,
      posledniUdalostId: posledniUdalostId || null,
    };
  } catch (err) {
    console.warn('[KRONIKA] Nepodařilo se načíst předchozí stav (nejspíš první běh):', err.message);
    return null;
  }
}

async function ulozStav(stav) {
  try {
    await sheets.overwriteSheet(cfg.sheets.kronikaStav, HLAVICKA, [[
      timestamp(), stav.zbrane, stav.weed, stav.drogy, stav.chemky, stav.ucet, stav.usd, stav.pesos,
      stav.posledniUdalostId || '',
    ]]);
  } catch (err) {
    console.error('[KRONIKA] Nepodařilo se uložit nový stav:', err.message);
  }
}

async function nactiAktualniStav() {
  const [zbrane, weed, drogy, chemky, ucet, ucetSuma] = await Promise.all([
    sheets.countEntries(cfg.sheets.zbrane).catch(() => 0),
    sheets.countEntries(cfg.sheets.weed).catch(() => 0),
    sheets.countEntries(cfg.sheets.drogy).catch(() => 0),
    sheets.countEntries(cfg.sheets.chemky).catch(() => 0),
    sheets.countEntries(cfg.sheets.ucetnictvi).catch(() => 0),
    sheets.getAccountingSummary(cfg.sheets.ucetnictvi).catch(() => ({ usd: 0, pesos: 0 })),
  ]);
  return { zbrane, weed, drogy, chemky, ucet, usd: ucetSuma.usd, pesos: ucetSuma.pesos };
}

// ══════════════════════════════════════════════════════════════════════
// VÝZNAMNÉ UDÁLOSTI — čtení nových zápisů z #kronika-udalosti
// ══════════════════════════════════════════════════════════════════════
const MAX_UDALOSTI = 10;       // víc než tohle se do jedné Kroniky nevejde smysluplně
const MAX_DELKA_ZAPISU = 500;  // ať jeden extrémně dlouhý zápis nerozbije celý embed

async function nactiNoveUdalosti(client, posledniId) {
  const channelId = cfg.channels.kronikaUdalosti;
  if (!channelId) return { zapisy: [], posledniId: posledniId || null, zpravyRaw: [] };

  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel) return { zapisy: [], posledniId: posledniId || null, zpravyRaw: [] };

    // První běh — nemáme se od čeho odrazit. Jen si zapamatujeme aktuálně
    // nejnovější zprávu jako výchozí bod pro příště, ať se do první
    // Kroniky nenahrne celá historie kanálu od začátku.
    if (!posledniId) {
      const posledni = await channel.messages.fetch({ limit: 1 });
      const nejnovejsi = posledni.first();
      return { zapisy: [], posledniId: nejnovejsi ? nejnovejsi.id : null, zpravyRaw: [] };
    }

    const fetched = await channel.messages.fetch({ after: posledniId, limit: 100 });
    let zpravy = [...fetched.values()]
      .filter(m => !m.author.bot)
      .sort((a, b) => a.createdTimestamp - b.createdTimestamp);

    // Necháváme si jen zprávy, které mají co nabídnout (text nebo
    // přílohu), a omezíme na posledních N, ať jedna Kronika neutáhne
    // nekonečně dlouhý seznam.
    zpravy = zpravy
      .filter(m => (m.content && m.content.trim()) || m.attachments?.size > 0)
      .slice(-MAX_UDALOSTI);

    const zapisy = zpravy.map(m => {
      let text = (m.content || '').trim();
      if (text.length > MAX_DELKA_ZAPISU) text = text.slice(0, MAX_DELKA_ZAPISU) + '…';
      return {
        autor: m.member?.displayName || m.author.globalName || m.author.username,
        text,
        maPrilohu: m.attachments?.size > 0,
      };
    });

    const posledniIdNove = zpravy.length ? zpravy[zpravy.length - 1].id : posledniId;

    return { zapisy, posledniId: posledniIdNove, zpravyRaw: zpravy };
  } catch (err) {
    console.warn('[KRONIKA] Nepodařilo se načíst nové události z #kronika-udalosti:', err.message);
    return { zapisy: [], posledniId: posledniId || null, zpravyRaw: [] };
  }
}

// Označí zpracované zápisy reakcí ✅ přímo v #kronika-udalosti — jistota
// pro toho, kdo zápis napsal, že ho Evelyn skutečně zahrnula do Kroniky
// (ať 3denní, nebo měsíční), aniž by musel čekat/pochybovat.
const REAKCE_ZAZNAMENANO = '👀'; // hned po napsání — "vidím to, mám to"
const REAKCE_ZVEREJNENO  = '✅'; // až po skutečném zařazení do Kroniky

async function oznacZpracovaneUdalosti(zpravyRaw) {
  for (const m of zpravyRaw) {
    try {
      await m.react(REAKCE_ZVEREJNENO);
    } catch (err) {
      console.warn('[KRONIKA] Nepodařilo se přidat reakci na zpracovaný zápis:', err.message);
    }
  }
}

// Volat z index.js na 'messageCreate' — dá okamžitou reakci 👀 na
// jakoukoliv (ne-botí) zprávu v #kronika-udalosti, hned jak je napsaná.
// Nezávisí na cronu Kroniky — je to čistě potvrzení "Evelyn to viděla",
// samotné zařazení do Kroniky přijde později (✅, viz výše).
async function handleNovyZapisUdalosti(message) {
  if (message.author?.bot) return;
  if (String(message.channelId) !== String(cfg.channels.kronikaUdalosti)) return;

  try {
    await message.react(REAKCE_ZAZNAMENANO);
  } catch (err) {
    console.warn('[KRONIKA] Nepodařilo se přidat okamžitou reakci na nový zápis:', err.message, `(kód: ${err.code || '?'})`);
  }
}

const UDALOSTI_UVODY = [
  'A nyní to, o čem se bude mluvit nejvíc.',
  'Z dobře informovaných zdrojů k nám dorazilo následující.',
];

function formatUdalosti(zapisy) {
  if (!zapisy.length) return '';
  const radky = zapisy.map(z => `> **${z.autor}:** ${z.text}${z.maPrilohu ? ' 📎' : ''}`);
  return [
    '',
    '**Z rodinných kruhů**',
    nahodna(UDALOSTI_UVODY),
    '',
    ...radky,
  ].join('\n');
}

// ── Rotující fráze pro vyprávěcí tón (ne suchý výčet) ──────────────────
const UVODY = [
  'Drazí, uplynulé tři dny daly společnosti o čem mluvit. Dovolte mi to nejpodstatnější.',
  'U ranní kávy jsem prošla knihy a mám pro vás pár novinek z rodinných kruhů.',
  'V lepších kruzích Los Santos se o nás šeptá. Zde je, co mohu potvrdit.',
];

const BEZ_AKTIVITY = [
  'Společenská sezóna si vzala oddech. Poslední tři dny bez jediné zmínky do rubriky.',
  'Klid v salonech i v knihách. Buď jsme velmi spořádaní, nebo velmi opatrní.',
];

const ZAVERY = [
  'Víc vám dnes prozradit nemohu. Do příštího vydání za tři dny.',
  'Zbytek zůstává mezi námi. Další rubrika za tři dny.',
];

function radek(icon, nazev, delta) {
  if (!delta) return null;
  return `**${nazev}**  ·  ${delta >= 10 ? 'čilý ruch' : delta >= 4 ? 'slušný provoz' : 'diskrétní pohyb'} (zápisů: ${delta})`;
}

// ── Nejaktivnější člen za poslední období ───────────────────────────────
// Netahá se žádné datum — jednoduše se vezme "ocas" (posledních N řádků)
// každého listu odpovídající počtu nových zápisů od minulé Kroniky (nové
// řádky Google Sheets vždy přidává na konec, takže tohle je spolehlivé
// i bez parsování data/času).
const KDO_SLOUPEC = { zbrane: 5, weed: 6, drogy: 6, chemky: 4 };
const SHEET_PODLE_SEKCE = { zbrane: () => cfg.sheets.zbrane, weed: () => cfg.sheets.weed, drogy: () => cfg.sheets.drogy, chemky: () => cfg.sheets.chemky };

async function nejaktivnejsiClen(delta) {
  const pocty = {};
  for (const sekce of ['zbrane', 'weed', 'drogy', 'chemky']) {
    const pocetNovych = delta[sekce];
    if (!pocetNovych) continue;
    try {
      const rows = await sheets.getRows(SHEET_PODLE_SEKCE[sekce]());
      const nove = rows.slice(-pocetNovych);
      const kdoCol = KDO_SLOUPEC[sekce];
      for (const row of nove) {
        const kdo = (row[kdoCol] || '').trim();
        if (kdo) pocty[kdo] = (pocty[kdo] || 0) + 1;
      }
    } catch (err) {
      console.warn(`[KRONIKA] Nepodařilo se zjistit aktivitu (${sekce}):`, err.message);
    }
  }
  const zorazene = Object.entries(pocty).sort((a, b) => b[1] - a[1]);
  return zorazene.length ? { jmeno: zorazene[0][0], pocet: zorazene[0][1] } : null;
}

// Čistě kosmetický atmosférický detail — Los Santos "nálada" v kronice,
// bez vazby na reálná data o počasí (žádný takový zdroj nemáme, jde jen
// o dokreslení atmosféry).
const ATMOSFERA_LS = [
  'Na terasách Vinewood Hills se prý dnes podávalo šampaňské.',
  'Město svítí a slušná společnost dělá, že nic neviděla.',
  'Od moře táhne chlad, v našich salonech je jako vždy teplo.',
];

async function sestavKroniku(client) {
  const predchozi = await nactiPredchoziStav();
  const aktualni = await nactiAktualniStav();
  const udalosti = await nactiNoveUdalosti(client, predchozi?.posledniUdalostId || null);

  const delta = predchozi ? {
    zbrane: Math.max(0, aktualni.zbrane - predchozi.zbrane),
    weed:   Math.max(0, aktualni.weed   - predchozi.weed),
    drogy:  Math.max(0, aktualni.drogy  - predchozi.drogy),
    chemky: Math.max(0, aktualni.chemky - predchozi.chemky),
    ucet:   Math.max(0, aktualni.ucet   - predchozi.ucet),
    usdZmena:   aktualni.usd   - predchozi.usd,
    pesosZmena: aktualni.pesos - predchozi.pesos,
  } : null;

  const celkemZapisu = delta ? (delta.zbrane + delta.weed + delta.drogy + delta.chemky + delta.ucet) : null;

  const radky = delta ? [
    radek('🔫', 'Arzenál', delta.zbrane),
    radek('🌿', 'Botanický registr', delta.weed),
    radek('💊', 'Farmaceutický registr', delta.drogy),
    radek('⚗️', 'Laboratorní registr', delta.chemky),
    radek('💱', 'Finanční registr', delta.ucet),
  ].filter(Boolean) : [];

  let popis;
  if (!predchozi) {
    popis = `${nahodna(UVODY)}\n\nToto je první vydání rubriky, takže zatím nemám s čím srovnávat — od teď už ale budu sledovat každý posun.`;
  } else if (celkemZapisu === 0 && !udalosti.zapisy.length) {
    popis = nahodna(BEZ_AKTIVITY);
  } else {
    const zmenaText = [];
    if (Math.abs(delta.usdZmena) >= 1) zmenaText.push(`pokladna v USD se ${delta.usdZmena > 0 ? 'zvýšila' : 'snížila'} o $${Math.abs(Math.round(delta.usdZmena)).toLocaleString('cs-CZ')}`);
    if (Math.abs(delta.pesosZmena) >= 1) zmenaText.push(`stav Pesos se ${delta.pesosZmena > 0 ? 'zvýšil' : 'snížil'} o ₱${Math.abs(Math.round(delta.pesosZmena)).toLocaleString('cs-CZ')}`);

    const nejaktivnejsi = await nejaktivnejsiClen(delta).catch(() => null);
    const nejaktivnejsiText = nejaktivnejsi
      ? `\nOsobností vydání je **${nejaktivnejsi.jmeno}** (${nejaktivnejsi.pocet} zápis${nejaktivnejsi.pocet === 1 ? '' : nejaktivnejsi.pocet < 5 ? 'y' : 'ů'}).`
      : '';

    popis = [
      nahodna(UVODY),
      '',
      radky.join('\n'),
      zmenaText.length ? `\n💰 ${zmenaText.join(', ')}.` : '',
      nejaktivnejsiText,
      formatUdalosti(udalosti.zapisy),
      '',
      nahodna(ATMOSFERA_LS),
      '',
      `${nahodna(ZAVERY)} ${rozlouceni()}`,
    ].filter(Boolean).join('\n');
  }

  const uloz = () => ulozStav({ ...aktualni, posledniUdalostId: udalosti.posledniId });

  const embed = buildChronicleEmbed({
    title: 'Společenská rubrika',
    color: CALEDONIA.GOLD,
    description: popis,
    footer: `Evelyn Ashcroft  ·  Společenská rubrika  ·  ${timestamp()}`,
  });

  return { embed, udalostiZpravy: udalosti.zpravyRaw, uloz };
}

// ══════════════════════════════════════════════════════════════════════
// MĚSÍČNÍ "STAV CALEDONIE" — jednou měsíčně, větší shrnutí za celý měsíc.
// Stejný princip jako 3denní Kronika (snapshoty v Sheets, ne parsování
// dat), jen s vlastním samostatným listem "MesicniStav", ať se navzájem
// nepřepisují stavy pro 3denní a měsíční cyklus. Sekce "Významné
// události" sleduje #kronika-udalosti NEZÁVISLE na 3denní Kronice
// (vlastní uložené "poslední zpracované ID") — událost se tak může
// objevit jak v nejbližší 3denní Kronice, tak znovu v měsíčním shrnutí,
// což je záměr (měsíční zpráva je širší rekapitulace celého měsíce).
// ══════════════════════════════════════════════════════════════════════
async function nactiPredchoziMesicniStav() {
  try {
    const rows = await sheets.getRows(cfg.sheets.mesicniStav, 'A2:I2');
    if (!rows || !rows.length) return null;
    const [, zbrane, weed, drogy, chemky, ucet, usd, pesos, posledniUdalostId] = rows[0];
    return {
      zbrane: parseInt(zbrane) || 0, weed: parseInt(weed) || 0, drogy: parseInt(drogy) || 0,
      chemky: parseInt(chemky) || 0, ucet: parseInt(ucet) || 0,
      usd: parseFloat(usd) || 0, pesos: parseFloat(pesos) || 0,
      posledniUdalostId: posledniUdalostId || null,
    };
  } catch { return null; }
}

async function ulozMesicniStav(stav) {
  try {
    await sheets.overwriteSheet(cfg.sheets.mesicniStav, HLAVICKA, [[
      timestamp(), stav.zbrane, stav.weed, stav.drogy, stav.chemky, stav.ucet, stav.usd, stav.pesos,
      stav.posledniUdalostId || '',
    ]]);
  } catch (err) {
    console.error('[STAV CALEDONIE] Nepodařilo se uložit nový měsíční stav:', err.message);
  }
}

async function sestavMesicniZpravu(client) {
  const predchozi = await nactiPredchoziMesicniStav();
  const aktualni = await nactiAktualniStav();
  const udalosti = await nactiNoveUdalosti(client, predchozi?.posledniUdalostId || null);

  const delta = predchozi ? {
    zbrane: Math.max(0, aktualni.zbrane - predchozi.zbrane),
    weed:   Math.max(0, aktualni.weed   - predchozi.weed),
    drogy:  Math.max(0, aktualni.drogy  - predchozi.drogy),
    chemky: Math.max(0, aktualni.chemky - predchozi.chemky),
    ucet:   Math.max(0, aktualni.ucet   - predchozi.ucet),
    usdZmena:   aktualni.usd   - predchozi.usd,
    pesosZmena: aktualni.pesos - predchozi.pesos,
  } : null;

  const nejaktivnejsi = delta ? await nejaktivnejsiClen(delta).catch(() => null) : null;
  const dnesniDatum = new Date().toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague', month: 'long', year: 'numeric' });

  const fields = [
    { name: '🔫 Arzenál', value: delta ? `${delta.zbrane} zápisů` : '—', inline: true },
    { name: '🌿 Botanický registr', value: delta ? `${delta.weed} zápisů` : '—', inline: true },
    { name: '💊 Farmaceutický registr', value: delta ? `${delta.drogy} zápisů` : '—', inline: true },
    { name: '⚗️ Laboratorní registr', value: delta ? `${delta.chemky} zápisů` : '—', inline: true },
    { name: '💱 Finanční registr', value: delta ? `${delta.ucet} zápisů` : '—', inline: true },
    { name: '💰 Pokladna nyní', value: `$${aktualni.usd.toLocaleString('cs-CZ')}  ·  ₱${aktualni.pesos.toLocaleString('cs-CZ')}`, inline: true },
  ];
  if (nejaktivnejsi) fields.push({ name: '🏅 Nejaktivnější člen měsíce', value: `${nejaktivnejsi.jmeno} (${nejaktivnejsi.pocet} zápisů)`, inline: false });

  const zakladniPopis = predchozi
    ? 'Drazí, měsíc je za námi. Předkládám rodinnou bilanci tak, jak se sluší, diskrétně a úplně.'
    : 'Toto je moje první měsíční zpráva — od teď budu sledovat vývoj měsíc po měsíci.';

  const popis = [zakladniPopis, formatUdalosti(udalosti.zapisy)].filter(Boolean).join('\n');

  const uloz = () => ulozMesicniStav({ ...aktualni, posledniUdalostId: udalosti.posledniId });

  const embed = buildChronicleEmbed({
    title: `Měsíční bilance  ·  ${dnesniDatum}`,
    color: CALEDONIA.GOLD,
    description: popis,
    fields,
    footer: `Evelyn Ashcroft  ·  Měsíční bilance Obsidian  ·  ${timestamp()}`,
  });

  return { embed, udalostiZpravy: udalosti.zpravyRaw, uloz };
}

function startMesicniCron(client) {
  // 1. den každého měsíce v 09:00 (Europe/Prague)
  cron.schedule('0 9 1 * *', async () => {
    try {
      const channelId = cfg.channels.kronika; // stejný kanál jako 3denní Kronika
      if (!channelId) return;
      const channel = await client.channels.fetch(channelId);
      if (!channel) return;
      const { embed, udalostiZpravy, uloz } = await sestavMesicniZpravu(client);
      await channel.send({ embeds: [embed] });
      await uloz();
      console.log(`[STAV CALEDONIE] Měsíční zpráva odeslána v ${timestamp()}`);

      if (udalostiZpravy.length) {
        await oznacZpracovaneUdalosti(udalostiZpravy);
      }
    } catch (err) {
      console.error('[STAV CALEDONIE] Chyba cronu:', err);
    }
  }, { timezone: 'Europe/Prague' });
  console.log('[STAV CALEDONIE] Cron spuštěn — 1. den každého měsíce v 09:00.');
}

function startKronikaCron(client) {
  // Kontrola probíhá KAŽDÝ den ve 20:00 (Europe/Prague), ale kronika se
  // reálně pošle jen ve dny, kdy to sedí na 3denní cyklus od kotvy.
  cron.schedule('0 20 * * *', async () => {
    try {
      if (!jeDenNaKroniku()) return;

      const channelId = cfg.channels.kronika;
      if (!channelId) return console.warn('[KRONIKA] Kanál pro kroniku není nastaven!');

      const channel = await client.channels.fetch(channelId);
      if (!channel) return console.warn('[KRONIKA] Kanál nenalezen.');

      const { embed, udalostiZpravy, uloz } = await sestavKroniku(client);
      await channel.send({ embeds: [embed] });
      await uloz();
      console.log(`[KRONIKA] Kronika odeslána v ${timestamp()}`);

      if (udalostiZpravy.length) {
        await oznacZpracovaneUdalosti(udalostiZpravy);
      }
    } catch (err) {
      console.error('[KRONIKA] Chyba cronu:', err);
    }
  }, { timezone: 'Europe/Prague' });

  console.log('[KRONIKA] Cron spuštěn — kontrola každý den ve 20:00, reálné odeslání jednou za 3 dny (start 4. 7. 2026).');
}

module.exports = { startKronikaCron, startMesicniCron, sestavKroniku, sestavMesicniZpravu, jeDenNaKroniku, handleNovyZapisUdalosti };
