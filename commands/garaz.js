// commands/garaz.js  — EVELYN ASHCROFT EDITION
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, ChannelType } = require('discord.js');
const { greeting, rozlouceni, osloveni, jeClenOrganizace, odepritPristup, cisl, EMOJI } = require('../utils/helpers.js');
const cfg = require('../config/config.js');
const { stylizuj } = require('../utils/obsidian-styl.js');

const GARAGE_CHANNEL_ID = cfg.channels.garaz;

// Bot nemá vlastní Volume, takže data o garáži čte přes API webové appky
// (která Volume má). Web musí mít proměnnou BOT_API_KEY a bot stejnou hodnotu.
const WEB_URL = (process.env.WEB_URL || '').replace(/\/$/, '');

// Stáhne aktuální seznam aut z webu. Vrací [] při jakémkoliv problému.
async function loadGarage() {
  if (!WEB_URL || !process.env.BOT_API_KEY) {
    console.error('[GARAZ] Chybí WEB_URL nebo BOT_API_KEY v proměnných prostředí.');
    return [];
  }
  try {
    const res = await fetch(`${WEB_URL}/api/bot/garage`, {
      headers: { 'x-bot-key': process.env.BOT_API_KEY },
    });
    if (!res.ok) {
      console.error('[GARAZ] Web vrátil chybu:', res.status, await res.text());
      return [];
    }
    const data = await res.json();
    return (data.ok && Array.isArray(data.cars)) ? data.cars : [];
  } catch (err) {
    console.error('[GARAZ] Chyba při stahování dat z webu:', err.message);
    return [];
  }
}

