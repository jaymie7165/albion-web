// commands/sklad.js — /sklad polozka: rychlý stav zásob
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const cfg = require('../config/config.js');
const sheets = require('../utils/sheets.js');
const { hasAccess, odepritPristup } = require('../utils/helpers.js');
const { stylizuj } = require('../utils/obsidian-styl.js');

const SEKCE = { zbrane: 'Zbraně a střelivo', weed: 'Weed', drogy: 'Drogy', chemky: 'Chemikálie' };
const uprav = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const data = new SlashCommandBuilder()
  .setName('sklad')
  .setDescription('Kolik čeho je na skladě')
  .addStringOption(o => o.setName('polozka').setDescription('Název nebo jeho část, např. pistol').setRequired(true));

async function execute(interaction) {
  if (!hasAccess(interaction, 2)) return odepritPristup(interaction, 2);
  await interaction.deferReply({ ephemeral: true });
  const hledano = interaction.options.getString('polozka');
  try {
    const stavy = await Promise.all(Object.keys(SEKCE).map(k => sheets.getStockSummary(cfg.sheets[k], 2, 1, 3)));
    const fields = Object.values(SEKCE).map((nazev, i) => {
      const radky = Object.entries(stavy[i])
        .filter(([p]) => uprav(p).includes(uprav(hledano)))
        .map(([p, q]) => `**${p}**  \`${q} ks\``);
      return radky.length ? { name: nazev, value: radky.join('\n').slice(0, 1000) } : null;
    }).filter(Boolean);
    const embed = new EmbedBuilder()
      .setTitle('Stav skladu')
      .setDescription(fields.length ? `Hledáno: **${hledano}**` : `Položku **${hledano}** v knihách nenacházím.`)
      .addFields(fields);
    await interaction.editReply({ embeds: [stylizuj(embed.toJSON())] });
  } catch (err) {
    console.error('[SKLAD]', err.message);
    await interaction.editReply('Sklad se mi teď nepodařilo načíst. Zkuste to prosím za chvíli.');
  }
}

module.exports = { data, execute };
