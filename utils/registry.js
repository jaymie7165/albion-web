// utils/registry.js  — ŽIVÁ KRONIKA CALEDONIE
//
// Tohle je srdce nové filozofie bota: web dělá VEŠKEROU administrativu,
// tenhle modul jen promění každou změnu v profesionální administrativní
// záznam a pošle ho do správného registru (kanálu) s odpovídající
// vizuální identitou. Evelyn tady nic neobsluhuje — ona to celé vede.

const cfg = require('../config/config.js');
const { buildChronicleEmbed } = require('./obsidian-styl.js');
const { timestamp, nahodna, CALEDONIA } = require('./helpers.js');

// ── Fráze pro pocit "živé" kanceláře ────────────────────────────────────
const OPENERS = {
  obecne: [
    'Zaznamenávám do registru následující operaci.',
    'Do administrativní knihy jsem právě zapsala tento záznam.',
    'Pro archiv organizace eviduji tuto změnu.',
    'Následující zápis přidávám do interní evidence.',
  ],
  pozitivni: [
    'S potěšením zaznamenávám úspěšně dokončenou operaci.',
    'Do registru přibývá další úspěšně vyřízený záznam.',
    'Evidence byla právě rozšířena o tento pozitivní zápis.',
  ],
  negativni: [
    'Zaznamenávám odebrání / ukončení dle níže uvedených údajů.',
    'Do evidence zapisuji následující — prosím o pozornost.',
    'Tento záznam vyžaduje vaši pozornost, zapisuji jej do registru.',
  ],
  personalni: [
    'Personální oddělení zaznamenává následující změnu.',
    'Do kádrové evidence organizace přibývá nový záznam.',
    'Zapisuji personální úkon do interní knihy Obsidianu.',
  ],
};

// ── Pomocná funkce: odešle embed do kanálu podle klíče ────────────────────
async function sendTo(client, channelKey, payloadForSend) {
  const channelId = cfg.channels[channelKey];
  if (!channelId) {
    console.warn(`[REGISTRY] Neznámý kanál pro klíč "${channelKey}"`);
    return null;
  }
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel) return null;
    return await channel.send(payloadForSend);
  } catch (err) {
    console.error(`[REGISTRY] Chyba při odesílání do "${channelKey}":`, err.message);
    await logSystem(client, `Nepodařilo se odeslat záznam do kanálu \`${channelKey}\`: ${err.message}`, true);
    return null;
  }
}

// ── Interní systémový log (evelyn-log) ─────────────────────────────────────
// Kanál má fungovat jako "aktuální stav", ne jako rostoucí historie — před
// každým novým zápisem se smaže poslední zpráva od bota v tomto kanálu.
async function logSystem(client, text, jeChyba = false) {
  const embed = buildChronicleEmbed({
    title: jeChyba ? '⚠️  Systémová odchylka' : '🗒️  Systémový záznam',
    color: jeChyba ? CALEDONIA.DANGER : CALEDONIA.ARCHIVE,
    description: text,
    footer: `Evelyn Ashcroft  ·  evelyn-log  ·  ${timestamp()}`,
  });

  const channelId = cfg.channels.evelynLog;
  if (channelId) {
    try {
      const channel = await client.channels.fetch(channelId);
      if (channel) {
        const posledni = await channel.messages.fetch({ limit: 10 });
        const botZprava = posledni.find(m => m.author.id === client.user.id && !m.pinned);
        if (botZprava) await botZprava.delete().catch(() => {});
      }
    } catch (err) {
      console.warn('[REGISTRY] Nepodařilo se smazat předchozí zprávu v evelyn-log:', err.message);
    }
  }

  return sendTo(client, 'evelynLog', { embeds: [embed] });
}

const pole = (v) => (v === undefined || v === null || v === '' ? '—' : v);

// ══════════════════════════════════════════════════════════════════════
// FORMÁTOVACÍ FUNKCE — jedna na registr
// Každá vrací { channelKey, embed, files? }
// payload je libovolný JSON, který pošle web — polím se defenzivně
// dodává fallback '—', takže chybějící údaj nikdy nespadne.
// ══════════════════════════════════════════════════════════════════════

