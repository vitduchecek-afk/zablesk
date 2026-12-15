// Název a výchozí nastavení aplikace na JEDNOM místě.
// Změna názvu: uprav APP_NAME zde (a appName v capacitor.config.ts, který tuto hodnotu čte).

export const APP_NAME = 'Záblesk';
export const APP_ID = 'cz.zablesk.app';

/** URL publikovaného feedu (cards.json). Prázdné = jen seed a lokální data; dá se změnit v Nastavení. */
export const DEFAULT_FEED_URL: string = import.meta.env.VITE_FEED_URL ?? '';

/** Jak dlouho (ms) po startu počkat, než se na pozadí stáhne nový feed – první karta má přednost. */
export const SYNC_DELAY_MS = 800;
