// config/config.js
module.exports = {

  // ══════════════════════════════════════════════════════════════════════
  // ── VÍCE SERVERŮ — hlavní Caledonia vs. "CALEDONIA - Recruitment" ──────
  // Bot je jeden jediný proces připojený na oba servery. Podle guild ID
  // v index.js pozná, kde běží, a rozhodne, které funkce se mají spustit:
  //   - hlavní server (mainGuildId) → vše jako doteď (registry, kronika,
  //     inventura, onboarding/verification gate, ...)
  //   - Recruitment server (recruitment.guildId) → JEN ticket systém
  // ══════════════════════════════════════════════════════════════════════
  mainGuildId: process.env.GUILD_ID || null,

  // ══════════════════════════════════════════════════════════════════════
  // ── KANÁLY — živá administrativní síť Albionu ──────────────────────────
  // ══════════════════════════════════════════════════════════════════════
  // Web posílá webhookem změny na bota, bot najde příslušný kanál podle
  // klíče (viz utils/registry.js) a vytvoří profesionálně vypadající
  // administrativní záznam. Uživatel na Discordu už nic neobsluhuje.
  channels: {
    skladPrehled: process.env.SKLAD_PREHLED_ID || null,
    skladForum:  process.env.SKLAD_FORUM_ID || null,
    vysilacka:   '1510076490434351104',
    vyznamenani: '1521532256257183915',
    povyseni:    '1521532289803354243',
    inventura:   '1510077971979829274',
    zbrane:      '1510077679909732562',
    // naboje:   'ID_KANALU_PRO_NABOJE', // volitelné — pokud nevyplněno,
                                          // náboje se posílají do stejného
                                          // kanálu jako zbraně (viz výše)
    weed:        '1510077807940730961',
    drogy:       '1510077893353668750',
    chemky:      '1515122107783057439',
    ucetnictvi:  '1510078118185009222',
    garaz:       '1518526763641212968',
    cenik:       '1510401349832020098',
    audit:       '1513101987380723834',
    personalni:  '1521530249807003760',
    fotoalbum:   '1521532400113553488',
    evelynLog:   '1521532564337197197',
    kronika:     '1522698182763610193',
    // Sem staff píše krátké jednořádkové zápisy pro věci, které se mají
    // objevit v Kronice (úmrtí postav, velké RP události apod.) — bot si
    // odsud bere jen NOVÉ zprávy od poslední Kroniky, viz utils/kronika.js.
    kronikaUdalosti: '1526453022274617395',
  },

  // ── Zbraně ──────────────────────────────────────────────────────────────
  zbrane: [
    "Pump Shotgun",
    "Pistol MK2",
    "Pistol",
    "Combat Pistol",
    "Double Action Revolver",
    "Navy Revolver",
    "Vintage Pistol",
    "Gusenberg",
    "Dlouhé",
  ],

  // ── Střelivo ────────────────────────────────────────────────────────────
  naboje: [
    "9mm",
    "9mm Mk2",
    ".75cal",
    ".50cal",
    "12-gauge",
  ],

  // ── Akce položky ────────────────────────────────────────────────────────
  akce: [
    "Malá C4",
    "Velká C4",
    "Přístupová karta",
    "Pokročilá zvláštní karta",
    "EMP zařízení",
    "Řezací laser",
    "Cable Cutter",
    "Zvláštní karta",
  ],

  // ── Weed odrůdy ─────────────────────────────────────────────────────────
  weedOdrudy: [
    "Žlutý kanabis",
    "Zelený kanabis",
    "Kanabis",
    "Červený kanabis",
    "Modrý kanabis",
  ],
  weedCeny: {
    "Žlutý kanabis":  { vyroba: 100, prodej: 150 },
    "Zelený kanabis": { vyroba: 100, prodej: 150 },
    "Kanabis":        { vyroba: 100, prodej: 150 },
    "Červený kanabis":{ vyroba: 100, prodej: 150 },
    "Modrý kanabis":  { vyroba: 100, prodej: 150 },
  },

  // ── Drogy (bez cen) ─────────────────────────────────────────────────────
  drogyTypy: [
    "Kapky",
    "Kokain",
    "Extáze",
    "Metamfetamin",
    "Benzo",
    "Joyka",
    "Heroin",
    "Speed",
    "LSD",
  ],

  // ── Chemky (bez cen) ────────────────────────────────────────────────────
  chemkyTypy: [
    "Kofein",
    "Bismut",
    "Peroxid",
    "Propylenglykol",
    "Kyselina fosforečná",
    "Aceton",
    "Toluen",
    "Benzín",
  ],

  // ── Google Sheets – názvy listů ─────────────────────────────────────────
  sheets: {
    zbrane:     "Zbraně",
    weed:       "Weed",
    drogy:      "Drogy",
    chemky:     "Chemky",
    ucetnictvi: "Účetnictví",
    cenik:      "Cenik",
    kronikaStav:"KronikaStav",
    mesicniStav:"MesicniStav",
  },

  // ── Barvy embedů ────────────────────────────────────────────────────────
  colors: {
    zbrane:     0xFF4444,
    weed:       0x44FF44,
    drogy:      0xFF44FF,
    chemky:     0x00BFFF,
    ucetnictvi: 0xFFD700,
    inventura:  0x4444FF,
    success:    0x00FF88,
    error:      0xFF0000,
    audit:      0x888888,
  },

  // ══════════════════════════════════════════════════════════════════════
  // ── HODNOSTI A OPRÁVNĚNÍ ────────────────────────────────────────────────
  // Zrcadlí 1:1 roles.js na webu — stejná role ID, stejné úrovně (1 =
  // nejvíc práv). Používá se pro omezení přístupu k citlivým příkazům
  // (/inventura, /garaz, /cenik) — viz utils/helpers.js::getAccessLevel().
  // Platí jen pro HLAVNÍ server — Recruitment server má vlastní role,
  // viz sekce "recruitment" níže.
  // ══════════════════════════════════════════════════════════════════════
  roleIds: {
    FOUNDER:       '1511034407597637712',
    COUNCIL:       '1512329904446771220',
    SENIOR_MEMBER: '1512330140401795124',
    MEMBER:        '1511034483015680020',
    ASSOCIATE:     '1512330396547682335',
  },
  roleLevels: {
    FOUNDER: 1,
    COUNCIL: 1,
    SENIOR_MEMBER: 2,
    MEMBER: 3,
    ASSOCIATE: 3,
  },

  // ══════════════════════════════════════════════════════════════════════
  // ── RECRUITMENT SERVER — "CALEDONIA - Recruitment" ──────────────────────
  // Samostatný, vedlejší Discord server. Stejný bot na něm ale neběží nic
  // z výše uvedeného (žádná kronika/inventura/registry/onboarding) — jen
  // ticket systém pro přihlášky, viz utils/tickets.js.
  //
  // Všechny hodnoty se doplní přes Railway proměnné prostředí, jakmile
  // budou k dispozici ID reálného serveru/kanálů/rolí. Dokud nejsou
  // vyplněné, příslušná část ticket systému se jen zaloguje jako
  // varování a nic nespadne.
  // ══════════════════════════════════════════════════════════════════════
  recruitment: {
    // ID Recruitment serveru se NEZADÁVÁ ručně — bot si ho při startu
    // sám odvodí z guildy, které patří panelChannelId (viz
    // utils/tickets.js::setupTicketPanel), a doplní sem za běhu.
    // process.env.RECRUITMENT_GUILD_ID zůstává jako volitelný přepis,
    // kdyby bylo někdy potřeba nastavit ho explicitně.
    guildId:          process.env.RECRUITMENT_GUILD_ID || null,

    // Kanál, kde visí připnutý panel s tlačítkem "Otevřít ticket".
    panelChannelId:   process.env.RECRUITMENT_PANEL_CHANNEL_ID || '1525008217321635842',
    // Kategorie, pod kterou se vytváří nové soukromé ticket kanály.
    ticketCategoryId: process.env.RECRUITMENT_TICKET_CATEGORY_ID || '1525006921936015460',
    // Kanál, kam se po zavření ticketu pošle shrnutí + transkript (.txt).
    logChannelId:     process.env.RECRUITMENT_TICKET_LOG_CHANNEL_ID || '1525009044270747778',
    // Role, kterou automaticky dostane KAŽDÝ, kdo se na Recruitment
    // server připojí (ihned po vstupu, bez čekání na potvrzení pravidel).
    autoRoleId:       process.env.RECRUITMENT_AUTO_ROLE_ID || '1525005943153102949',

    // Role, které navíc (kromě autora ticketu) ticket vidí a mohou v něm
    // psát/zavírat ho — "Administrátoři". Lze doplnit další role přes
    // proměnnou RECRUITMENT_STAFF_ROLE_IDS (čárkou oddělený seznam ID).
    staffRoleIds: [
      '1525005848873795704', // Administrátoři
      ...(process.env.RECRUITMENT_STAFF_ROLE_IDS || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
    ],
  },

  // ══════════════════════════════════════════════════════════════════════
  // ── CENÍK ───────────────────────────────────────────────────────────────
  // ══════════════════════════════════════════════════════════════════════

  // Kategorie ceníku — klíč musí odpovídat klíčům v cenikDefault níže
  cenikKategorie: {
    cayo:   { nazev: "🏝️  Cayo Perico — Výkupní ceny",        barva: 0xC9A84C },
    sazeni: { nazev: "🌱  Sázení — Los Santos",                barva: 0x2D6A4F },
    zbrane: { nazev: "🔫  Nelegální zbraně a vesty — Cayo Perico", barva: 0x8B1A1A },
  },

  // Výchozí ceny — použijí se k jednorázovému naplnění listu "Cenik" v Google Sheets,
  // pokud je list prázdný (např. při prvním spuštění bota).
  // Jakmile je list jednou naplněný, dál se vše čte/upravuje přímo ze Sheets.
  cenikDefault: {
    cayo: [
      { polozka: "Rozbitá láhev", cena: "80$" },
      { polozka: "Boxer", cena: "100$" },
      { polozka: "Nůž", cena: "150-200$" },
      { polozka: "Klenoty", cena: "80$" },
      { polozka: "Zlatá mince", cena: "100$" },
      { polozka: "Náhrdelník", cena: "120$" },
      { polozka: "Hodinky", cena: "150$" },
      { polozka: "Zlatý prsten", cena: "200$" },
      { polozka: "Korály", cena: "85$" },
      { polozka: "Kůže", cena: "45$" },
      { polozka: "Maso", cena: "20$" },
      { polozka: "Ryby", cena: "22$" },
    ],
    sazeni: [
      { polozka: "Jedna kytka (bez květináče, nůžek a sáčků)", cena: "455$" },
      { polozka: "Pytlík na prodej (firemní účet)", cena: "150$" },
      { polozka: "Hnojivo", cena: "25$" },
      { polozka: "Konev s vodou", cena: "20$" },
      { polozka: "Kvalitní hnojivo", cena: "50$ (x4 — 200$)" },
      { polozka: "Výživná voda", cena: "40$ (x4 — 160$)" },
      { polozka: "Květináč", cena: "30$" },
      { polozka: "Nůžky", cena: "20$" },
      { polozka: "Sáček", cena: "2$" },
      { polozka: "Semínko", cena: "50$" },
    ],
    zbrane: [
      { polozka: "Taktická vesta", cena: "24 000 ₱" },
      { polozka: "Plátová vesta", cena: "12 000 ₱" },
      { polozka: "Podkošilová vesta", cena: "6 000 ₱" },
      { polozka: "Assault Rifle MK2", cena: "300 000 ₱" },
      { polozka: "Assault Rifle", cena: "290 000 ₱" },
      { polozka: "Special Carbine", cena: "260 000 ₱" },
      { polozka: "Bullpup Rifle", cena: "250 000 ₱" },
      { polozka: "Bullpup Rifle MK2", cena: "230 000 ₱" },
      { polozka: "Compact Rifle", cena: "140 000 ₱" },
      { polozka: "SMG MK2", cena: "110 000 ₱" },
      { polozka: "Assault SMG", cena: "90 000 ₱" },
      { polozka: "Micro SMG", cena: "70 000 ₱" },
      { polozka: "Double Barrel Shotgun", cena: "60 000 ₱" },
      { polozka: "Machine Pistol", cena: "60 000 ₱" },
      { polozka: "Mini SMG", cena: "50 000 ₱" },
      { polozka: "Sawn Off Shotgun", cena: "50 000 ₱" },
      { polozka: "Pistol .50", cena: "20 000 ₱" },
      { polozka: "Heavy Pistol", cena: "10 000 ₱" },
      { polozka: "SNS Pistol", cena: "2 600 ₱" },
      { polozka: "SNS Pistol MK2", cena: "2 800 ₱" },
      { polozka: "Ceramic Pistol", cena: "1 000 ₱" },
      { polozka: "9mm", cena: "4 ₱" },
      { polozka: ".50cal", cena: "5 ₱" },
      { polozka: "5.56mm", cena: "8 ₱" },
      { polozka: "7.62mm", cena: "12 ₱" },
      { polozka: "12-gauge", cena: "8 ₱" },
      { polozka: ".75cal", cena: "20 ₱" },
    ],
  },
};
