// Ruční validátor karet (bez závislostí, aby zůstal malý v balíčku aplikace).
// Data z feedu jsou nedůvěryhodný vstup: aplikace i pipeline je vždy validují.

import {
  SOURCE_TIERS,
  TOPICS,
  VERIFICATIONS,
  type Card,
  type FeedFile,
} from './card';

/** Limity slov: zadání říká „~9 / ~60 / ~20“, validátor má mírnou toleranci. */
export const WORD_LIMITS = { hook: 12, body: 75, recap: 26 } as const;

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const isIso = (x: unknown): boolean => typeof x === 'string' && !Number.isNaN(Date.parse(x));

/** Jen http(s) – brání javascript: a podobným schématům v odkazech. */
export function isSafeUrl(x: unknown): x is string {
  if (typeof x !== 'string') return false;
  try {
    const u = new URL(x);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateCard(x: unknown): { ok: true; card: Card } | { ok: false; errors: string[] } {
  if (!isObj(x)) return { ok: false, errors: ['card: není objekt'] };
  const e: string[] = [];

  if (!isStr(x.id)) e.push('id: chybí');
  if (x.type !== 'text' && x.type !== 'video') e.push('type: musí být text|video');
  if (!TOPICS.includes(x.topic as never)) e.push(`topic: neznámé téma ${String(x.topic)}`);
  if (!Array.isArray(x.tags) || !x.tags.every((t) => typeof t === 'string')) e.push('tags: musí být pole řetězců');

  for (const f of ['hook', 'body', 'whyItMatters', 'sayIt', 'recap'] as const) {
    if (!isStr(x[f])) e.push(`${f}: chybí`);
  }
  for (const f of ['hook', 'body', 'recap'] as const) {
    if (isStr(x[f]) && wordCount(x[f]) > WORD_LIMITS[f]) {
      e.push(`${f}: příliš dlouhé (${wordCount(x[f])} slov, max ${WORD_LIMITS[f]})`);
    }
  }
  if (x.tease !== undefined && typeof x.tease !== 'string') e.push('tease: musí být text');

  for (const f of ['publishedAt', 'firstSeenAt', 'verifiedAt'] as const) {
    if (!isIso(x[f])) e.push(`${f}: neplatné datum`);
  }
  if (!VERIFICATIONS.includes(x.verification as never)) e.push('verification: neplatný štítek');

  if (!Array.isArray(x.sources) || x.sources.length === 0) {
    e.push('sources: karta musí mít aspoň jeden zdroj');
  } else {
    x.sources.forEach((s, i) => {
      if (!isObj(s) || !isStr(s.name)) e.push(`sources[${i}].name: chybí`);
      else {
        if (!isSafeUrl(s.url)) e.push(`sources[${i}].url: musí být http(s)`);
        if (!SOURCE_TIERS.includes(s.tier as never)) e.push(`sources[${i}].tier: neplatný`);
        if (s.publishedAt !== null && s.publishedAt !== undefined && !isIso(s.publishedAt)) {
          e.push(`sources[${i}].publishedAt: neplatné datum`);
        }
      }
    });
  }

  if (!Array.isArray(x.claims)) e.push('claims: musí být pole');
  else if (!x.claims.every((c) => isObj(c) && isStr(c.text) && (c.status === 'supported' || c.status === 'unsupported'))) {
    e.push('claims: neplatný záznam');
  }

  if (x.type === 'video') {
    const v = x.video;
    if (!isObj(v) || v.provider !== 'youtube' || !isStr(v.videoId) || !/^[\w-]{6,20}$/.test(String(v.videoId)) ||
        typeof v.durationSec !== 'number') {
      e.push('video: video karta musí mít platné údaje o videu');
    }
  }

  if (x.freshnessHalfLifeHours !== null && !(typeof x.freshnessHalfLifeHours === 'number' && x.freshnessHalfLifeHours > 0)) {
    e.push('freshnessHalfLifeHours: musí být kladné číslo nebo null');
  }
  if (typeof x.wowScore !== 'number' || x.wowScore < 0 || x.wowScore > 1) e.push('wowScore: musí být 0–1');
  if (!isStr(x.lang)) e.push('lang: chybí');
  if (x.attribution !== undefined && typeof x.attribution !== 'string') e.push('attribution: musí být text');

  return e.length ? { ok: false, errors: e } : { ok: true, card: x as unknown as Card };
}

export function validateFeedFile(
  x: unknown,
): { ok: true; feed: FeedFile; rejected: { id?: string; errors: string[] }[] } | { ok: false; errors: string[] } {
  if (!isObj(x)) return { ok: false, errors: ['feed: není objekt'] };
  if (x.version !== 1) return { ok: false, errors: ['feed: nepodporovaná verze'] };
  if (!Array.isArray(x.cards)) return { ok: false, errors: ['feed: chybí pole cards'] };

  const cards: Card[] = [];
  const rejected: { id?: string; errors: string[] }[] = [];
  const ids = new Set<string>();
  for (const raw of x.cards) {
    const r = validateCard(raw);
    if (r.ok && !ids.has(r.card.id)) {
      ids.add(r.card.id);
      cards.push(r.card);
    } else {
      rejected.push({
        id: isObj(raw) && typeof raw.id === 'string' ? raw.id : undefined,
        errors: r.ok ? ['id: duplicitní'] : r.errors,
      });
    }
  }
  return {
    ok: true,
    feed: {
      version: 1,
      generatedAt: typeof x.generatedAt === 'string' ? x.generatedAt : new Date(0).toISOString(),
      lang: typeof x.lang === 'string' ? x.lang : 'cs',
      cards,
    },
    rejected,
  };
}
