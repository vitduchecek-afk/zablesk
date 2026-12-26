# Záblesk

Osobní aplikace pro Android: nekonečný svislý proud krátkých ověřených karet v češtině.
Nejvíc dává novinky o AI a návody, jak ji používat. Mezi ně míchá historii, vědu, techniku a popkulturu.
Učí se z toho, jak dlouho se u karty zdržíš, a zajímavé karty ti po čase znovu připomene.

Celá aplikace běží v telefonu: zájmy, uložené karty i statistiky zůstávají jen v něm. Žádný účet, žádné reklamy, žádná analytika.
Karty vyrábí zvláštní program (**pipeline**) přes Gemini API od Googlu. Nikdy přes Claude.

---

## Co je kde

| Složka | Co v ní je |
|---|---|
| `app/` | Aplikace (React + Capacitor → Android) |
| `app/app.identity.json` | **Název aplikace a ID balíčku – jediné místo, kde se mění** |
| `pipeline/` | Výroba karet: stahuje zdroje, Gemini píše a kontroluje karty |
| `pipeline/sources.yaml` | **Seznam zdrojů – tady přidáváš a odebíráš weby** |
| `pipeline/SOURCES-VERIFICATION.md` | Proč je který zdroj zařazený nebo vyřazený (robots.txt, podmínky) |
| `seed/cards.json` | 32 ručně ověřených karet, se kterými aplikace funguje i bez internetu |
| `shared/` | Společný popis karty a její kontrola |
| `dist/zablesk.apk` | Hotová instalace pro telefon |
| `docs/` | Zadání, návrh a plán |

---

## 1. Instalace do telefonu

1. Zkopíruj `dist/zablesk.apk` do telefonu (kabelem, přes Google Disk nebo e-mailem sobě).
2. V telefonu soubor otevři.
3. Android se zeptá, jestli smí aplikace, ze které APK otevíráš (např. Soubory nebo Chrome), **instalovat neznámé aplikace**. Povol to jen pro ni.
   *(Nastavení → Aplikace → [ta aplikace] → Instalace neznámých aplikací → Povolit)*
4. Klepni na **Instalovat**. Pokud se objeví Google Play Protect, zvol **Přesto nainstalovat**. Aplikace není z obchodu Play, proto ji nezná.
5. Povolení „instalovat neznámé aplikace“ pak zase vypni.

Aktualizace: nové APK nainstaluj přes staré. Data zůstanou, pokud bylo podepsané stejným klíčem (viz Podpis).

---

## 2. Výroba karet (pipeline)

### Klíč ke Gemini

1. Na https://aistudio.google.com/apikey si vytvoř klíč (zdarma).
2. V kořeni projektu je soubor `.env`. Otevři ho v Poznámkovém bloku a za `GEMINI_API_KEY=` vlož klíč.
3. Soubor `.env` se **nikdy** nenahrává do gitu (je v `.gitignore`). Do aplikace se klíč nedostane.

> **Pozor:** ve free tieru Google může použít to, co pošleš do API, ke zlepšování svých produktů.
> Pipeline mu posílá jen veřejné články ze zdrojů, nic osobního.

### Spuštění na počítači

```powershell
npm run pipeline -- --dry-run
```
Zkušební běh: nic nezapíše a vypíše, které karty by vznikly a proč byly jiné zamítnuté.

```powershell
npm run pipeline
```
Ostrý běh: zapíše karty do `feed/cards.json`.

Užitečné přepínače:
- `--mode ai | evergreen | recheck | all`: jen novinky, jen „nadčasové“ karty (Wikipedie Tento den), přeověření starších karet, nebo vše
- `--source openai-news`: jen jeden zdroj (id z `sources.yaml`)
- `--mock`: bez Gemini, s falešnými odpověďmi (na zkoušení bez klíče)

Log každého běhu je v `pipeline/logs/`. Obsahuje použité modely, spotřebu tokenů, přijaté a zamítnuté karty s důvody.

### Modely a limity (v `.env`)

| Proměnná | Výchozí | Význam |
|---|---|---|
| `GEMINI_MODEL_WRITER` | `gemini-3.8-flash` | model, který kartu píše |
| `GEMINI_MODEL_CHECKER` | `gemini-3.5-flash-lite` | model, který ji kontroluje proti zdroji |
| `GEMINI_MODEL_FALLBACK` | `gemini-3.5-flash-lite,gemini-3.1-flash-lite` | náhradní modely, když hlavní nemá limit nebo je přetížený. Bezplatná verze dává `gemini-3.8-flash` jen 20 dotazů denně |
| `GEMINI_RPM_WRITER` / `_CHECKER` | 10 / 15 | max. dotazů za minutu |
| `DAILY_MAX_CARDS` | 60 | max. nových karet za den |
| `DAILY_MAX_CALLS` | 400 | max. dotazů na Gemini za den |
| `MAX_CLUSTERS_PER_RUN` | 8 | kolik témat zpracovat v jednom běhu |
| `YOUTUBE_API_KEY` | prázdné | volitelné: videa z vybraných kanálů (YouTube Data API v3) |

Když Google limit vyčerpá (chyba 429), pipeline počká a zkusí to znovu. Po dosažení denního stropu skončí a zbytek zpracuje příště.

