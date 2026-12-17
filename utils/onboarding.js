// utils/onboarding.js  — EVELYN ASHCROFT EDITION
//
// Onboarding nováčků — čistě na straně BOTA, nezávisle na webu. Spouští
// se, když člen na Discordu poprvé dostane jednu ze sledovaných rolí
// organizace (Founder/Council/Senior Member/Member/Associate) — typicky
// se to stane, když staff někoho přijme a přiřadí mu roli.
//
// DŮLEŽITÉ: tohle vyžaduje privilegovaný "Server Members Intent" —
// zapni ho v Discord Developer Portal → tvoje aplikace → Bot →
// Privileged Gateway Intents → Server Members Intent. Bez toho bot
// spadne hned při přihlášení s chybou "Used disallowed intents".
//
// NOVĚ: tenhle soubor navíc hlídá RUČNÍ změnu hodnosti přímo na Discordu
// (přehození role u člena) a automaticky o tom pošle záznam do
// #povyseni / #personalni — viz checkRankChange() níže. Dřív se zápis
// o povýšení posílal jen tehdy, když ho explicitně vyvolal web přes
// webhook; tohle je nezávislá cesta navíc, přímo z Discordu.

const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, AuditLogEvent,
  ModalBuilder, TextInputBuilder, TextInputStyle, EmbedBuilder,
} = require('discord.js');
const cfg = require('../config/config.js');
const { hasAccess } = require('./helpers.js');
const registry = require('./registry.js');

const TRACKED_ROLE_IDS = new Set(Object.values(cfg.roleIds || {}));

function maSledovanouRoli(member) {
  return member.roles.cache.some(r => TRACKED_ROLE_IDS.has(r.id));
}

// ── DM sekvence novému členovi ───────────────────────────────────────────
async function sendOnboardingDM(member) {
  try {
    const jmeno = member.displayName || member.user.username;
    const webUrl = (process.env.WEB_URL || '').replace(/\/$/, '');
    const profilOdkaz = webUrl ? `${webUrl}/profil` : null;

    const zpravy = [
      `Vítejte v Obsidianu, **${jmeno}**! Jsem Evelyn Ashcroft a starám se o administrativní chod organizace.`,
      `Rychlý přehled, jak to u nás funguje:\n\n**🌐 Web** — tam se dělá veškerá skutečná administrativa: zápisy do skladu (zbraně, weed, drogy, chemikálie), účetnictví, garáž, ceník. Přihlásíte se tam přes Discord.\n\n**🤖 Discord (já)** — jsem "živá kronika" organizace. Zápisy z webu se sem promítají automaticky, a k dispozici mám i pár příkazů: \`/inventura\`, \`/garaz\`, \`/cenik\`, \`/vysilacka\`.`,
      profilOdkaz
        ? `Jedna věc, na kterou nezapomeňte: prosím vyplňte si svůj **profil** na webu (${profilOdkaz}) — telefon, datum narození a další IC údaje. Bez toho vám některé funkce (např. trading karta) nebudou fungovat naplno.`
        : `Jedna věc, na kterou nezapomeňte: prosím vyplňte si svůj **profil** na webu — telefon, datum narození a další IC údaje.`,
      `Pokud si nebudete s něčím jistí, obraťte se na Senior Membera nebo výše. Přeji vám v organizaci mnoho úspěchů.`,
    ];

    for (const text of zpravy) {
      await member.send({ content: text });
      await new Promise(r => setTimeout(r, 1200)); // krátká pauza mezi zprávami, ať to nepůsobí jako spam
    }
    console.log(`[ONBOARDING] DM sekvence odeslána: ${jmeno}`);
  } catch (err) {
    // Typicky když má člen vypnuté DM od neznámých — není to chyba k řešení.
    console.warn('[ONBOARDING] Nepodařilo se odeslat DM (má člen pravděpodobně vypnuté soukromé zprávy):', err.message);
  }
}

// ── Reakce na změnu rolí — zavolat z index.js na 'guildMemberUpdate' ────
async function checkAndOnboard(oldMember, newMember) {
  const melPredtim = maSledovanouRoli(oldMember);
  const maTeď = maSledovanouRoli(newMember);
  if (!melPredtim && maTeď) {
    await sendOnboardingDM(newMember);
  }
}

