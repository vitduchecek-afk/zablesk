# Záblesk – návrh (schváleno 2026-12-15)

Úplné zadání od uživatele je v [`docs/zadani.md`](../../zadani.md) a platí beze změny.
Tento dokument doplňuje jen rozhodnutí, která zadání nechávalo otevřená.

## Záměr
Osobní Android aplikace: nekonečný svislý feed krátkých ověřených karet (AI novinky > AI návody > historie > popkultura/tech/věda), učí se z doby zdržení, zajímavé karty vrací podle žebříčku opakování. Obsah generuje Gemini v externí pipeline. Žádné volání Claude/Anthropic za běhu, žádné klíče v APK, žádná telemetrie, žádný kvíz.

## Přístupy (zváženo)
1. **React + Vite + Capacitor (zvoleno)** – výchozí volba zadání, stejný kód později jako PWA.
2. Nativní Kotlin/Compose – plynulejší, ale bez cesty na web, odmítnuto.
3. Flutter – další jazyk a toolchain, bez přínosu pro tento rozsah, odmítnuto.

Pipeline: **Node + TypeScript (zvoleno)** místo Pythonu – sdílí typ `Card` a JSON schéma ze `shared/` s aplikací, jeden toolchain, testy ve Vitestu. Python by vyžadoval duplikovat schéma.

## Rozhodnutí (moje volby, uživatel je může změnit)
- Repo: `D:\zablesk`, npm workspaces (`app`, `pipeline`, `shared`).
- Capacitor 9.2 (minSdk 26, compile/target 37, AGP 9.4.1), JDK 21 (Microsoft OpenJDK), Android SDK v `D:\Android\Sdk` (jen command-line tools, bez Android Studia).
- Gemini modely z `.env`: `GEMINI_MODEL_WRITER=gemini-3.8-flash`, `GEMINI_MODEL_CHECKER=gemini-3.5-flash-lite` (ověřeno 2026-12-15 na aistudio.google.com/docs/models). REST `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, klíč v hlavičce `x-goog-api-key` (ověřit při milníku D). Pozor: free tier používá data ke zlepšování produktů – posílají se jen veřejné texty.
- Free tier limity nejsou ve veřejné dokumentaci jako čísla; rate limiter je konfigurovatelný (výchozí konzervativně 10 RPM writer / 15 RPM checker, denní strop karet).
- Druhý názor Gemini (Carbon/Hydrogen) nebyl k dispozici – vynecháno.
- YouTube „chyba 153“ ve WebView: řešit `androidScheme: https`, `origin` parametrem přehrávače a `referrerpolicy="strict-origin-when-cross-origin"`; ověřit na zařízení, fallback tlačítko „Otevřít na YouTube“.
- APK: `assembleRelease` podepsané keystorem v `D:\zablesk-klice\` (mimo git), kopie do `dist/zablesk.apk`.
- GitHub Pages / veřejný repozitář: **až po výslovném souhlasu uživatele**. Do té doby aplikace běží ze seed karet a z lokálně vygenerovaného `feed/cards.json`.
- Vizuální identita: vlastní, tmavá, bez krémového pozadí, bez pilulkových tlačítek, bez monospace popisků, bez číslovaných sekcí.

## Ponecháno na stavitele
Detailní struktura komponent, přesné barvy témat, ikony (vlastní SVG), konkrétní seznam zdrojů po živém ověření URL.
