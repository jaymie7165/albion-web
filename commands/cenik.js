// commands/cenik.js — ceník se čte přímo z webu (/api/bot/cenik)
const { SlashCommandBuilder, EmbedBuilder, StringSelectMenuBuilder, ActionRowBuilder } = require('discord.js');
const { jeClenOrganizace, odepritPristup } = require('../utils/helpers.js');
const { stylizuj } = require('../utils/obsidian-styl.js');

const SELECT_ID = 'cenik_vyber_kategorie';

async function nactiCenik() {
  const web = (process.env.WEB_URL || '').replace(/\/$/, '');
  try {
    const res = await fetch(`${web}/api/bot/cenik`, {
      headers: { 'x-bot-key': process.env.BOT_API_KEY },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()).cenik.categories;
  } catch (err) {
    console.error('[CENIK] Web neodpovídá:', err.message);
    return null;
  }
}

function zprava(kategorie, vybrana) {
  const kat = kategorie.find(k => k.id === vybrana);
  const popis = kat
    ? kat.rows.map(r => `**${r.label}**  —  \`${r.cena || '—'}\``).join('\n').slice(0, 4000) || '*Žádné položky.*'
    : 'Vyberte kategorii v nabídce.';
  const menu = new StringSelectMenuBuilder()
    .setCustomId(SELECT_ID)
    .setPlaceholder('Vyberte ceník…')
    .addOptions(kategorie.slice(0, 25).map(k => ({ label: k.label.slice(0, 100), value: k.id, default: k.id === vybrana })));
  const embed = new EmbedBuilder().setTitle(kat ? kat.label : 'Ceník').setDescription(popis);
  return { embeds: [stylizuj(embed.toJSON())], components: [new ActionRowBuilder().addComponents(menu)] };
}

const CHYBA = 'Ceník se mi teď nepodařilo načíst z webu. Zkuste to prosím za chvíli.';

const data = new SlashCommandBuilder()
  .setName('cenik')
  .setDescription('Evelyn zobrazí aktuální ceník organizace');

async function execute(interaction) {
  if (!jeClenOrganizace(interaction)) return odepritPristup(interaction, 3);
  const kategorie = await nactiCenik();
  if (!kategorie?.length) return interaction.reply({ content: CHYBA, ephemeral: true });
  await interaction.reply(zprava(kategorie));
}

async function handleSelect(interaction) {
  if (interaction.customId !== SELECT_ID) return false;
  await interaction.deferUpdate();
  const kategorie = await nactiCenik();
  if (!kategorie?.length) await interaction.followUp({ content: CHYBA, ephemeral: true });
  else await interaction.editReply(zprava(kategorie, interaction.values[0]));
  return true;
}

module.exports = { data, execute, handleSelect, SELECT_ID };