// ══════════════════════════════════════════════════════════════════════
// RUČNÍ ZMĚNA HODNOSTI NA DISCORDU → automatický záznam do #povyseni
// nebo #personalni. Nezávislé na webu — reaguje čistě na to, že se
// u člena změnila sledovaná role (Founder/Council/Senior Member/
// Member/Associate).
// ══════════════════════════════════════════════════════════════════════

// Čitelné názvy hodností — jeden název na roli (na rozdíl od
// helpers.js::HODNOST_LABEL, který sdružuje podle úrovně přístupu).
const ROLE_LABELS = {
  FOUNDER: 'Founder',
  COUNCIL: 'Council',
  SENIOR_MEMBER: 'Senior Member',
  MEMBER: 'Member',
  ASSOCIATE: 'Associate',
};

// Ze sady ID rolí člena vybere tu nejvyšší sledovanou hodnost (nejnižší
// číslo úrovně = nejvyšší hodnost). Vrací null, pokud člen nemá žádnou
// sledovanou roli.
function nejlepsiHodnost(roleIds) {
  let nejlepsi = null;
  for (const [klic, id] of Object.entries(cfg.roleIds || {})) {
    if (!roleIds.includes(id)) continue;
    const level = cfg.roleLevels?.[klic];
    if (level === undefined) continue;
    if (!nejlepsi || level < nejlepsi.level) {
      nejlepsi = { level, label: ROLE_LABELS[klic] || klic, key: klic };
    }
  }
  return nejlepsi;
}

// Best-effort dohledání, kdo roli změnil — čte audit log serveru.
// Vyžaduje, aby bot měl na serveru právo "Zobrazit protokol auditu"
// (View Audit Log). Pokud právo chybí nebo se nic nenajde, vrátí null
// a záznam se pak pošle bez jména autora změny — nic tím nespadne.
async function zjistiKdoZmenilRoli(guild, targetUserId) {
  try {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 5 });
    const entry = logs.entries.find(e =>
      e.target?.id === targetUserId &&
      (Date.now() - e.createdTimestamp) < 15000 // jen změny z posledních ~15s, ať to nechytne starou akci
    );
    if (entry?.executor) return entry.executor.tag || entry.executor.username;
  } catch (err) {
    console.warn('[RANK] Nepodařilo se zjistit, kdo změnil roli (chybí bota právo "View Audit Log"?):', err.message);
  }
  return null;
}

// Volat z index.js na 'guildMemberUpdate', vedle checkAndOnboard.
async function checkRankChange(oldMember, newMember) {
  const predchozi = nejlepsiHodnost([...oldMember.roles.cache.keys()]);
  const nova = nejlepsiHodnost([...newMember.roles.cache.keys()]);

  // Buď žádná ze sledovaných rolí nebyla/není přiřazená, nebo se
  // nejvyšší sledovaná hodnost nezměnila (např. přibyla/ubyla role
  // stejné úrovně) — v obou případech není co hlásit.
  if (!predchozi || !nova || predchozi.key === nova.key) return;

  const jePovyseni = nova.level < predchozi.level; // nižší číslo = vyšší hodnost
  const client = newMember.client;
  const kdo = await zjistiKdoZmenilRoli(newMember.guild, newMember.id);

  const jmeno = newMember.displayName || newMember.user.username;
  const duvod = jePovyseni
    ? 'Zaznamenáno automaticky podle změny role na Discordu.'
    : 'Snížení hodnosti — zaznamenáno automaticky podle změny role na Discordu.';

  // Na přání vždy do #povyseni — bez ohledu na to, jestli jde o povýšení,
  // nebo o snížení hodnosti (dřív se snížení posílalo zvlášť do
  // #personalni, teď je to sjednocené).
  try {
    const sentMessage = await registry.handleEvent(client, 'povyseni', {
      jmeno,
      naHodnost: nova.label,
      zHodnosti: predchozi.label,
      duvod,
      kdo: kdo || '—',
    });

    // Discord neumí u čistě automatické akce (změna role) otevřít
    // formulář dopředu — proto se místo toho pod zprávu přidá tlačítko,
    // kterým může kdokoliv s dostatečným oprávněním následně doplnit
    // skutečný důvod a jméno toho, kdo povýšení/snížení schválil.
    if (sentMessage) {
      const editRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`rank_edit:${sentMessage.id}`)
          .setLabel('✏️  Doplnit důvod / schválil')
          .setStyle(ButtonStyle.Secondary)
      );
      await sentMessage.edit({ components: [editRow] }).catch(err =>
        console.warn('[RANK] Nepodařilo se přidat tlačítko pro doplnění:', err.message)
      );
    }

    console.log(`[RANK] Změna hodnosti zaznamenána: ${jmeno} (${predchozi.label} → ${nova.label})`);
  } catch (err) {
    console.error('[RANK] Nepodařilo se odeslat záznam o změně hodnosti:', err.message);
  }
}

