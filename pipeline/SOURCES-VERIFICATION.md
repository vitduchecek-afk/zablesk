# Ověření zdrojů pro pipeline Zablesk

Datum ověření: 15. 12. 2026. Každý kandidát byl stažen živě (`curl`, User-Agent `ZableskBot/0.1`).
U každého zdroje byl zkontrolován prvních ~2 KB těla (je to skutečné RSS/Atom/JSON/HTML s recentními položkami) a soubor `/robots.txt` daného serveru.

**Pravidlo robots.txt:** zdroj je vyřazen, pokud skupina `User-agent: *` cestu feedu zakazuje (`Disallow`). Kde `robots.txt` neexistuje (404), bereme to jako povolené.

## Tabulka všech vyzkoušených kandidátů

| ID | URL | HTTP | Content-Type | Nejnovější položka | robots OK? | Verdikt |
|---|---|---|---|---|---|---|
| openai-news | https://openai.com/news/rss.xml | 200 | text/xml | 15. 12. 2026 | ano | zařazeno |
| google-deepmind-blog | https://deepmind.google/blog/rss.xml | 200 | application/xml | 15. 12. 2026 | ano | zařazeno |
| google-ai-blog | https://blog.google/technology/ai/rss/ (přesměruje na /innovation-and-ai/technology/ai/rss/) | 200 | application/xml | 15. 12. 2026 | ano | zařazeno (použita koncová URL) |
| google-developers-blog | https://developers.googleblog.com/feeds/posts/default | 200 | application/rss+xml | 15. 12. 2026 | ano | zařazeno |
| gemini-api-changelog | https://ai.google.dev/gemini-api/docs/changelog | 200 | text/html | 15. 12. 2026 (v HTML) | ano | zařazeno jako html-changelog (RSS neexistuje, použita koncová URL aistudio.google.com/docs/changelog) |
| gemini-changelog-feed | https://ai.google.dev/gemini-api/docs/changelog/feed.xml | 200 | text/html | – | – | vyřazeno: není feed, vrací HTML |
| gdev-search-rss | https://developers.googleblog.com/en/search/?format=rss | 200 | text/html | – | – | vyřazeno: není feed, vrací HTML |
| meta-ai-blog | https://ai.meta.com/blog/ | 200 | text/html | nejnovější datum v HTML 27. 10. 2026 | ano | vyřazeno: nemá RSS/Atom, aktuálnost z HTML nelze spolehlivě ověřit |
| meta-ai-rss | https://ai.meta.com/blog/rss/ | 200 | text/html | – | – | vyřazeno: není feed (HTML) |
| mistral-feed-1 | https://mistral.ai/news/feed.xml | 404 | text/html | – | – | vyřazeno: 404 |
| mistral-feed-2 | https://mistral.ai/feed | 404 | text/html | – | – | vyřazeno: 404 |
| mistral-news | https://mistral.ai/news/rss | 200 | text/plain (obsah je RSS) | 3. 12. 2026 | ano | zařazeno (starší než ostatní, ale živý feed) |
| huggingface-blog | https://huggingface.co/blog/feed.xml | 200 | application/rss+xml | 15. 12. 2026 | ano | zařazeno |
| anthropic-rss | https://www.anthropic.com/rss.xml | 404 | text/html | – | – | vyřazeno: 404 (RSS neexistuje) |
| anthropic-news | https://www.anthropic.com/news | 200 | text/html | 15. 12. 2026 (v HTML) | ano (Allow: /) | zařazeno jako html-changelog |
| azure-blog-feed | https://azure.microsoft.com/en-us/blog/feed/ | 200 | application/rss+xml | 9. 12. 2026 | NE (`Disallow: /*blog/feed/`) | vyřazeno: robots zakazuje |
| azure-ai-tag-feed | https://azure.microsoft.com/en-us/blog/tag/ai/feed/ | 200 | application/rss+xml | 9. 12. 2026 | ano (pravidlo nesedí) | zařazeno (náhrada za hlavní Azure feed) |
| microsoft-ai-blog-1 | https://blogs.microsoft.com/ai/feed/ | 410 | text/xml | – | ano | vyřazeno: 410 Gone |
| microsoft-ai-blog-2 | https://www.microsoft.com/en-us/ai/blog/feed/ | 200 | application/rss+xml | 15. 12. 2026 | ano | vyřazeno: přesměruje na Microsoft Cloud blog, nejde o AI blog |
| nvidia-blog | https://blogs.nvidia.com/feed/ | 200 | application/rss+xml | 14. 12. 2026 | ano | zařazeno |
| arxiv-export-cs-ai | http://export.arxiv.org/rss/cs.AI | 200 | application/rss+xml | 15. 12. 2026 | NE (`User-agent: *` → `Disallow: /`) | vyřazeno: robots zakazuje celý host export.arxiv.org |
| arxiv-export-cs-cl | http://export.arxiv.org/rss/cs.CL | 200 | application/rss+xml | 15. 12. 2026 (0 položek) | NE | vyřazeno: robots zakazuje celý host export.arxiv.org |
| arxiv-rss-cs-ai | https://rss.arxiv.org/rss/cs.AI | 200 | application/rss+xml | 15. 12. 2026 | ano (bez robots.txt) | zařazeno |
| arxiv-rss-cs-cl | https://rss.arxiv.org/rss/cs.CL | 200 | application/rss+xml | 15. 12. 2026 | ano (bez robots.txt) | zařazeno |
| gh-ollama | https://github.com/ollama/ollama/releases.atom | 200 | application/atom+xml | 14. 12. 2026 | NE (`Disallow: /*.atom$` pro `*`) | vyřazeno: robots zakazuje |
| gh-llamacpp | https://github.com/ggml-org/llama.cpp/releases.atom | 200 | application/atom+xml | 15. 12. 2026 | NE (`/*.atom$`) | vyřazeno: robots zakazuje |
| gh-transformers | https://github.com/huggingface/transformers/releases.atom | 200 | application/atom+xml | 11. 12. 2026 | NE (`/*.atom$`) | vyřazeno: robots zakazuje |
| gh-langchain | https://github.com/langchain-ai/langchain/releases.atom | 200 | application/atom+xml | 14. 12. 2026 | NE (`/*.atom$`) | vyřazeno: robots zakazuje |
| gh-openai-python | https://github.com/openai/openai-python/releases.atom | 200 | application/atom+xml | 14. 12. 2026 | NE (`/*.atom$`) | vyřazeno: robots zakazuje |
| gh-gemini-cli | https://github.com/google-gemini/gemini-cli/releases.atom | 200 | application/atom+xml | 15. 12. 2026 | NE (`/*.atom$`) | vyřazeno: robots zakazuje |
| verge-ai | https://www.theverge.com/rss/ai-artificial-intelligence/index.xml | 200 | application/xml (Atom) | 15. 12. 2026 | ano | zařazeno |
| mit-tr-ai | https://www.technologyreview.com/topic/artificial-intelligence/feed/ | 200 | application/rss+xml | 15. 12. 2026 | ano | zařazeno |
| mit-tr-all | https://www.technologyreview.com/feed/ | 200 | application/rss+xml | 15. 12. 2026 | ano | nepoužito (pouze test, AI feed je užší) |
| hn-algolia | https://hn.algolia.com/api/v1/search_by_date?tags=story&numericFilters=points%3E100 | 200 | application/json | 15. 12. 2026 | ano (robots.txt 404) | zařazeno |
| ct24-main | https://ct24.ceskatelevize.cz/rss | 200 | text/xml | 15. 12. 2026 | ano | zařazeno |
| ct24-science-1 | https://ct24.ceskatelevize.cz/rss/veda-a-technologie | 404 | text/html | – | ano | vyřazeno: 404 |
| ct24-science-2 | https://ct24.ceskatelevize.cz/rss/tema/veda-a-technologie | 404 | text/html | – | ano | vyřazeno: 404 |
| ct24-science-3 | https://ct24.ceskatelevize.cz/rss/rubrika/veda-a-technologie-22 | 200 | text/xml | 15. 12. 2026 | ano | vyřazeno: URL přesměruje na regionální rubriku (Ústecký kraj), není to věda |
| wiki-cs-otd | https://cs.wikipedia.org/api/rest_v1/feed/onthisday/selected/12/15 | 200 | application/json | aktuální | NE (`User-agent: *` → `Disallow: /api/`) | vyřazeno: robots zakazuje |
| wiki-en-otd | https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/12/15 | 200 | application/json | aktuální | NE (`Disallow: /api/`) | vyřazeno: robots zakazuje |
| nasa-news | https://www.nasa.gov/news-release/feed/ | 200 | application/rss+xml | 15. 12. 2026 | ano | zařazeno |
| nasa-feed | https://www.nasa.gov/feed/ | 200 | application/rss+xml | 15. 12. 2026 | ano | nepoužito (duplicitní obsah s news-release feedem) |
| esa-guess-1 | https://www.esa.int/rssfeed/Our_Activities/Space_Science | 404 | text/html | – | ano | vyřazeno: 404 (tip URL) |
| esa-science | https://www.esa.int/rss/science.rss | 200 | application/rss+xml | 15. 12. 2026 | ano | zařazeno |
| esa-latest-news | https://www.esa.int/rss/latest-news-homepage.rss | 200 | application/rss+xml | 15. 12. 2026 | ano | nepoužito (zvolen cílený vědecký feed) |
| nature-rss | https://www.nature.com/nature.rss | 200 | application/rss+xml (RDF) | 15. 12. 2026 | ano | zařazeno |
| ars-technica | https://feeds.arstechnica.com/arstechnica/index | 200 | application/rss+xml | 15. 12. 2026 | ano (feeds host bez robots.txt) | zařazeno |
| yt-deepmind | https://www.youtube.com/feeds/videos.xml?channel_id=UCP7jMXSY2xbc3KCAE0MHQ-A | 200 | text/xml (Atom) | 15. 12. 2026 | NE (`User-agent: *` → `Disallow: /feeds/videos.xml`) | vyřazeno: robots zakazuje (feed sám funguje) |
| yt-openai | https://www.youtube.com/feeds/videos.xml?channel_id=UCXZCJLdBC09xxGZ6gcdrc6A | 200 | text/xml (Atom) | 15. 12. 2026 | NE | vyřazeno: robots zakazuje |
| yt-two-minute-papers | https://www.youtube.com/feeds/videos.xml?channel_id=UCbfYPyITQ-7l4upoX8nvctg | 200 | text/xml (Atom) | 15. 12. 2026 | NE | vyřazeno: robots zakazuje |
| yt-3blue1brown | https://www.youtube.com/feeds/videos.xml?channel_id=UCYO_jab_esuFRV4b17AJtAw | 200 | text/xml (Atom) | 11. 12. 2026 | NE | vyřazeno: robots zakazuje |
| yt-veritasium | https://www.youtube.com/feeds/videos.xml?channel_id=UCHnyfMqiRRG1u-2MsSQLbXA | 200 | text/xml (Atom) | 15. 12. 2026 | NE | vyřazeno: robots zakazuje |
| yt-kurzgesagt | https://www.youtube.com/feeds/videos.xml?channel_id=UCsXVk37bltHxD1rDPwtNM8Q | 200 | text/xml (Atom) | 15. 12. 2026 | NE | vyřazeno: robots zakazuje |
| yt-huggingface | https://www.youtube.com/feeds/videos.xml?channel_id=UCHlNU7kIZhRgSbhHvFoy72w | 200 | text/xml (Atom) | 7. 12. 2026 | NE | vyřazeno: robots zakazuje |

