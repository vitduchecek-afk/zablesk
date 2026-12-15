# Zadání: aplikace „Záblesk“ (Android APK)

> Původní zadání od uživatele (2026-12-15). Doplňující rozhodnutí: `docs/superpowers/specs/2026-12-15-zablesk-design.md`.

## 1. Co a pro koho
„Záblesk“ (pracovní název, jde změnit na jednom místě) je osobní aplikace pro Android. Vertikální nekonečný feed krátkých karet se zajímavými a ověřenými informacemi ze světa, použitelnými v rozhovoru a k zapamatování.

Obsah, v pořadí důležitosti:
1. AI novinky co nejdřív po vydání (nový model, funkce, nástroj).
2. AI návody a tipy: jak postavit „mozek“ (paměť, kontext) pro AI, jak šetřit kredity a tokeny, jaké skilly a nástroje stojí za to.
3. Historie – zajímavé souvislosti a příběhy, ne suchá data.
4. Popkultura, technologie, věda.

Jeden uživatel. Žádné účty, přihlášení ani sdílení dat. Uživatelská data zůstávají jen v zařízení.

## 2. Tvrdá omezení
1. Žádné volání Claude ani Anthropic (API ani CLI) v pipeline ani v aplikaci.
2. Generování přes Gemini API (klíč z Google AI Studio). Názvy modelů z `.env`, ne natvrdo. Zapisovat použité modely do logu. Malé modely Flash/Flash-Lite. Respektovat free tier (rate limiter, exponenciální backoff při 429, denní strop karet).
3. Žádná generovaná videa. Videa jen jako oficiální vložený YouTube IFrame Player z kurátorských kanálů. Žádné stahování videí.
4. Žádné API klíče v APK. Klíče jen v pipeline (env / GitHub Secrets).
5. Žádný kvíz. Opakování řeší feed podle doby zdržení (sekce 5).
6. Originální vzhled a název. Žádné názvy, loga, ikony, zvuky ani rozložení UI TikToku, Instagramu, YouTube.
7. Autorská práva: vlastní parafráze, citace do 15 slov (max. jedna na zdroj), vždy odkaz na zdroj. Wikipedie s atribucí CC BY-SA. Respektovat robots.txt. Žádné scrapování sociálních sítí – jen RSS/Atom, oficiální API, changelogy.
8. Žádná telemetrie třetích stran.

## 3. Technologie
- Aplikace: React + TypeScript + Vite, Capacitor pro Android (později PWA).
- Úložiště: IndexedDB přes Dexie.
- Pipeline: Python 3.11+ nebo Node; ručně i jako GitHub Actions cron (15 min AI zdroje, 1× denně evergreen).
- Hosting feedu: statický `cards.json` + `cards-archive/*.json`, výchozí GitHub Pages z veřejného repa, URL konfigurovatelná. Do veřejného repa jen obsah karet, nikdy klíče.
- Offline: při startu hned poslední uložený feed (první karta do 1 s), nové na pozadí.
- Android: minSdk 26+, jen na výšku, tmavé téma výchozí.

## 4. Datový model karty (`Card`)
```
id, type: "text" | "video"
topic: "ai-news" | "ai-howto" | "history" | "popculture" | "tech" | "science"
tags: string[]
hook          // max ~9 slov, zaujmout do 3 s
body          // max ~60 slov
whyItMatters  // 1 věta
sayIt         // 1 věta do rozhovoru
recap         // max ~20 slov, pro opakované zobrazení
tease         // volitelně, otevřená smyčka
publishedAt, firstSeenAt, verifiedAt
verification: "OFFICIAL" | "TRUSTED" | "MULTI" | "REFERENCE" | "UNVERIFIED"
sources: [{ name, url, tier, publishedAt }]
claims: [{ text, status: "supported" | "unsupported" }]
video?: { provider: "youtube", videoId, channelName, durationSec }
freshnessHalfLifeHours // ai-news ~6, ostatní null
```

