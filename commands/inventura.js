// commands/inventura.js  — EVELYN ASHCROFT EDITION
const { SlashCommandBuilder } = require('discord.js');
const cron = require('node-cron');

const cfg    = require('../config/config.js');
const sheets = require('../utils/sheets.js');
const webApi = require('../utils/webApi.js');
const { stylizuj } = require('../utils/obsidian-styl.js');
const { embedyZasob } = require('../utils/zasoby.js');
const {
  timestamp, greeting, rozlouceni, osloveni, odepritPristup, hasAccess,
  cisl,
} = require('../utils/helpers.js');

const data = new SlashCommandBuilder()
  .setName('inventura')
  .setDescription('Evelyn zobrazí mimořádnou inventuru organizace (pravidelná probíhá každou neděli ve 12:00)');

async function buildInventuraEmbeds(uvodniText) {
  const [ucet, prahy] = await Promise.all([
    sheets.getAccountingSummary(cfg.sheets.ucetnictvi),
    webApi.getThresholds(),
  ]);
  const hlavicka = stylizuj({
    title: 'Kompletní inventura',
    description: `${uvodniText}\n\n*Sestaveno: **${timestamp()}***`,
  });
  delete hlavicka.footer;
  return [
    hlavicka,
    ...await embedyZasob(prahy),
    {
      color: 0xB8915A,
      title: 'POKLADNA',
      description: '```\n' + `USD    $${cisl(ucet.usd)}\nPesos  ₱${cisl(ucet.pesos)}` + '\n```',
      footer: { text: 'Důvěrné  ·  Zapsala E. Ashcroft' },
    },
  ];
}

async function execute(interaction) {
  // /inventura obsahuje důvěrná data (stav pokladny, sklad) — dostupné od
  // Senior Member výše (úroveň 2), ne pro kohokoliv na serveru.
  if (!hasAccess(interaction, 2)) return odepritPristup(interaction, 2);

  await interaction.deferReply();
  try {
    const uvod = `${greeting()}, **${osloveni(interaction)}**. Na vaše požádání jsem pro vás sestavila mimořádnou inventuru — pravidelná, kompletní inventura organizace nadále probíhá každou neděli ve 12:00.`;
    await interaction.editReply({ embeds: await buildInventuraEmbeds(uvod) });
  } catch (e) {
    console.error(e);
    await interaction.editReply({
      content: `Omlouvám se, **${osloveni(interaction)}**, při sestavování inventury nastala nečekaná potíž — pravděpodobně dočasný výpadek spojení s registrem. Zkuste to prosím za okamžik znovu; pokud problém přetrvá, dejte mi vědět, ať se na to podívám osobně. ${rozlouceni()}`,
    });
  }
}

// ── Pravidelná týdenní inventura ────────────────────────────────────────
// Každou neděli přesně ve 12:00 (Europe/Prague) Evelyn sestaví a zveřejní
// kompletní inventuru všech registrů organizace.
function startCron(client) {
  const cronExpr = '0 12 * * 0'; // neděle 12:00
  console.log(`[INVENTURA] Týdenní cron spuštěn: každou neděli ve 12:00 (${cronExpr})`);

  cron.schedule(cronExpr, async () => {
    try {
      // S fórem jde inventura do příspěvku „Přehled skladu“, jinak do původního kanálu.
      let channel = null;
      if (cfg.channels.skladForum) {
        try {
          const { najdiPrispevek } = require('../utils/prehled.js');
          const forum = await client.channels.fetch(cfg.channels.skladForum);
          channel = await najdiPrispevek(forum, client.user.id);
        } catch (e) {
          console.warn('[INVENTURA] Příspěvek ve fóru nenalezen:', e.message);
        }
      }
      if (!channel) {
        const channelId = cfg.channels.inventura || process.env.CHANNEL_INVENTURA;
        if (!channelId) return console.warn('[INVENTURA] Kanál pro inventuru není nastaven!');
        channel = await client.channels.fetch(channelId);
      }
      if (!channel) return console.warn('[INVENTURA] Kanál nenalezen.');

      const embeds = await buildInventuraEmbeds('Jako každou neděli vám předkládám pravidelnou týdenní inventuru celé organizace.');
      await channel.send({ embeds });
      console.log(`[INVENTURA] Týdenní inventura odeslána v ${timestamp()}`);
    } catch (err) {
      console.error('[INVENTURA] Chyba cronu:', err);
    }
  }, { timezone: 'Europe/Prague' });
}

module.exports = { data, execute, startCron, buildInventuraEmbeds };
