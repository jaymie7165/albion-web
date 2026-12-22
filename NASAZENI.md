# Caledonia web — aktualizace 2 (nový vzhled, záložky, přechody, mapa v ostrém rozlišení)

Složka má **stejnou strukturu jako projekt** — nahraj ji přes stávající soubory. Žádné nové npm balíčky nejsou potřeba.
`server.js` je upravená kopie TVÉHO serveru (viz `server.patch`); od minula se v něm nic nezměnilo.

## Co je nového oproti minulému balíčku

| Co | Kde |
|---|---|
| Nový vzhled všech stránek kromě dashboardu (hlavička s ikonou, karty, tabulky, tlačítka, formuláře, okna) | `styles.js` (vrstva „v10“) |
| Nový postranní panel (aktivní záložka se zvýrazněním a kosočtvercem, popisky sekcí s linkou, silueta města dole) | `styles.js`, `nav.js` |
| Přechod „Změna záložek“ (emblém, linky, barva podle stránky) — funguje ve všech prohlížečích | `styles.js`, `nav.js` |
| Sklad: hlavička se statistikami, panel „Kategorie“ s počty, hledání v zásobách, **graf dole** | `views/sklad.js` |
| Garáž a Nemovitosti: vyhledávání, řazení, součet hodnoty, nové karty | `views/garaz.js`, `views/nemovitosti.js` |
| Mapa v ostrém rozlišení (dlaždice) + nástroj na vlastní dlaždice | `views/mapa.js`, `public/maps/tiles/`, `tools/make-tiles.js` |
| Jedinečné ikony Skladu / Leopolds / Odvodu | `nav.js` |

## Mapa — proč byla rozmazaná a co je jinak

Soubor `gta5map.jpg`, který jsem dostal, má 1896×2576 px. Web ho dovoloval přiblížit až 8× a zastavoval se i na zlomcích zoomu,
takže se obrázek jen roztahoval. Teď: mapa se skládá z **dlaždic** (výchozí zdroj je zvětšený 2× a doostřený), zoom se zastavuje jen
na celých úrovních a největší přiblížení je omezené.
**Skutečně ostřejší mapa ale vyžaduje originál ve větším rozlišení.** Když ho máš (např. 8 000+ px):

1. `npm i --no-save sharp`
2. `node tools/make-tiles.js cesta/k/originalu.jpg --upscale 1`
3. nahraj vzniklou složku `public/maps/tiles` na server (přepíše dlaždice).

Body, kresby a kalibrace se **nepřepočítávají** — mapa používá pevný souřadnicový prostor, jen je ostřejší (pokud je to stejný výřez mapy).
Jeden obrázek `public/maps/gta5.jpg` zůstává jako záloha, kdyby dlaždice chyběly.

## Přechody „Změna záložek“ a proč nefungovaly na firemním PC

Web se sám přepne do **lehkého režimu**, když počítač hlásí ≤ 4 jádra nebo ≤ 4 GB RAM (`nav.js`, funkce `perf`). Firemní PC to
téměř jistě splňuje a minulý přechod byl v lehkém režimu vypnutý. Nový přechod funguje i v lehkém režimu (jen kratší a bez rozostření).
Vypnout ho jde přes `localStorage.setItem('tabAnim','off')`, vypíná se i při systémovém „omezit animace“.
Lehký režim si můžeš vynutit/vypnout přes `localStorage.setItem('lite','0')` (vypnout) nebo `'1'` (zapnout).

## Hlavička stránek (fotky)

Hlavička používá obrázek `public/hero-illegal.jpg` / `hero-legal.jpg`. Pro vlastní obrázek stránky ulož `public/heroes/<id stránky>.jpg`
(např. `sklad.jpg`, `garaz.jpg`, `nemovitosti.jpg`, `mapa.jpg`, `audit.jpg`; doporučeno ~1920×400). Když soubor existuje, použije se sám.
Fotky z referencí nemám (jsou to AI obrázky), proto je to jen příprava.

## Barvy stránek

Odstíny jsou v tabulkách `SECTION_HUES` a `PAGE_HUES` na začátku `styles.js` (jedno číslo na stránku). Záměrně jen zemité tóny.

## Dashboard

Nové komponenty (karty, tlačítka, tabulky, hlavička) se na dashboardu **neuplatní**. Mění se jen postranní panel a přechod mezi záložkami.

## Co bylo otestováno

Reálný Chromium 131 (screenshoty všech upravených stránek, světlý režim, mobil, přechod, mapa při maximálním přiblížení), jsdom testy
(žurnál 19, garáž API 23, audit 16, mapa API 28, mapa UI 37, garáž UI 13, přechod 19, seznamy 11, integrace 8), lint serveru.
Neověřeno: tvoje reálná data, Google Sheets, Discord a výkon na tvém firemním PC.
