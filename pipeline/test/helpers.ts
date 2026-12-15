import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FetchFn } from '../src/http';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const fixture = (name: string) => readFileSync(path.join(dir, name), 'utf8');

/** Fake fetch: mapa URL -> tělo (nebo číslo = status). Neznámé URL = 404. */
export function fakeFetch(map: Record<string, string | number>, log: string[] = []): FetchFn {
  return async (url, init) => {
    log.push(url + '|' + (init?.headers?.['User-Agent'] ?? ''));
    const v = map[url];
    const status = v === undefined ? 404 : typeof v === 'number' ? v : 200;
    const body = typeof v === 'string' ? v : '';
    return { ok: status >= 200 && status < 300, status, headers: { get: () => null }, text: async () => body };
  };
}