function fPersonalni(payload) {
  const { typ = 'zmena', jmeno, hodnost, predchoziHodnost, poznamka, schvalil, kdo } = payload;
  const nazvy = {
    nastup:      { title: '🟡  NÁSTUP DO ORGANIZACE',        icon: '➕' },
    odchod:      { title: '🟡  ODCHOD Z ORGANIZACE',          icon: '➖' },
    ck:          { title: '🟡  CHARAKTEROVÁ KARTA — ZÁZNAM',  icon: '📋' },
    suspendace:  { title: '🔴  SUSPENDACE ČLENA',             icon: '⛔' },
    pristupy:    { title: '🟡  ZMĚNA PŘÍSTUPOVÝCH OPRÁVNĚNÍ', icon: '🔑' },
    hodnost:     { title: '🟡  ZMĚNA HODNOSTI',                icon: '🎖️' },
  };
  const info = nazvy[typ] || { title: '🟡  PERSONÁLNÍ ZÁZNAM', icon: '📁' };
  const barva = typ === 'suspendace' ? CALEDONIA.DANGER : CALEDONIA.GOLD;

  const fields = [
    { name: '👤  Jméno',   value: `**${pole(jmeno)}**`, inline: true },
  ];
  if (hodnost) fields.push({ name: `${info.icon}  Hodnost`, value: `\`${pole(hodnost)}\``, inline: true });
  if (predchoziHodnost) fields.push({ name: '↩️  Předchozí hodnost', value: `\`${pole(predchoziHodnost)}\``, inline: true });
  if (poznamka) fields.push({ name: '📝  Poznámka', value: pole(poznamka), inline: false });
  fields.push({ name: '✍️  Schválil/a', value: `**${pole(schvalil || kdo)}**`, inline: true });
  fields.push({ name: '🕐  Čas záznamu', value: `\`${timestamp()}\``, inline: true });

  const embed = buildChronicleEmbed({
    title: info.title,
    color: barva,
    description: `${nahodna(OPENERS.personalni)}`,
    fields,
    footer: 'Evelyn Ashcroft  ·  Personální oddělení  ·  Přísně interní',
  });
  return { channelKey: 'personalni', embed };
}

function fPovyseni(payload) {
  const { jmeno, naHodnost, zHodnosti, duvod, kdo } = payload;
  const embed = buildChronicleEmbed({
    title: '📈  POVÝŠENÍ',
    color: CALEDONIA.GOLD,
    description: nahodna(OPENERS.pozitivni),
    fields: [
      { name: '👤  Jméno',       value: `**${pole(jmeno)}**`, inline: true },
      { name: '🎖️  Nová hodnost', value: `\`${pole(naHodnost)}\``, inline: true },
      { name: '↩️  Předchozí',    value: `\`${pole(zHodnosti)}\``, inline: true },
      { name: '📝  Důvod',        value: pole(duvod), inline: false },
      { name: '✍️  Schválil/a',   value: `**${pole(kdo)}**`, inline: true },
    ],
    footer: 'Evelyn Ashcroft  ·  Personální oddělení',
  });
  return { channelKey: 'povyseni', embed };
}

function fVyznamenani(payload) {
  const { jmeno, vyznamenani, duvod, kdo } = payload;
  const embed = buildChronicleEmbed({
    title: '🏅  UDĚLENÍ VYZNAMENÁNÍ',
    color: CALEDONIA.GOLD,
    description: nahodna(OPENERS.pozitivni),
    fields: [
      { name: '👤  Jméno',        value: `**${pole(jmeno)}**`, inline: true },
      { name: '🏅  Vyznamenání',  value: `\`${pole(vyznamenani)}\``, inline: true },
      { name: '📝  Důvod',        value: pole(duvod), inline: false },
      { name: '✍️  Udělil/a',     value: `**${pole(kdo)}**`, inline: true },
    ],
    footer: 'Evelyn Ashcroft  ·  Personální oddělení',
  });
  return { channelKey: 'vyznamenani', embed };
}