## 5. Feed engine (lokálně v zařízení)
Principy: implicitní signály nejsilnější (zdržení, dokončení, návrat, přeskočení), explicitní doplňkem. Cold start: výběr ≥ 3 témat na jedné obrazovce. Explorace vs. exploatace. Diverzita. Čerstvost novinek.

### 5.1 Měření zdržení
- `activeDwellMs` = čas, kdy je karta viditelná ≥ 60 % a aplikace v popředí. Zastaví se při otevření zdroje, zamčení obrazovky, odchodu z aplikace.
- `expectedMs`: text `clamp(slov / 230 * 60000 + 1200, 2500, 20000)`; video `min(durationSec, 45) * 1000`.
- `ratio = activeDwellMs / expectedMs`.

### 5.2 Skóre zájmu S (−3 až +4)
- zdržení < 800 ms: −1
- ratio < 0,3: −0,3
- ratio 0,3–1,2: +0,5
- ratio > 1,2: +1 až +1,5 podle délky (strop ratio 3)
- návrat na kartu: +1
- uložení +2; sdílení +3; otevření zdroje +1,5
- „Míň takových“: −3 a snížení váhy tématu i tagů
Všechny koeficienty v `feedConfig.ts`.

### 5.3 Afinita
`A[t] = A[t] * 0,98^(dny od poslední aktualizace) + S * 0,15`, pro témata i tagy, omezit rozsah.

### 5.4 Opakování podle zdržení
- Karta s `S >= 1` se naplánuje. Vyšší S = dřív a s vyšší pravděpodobností.
- Žebříček level 0–4: ~20–40 karet později ve stejné relaci (min. 30 min) → další den → +3 dny → +7 dní → +21 dní, pak konec.
- Při opakování se ukáže `recap` se štítkem „Vracíme se k tomu“.
- Opakované zdržení (ratio > 0,8) = level výš; přeskočení = vypadne z plánu.
- Opakování max. ~20 % feedu.

### 5.5 Sestavování feedu (dávka 10)
- 6× čerstvé: `relevance(A) + bonus čerstvosti (poločas) + bonus ověření (OFFICIAL/TRUSTED víc) + malý šum`
- 2× splatná opakování
- 1× explorace (ε = 0,15, klesá s daty, min. 0,05)
- 1× „wow“ slot s pravděpodobností ~0,3 na dávku na náhodné pozici; nezobrazená karta s vysokým `wowScore`, ideálně z oblíbeného tématu, nikdy UNVERIFIED.
- Diverzita: max. 2 po sobě stejné téma, max. 2 po sobě stejný zdroj. Když dojdou nové karty, doplnit evergreen a opakování – feed nesmí skončit.
Vše jako čisté funkce s jednotkovými testy (skórování, žebříček, diverzita, cold start).

## 6. UX
- Celá obrazovka = karta, svislý snap, pružná fyzika, žádné blokující načítání, předrender 3 dalších karet.
- Prvních 3 s: velký `hook`, zbytek postupně (stagger ~300 ms). Jemná haptika při přepnutí.
- Téma = vlastní barevný přechod + ikona. Čitelnost, kontrast, safe-area.
- Na kartě: čip ověření (česky), „před 12 min“ u novinek, zdroj (klepnutí otevře), Uložit, Sdílet (`sayIt` + odkaz), „Míň takových“.
- Video karta: YouTube přehrávač (autoplay ztlumeně, ovládání zvuku). Při selhání tlačítko „Otevřít na YouTube“.
- Návykové mechaniky: `tease`, nepředvídatelná wow karta, denní série (≥ 5 karet s ratio > 0,3), „Dnes ses dozvěděl: N věcí“.
- „Můj mozek“: uložené karty + „Co ti utkvělo tento týden“ (nejvyšší S).
- Nastavení: témata, zobrazit/skrýt UNVERIFIED (výchozí skrýt), důvěryhodné zdroje, URL feedu, export/smazání dat, pojistka (připomínka po N minutách, volitelný denní limit; výchozí vypnuto).
- Ladicí obrazovka: viděno/přeskočeno, průměrné ratio, afinity, plán opakování.
- Čeština (UI i obsah, `CONTENT_LANG` konfigurovatelný), odkaz na originál.

