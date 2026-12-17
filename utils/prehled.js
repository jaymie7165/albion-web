// utils/prehled.js — připnutý příspěvek „Přehled skladu“ ve fóru.
// Úvodní zpráva se přepisuje; denní audit sem posílá web (CHANNEL_AUDIT = ID příspěvku).
const { EmbedBuilder, ChannelType, ChannelFlags } = require('discord.js');
const cfg = require('../config/config.js');
const { embedyZasob } = require('./zasoby.js');
const { stylizuj } = require('./obsidian-styl.js');

const NAZEV = 'Přehled skladu';

async function sestav() {
  const hlavicka = stylizuj({
    title: 'Aktuální zásoby',
    description: 'Stav všech skladů. Přehled obnovuji každých 10 minut.',
  });
  delete hlavicka.footer;
  return [hlavicka, ...await embedyZasob()];
}

async function najdiPrispevek(forum, clientId) {
  // Zadané ID má přednost; na názvu příspěvku pak nezáleží a nový se nezakládá.
  if (cfg.channels.skladPrehled) return forum.client.channels.fetch(cfg.channels.skladPrehled);
  const aktivni = await forum.threads.fetchActive();
  const archiv = await forum.threads.fetchArchived();
  return [...aktivni.threads.values(), ...archiv.threads.values()]
    .find(t => t.parentId === forum.id && t.ownerId === clientId && (t.flags.has(ChannelFlags.Pinned) || t.name === NAZEV));
}

async function obnov(client) {
  const forum = await client.channels.fetch(cfg.channels.skladForum);
  if (forum?.type !== ChannelType.GuildForum) throw new Error('SKLAD_FORUM_ID není fórum.');
  const embeds = await sestav();   // při chybě Sheets se starý přehled nepřepíše
  let post = await najdiPrispevek(forum, client.user.id);
  if (!post) {
    post = await forum.threads.create({ name: NAZEV, message: { embeds } });
    await post.pin().catch(e => console.warn('[PREHLED] Nejde připnout:', e.message));
    console.log(`[PREHLED] Vytvořen příspěvek, ID pro CHANNEL_AUDIT: ${post.id}`);
    return;
  }
  if (post.archived) await post.setArchived(false);
  const zprava = await post.fetchStarterMessage();
  const otisk = (list) => JSON.stringify(list.map(x => [x.title || '', x.description || '', x.image?.url || '']));
  if (otisk(zprava.embeds) !== otisk(embeds)) await zprava.edit({ embeds });
}

function spustPrehled(client) {
  if (!cfg.channels.skladForum) return;
  let bezi = false;
  const krok = async () => {
    if (bezi) return;
    bezi = true;
    try { await obnov(client); }
    catch (e) { console.error('[PREHLED]', e.message); }
    finally { bezi = false; }
  };
  krok();
  setInterval(krok, 10 * 60 * 1000);
}

module.exports = { spustPrehled, najdiPrispevek };