### Automatické spouštění (GitHub)

Soubor `.github/workflows/pipeline.yml` spouští pipeline každých 15 minut (novinky) a jednou denně (nadčasové karty a přeověření).
Hotové karty zapíše do větve `feed` a GitHub Pages je zveřejní jako `https://<jméno>.github.io/<repozitář>/cards.json`.
Na Pages jde jen obsah karet, nic jiného. Stav pipeline zůstává v neveřejné cache.

Nastavení (jednorázově, po nahrání repozitáře na GitHub):
1. Settings → Secrets and variables → Actions → **New repository secret**: `GEMINI_API_KEY` (a případně `YOUTUBE_API_KEY`).
2. Actions → pipeline → **Run workflow**. Tím vznikne větev `feed`.
3. Settings → Pages → Source: *Deploy from a branch*, větev `feed`, složka `/ (root)`.
4. Do `.env` dej `FEED_BASE_URL=https://<jméno>.github.io/<repozitář>` a sestav APK znovu (viz níže).
   Adresu jde změnit i přímo v aplikaci: Nastavení → Adresa feedu.

### Změna zdrojů

Uprav `pipeline/sources.yaml`. Každý zdroj má:
- `type`: `rss`, `atom`, `html-changelog`, `hn-algolia`, `wikipedia-onthisday`, `github-releases` nebo `youtube-api`
- `tier`: `official` (oficiální web firmy), `trusted` (důvěryhodné médium), `reference` (encyklopedie) nebo `general`. Podle toho dostane karta štítek ověření.
- `topics`: do jakých témat smí karta spadnout
- `enabled: false`: dočasně vypne

Než zdroj přidáš, zkontroluj jeho `robots.txt` a podmínky. Sociální sítě (X, Instagram, TikTok) se nestahují nikdy.

---

## 3. Sestavení APK

Potřebuješ Javu 21 a Android SDK. Na tomto počítači jsou nainstalované: `C:\Program Files\Microsoft\jdk-21...` a `D:\Android\Sdk`.

```powershell
npm run apk
```
Výsledek: `dist/zablesk.apk` (podepsané, připravené k instalaci). První sestavení trvá asi 10 minut, další 1–2 minuty.

`npm run apk:debug` vytvoří ladicí verzi `dist/zablesk-debug.apk`.

### Podpis

Podepisovací klíč je **mimo projekt** ve složce `D:\zablesk-klice\`. Je tam soubor s klíčem `zablesk-release.jks` a heslo v `keystore.properties`.
**Zálohuj celou tuto složku a nikdy ji nedávej do gitu ani nikomu neposílej.** Bez ní nepůjde nainstalovat aktualizace přes stávající aplikaci.
Klíč jinde? Nastav proměnnou `ZABLESK_KEYSTORE_PROPS` na cestu k `keystore.properties`.

### Změna názvu aplikace

Uprav `app/app.identity.json` (`"name"`) a spusť `npm run apk`. Název se propíše do ikony, záhlaví i webové části.
Hodnotu `"id"` neměň: Android by aplikaci bral jako jinou a přišel bys o data.

---

## 4. Vývoj

```powershell
npm install
```
Nainstaluje závislosti.

```powershell
npm test
```
Spustí všechny testy (feed engine, databázi, pipeline).

```powershell
npm run dev -w app
```
Spustí aplikaci v prohlížeči na http://localhost:5173.

```powershell
npm run check:no-anthropic
```
Kontrola, že v kódu není žádné volání Claude ani Anthropic.

### Jak funguje výběr karet (zkráceně)
- **Zdržení**: čas na kartě se porovná s očekávaným časem čtení a podle toho dostane karta skóre zájmu od −3 do +4. Svou roli hraje i uložení, sdílení, otevření zdroje a „Míň takových“.
- **Zájmy**: každé téma a štítek má váhu. Skóre ji posune a bez obnovy pomalu slábne (0,98 za den).
- **Opakování**: karta, u které ses zdržel, se vrátí za 20–40 karet, pak za 1, 3, 7 a 21 dní a pak skončí. Když ji přeskočíš, odejde dřív.
- **Dávka 10 karet**: 6 nových podle zájmů, nejvýš 2 opakování, kousek objevování mimo tvé zájmy a občas „wow“ karta. Stejné téma nejde víc než 2× za sebou.
- Proud nikdy neskončí: když dojdou nové karty, vrací se starší, které jsi dlouho neviděl.

Ladicí statistiky (zdržení, váhy zájmů, plán opakování): Nastavení → Ladicí statistiky.

---

## Pravidla, která projekt dodržuje
- Žádné volání Claude ani Anthropic za běhu. Karty píše jen Gemini (kontroluje to `npm run check:no-anthropic`, i v GitHub Actions).
- Žádné generované video. Videa jen jako oficiální vložený přehrávač YouTube z vybraných kanálů, nic se nestahuje.
- Žádné klíče v aplikaci ani v repozitáři.
- Karty jsou vlastní parafráze. Vždy s odkazem na zdroj, citace nejvýš 15 slov. Texty z Wikipedie s uvedením licence CC BY-SA.
- Bez kvízů, bez reklam, bez analytiky třetích stran. Zálohování dat aplikace do cloudu je vypnuté.