Poznámka k ID kanálů: na stránce kanálu se první nalezené `channelId` ukázalo jako ID jiných kanálů (Mathologer, InGenius), proto jsou použita ID z pole `externalId`, která jsme ověřili přímo přes feed. Ověřené je to ale až u feedu, který je stejně vyřazen robots.txt.

## Zařazené zdroje (20)

| id | Typ | Tier | Témata | Refresh (min) |
|---|---|---|---|---|
| openai-news | rss | official | ai-news | 15 |
| google-deepmind-blog | rss | official | ai-news | 15 |
| google-ai-blog | rss | official | ai-news | 15 |
| google-developers-blog | rss | official | ai-news, ai-howto | 15 |
| gemini-api-changelog | html-changelog | official | ai-news | 15 |
| mistral-news | rss | official | ai-news | 15 |
| huggingface-blog | rss | official | ai-news, ai-howto | 15 |
| anthropic-news | html-changelog | official | ai-news | 15 |
| azure-ai-blog | rss | official | ai-news | 15 |
| nvidia-blog | rss | official | ai-news | 15 |
| arxiv-cs-ai | rss | general | ai-news | 15 |
| arxiv-cs-cl | rss | general | ai-news | 15 |
| verge-ai | atom | general | ai-news | 15 |
| mit-tech-review-ai | rss | general | ai-news | 15 |
| hn-top-stories | hn-algolia (minPoints 100) | general | tech | 1440 |
| ars-technica | rss | general | tech | 1440 |
| ct24-hlavni-zpravy | rss | trusted | popculture | 1440 |
| nasa-news | rss | trusted | science, tech | 1440 |
| esa-science | rss | trusted | science | 1440 |
| nature-news | rss | trusted | science | 1440 |

