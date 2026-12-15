// Výchozí nastavení aplikace.
// Změna názvu: uprav JEN soubor app/app.identity.json (čte ho web i Android build).
import identity from '../../app.identity.json';

export const APP_NAME: string = identity.name;
export const APP_ID: string = identity.id;

/** URL publikovaného feedu (cards.json). Prázdné = jen seed a lokální data; dá se změnit v Nastavení. */
export const DEFAULT_FEED_URL: string = import.meta.env.VITE_FEED_URL ?? '';

/** Jak dlouho (ms) po startu počkat, než se na pozadí stáhne nový feed – první karta má přednost. */
export const SYNC_DELAY_MS = 800;