function fGaraz(payload) {
  const { typ = 'pridani', spz, nazev, cena, kupil, pridal, ucel, image } = payload;
  const nazvy = {
    pridani:  { title: '🚗  NOVÉ VOZIDLO V GARÁŽI',   barva: CALEDONIA.INFO },
    prevod:   { title: '🔄  PŘEVOD VOZIDLA',           barva: CALEDONIA.INFO },
    vyrazeni: { title: '🗑️  VYŘAZENÍ VOZIDLA',         barva: CALEDONIA.ARCHIVE },
    oprava:   { title: '🔧  OPRAVA VOZIDLA',           barva: CALEDONIA.INFO },
    foto:     { title: '📷  NOVÁ FOTOGRAFIE VOZIDLA',  barva: CALEDONIA.INFO },
  };
  const info = nazvy[typ] || nazvy.pridani;

  const fields = [
    { name: '🔑  SPZ',   value: `\`${pole(spz)}\``, inline: true },
    { name: '🚙  Model', value: pole(nazev), inline: true },
  ];
  if (cena !== undefined) fields.push({ name: '💰  Cena', value: `$${Number(cena).toLocaleString('cs-CZ')} SAD`, inline: true });
  if (kupil) fields.push({ name: '🧾  Koupil/a', value: pole(kupil), inline: true });
  if (ucel) fields.push({ name: '📝  Poznámka', value: pole(ucel), inline: false });
  fields.push({ name: '📋  Zapsal/a', value: `**${pole(pridal)}**`, inline: true });

  const embed = buildChronicleEmbed({
    title: info.title,
    color: info.barva,
    description: 'Evidenci vozového parku organizace jsem právě aktualizovala.',
    fields,
    footer: 'Evelyn Ashcroft  ·  Evidence vozového parku',
    image: image || undefined,
  });
  return { channelKey: 'garaz', embed };
}

function fNaboje(payload) {
  const { typ = 'vydani', polozka, mnozstvi, ucel, kdo } = payload;
  const nazvy = {
    registrace: { title: '📋  REGISTRACE STŘELIVA',    barva: CALEDONIA.INFO },
    vydani:     { title: '➖  VÝDEJ STŘELIVA',          barva: CALEDONIA.SUCCESS },
    vraceni:    { title: '➕  VRÁCENÍ STŘELIVA',        barva: CALEDONIA.SUCCESS },
    odebrani:   { title: '🔴  ODEBRÁNÍ STŘELIVA',       barva: CALEDONIA.DANGER },
    zniceni:    { title: '🔴  ZNIČENÍ / ZABAVENÍ',      barva: CALEDONIA.DANGER },
  };
  const info = nazvy[typ] || nazvy.vydani;

  const fields = [
    { name: '📦  Položka',   value: `\`${pole(polozka)}\``, inline: true },
    { name: '🔢  Množství',  value: `\`${pole(mnozstvi)} ks\``, inline: true },
  ];
  if (ucel) fields.push({ name: '🎯  Účel', value: pole(ucel), inline: false });
  fields.push({ name: '👤  Zpracoval/a', value: `**${pole(kdo)}**`, inline: true });
  fields.push({ name: '🕐  Čas', value: `\`${timestamp()}\``, inline: true });

  const embed = buildChronicleEmbed({
    title: info.title,
    color: info.barva,
    description: nahodna(typ === 'odebrani' || typ === 'zniceni' ? OPENERS.negativni : OPENERS.obecne),
    fields,
    footer: 'Evelyn Ashcroft  ·  Muniční registr  ·  Přísně interní',
  });
  return { channelKey: cfg.channels.naboje ? 'naboje' : 'zbrane', embed };
}

