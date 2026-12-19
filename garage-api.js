// garage-api.js — Garáž 2.0: tuning vozů + výměna příspěvku na Discordu
//
// Pravidla:
//  • Každá ÚPRAVA vozu (úprava údajů, přidání/odebrání tuningu) vyžaduje NOVOU FOTKU.
//  • Po uložení bot pošle nový příspěvek (se stavem tuningu a celkovou hodnotou),
//    teprve po jeho úspěšném odeslání smaže původní příspěvek a uloží si ID nového.
//  • Staré fotky zůstávají v historii vozu (fotky[]), nejvýš posledních 12.
//
// Model vozu (navíc oproti původnímu):
//   tuning: [{ id, nazev, typ: 'vykon'|'vizual'|'ostatni', cena, datum: 'YYYY-MM-DD', poznamka, pridal, createdAt }]
//   fotky:  [{ url, kdy, popis, kdo }]          image = poslední fotka
//   discord:{ channelId, messageId }            aktuální příspěvek v kanálu garáže

const fs = require('fs');
const path = require('path');

const TUNING_TYPES = ['vykon', 'vizual', 'ostatni'];
const MAX_TUNING = 60;
const MAX_PHOTOS = 12;

function pragueDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s && d.getUTCFullYear() >= 2020 && d.getUTCFullYear() <= 2100;
}

