# Seed karty Záblesku

Počáteční obsah (32 karet) pro offline start aplikace. Soubor: `seed/cards.json`.

## Jak byly karty ověřeny
- Datum kontroly: 2026-12-15.
- Každý zdroj byl při tvorbě skutečně otevřen a fakta byla z textu zdroje ověřena (ne z paměti). Všechny odkazy dole vracejí HTTP 200.
- Texty jsou vlastní česká parafráze, bez opsaných vět a bez citací.
- Každé faktické tvrzení z hooku, těla a "proč na tom záleží" je v poli `claims`.
- Štítky: AI novinky a návody = OFFICIAL (oficiální blogy a dokumentace), Wikipedie = REFERENCE (s atribucí CC BY-SA 4.0), NASA = TRUSTED.
- Čísla, u kterých se zdroje liší nebo jsou sporná (počet obětí tance ve Štrasburku, počet filmů s Wilhelmovým výkřikem), jsou v textu označena jako odhad či tvrzení zdroje.

## Tabulka id a zdrojů

| id | zdroj (URL) |
|---|---|
| seed-ai-news-google-flow-agent | https://blog.google/innovation-and-ai/models-and-research/google-labs/google-flow-agent-preview/ |
| seed-ai-news-synthid-c2pa | https://blog.google/innovation-and-ai/technology/ai/new-updates-to-synthid-detector/ |
| seed-ai-news-mistral-multimodal-embed | https://mistral.ai/news/mistral-multimodal-embed/ |
| seed-ai-news-diffusers-js | https://huggingface.co/blog/diffusersjs |
| seed-ai-news-openai-skydive | https://openai.com/index/meet-skydive |
| seed-ai-howto-openai-prompt-caching | https://developers.openai.com/api/docs/guides/prompt-caching |
| seed-ai-howto-gemini-caching | https://aistudio.google.com/docs/caching |
| seed-ai-howto-structured-outputs | https://developers.openai.com/api/docs/guides/structured-outputs |
| seed-ai-howto-retrieval-rag | https://developers.openai.com/api/docs/guides/retrieval |
| seed-ai-howto-context-window | https://platform.claude.com/docs/en/build-with-claude/context-windows |
| seed-ai-howto-memory-tool | https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool |
| seed-ai-howto-smaller-model | https://developers.openai.com/api/docs/guides/cost-optimization |
| seed-history-emu-war | https://en.wikipedia.org/wiki/Emu_War |
| seed-history-operation-mincemeat | https://en.wikipedia.org/wiki/Operation_Mincemeat |
| seed-history-year-without-summer | https://en.wikipedia.org/wiki/Year_Without_a_Summer |
| seed-history-antikythera-mechanism | https://en.wikipedia.org/wiki/Antikythera_mechanism |
| seed-history-dancing-plague-1518 | https://en.wikipedia.org/wiki/Dancing_plague_of_1518 |
| seed-history-stanislav-petrov | https://en.wikipedia.org/wiki/Stanislav_Petrov |
| seed-history-hedy-lamarr | https://en.wikipedia.org/wiki/Hedy_Lamarr |
| seed-history-great-stink-1858 | https://en.wikipedia.org/wiki/Great_Stink |
| seed-popculture-wilhelm-scream | https://en.wikipedia.org/wiki/Wilhelm_scream |
| seed-popculture-toy-story-2-deleted | https://en.wikipedia.org/wiki/Toy_Story_2 |
| seed-popculture-tetris-origin | https://en.wikipedia.org/wiki/Tetris |
| seed-popculture-rubik-cube | https://en.wikipedia.org/wiki/Rubik%27s_Cube |
| seed-tech-trojan-room-coffee-pot | https://en.wikipedia.org/wiki/Trojan_Room_coffee_pot |
| seed-tech-qr-code-origin | https://en.wikipedia.org/wiki/QR_code |
| seed-tech-robot-word-capek | https://en.wikipedia.org/wiki/R.U.R. |
| seed-tech-apollo-guidance-computer | https://en.wikipedia.org/wiki/Apollo_Guidance_Computer |
| seed-science-carrington-event | https://science.nasa.gov/sun/facts/ |
| seed-science-tardigrade-space | https://en.wikipedia.org/wiki/Tardigrade |
| seed-science-voyager-golden-record | https://science.nasa.gov/mission/voyager/voyager-golden-record-overview/ |
| seed-science-octopus-three-hearts | https://en.wikipedia.org/wiki/Octopus |