function fZbrane(payload) {
  const { typ = 'vydani', polozka, mnozstvi, kategorie, ucel, kdo } = payload;
  const nazvy = {
    registrace: { title: '📋  REGISTRACE ZBRANĚ',  barva: CALEDONIA.INFO },
    vydani:     { title: '➖  VÝDEJ Z ARZENÁLU',    barva: CALEDONIA.SUCCESS },
    vraceni:    { title: '➕  VRÁCENÍ DO ARZENÁLU', barva: CALEDONIA.SUCCESS },
    odebrani:   { title: '🔴  ODEBRÁNÍ ZBRANĚ',      barva: CALEDONIA.DANGER },
    zniceni:    { title: '🔴  ZNIČENÍ / ZABAVENÍ',   barva: CALEDONIA.DANGER },
  };
  const info = nazvy[typ] || nazvy.vydani;

  const fields = [
    { name: '📦  Položka',   value: `\`${pole(polozka)}\``, inline: true },
    { name: '🔢  Množství',  value: `\`${pole(mnozstvi)} ks\``, inline: true },
  ];
  if (kategorie) fields.push({ name: '📂  Kategorie', value: `\`${pole(kategorie)}\``, inline: true });
  if (ucel) fields.push({ name: '🎯  Účel', value: pole(ucel), inline: false });
  fields.push({ name: '👤  Zpracoval/a', value: `**${pole(kdo)}**`, inline: true });
  fields.push({ name: '🕐  Čas', value: `\`${timestamp()}\``, inline: true });

  const embed = buildChronicleEmbed({
    title: info.title,
    color: info.barva,
    description: nahodna(typ === 'odebrani' || typ === 'zniceni' ? OPENERS.negativni : OPENERS.obecne),
    fields,
    footer: 'Evelyn Ashcroft  ·  Arzenál  ·  Přísně interní',
  });
  return { channelKey: 'zbrane', embed };
}

function fWeed(payload) {
  const { typ = 'presun', odruda, mnozstvi, kdo, poznamka } = payload;
  const nazvy = {
    sklizen:      { title: '🌿  NOVÁ SKLIZEŇ',        barva: CALEDONIA.WEED },
    zasazeni:     { title: '🌱  ZASAZENÍ',             barva: CALEDONIA.WEED },
    presun:       { title: '🔄  PŘESUN ZÁSOB',         barva: CALEDONIA.WEED },
    zmena_zasob:  { title: '📋  ZMĚNA STAVU ZÁSOB',    barva: CALEDONIA.WEED },
  };
  const info = nazvy[typ] || nazvy.presun;

  const fields = [
    { name: '🌿  Odrůda',   value: `\`${pole(odruda)}\``, inline: true },
    { name: '🔢  Množství', value: `\`${pole(mnozstvi)} ks\``, inline: true },
    { name: '👤  Zpracoval/a', value: `**${pole(kdo)}**`, inline: true },
  ];
  if (poznamka) fields.push({ name: '📝  Poznámka', value: pole(poznamka), inline: false });

  const embed = buildChronicleEmbed({
    title: info.title,
    color: info.barva,
    description: nahodna(OPENERS.obecne),
    fields,
    footer: 'Evelyn Ashcroft  ·  Botanický registr  ·  Přísně interní',
  });
  return { channelKey: 'weed', embed };
}

function fDrogy(payload) {
  const { typ = 'distribuce', droga, mnozstvi, kdo, poznamka } = payload;
  const nazvy = {
    vyroba:      { title: '⚗️  VÝROBA',        barva: CALEDONIA.DROGY },
    distribuce:  { title: '➖  DISTRIBUCE',    barva: CALEDONIA.DROGY },
    zniceni:     { title: '🔴  ZNIČENÍ ZÁSOB', barva: CALEDONIA.DANGER },
  };
  const info = nazvy[typ] || nazvy.distribuce;

  const fields = [
    { name: '💊  Droga',    value: `\`${pole(droga)}\``, inline: true },
    { name: '🔢  Množství', value: `\`${pole(mnozstvi)} ks\``, inline: true },
    { name: '👤  Zpracoval/a', value: `**${pole(kdo)}**`, inline: true },
  ];
  if (poznamka) fields.push({ name: '📝  Poznámka', value: pole(poznamka), inline: false });

  const embed = buildChronicleEmbed({
    title: info.title,
    color: info.barva,
    description: nahodna(typ === 'zniceni' ? OPENERS.negativni : OPENERS.obecne),
    fields,
    footer: 'Evelyn Ashcroft  ·  Farmaceutický registr  ·  Přísně interní',
  });
  return { channelKey: 'drogy', embed };
}