module.exports = function registerGarageApi({
  app, requireAuth, discord, journal, broadcastSSE, sanitizeText, isAmount, sheets,
  loadGarage, saveGarage, saveGarageImage, uploadsDir, logger = console,
}) {
  const quiet = (fn) => (journal && journal.quiet ? journal.quiet(fn) : fn());
  const level = (req) => req.session.accessLevel || 3;
  const canTune = (req, car) => level(req) === 1 || car.pridal === req.session.icName || car.kupil === req.session.icName;
  const absUrl = (req, p) => (p ? `${req.protocol}://${req.get('host')}${p}` : null);

  function unlinkPhoto(url) {
    if (url && url.startsWith('/garage-uploads/')) fs.unlink(path.join(uploadsDir, path.basename(url)), () => {});
  }

  // Před první změnou doplní historii fotek ze stávající hlavní fotky.
  function ensurePhotos(car) {
    if (!Array.isArray(car.fotky)) car.fotky = [];
    if (!car.fotky.length && car.image) car.fotky.push({ url: car.image, kdy: car.createdAt || Date.now(), popis: 'Původní foto', kdo: car.pridal || '' });
    if (!Array.isArray(car.tuning)) car.tuning = [];
  }
  function pushPhoto(car, url, popis, kdo) {
    ensurePhotos(car);
    car.fotky.push({ url, kdy: Date.now(), popis: popis || '', kdo: kdo || '' });
    car.image = url;
    while (car.fotky.length > MAX_PHOTOS) {
      const old = car.fotky.shift();
      if (old && old.url !== car.image) unlinkPhoto(old.url);
    }
  }

  // Pošle nový příspěvek, smaže starý a uloží ID. Nikdy nevyhazuje výjimku.
  async function refreshDiscord(req, carId, akce) {
    try {
      const car = loadGarage().find((c) => c.id === carId);
      if (!car) return { discordOk: false, discordError: 'Vůz nenalezen' };
      const r = await discord.replaceGaragePost(car, {
        akce, uzivatel: req.session.icName, discordUsername: req.session.discordUsername, imageUrl: absUrl(req, car.image),
      });
      if (r.ok && r.ref) {
        const fresh = loadGarage();
        const c2 = fresh.find((c) => c.id === carId);
        if (c2) { c2.discord = r.ref; quiet(() => saveGarage(fresh)); }
      }
      return { discordOk: !!r.ok, discordError: r.ok ? null : (r.error || 'Příspěvek se nepodařilo odeslat'), discordDeletedOld: !!r.deletedOld };
    } catch (e) {
      logger.error('[GARAGE] Discord:', e.message);
      return { discordOk: false, discordError: e.message };
    }
  }

  const needPhoto = (image) => !(typeof image === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(image));

  // ── NOVÝ VŮZ ───────────────────────────────────────────────────────────────
  app.post('/api/garage', requireAuth, async (req, res) => {
    let { spz, nazev, cena, kupil, ucel, image } = req.body;
    const ucelRaw = ucel;
    spz = sanitizeText(spz, 12);
    nazev = sanitizeText(nazev, 80);
    ucel = ucelRaw ? sanitizeText(ucelRaw, 400) : null;
    kupil = sanitizeText(kupil, 80) || req.session.icName;
    const cenaNum = parseFloat(cena);
    if (!spz) return res.json({ ok: false, error: 'Vyplň SPZ vozu (max 12 znaků)' });
    if (!nazev) return res.json({ ok: false, error: 'Vyplň název / model vozu' });
    if (!isAmount(cenaNum, 50_000_000)) return res.json({ ok: false, error: 'Neplatná cena v SAD' });
    if (ucelRaw && !ucel) return res.json({ ok: false, error: 'Účel je příliš dlouhý (max 400 znaků)' });

    const imagePath = await saveGarageImage(image, null);
    const cars = loadGarage();
    const car = {
      id: `car_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
      spz: spz.toUpperCase(), nazev, cena: cenaNum, kupil, ucel: ucel || '',
      image: imagePath, verejne: req.body.verejne === true, pridal: req.session.icName,
      tuning: [], fotky: imagePath ? [{ url: imagePath, kdy: Date.now(), popis: 'Původní foto', kdo: req.session.icName }] : [],
      createdAt: Date.now(),
      createdAtText: sheets && sheets.timestamp ? sheets.timestamp() : new Date().toLocaleString('cs-CZ'),
    };
    cars.push(car);
    saveGarage(cars);
    broadcastSSE('garageUpdate', { action: 'add', car: { spz: car.spz, nazev: car.nazev } });
    const d = await refreshDiscord(req, car.id, 'new');
    res.json({ ok: true, car: loadGarage().find((c) => c.id === car.id) || car, ...d });
  });

  // ── ÚPRAVA ÚDAJŮ VOZU (Founder/Council) — vyžaduje novou fotku ───────────
  app.put('/api/garage/:id', requireAuth, async (req, res) => {
    if (level(req) !== 1) return res.status(403).json({ ok: false, error: 'Úpravu vozidel smí provádět jen Founder/Council' });
    if (!loadGarage().some((c) => c.id === req.params.id)) return res.json({ ok: false, error: 'Vůz nenalezen' });

    let { spz, nazev, cena, kupil, ucel, image } = req.body;
    spz = sanitizeText(spz, 12);
    nazev = sanitizeText(nazev, 80);
    ucel = ucel != null ? sanitizeText(ucel, 400) : '';
    kupil = sanitizeText(kupil, 80);
    const cenaNum = parseFloat(cena);
    if (!spz) return res.json({ ok: false, error: 'Vyplň SPZ vozu (max 12 znaků)' });
    if (!nazev) return res.json({ ok: false, error: 'Vyplň název / model vozu' });
    if (!isAmount(cenaNum, 50_000_000)) return res.json({ ok: false, error: 'Neplatná cena v SAD' });
    if (needPhoto(image)) return res.json({ ok: false, error: 'Po každé úpravě vozu je potřeba nahrát novou fotku' });

    const url = await saveGarageImage(image, null);
    if (!url) return res.json({ ok: false, error: 'Fotku se nepodařilo zpracovat (max 8 MB, PNG/JPG/WEBP/GIF)' });

    const cars = loadGarage();
    const car = cars.find((c) => c.id === req.params.id);
    if (!car) { unlinkPhoto(url); return res.json({ ok: false, error: 'Vůz nenalezen' }); }
    car.spz = spz.toUpperCase();
    car.nazev = nazev;
    car.cena = cenaNum;
    car.kupil = kupil || car.kupil;
    car.ucel = ucel || '';
    if (req.body.verejne !== undefined) car.verejne = req.body.verejne === true;
    pushPhoto(car, url, 'Úprava vozu', req.session.icName);
    car.updatedAt = Date.now();
    saveGarage(cars);
    broadcastSSE('garageUpdate', { action: 'edit', car: { spz: car.spz, nazev: car.nazev } });
    const d = await refreshDiscord(req, car.id, 'edit');
    res.json({ ok: true, car: loadGarage().find((c) => c.id === car.id) || car, ...d });
  });

  // ── PŘIDÁNÍ TUNINGU — vyžaduje novou fotku ────────────────────────────────
  app.post('/api/garage/:id/tuning', requireAuth, async (req, res) => {
    const pre = loadGarage().find((c) => c.id === req.params.id);
    if (!pre) return res.json({ ok: false, error: 'Vůz nenalezen' });
    if (!canTune(req, pre)) return res.status(403).json({ ok: false, error: 'Tuning smí zapisovat Founder/Council nebo ten, kdo vůz přidal / koupil' });

    let { nazev, typ, cena, datum, poznamka, image } = req.body;
    nazev = sanitizeText(nazev, 80);
    poznamka = poznamka ? sanitizeText(poznamka, 200) : '';
    const cenaNum = parseFloat(cena);
    if (!nazev) return res.json({ ok: false, error: 'Vyplň, co se na voze upravilo (např. Motor)' });
    if (!TUNING_TYPES.includes(typ)) return res.json({ ok: false, error: 'Vyber typ tuningu' });
    if (!isAmount(cenaNum, 50_000_000)) return res.json({ ok: false, error: 'Neplatná cena tuningu' });
    if (datum && !validDate(datum)) return res.json({ ok: false, error: 'Neplatné datum' });
    if ((pre.tuning || []).length >= MAX_TUNING) return res.json({ ok: false, error: `Vůz už má maximum ${MAX_TUNING} tuningových položek` });
    if (needPhoto(image)) return res.json({ ok: false, error: 'K zápisu tuningu nahraj novou fotku vozu' });

    const url = await saveGarageImage(image, null);
    if (!url) return res.json({ ok: false, error: 'Fotku se nepodařilo zpracovat (max 8 MB, PNG/JPG/WEBP/GIF)' });

    const cars = loadGarage();
    const car = cars.find((c) => c.id === req.params.id);
    if (!car) { unlinkPhoto(url); return res.json({ ok: false, error: 'Vůz nenalezen' }); }
    ensurePhotos(car);
    car.tuning.push({
      id: `tun_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
      nazev, typ, cena: cenaNum, datum: datum || pragueDate(), poznamka, pridal: req.session.icName, createdAt: Date.now(),
    });
    pushPhoto(car, url, `Tuning: ${nazev}`, req.session.icName);
    car.updatedAt = Date.now();
    saveGarage(cars);
    broadcastSSE('garageUpdate', { action: 'tuning', car: { spz: car.spz, nazev: car.nazev } });
    const d = await refreshDiscord(req, car.id, 'tuning');
    res.json({ ok: true, car: loadGarage().find((c) => c.id === car.id) || car, ...d });
  });

  // ── ODEBRÁNÍ TUNINGU (oprava chyby) — také vyžaduje novou fotku ───────────
  app.delete('/api/garage/:id/tuning/:tid', requireAuth, async (req, res) => {
    const pre = loadGarage().find((c) => c.id === req.params.id);
    if (!pre) return res.json({ ok: false, error: 'Vůz nenalezen' });
    if (!canTune(req, pre)) return res.status(403).json({ ok: false, error: 'Nemáš oprávnění upravovat tento vůz' });
    if (!(pre.tuning || []).some((t) => t.id === req.params.tid)) return res.json({ ok: false, error: 'Tuning nenalezen' });
    const image = req.body && req.body.image;
    if (needPhoto(image)) return res.json({ ok: false, error: 'Po úpravě vozu nahraj novou fotku' });

    const url = await saveGarageImage(image, null);
    if (!url) return res.json({ ok: false, error: 'Fotku se nepodařilo zpracovat (max 8 MB, PNG/JPG/WEBP/GIF)' });

    const cars = loadGarage();
    const car = cars.find((c) => c.id === req.params.id);
    if (!car || !(car.tuning || []).some((t) => t.id === req.params.tid)) { unlinkPhoto(url); return res.json({ ok: false, error: 'Tuning nenalezen' }); }
    const removed = car.tuning.find((t) => t.id === req.params.tid);
    car.tuning = car.tuning.filter((t) => t.id !== req.params.tid);
    pushPhoto(car, url, `Odebrán tuning: ${removed.nazev}`, req.session.icName);
    car.updatedAt = Date.now();
    saveGarage(cars);
    broadcastSSE('garageUpdate', { action: 'tuning', car: { spz: car.spz, nazev: car.nazev } });
    const d = await refreshDiscord(req, car.id, 'tuning-removed');
    res.json({ ok: true, car: loadGarage().find((c) => c.id === car.id) || car, ...d });
  });

  // ── SMAZÁNÍ VOZU (Founder/Council) ────────────────────────────────────────
  app.delete('/api/garage/:id', requireAuth, (req, res) => {
    if (level(req) !== 1) return res.status(403).json({ ok: false, error: 'Mazání vozidel smí provádět jen Founder/Council' });
    let cars = loadGarage();
    const car = cars.find((c) => c.id === req.params.id);
    if (!car) return res.json({ ok: false, error: 'Vůz nenalezen' });
    const urls = new Set([car.image, ...(car.fotky || []).map((f) => f.url)].filter(Boolean));
    urls.forEach(unlinkPhoto);
    cars = cars.filter((c) => c.id !== req.params.id);
    saveGarage(cars);
    broadcastSSE('garageUpdate', { action: 'remove', id: req.params.id });
    res.json({ ok: true });
  });

  return { _t: { validDate, ensurePhotos, pushPhoto } };
};