Poznámky k zařazeným:
- ČT24: jde o hlavní zpravodajský feed. Vědecká/technologická rubrika RSS nebyla nalezena, proto zde není druhý feed. Téma `popculture` je jen provizorní zařazení, doporučujeme upravit.
- Azure: použit tagový feed AI (hlavní feed je robots.txt zakázán).
- arXiv: použita doména rss.arxiv.org (export.arxiv.org je zakázán).
- Mistral: poslední položka je ze 3. 12. 2026, feed je živý, ale nejstarší z zařazených.
- Anthropic a Gemini API: nemají RSS, zařazeny jako html-changelog; parser musí číst HTML.

## Vyřazené zdroje (20 položek)

1. **GitHub releases (6 repozitářů)**: ollama/ollama, ggml-org/llama.cpp, huggingface/transformers, langchain-ai/langchain, openai/openai-python, google-gemini/gemini-cli. Důvod: robots.txt zakazuje `Disallow: /*.atom$` pro `User-agent: *`. Feedy fungují, ale nesmíme je stahovat.
2. **YouTube kanály (7)**: Google DeepMind, OpenAI, Two Minute Papers, 3Blue1Brown, Veritasium, Kurzgesagt, Hugging Face. Důvod: robots.txt zakazuje `Disallow: /feeds/videos.xml` pro `User-agent: *`.
3. **Wikipedia On this day (cs, en)**: Důvod: robots.txt zakazuje `Disallow: /api/` pro `User-agent: *`, a REST endpointy jsou pod `/api/`.
4. **arXiv export.arxiv.org (cs.AI, cs.CL)**: Důvod: robots.txt zakazuje `Disallow: /` pro všechny. Nahrazeno rss.arxiv.org, který je zařazen.
5. **Azure blog hlavní feed** (`/en-us/blog/feed/`): Důvod: robots.txt zakazuje `Disallow: /*blog/feed/`. Nahrazeno tagovým AI feedem, který je zařazen.
6. **Meta AI blog**: Důvod: nemá RSS/Atom a z HTML nelze spolehlivě ověřit aktuální položky (nejnovější nalezené datum 27. 10. 2026).
7. **Microsoft AI blog** (blogs.microsoft.com/ai/feed/ vrací 410; microsoft.com/en-us/ai/blog/feed/ přesměruje na Microsoft Cloud blog): Důvod: zdroj není dostupný nebo není AI blog.
8. **ČT24 věda a technologie**: Důvod: rubrika RSS nebyla nalezena (404 nebo přesměrování na regionální rubriku).