## 7. Pipeline (bez Claude)
1. `sources.yaml`: `id, name, type (rss|atom|youtube-rss|wikipedia-onthisday|html-changelog), url, tier (official|trusted|reference|general), topics, language`. Oficiální blogy/changelogy AI firem, arXiv cs.AI/cs.CL, GitHub releases, Hacker News (Algolia) s prahem bodů, ČT24 (trusted), YouTube RSS, Wikipedie On this day. Každou URL ověřit živě, mrtvé vyřadit a vypsat.
2. Sběr, normalizace, deduplikace (kanonická URL + podobnost titulků), seskupení článků o stejné události.
3. Stažení textu jen pro extrakci faktů.
4. Autor (Gemini): vstup jen text zdrojů, výstup JSON dle `Card`, zákaz znalostí mimo text, každé tvrzení v `claims`.
5. Kontrolor (Gemini, jiné volání/prompt/model): supported/unsupported; neověřená tvrzení pryč; padne-li jádro, karta se nepublikuje; důvod do logu.
6. Štítek deterministicky v kódu: OFFICIAL / TRUSTED / MULTI (≥ 2 nezávislé domény) / REFERENCE / UNVERIFIED.
7. Čerstvost a opravy: rychlá publikace, povýšení na MULTI, re-fetch do 48 h, přepočet/odstranění.
8. `wowScore` 0–1.
9. Evergreen zásobník (např. 20 karet/den) ze seedů.
10. Publikace `cards.json` (~500 aktivních) + archiv; idempotentní, stav v souboru/SQLite; logy, `--dry-run`, `--source <id>`.
11. Cache, dávkování, rate limiter, retry s backoffem, denní strop, jasné chyby při chybějícím klíči.

## 8. Struktura repozitáře
```
zablesk/
  app/ pipeline/ shared/ feed/ seed/ (≥ 30 ověřených karet česky)
  .github/workflows/pipeline.yml
  .env.example  # GEMINI_API_KEY, GEMINI_MODEL_WRITER, GEMINI_MODEL_CHECKER, CONTENT_LANG, FEED_BASE_URL
  README.md     # česky krok za krokem
```

## 9. Build APK
Kontrola prostředí, `npm run build && npx cap add android && npx cap sync android`, `gradlew assembleDebug/assembleRelease` (keystore mimo git), kopie do `dist/zablesk.apk`, návod k instalaci. Pokud je k dispozici zařízení/emulátor přes adb: instalace a ověření startu, listování, ukládání, obnovy po restartu.

## 10. Postup
Milníky: (a) kostra + seed + feed engine s testy, (b) UI karet a gesta, (c) pipeline s mock Gemini a testy, (d) reálné Gemini + 5 zdrojů, (e) video karty, (f) APK. Commit po milnících. Nic neodhadovat, co lze ověřit.

## 11. Kritéria přijetí
- APK se nainstaluje, první karta do 1 s i offline.
- Plynulé listování, karty nedojdou.
- Karta se zdržením se vrátí podle žebříčku 5.4 (test s časem).
- Každá karta má štítek, zdroj s odkazem, datum. UNVERIFIED výchozí skryté.
- `--dry-run` projde celý řetězec a ukáže zamítnuté karty s důvodem.
- Žádné volání Anthropic, žádný klíč v APK.
- Pojistka (výchozí vypnuto), export a smazání dat.
- README česky.

## 12. Mimo rozsah
Nasazení na web uživatele, účty a sync, generování videí, push notifikace (fáze 2), kvízy.