// Stáhne fotku vozu z webu jako Buffer (pro Discord attachment). Vrací null při chybě.
async function fetchCarImage(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/garage-uploads/')) return null;
  if (!WEB_URL) return null;
  try {
    const res = await fetch(`${WEB_URL}${imageUrl}`);
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (err) {
    console.error('[GARAZ] Chyba při stahování fotky:', err.message);
    return null;
  }
}

// ── NOTIFIKACE: pošle embed do kanálu garáže při přidání nového vozu ─────────
// Ke každému vozu se navíc vytvoří vlákno (thread) — místo pro historii
// oprav/fotek/poznámek k tomuto konkrétnímu autu, ať se to neztrácí v
// hlavním kanálu mezi ostatními vozy.
async function notifyGarageAdd(client, car) {
  try {
    const channel = await client.channels.fetch(GARAGE_CHANNEL_ID);
    if (!channel) return;

    const embed = new EmbedBuilder()
      .setTitle(`🚗 Nový vůz přidán do garáže`)
      .setColor(0xC9A84C)
      .setAuthor({ name: '✦  Evelyn Ashcroft  ·  Evidence vozového parku' })
      .setDescription(`Zaznamenala jsem do garáže nový přírůstek.`)
      .addFields(
        { name: '🔑 SPZ',       value: car.spz   || '—', inline: true },
        { name: '🚙 Model',     value: car.nazev  || '—', inline: true },
        { name: '💰 Cena',      value: car.cena != null ? `$${cisl(car.cena)} SAD` : '—', inline: true },
        { name: '🧾 Koupil/a',  value: car.kupil  || '—', inline: true },
        { name: '📋 Přidal/a',  value: car.pridal || '—', inline: true },
        { name: '🕐 Kdy',       value: car.createdAtText || new Date().toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' }), inline: true },
      )
      .setFooter({ text: '♦  Evelyn Ashcroft  ·  Evidence vozového parku' });

    if (car.ucel) {
      embed.addFields({ name: '📝 Účel / poznámka', value: car.ucel });
    }

    const imgBuffer = await fetchCarImage(car.image);
    let posted;
    if (imgBuffer) {
      const attachment = new AttachmentBuilder(imgBuffer, { name: 'auto.jpg' });
      embed.setImage('attachment://auto.jpg');
      posted = await channel.send({ embeds: [stylizuj(embed.toJSON())], files: [attachment] });
    } else {
      posted = await channel.send({ embeds: [stylizuj(embed.toJSON())] });
    }

    // Vlákno pojmenované podle SPZ — sem půjdou budoucí aktualizace k
    // tomuto vozu (opravy, další fotky), pokud na to bude web navázán.
    if (channel.type === ChannelType.GuildText && posted?.startThread) {
      try {
        await posted.startThread({
          name: `${car.spz || 'Vůz'} — ${car.nazev || 'bez modelu'}`.slice(0, 100),
          autoArchiveDuration: 10080, // 7 dní nečinnosti než se vlákno archivuje
          reason: 'Historie vozu — opravy, fotky, poznámky',
        }).then(thread => thread.send(
          `Toto vlákno slouží jako evidence tohoto konkrétního vozu — opravy, další fotky či poznámky patří sem, ať se neztrácí mezi ostatními auty v hlavním kanálu.`
        ));
      } catch (err) {
        console.warn('[GARAZ] Nepodařilo se vytvořit vlákno k vozu:', err.message);
      }
    }
  } catch (err) {
    console.error('[GARAZ NOTIFY]', err.message);
  }
}

// ── SLASH COMMAND: /garaz ─────────────────────────────────────────────────────
const data = new SlashCommandBuilder()
  .setName('garaz')
  .setDescription('Evelyn zobrazí aktuální vozový park organizace');

async function execute(interaction) {
  // Garáž je vnitřní evidence organizace — dostupná členům (jakákoliv
  // sledovaná role), ne úplně komukoliv na serveru.
  if (!jeClenOrganizace(interaction)) return odepritPristup(interaction, 3);

  await interaction.deferReply();

  const cars = await loadGarage();

  if (!cars.length) {
    return interaction.editReply({ content: `**${osloveni(interaction)}**, garáž je v tuto chvíli prázdná — žádná auta zatím nemám evidovaná.` });
  }

  cars.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const BATCH = 5;
  const total = cars.reduce((sum, c) => sum + (Number(c.cena) || 0), 0);

  await interaction.editReply({
    content: `${greeting()}, **${osloveni(interaction)}**. Vozový park organizace čítá **${cisl(cars.length)}** voz${cars.length === 1 ? '' : cars.length < 5 ? 'y' : 'ů'} v celkové hodnotě **$${cisl(Math.round(total))} SAD**. Připravila jsem pro vás přehled níže.`,
  });

  for (let i = 0; i < cars.length; i += BATCH) {
    const batch = cars.slice(i, i + BATCH);
    const embeds = [];
    const files = [];

    for (const car of batch) {
      const embed = new EmbedBuilder()
        .setColor(0x3A3228)
        .setTitle(`${car.spz} — ${car.nazev}`)
        .addFields(
          { name: '💰 Cena',    value: car.cena != null ? `$${cisl(car.cena)} SAD` : '—', inline: true },
          { name: '🧾 Koupil/a',  value: car.kupil  || '—', inline: true },
          { name: '📋 Přidal/a',  value: car.pridal || '—', inline: true },
        );

      if (car.ucel) {
        embed.addFields({ name: '📝 Účel', value: car.ucel, inline: false });
      }

      if (car.createdAtText) {
        embed.setFooter({ text: `Přidáno: ${car.createdAtText}` });
      }

      const imgBuffer = await fetchCarImage(car.image);
      if (imgBuffer) {
        const ext = (car.image && car.image.match(/\.(\w+)$/)) ? car.image.match(/\.(\w+)$/)[1] : 'jpg';
        const attachName = `auto_${car.id || i}.${ext}`;
        files.push(new AttachmentBuilder(imgBuffer, { name: attachName }));
        embed.setImage(`attachment://${attachName}`);
      }

      embeds.push(embed);
    }

    await interaction.followUp({ embeds, files });
  }
}

module.exports = { data, execute, notifyGarageAdd };
