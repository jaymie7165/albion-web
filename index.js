// index.js  — CALEDONIA EDITION  ·  ŽIVÁ ADMINISTRATIVNÍ SÍŤ
require('dotenv').config();

const { Client, GatewayIntentBits, Collection, Events } = require('discord.js');
const cfg = require('./config/config.js');

// Veškerá správa skladu / financí / ceníku / personálií se nyní odehrává
// výhradně na webu. Discord slash příkazy zůstávají jen pro informační
// a RP funkce — Evelyn tu žije jako sekretariát, ne jako formulářový bot.
const inventuraCmd = require('./commands/inventura');
const vysilackaCmd = require('./commands/vysilacka');
const garazCmd     = require('./commands/garaz');
const cenikCmd     = require('./commands/cenik');
const skladCmd     = require('./commands/sklad');

const { spustPrehled } = require('./utils/prehled.js');
const { logSystem } = require('./utils/registry.js');
const sheets = require('./utils/sheets.js');
const { startKronikaCron, startMesicniCron, handleNovyZapisUdalosti } = require('./utils/kronika.js');
const { checkAndOnboard, checkRankChange, handleRankEditButton, handleRankEditModalSubmit } = require('./utils/onboarding.js');

// ── Ticket systém — jen pro vedlejší server "CALEDONIA - Recruitment" ──
const tickets = require('./utils/tickets.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers, // nutné pro sledování přiřazení rolí (onboarding) — viz poznámka níže
  ],
});

const commands = new Collection();
commands.set('inventura', inventuraCmd);
commands.set('vysilacka', vysilackaCmd);
commands.set('garaz',     garazCmd);
commands.set('cenik',     cenikCmd);
commands.set('sklad',     skladCmd);

// ── Rozlišení serverů ────────────────────────────────────────────────────
// Bot je jeden proces na dvou serverech. Kanály/role hlavní administrativy
// (kronika, registry, onboarding...) mají smysl JEN na hlavním serveru —
// poznáme ho podle cfg.mainGuildId (proměnná GUILD_ID). Pokud GUILD_ID
// není nastavené, chováme se jako dřív (bereme každý server jako hlavní),
// ať se nic nerozbije, dokud se proměnná nedoplní.
function jeHlavniServer(guildId) {
  return !cfg.mainGuildId || guildId === cfg.mainGuildId;
}

// cfg.recruitment.guildId se doplní automaticky za běhu (viz
// utils/tickets.js::setupTicketPanel) — dokud není známé, bereme jako
// Recruitment server prostě "cokoliv, co není hlavní server".
function jeRecruitmentServer(guildId) {
  return cfg.recruitment.guildId ? guildId === cfg.recruitment.guildId : !jeHlavniServer(guildId);
}

client.once(Events.ClientReady, async () => {
  console.log(`✅ Bot přihlášen jako ${client.user.tag}`);
  console.log(`📡 Připojen na ${client.guilds.cache.size} server(ů)`);

  // DŮLEŽITÉ: discord.js posílá GuildMemberUpdate (změna role...) jen pro
  // členy, které má bot aktuálně v paměti (cache). Bez tohoto kroku by
  // se to týkalo jen členů, kteří nedávno napsali zprávu nebo se právě
  // připojili — u staršího, delší dobu neaktivního člena by změna role
  // (např. ruční povýšení) proletěla úplně bez povšimnutí. Stažením
  // celé členské základny na startu tohle riziko mizí.
  for (const guild of client.guilds.cache.values()) {
    try {
      const members = await guild.members.fetch();
      console.log(`[STARTUP] Cache členů naplněna — "${guild.name}": ${members.size} členů.`);
    } catch (err) {
      console.warn(`[STARTUP] Nepodařilo se stáhnout členy serveru "${guild.name}":`, err.message);
    }
  }

  // Zahřejeme přihlášení ke Google Sheets HNED při startu — ať se první
  // OAuth handshake odbyde v klidu, dřív než přijde ostrý dotaz (typicky
  // /inventura, která pálí 5 paralelních čtení najednou).
  await sheets.warmUp();

  inventuraCmd.startCron(client);
  console.log('⏰ Týdenní inventura naplánována — neděle 12:00.');

  startKronikaCron(client);
  startMesicniCron(client);

  vysilackaCmd.startVysilacka(client);
  await vysilackaCmd.setupPripnuta(client);

  // Ticket panel na Recruitment serveru — stejný princip ochrany proti
  // opakování (kontrola připnuté zprávy). Pokud RECRUITMENT_* proměnné
  // ještě nejsou nastavené, jen se zaloguje varování a nic nespadne.
  await tickets.setupTicketPanel(client);

  spustPrehled(client);

  await logSystem(client, 'Sekretariát Obsidian je online a připraven zapisovat.');
});

