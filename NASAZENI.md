# Caledonia web — aktualizace (sklad, přechody, akcenty, audit, garáž, mapa)

Složka má **stejnou strukturu jako projekt** — nahraj ji přes stávající soubory
(přepíšou se jen soubory, které tu jsou; nic dalšího se nesmaže).
Žádné nové npm balíčky nejsou potřeba (Leaflet je přibalený v `public/vendor/leaflet`).

## Obsah

| Soubor | Co dělá |
|---|---|
| `server.js` | upravená kopie TVÉHO serveru (13 malých úprav, viz `server.patch`) |
| `styles.js`, `nav.js` | plynulé přechody (View Transitions), akcent podle stránky, odkaz „Mapa“ |
| `views/sklad.js`, `stock-history.js` | barevné ukazatele zásob + graf vývoje (historie se dopočítá ze Sheets) |
| `audit-journal.js`, `audit-events.js`, `audit-api.js`, `views/audit.js`, `utils.js` | Audit: „Před → Po“, rollback řádků ve Sheets, záložka „Změny dat“ s diffem a rollbackem (Founder/Council) |
| `garage-api.js`, `views/garaz.js`, `discord.js` | Garáž 2.0: tuning, povinná nová fotka při každé úpravě, bot nahradí příspěvek |
| `mapa-api.js`, `views/mapa.js`, `public/maps/gta5.jpg`, `public/vendor/leaflet/` | interaktivní mapa GTA V |
| `roles.js`, `views/nemovitosti.js` | `mapa` v oprávněních, tlačítko „Na mapě“ u nemovitostí |

## Po nasazení

1. **Mapa → Kalibrace (jen Founder/Council).** Souřadnice jsou zatím odhad (cca ±200 m).
   Na mapě klikni na 2–3 místa, jejichž herní souřadnice znáš (daleko od sebe), zadej X/Y a ulož.
   Body na mapě zůstanou na místě, počítá se jen převod na herní souřadnice.
2. **Garáž:** u starších vozů bez uloženého ID příspěvku bot při první úpravě najde starý příspěvek podle SPZ
   a smaže ho (týká se příspěvků s embedem; obrázkové „karty“ bez fotky nejdou spárovat — zůstanou).
   Kanál se bere z `CHANNEL_GARAZ` (jako dosud).
3. **Sklad:** barvy se řídí prahy z katalogu (`červená < práh`, `oranžová < 2× práh`).
   Graf ukáže historii od začátku, pokud výpočet ze Sheets sedí na aktuální stav; jinak od prvního snímku.
   Pokud se u Zbraní zobrazí poznámka „historii se nepodařilo dopočítat“, pošli mi `getRows('Zbraně')` řádky a doladím.

## Pravidla a omezení

- **Tuning smí zapsat** Founder/Council nebo ten, kdo vůz přidal/koupil. Úprava údajů a mazání vozu: jen Founder/Council.
- **Rollback (Audit → Změny dat)** vrací jen data v JSON souborech; vrátí se jen když se data na těch místech od té doby
  nezměnila (jinak vrať nejdřív novější změnu). Smazané fotky se nevrací a už odeslané příspěvky na Discordu se nemažou.
- **Rollback řádku ve Sheets** nic nemaže — přidá protizápis (VKLAD↔VÝBĚR, PŘÍJEM↔VÝDAJ) se značkou ve sloupci J.
  Vrácení vkladu je zakázané, pokud by zásoba šla do mínusu. Reserve Fond zatím nelze vracet.
- Žurnál (`audit-journal.jsonl`) se zapisuje na Volume; po 8 MB se otočí. Soubory s hesly a soukromé poznámky se nesledují.
- Přechody mezi stránkami: Chrome/Edge/Safari plynulý crossfade i s přechodem barvy akcentu, Firefox běžná navigace.
- Mapa je jen pro Nelegál (Legál ji nemá v `LEGAL_PAGES`).

## Co bylo otestováno (bez prohlížeče a bez tvých reálných dat)

Jednotkové/integrační testy: žurnál (19), garáž API + Discord (23), garáž UI v jsdom (13), audit rollback (16),
mapa API (28), mapa UI s pravým Leafletem v jsdom (29), sklad render + graf, integrace garáž→žurnál→rollback (8).
`server.js` prošel kontrolou syntaxe a lintem na nedefinované proměnné. Reálný start serveru a Google Sheets/Discord
jsem nezkoušel — po nasazení projdi hlavně: přidání tuningu (příspěvek na Discordu), rollback v Auditu, kalibraci mapy.