function fChemky(payload) {
  const { typ = 'nakup', material, mnozstvi, kdo, poznamka } = payload;
  const nazvy = {
    nakup:    { title: '➕  NÁKUP MATERIÁLU', barva: CALEDONIA.CHEMKY },
    spotreba: { title: '➖  SPOTŘEBA VE VÝROBĚ', barva: CALEDONIA.CHEMKY },
    vyroba:   { title: '⚗️  VÝROBNÍ OPERACE', barva: CALEDONIA.CHEMKY },
  };
  const info = nazvy[typ] || nazvy.nakup;

  const fields = [
    { name: '⚗️  Materiál',  value: `\`${pole(material)}\``, inline: true },
    { name: '🔢  Množství',  value: `\`${pole(mnozstvi)} ks\``, inline: true },
    { name: '👤  Zpracoval/a', value: `**${pole(kdo)}**`, inline: true },
  ];
  if (poznamka) fields.push({ name: '📝  Poznámka', value: pole(poznamka), inline: false });

  const embed = buildChronicleEmbed({
    title: info.title,
    color: info.barva,
    description: nahodna(OPENERS.obecne),
    fields,
    footer: 'Evelyn Ashcroft  ·  Laboratorní registr  ·  Přísně interní',
  });
  return { channelKey: 'chemky', embed };
}

function fUcetnictvi(payload) {
  const { typ = 'prijem', castka, valuta = 'USD', poznamka, kdo } = payload;
  const jePrijem = typ === 'prijem' || typ === 'vyplata';
  const nazvy = {
    prijem:  '💚  PŘÍJEM DO POKLADNY',
    vydaj:   '🔴  VÝDAJ Z POKLADNY',
    vyplata: '💚  VÝPLATA',
    interni: '🔵  INTERNÍ FINANČNÍ OPERACE',
  };
  const barva = typ === 'vydaj' ? CALEDONIA.DANGER : typ === 'interni' ? CALEDONIA.INFO : CALEDONIA.SUCCESS;
  const symbol = valuta === 'USD' ? '$' : '₱';

  const fields = [
    { name: '💲  Částka', value: `\`${symbol}${Number(castka).toLocaleString('cs-CZ')}\``, inline: true },
    { name: '💱  Měna',   value: `\`${pole(valuta)}\``, inline: true },
    { name: '👤  Zpracoval/a', value: `**${pole(kdo)}**`, inline: true },
  ];
  if (poznamka) fields.push({ name: '📝  Popis', value: pole(poznamka), inline: false });

  const embed = buildChronicleEmbed({
    title: nazvy[typ] || nazvy.prijem,
    color: barva,
    description: nahodna(jePrijem ? OPENERS.pozitivni : OPENERS.obecne),
    fields,
    footer: 'Evelyn Ashcroft  ·  Finanční registr  ·  Přísně interní',
  });
  return { channelKey: 'ucetnictvi', embed };
}

function fCenik(payload) {
  // Web může posílat pole pod různými názvy (cena/price/novaCena,
  // nazev/item/polozka atd.) — defenzivně přijímáme první, které existuje,
  // ať formatter nevrací prázdné hodnoty jen kvůli jinému názvu pole.
  const prvniZDefinovanych = (obj, klice) => {
    for (const k of klice) {
      if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
    }
    return undefined;
  };

  const kategorie   = prvniZDefinovanych(payload, ['kategorie', 'kat', 'category']);
  const polozka      = prvniZDefinovanych(payload, ['polozka', 'nazev', 'item', 'name']);
  const novaCena     = prvniZDefinovanych(payload, ['novaCena', 'nova_cena', 'cena', 'price', 'newPrice']);
  const puvodniCena  = prvniZDefinovanych(payload, ['puvodniCena', 'puvodni_cena', 'staraCena', 'stara_cena', 'oldPrice']);
  const kdo          = prvniZDefinovanych(payload, ['kdo', 'upravil', 'autor', 'user']);

  const fields = [
    { name: '📂  Kategorie', value: `\`${pole(kategorie)}\``, inline: true },
    { name: '🏷️  Položka',   value: `**${pole(polozka)}**`, inline: true },
    { name: '💲  Nová cena', value: `\`${pole(novaCena)}\``, inline: true },
  ];
  if (puvodniCena) fields.push({ name: '↩️  Původní cena', value: `\`${pole(puvodniCena)}\``, inline: true });
  fields.push({ name: '✍️  Upravil/a', value: `**${pole(kdo)}**`, inline: true });

  const embed = buildChronicleEmbed({
    title: '💲  ZMĚNA CENÍKU',
    color: CALEDONIA.GOLD,
    description: 'Ceník organizace byl právě aktualizován, zaznamenávám změnu do registru.',
    fields,
    footer: 'Evelyn Ashcroft  ·  Ceníkový registr',
  });
  return { channelKey: 'cenik', embed };
}