// ── Dodatečné doplnění důvodu / schvalovatele (tlačítko pod záznamem) ──
// Vrací true, pokud interakci zpracovala (index.js pak ví, že nemusí
// dál nic dělat).
function ocistiHodnotu(text) {
  return (text || '').replace(/\*\*/g, '').replace(/^—$/, '').trim();
}

async function handleRankEditButton(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith('rank_edit:')) return false;

  // Úpravu smí jen Senior Member a výše — stejná hranice jako u ostatních
  // citlivých interních záznamů.
  if (!hasAccess(interaction, 2)) {
    await interaction.reply({ content: 'Na úpravu tohoto záznamu nemáš dostatečné oprávnění.', ephemeral: true });
    return true;
  }

  const messageId = interaction.customId.split(':')[1];
  const embed = interaction.message.embeds[0];
  const stavajiciDuvod = ocistiHodnotu(embed?.fields?.find(f => f.name.includes('Důvod'))?.value);
  const stavajiciKdo = ocistiHodnotu(embed?.fields?.find(f => f.name.includes('Schválil'))?.value);

  const modal = new ModalBuilder()
    .setCustomId(`rank_edit_modal:${messageId}`)
    .setTitle('Doplnit záznam o hodnosti');

  const duvodInput = new TextInputBuilder()
    .setCustomId('duvod')
    .setLabel('Skutečný důvod')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(1000);
  if (stavajiciDuvod) duvodInput.setValue(stavajiciDuvod.slice(0, 1000));

  const kdoInput = new TextInputBuilder()
    .setCustomId('kdo')
    .setLabel('Schválil/a (jméno)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(100);
  if (stavajiciKdo) kdoInput.setValue(stavajiciKdo.slice(0, 100));

  modal.addComponents(
    new ActionRowBuilder().addComponents(duvodInput),
    new ActionRowBuilder().addComponents(kdoInput),
  );

  await interaction.showModal(modal);
  return true;
}

async function handleRankEditModalSubmit(interaction) {
  if (!interaction.isModalSubmit() || !interaction.customId.startsWith('rank_edit_modal:')) return false;

  const messageId = interaction.customId.split(':')[1];
  await interaction.deferUpdate().catch(() => {});

  try {
    const message = await interaction.channel.messages.fetch(messageId);
    const oldEmbed = message.embeds[0];
    const novyDuvod = interaction.fields.getTextInputValue('duvod').trim();
    const novyKdo = interaction.fields.getTextInputValue('kdo').trim();

    const embed = EmbedBuilder.from(oldEmbed);
    const fields = oldEmbed.fields.map(f => {
      if (novyDuvod && f.name.includes('Důvod')) return { ...f, value: novyDuvod };
      if (novyKdo && f.name.includes('Schválil')) return { ...f, value: `**${novyKdo}**` };
      return f;
    });
    embed.setFields(fields);

    await message.edit({ embeds: [embed] });
  } catch (err) {
    console.error('[RANK] Nepodařilo se upravit záznam o hodnosti:', err.message);
  }

  return true;
}

module.exports = {
  checkAndOnboard, sendOnboardingDM,
  checkRankChange, handleRankEditButton, handleRankEditModalSubmit,
};