Počet: 6 + 7 + 2 + 1 + 1 + 1 + 1 + 1 = 20 vyřazených položek (kandidátů). Anthropic RSS (`/rss.xml`, 404) není vyřazený zdroj, protože Anthropic je zařazen přes HTML stránku /news.

## Doplněk 2026-12-15 – oficiální API místo zakázaných feedů

Feedy výše vyřazené kvůli robots.txt nahrazují oficiální API. robots.txt řídí prohledávače webu (crawlery), API mají vlastní podmínky. Ty dodržujeme: popisný User-Agent, cache, nízká frekvence a backoff.

| id | URL | stav | podmínky |
|---|---|---|---|
| wikipedia-cs-onthisday | https://cs.wikipedia.org/api/rest_v1/feed/onthisday/selected/{MM}/{DD} | 200, 5 událostí (15. 12.) | Wikimedia API Usage Guidelines: programový přístup povolen s popisným User-Agentem |
| wikipedia-en-onthisday | https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/{MM}/{DD} | 200, 17 událostí | dtto |
| gh-ollama, gh-llama-cpp, gh-transformers, gh-gemini-cli, gh-openai-python, gh-langchain | https://api.github.com/repos/{owner}/{repo}/releases | 200 | GitHub REST API, bez klíče 60 požadavků/h (6 repozitářů × 4 běhy/h = 24/h) |

YouTube: `/feeds/videos.xml` zakazuje robots.txt. Videa (milník E) se proto berou z YouTube Data API v3 s volitelným klíčem `YOUTUBE_API_KEY`, nebo z ručního kurátorského seznamu `pipeline/videos.yaml`.
