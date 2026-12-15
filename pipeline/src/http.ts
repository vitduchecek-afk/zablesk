// HTTP: injektovatelný fetch, souborová cache s TTL, User-Agent, kontrola robots.txt.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from './retry';

// Popisný User-Agent (vyžadují ho např. podmínky Wikimedia API). Kontakt lze doplnit v .env (BOT_CONTACT, např. URL repozitáře).
export const USER_AGENT = 'ZableskBot/0.1 (personal reader)';
export const userAgent = () => (process.env.BOT_CONTACT ? `ZableskBot/0.1 (personal reader; ${process.env.BOT_CONTACT})` : USER_AGENT);
export type FetchFn = (url: string, init?: { headers?: Record<string, string>; redirect?: 'follow' }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export class RobotsError extends Error {
  constructor(url: string) {
    super(`robots.txt zakazuje stažení ${url}`);
    this.name = 'RobotsError';
  }
}

export interface FetchOptions {
  fetch?: FetchFn;
  cacheDir?: string;
  cacheTtlMs?: number;
  respectRobots?: boolean;
  now?: () => number;
  /** Další hlavičky (např. x-goog-api-key pro YouTube Data API – klíč nikdy nejde do URL ani do logu). */
  headers?: Record<string, string>;
}

// ---- robots.txt ----
interface Rule {
  allow: boolean;
  prefix: string;
}
export interface RobotsRules {
  rules: Rule[];
}

/** Jednoduchý parser: skupiny `User-agent: ZableskBot` mají přednost před `*`. */
export function parseRobots(text: string, ua = 'ZableskBot'): RobotsRules {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let cur: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    if (k === 'user-agent') {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
    } else if (k === 'allow' || k === 'disallow') {
      lastWasAgent = false;
      if (cur && v) cur.rules.push({ allow: k === 'allow', prefix: v });
    } else lastWasAgent = false;
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && ua.toLowerCase().includes(a)));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  return { rules: chosen.flatMap((g) => g.rules) };
}

function ruleMatches(prefix: string, p: string): number {
  // podpora * a $ v minimální podobě
  const hasWild = /[*$]/.test(prefix);
  if (!hasWild) return p.startsWith(prefix) ? prefix.length : -1;
  const re = new RegExp('^' + prefix.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$$/, '$'));
  return re.test(p) ? prefix.length : -1;
}

/** Nejdelší shoda vyhrává; při shodě délky vyhrává Allow. */
export function isAllowed(robots: RobotsRules, pathAndQuery: string): boolean {
  let best = -1;
  let allow = true;
  for (const r of robots.rules) {
    const len = ruleMatches(r.prefix, pathAndQuery);
    if (len < 0) continue;
    if (len > best || (len === best && r.allow)) {
      best = len;
      allow = r.allow;
    }
  }
  return allow;
}

const robotsMemo = new Map<string, Promise<RobotsRules>>();
export function clearRobotsMemo() {
  robotsMemo.clear();
}

async function getRobots(origin: string, doFetch: FetchFn, opts: FetchOptions): Promise<RobotsRules> {
  const memoKey = origin + '|' + (opts.cacheDir ?? '');
  let p = robotsMemo.get(memoKey);
  if (!p) {
    p = (async () => {
      try {
        const body = await rawGet(origin + '/robots.txt', doFetch, { ...opts, cacheTtlMs: opts.cacheTtlMs ?? 24 * 3600_000 });
        return parseRobots(body);
      } catch (e) {
        // 404 = vše povoleno; síťová chyba = bereme jako povoleno (robots nedostupný)
        void e;
        return { rules: [] };
      }
    })();
    robotsMemo.set(memoKey, p);
  }
  return p;
}

// ---- cache + stažení ----
async function rawGet(url: string, doFetch: FetchFn, opts: FetchOptions): Promise<string> {
  const now = opts.now ?? Date.now;
  const ttl = opts.cacheTtlMs ?? 0;
  let file: string | undefined;
  if (opts.cacheDir && ttl > 0) {
    file = path.join(opts.cacheDir, createHash('sha1').update(url).digest('hex') + '.json');
    try {
      const c = JSON.parse(await readFile(file, 'utf8')) as { at: number; body: string };
      if (now() - c.at < ttl) return c.body;
    } catch {
      /* cache miss */
    }
  }
  const res = await doFetch(url, { headers: { 'User-Agent': userAgent(), Accept: '*/*', ...(opts.headers ?? {}) }, redirect: 'follow' });
  if (!res.ok) {
    const ra = Number(res.headers.get('retry-after'));
    throw new HttpError(res.status, `HTTP ${res.status} pro ${url}`, Number.isFinite(ra) && res.headers.get('retry-after') ? ra : undefined);
  }
  const body = await res.text();
  if (file) {
    await mkdir(opts.cacheDir!, { recursive: true });
    await writeFile(file, JSON.stringify({ at: now(), body }), 'utf8');
  }
  return body;
}

export async function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  const doFetch: FetchFn = opts.fetch ?? (globalThis.fetch as unknown as FetchFn);
  const u = new URL(url);
  if (opts.respectRobots !== false) {
    const robots = await getRobots(u.origin, doFetch, opts);
    if (!isAllowed(robots, u.pathname + u.search)) throw new RobotsError(url);
  }
  return rawGet(url, doFetch, opts);
}