// Onboarding — reaguje, když člen poprvé dostane sledovanou roli organizace.
// Platí jen na HLAVNÍM serveru — na Recruitmentu žádné role/registry
// z hlavního configu neexistují.
//
// Vedle toho (checkRankChange) hlídá i RUČNÍ přehození role mezi
// sledovanými hodnostmi (např. Member → Senior Member) a samo o tom
// pošle záznam do #povyseni / #personalni — nezávisle na tom, jestli to
// vyvolal web přes webhook, nebo to někdo změnil přímo na Discordu.
client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
  try {
    if (!jeHlavniServer(newMember.guild.id)) return;
    await checkAndOnboard(oldMember, newMember);
    await checkRankChange(oldMember, newMember);
  } catch (err) {
    console.error('[ONBOARDING] Chyba při zpracování změny rolí:', err);
  }
});

// Vstup nového člena — chová se jinak podle serveru:
//   - hlavní server: nic se neděje
//   - Recruitment server: rovnou dostane auto-roli, viz utils/tickets.js
client.on(Events.GuildMemberAdd, async (member) => {
  try {
    if (jeHlavniServer(member.guild.id)) return;
    if (jeRecruitmentServer(member.guild.id)) {
      await tickets.assignAutoRole(member);
    }
  } catch (err) {
    console.error('[ONBOARDING] Chyba při zpracování vstupu nového člena:', err);
  }
});

// Nový zápis v #kronika-udalosti — okamžitá reakce 👀 (viz utils/kronika.js),
// nezávislá na tom, kdy vyjde příští Kronika. Platí jen na hlavním
// serveru (Recruitment tenhle kanál vůbec nemá).
client.on(Events.MessageCreate, async (message) => {
  try {
    if (!jeHlavniServer(message.guild?.id)) return;
    await handleNovyZapisUdalosti(message);
  } catch (err) {
    console.error('[KRONIKA] Chyba při zpracování nové zprávy v #kronika-udalosti:', err);
  }
});

client.on('interactionCreate', async (interaction) => {
  // ── Slash příkazy ────────────────────────────────────────────────────
  // Slash příkazy se registrují jen na hlavní server (viz deploy-commands.js
  // + GUILD_ID), takže na Recruitmentu se ani nezobrazí — commands.get()
  // tam vždy vrátí undefined a nic se nestane.
  if (interaction.isChatInputCommand()) {
    const cmd = commands.get(interaction.commandName);
    if (!cmd) return;

    try {
      await cmd.execute(interaction);
    } catch (err) {
      console.error(`[CMD] /${interaction.commandName} chyba:`, err);
      const msg = {
        content: `Omlouvám se, při zpracování příkazu \`/${interaction.commandName}\` nastala nečekaná potíž na mé straně. Zkuste to prosím za okamžik znovu — pokud to nepomůže, dejte vědět Council nebo Founderovi, ať se na to podívají.`,
        ephemeral: true,
      };
      if (interaction.replied || interaction.deferred) await interaction.followUp(msg);
      else await interaction.reply(msg);
    }
    return;
  }

  // ── Rozbalovací menu (select menu) ──────────────────────────────────
  if (interaction.isStringSelectMenu()) {
    try {
      // /cenik má vlastní menu — pokud ho rozpozná, zpracuje a je hotovo.
      const zpracovano = await cenikCmd.handleSelect(interaction);
      if (zpracovano) return;

      // Neznámé/zastaralé menu (pozůstatek starého panelu z doby před
      // přechodem na web) — místo syrové chyby "Tato interakce se
      // nezdařila" Evelyn slušně odpoví a nasměruje na web.
      await interaction.reply({
        content: 'Tento panel už bohužel odsud nespravuji — veškerá administrativa nyní probíhá na webovém rozhraní organizace. Tuto starou zprávu můžete v klidu smazat.',
        ephemeral: true,
      });
    } catch (err) {
      console.error('[SELECT MENU] Chyba při zpracování interakce:', err);
    }
    return;
  }

  // ── Formuláře (modal submit) — ticket přihláška na Recruitmentu,
  // dodatečné doplnění důvodu/schvalovatele u záznamu o hodnosti ───────
  if (interaction.isModalSubmit()) {
    try {
      if (await tickets.handleModalSubmit(interaction)) return;
      if (await handleRankEditModalSubmit(interaction)) return;
    } catch (err) {
      console.error('[MODAL] Chyba při zpracování formuláře:', err);
    }
    return;
  }

  // ── Tlačítka ─────────────────────────────────────────────────────────
  if (interaction.isButton()) {
    try {
      // Ticket systém (Recruitment server) — otevření / zavření ticketu.
      if (await tickets.handleOpenButton(interaction)) return;
      if (await tickets.handleCloseButton(interaction)) return;

      // Dodatečné doplnění důvodu/schvalovatele u záznamu o hodnosti.
      if (await handleRankEditButton(interaction)) return;

      // Neznámé/zastaralé tlačítko (pozůstatek starých panelů) — místo
      // syrové chyby Evelyn slušně odpoví a nasměruje na web.
      await interaction.reply({
        content: 'Toto tlačítko už bohužel odsud nespravuji — veškerá administrativa nyní probíhá na webovém rozhraní organizace.',
        ephemeral: true,
      });
    } catch (err) {
      console.error('[BUTTON] Chyba při zpracování interakce:', err);
    }
  }
});

client.login(process.env.DISCORD_TOKEN).catch(err => {
  console.error('❌ Přihlášení selhalo:', err.message);
  process.exit(1);
});
