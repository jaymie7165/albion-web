// commands/vysilacka.js  — EVELYN ASHCROFT EDITION
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const cron = require('node-cron');

const { CALEDONIA, osloveni } = require('../utils/helpers.js');
const cfg = require('../config/config.js');
const { stylizuj } = require('../utils/obsidian-styl.js');

const data = new SlashCommandBuilder()
  .setName('vysilacka')
  .setDescription('Evelyn vygeneruje novou zabezpečenou frekvenci vysílačky organizace');

function getRandomFrekvence() {
  const tyCifry = Math.random() < 0.5 ? 3 : 4;
  const min = Math.pow(10, tyCifry - 1);
  const max = Math.pow(10, tyCifry) - 1;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function buildFrekvenceEmbed(frekvence, autor = null) {
  const cas = new Date().toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' });

  return new EmbedBuilder()
    .setColor(CALEDONIA.GOLD)
    .setAuthor({ name: '✦  Evelyn Ashcroft  ·  Zabezpečená komunikace' })
    .setTitle('📟  AKTUÁLNÍ FREKVENCE VYSÍLAČKY')
    .setDescription([
      autor
        ? `> Na žádost **${autor}** jsem vygenerovala novou bezpečnou frekvenci.`
        : `> V rámci pravidelné rotace jsem vygenerovala novou bezpečnou frekvenci.`,
      `> ⏰  Platí do **zítřejšího dne v 06:00**.`,
      `> 📟  Při narušení použijte \`/vysilacka\` a já frekvenci ihned vyměním.`,
      `> 🔒  Prosím, nesdělujte ji mimo organizaci.`,
    ].join('\n'))
    .addFields({
      name: '📡  Frekvence',
      value: `\`\`\`\n/frekvence ${frekvence}\n\`\`\``,
      inline: false,
    })
    .setTimestamp()
    .setFooter({
      text: autor
        ? `♦  Vygenerovala Evelyn Ashcroft na žádost: ${autor}  ·  ${cas}`
        : `♦  Evelyn Ashcroft  ·  Automaticky obnoveno  ·  ${cas}`,
    });
}

async function deleteLastBotMessage(channel, clientId) {
  try {
    const messages = await channel.messages.fetch({ limit: 20 });
    const botMsg = messages.find(m => m.author.id === clientId && !m.pinned);
    if (botMsg) await botMsg.delete();
  } catch {}
}

async function execute(interaction) {
  const frekvence = getRandomFrekvence();
  const channel   = interaction.channel;

  await deleteLastBotMessage(channel, interaction.client.user.id);

  const embed = buildFrekvenceEmbed(frekvence, osloveni(interaction));
  await interaction.reply({ embeds: [stylizuj(embed.toJSON())] });
}

async function setupPripnuta(client) {
  try {
    const channelId = cfg.channels.vysilacka || process.env.CHANNEL_VYSILACKA;
    if (!channelId) return console.warn('[VYSÍLAČKA] CHANNEL_VYSILACKA není nastaven!');

    const channel = await client.channels.fetch(channelId);
    if (!channel) return;

    // fetchPins() vrací { items: [{ message, pinnedAt }, ...] }, ne přímo
    // Collection zpráv jako starý (deprecated) fetchPinned() — proto je
    // potřeba nejdřív rozbalit .items a z každého vzít .message.
    const pinsResult = await channel.messages.fetchPins();
    const pinned = (pinsResult?.items || []).map(p => p.message);
    const existujici = pinned.find(m => m.author.id === client.user.id);

    if (!existujici) {
      const embed = new EmbedBuilder()
        .setColor(CALEDONIA.GOLD)
        .setAuthor({ name: '✦  Evelyn Ashcroft  ·  Zabezpečená komunikace' })
        .setTitle('📌  INSTRUKCE PRO PROVOZ VYSÍLAČKY')
        .setDescription([
          '> Tento kanál vám vždy ukáže aktuální frekvenci vysílačky, kterou pro vás spravuji.',
          '> Frekvence platí pro všechny členy organizace.',
          '',
          'Pokud byla frekvence kompromitována nebo potřebujete novou,',
          'použijte příkaz `/vysilacka` — novou frekvenci vám okamžitě vygeneruji.',
          '',
          '⚠️  *Frekvenci automaticky obnovuji každý den v 06:00.*',
          '🔒  *Nesdělujte ji prosím mimo organizaci.*',
        ].join('\n'))
        .setFooter({ text: '♦  Evelyn Ashcroft  ·  Zabezpečená komunikace  ·  Přísně interní' });

      const pripnuta = await channel.send({ embeds: [stylizuj(embed.toJSON())] });
      await pripnuta.pin();
      console.log('[VYSÍLAČKA] Připnutá zpráva vytvořena.');
    }
  } catch (err) {
    console.error('[VYSÍLAČKA] Chyba při připínání:', err);
  }
}

function startVysilacka(client) {
  cron.schedule('0 6 * * *', async () => {
    try {
      const channelId = cfg.channels.vysilacka || process.env.CHANNEL_VYSILACKA;
      if (!channelId) return;

      const channel = await client.channels.fetch(channelId);
      if (!channel) return;

      await deleteLastBotMessage(channel, client.user.id);

      const frekvence = getRandomFrekvence();
      const embed = buildFrekvenceEmbed(frekvence);
      await channel.send({ embeds: [stylizuj(embed.toJSON())] });

      console.log('[VYSÍLAČKA] Nová frekvence odeslána (automaticky).');
    } catch (err) {
      console.error('[VYSÍLAČKA] Chyba cronu:', err);
    }
  }, { timezone: 'Europe/Prague' });

  console.log('[VYSÍLAČKA] Cron spuštěn — každý den v 06:00.');
}

module.exports = { data, execute, startVysilacka, setupPripnuta };