function fAudit(payload) {
  const { typ = 'zahajeni', nazev, popis, vysledek, nesrovnalosti, kdo } = payload;
  const maNesrovnalosti = Array.isArray(nesrovnalosti) ? nesrovnalosti.length > 0 : !!nesrovnalosti;
  const nazvy = {
    zahajeni:  { title: '🔵  ZAHÁJENÍ AUDITU', barva: CALEDONIA.INFO },
    prubeh:    { title: '🔵  PRŮBĚH AUDITU',   barva: CALEDONIA.INFO },
    dokonceno: { title: maNesrovnalosti ? '🔴  AUDIT DOKONČEN — NALEZENY NESROVNALOSTI' : '🟢  AUDIT DOKONČEN — BEZ NÁLEZU', barva: maNesrovnalosti ? CALEDONIA.DANGER : CALEDONIA.SUCCESS },
  };
  const info = nazvy[typ] || nazvy.zahajeni;

  const fields = [{ name: '📋  Předmět auditu', value: pole(nazev), inline: false }];
  if (popis) fields.push({ name: '📝  Popis', value: pole(popis), inline: false });
  if (vysledek) fields.push({ name: '📊  Výsledek', value: pole(vysledek), inline: false });
  if (maNesrovnalosti) {
    const text = Array.isArray(nesrovnalosti) ? nesrovnalosti.map(n => `> ⚠️  ${n}`).join('\n') : `> ⚠️  ${nesrovnalosti}`;
    fields.push({ name: '⚠️  Zjištěné nesrovnalosti', value: text, inline: false });
  }
  fields.push({ name: '👤  Provedl/a', value: `**${pole(kdo)}**`, inline: true });

  const embed = buildChronicleEmbed({
    title: info.title,
    color: info.barva,
    description: 'Interní kontrolní oddělení předkládá následující záznam.',
    fields,
    footer: 'Evelyn Ashcroft  ·  Kontrolní oddělení  ·  Důvěrné',
  });
  return { channelKey: 'audit', embed };
}

function fFotoalbum(payload) {
  const { titulek, popis, kdo, image } = payload;
  const embed = buildChronicleEmbed({
    title: `📷  ${pole(titulek)}`,
    color: CALEDONIA.INFO,
    description: pole(popis),
    fields: [{ name: '👤  Přidal/a', value: `**${pole(kdo)}**`, inline: true }],
    footer: 'Evelyn Ashcroft  ·  Fotoalbum organizace',
    image: image || undefined,
  });
  return { channelKey: 'fotoalbum', embed };
}

// ── Dispatch tabulka ─────────────────────────────────────────────────────
const FORMATTERS = {
  personalni:  fPersonalni,
  povyseni:    fPovyseni,
  vyznamenani: fVyznamenani,
  garaz:       fGaraz,
  zbrane:      fZbrane,
  naboje:      fNaboje,
  weed:        fWeed,
  drogy:       fDrogy,
  chemky:      fChemky,
  ucetnictvi:  fUcetnictvi,
  cenik:       fCenik,
  audit:       fAudit,
  fotoalbum:   fFotoalbum,
};

// ── Veřejné API ────────────────────────────────────────────────────────────
// handleEvent(client, 'zbrane', { typ: 'vydani', polozka: 'Pistol', ... })
async function handleEvent(client, category, payload = {}) {
  const formatter = FORMATTERS[category];
  if (!formatter) {
    await logSystem(
      client,
      `Přijala jsem webhook pro neznámý registr \`${category}\`, záznam jsem nemohla zpracovat.\n` +
      `Platné registry jsou: \`${Object.keys(FORMATTERS).join('`, `')}\`.`,
      true
    );
    throw new Error(`Neznámý registr: ${category}`);
  }

  const { channelKey, embed, files } = formatter(payload);
  const sent = await sendTo(client, channelKey, files ? { embeds: [embed], files } : { embeds: [embed] });
  return sent;
}

module.exports = { handleEvent, sendTo, logSystem, VALID_CATEGORIES: Object.keys(FORMATTERS) };
