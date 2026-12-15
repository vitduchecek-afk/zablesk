// Zápis feed/cards.json (max 500 aktivních) a archivu feed/cards-archive/YYYY-MM.json.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateFeedFile, validateCard, type Card, type FeedFile } from '@zablesk/shared';

export const MAX_ACTIVE = 500;

export async function readFeedCards(feedDir: string): Promise<Card[]> {
  try {
    const v = validateFeedFile(JSON.parse(await readFile(path.join(feedDir, 'cards.json'), 'utf8')));
    return v.ok ? v.feed.cards : [];
  } catch {
    return [];
  }
}

async function writeJsonAtomic(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await rename(tmp, file);
}

export interface PublishInput {
  feedDir: string;
  existing: Card[];
  upsert: Card[];
  removeIds: string[];
  lang: string;
  now: Date;
  dryRun: boolean;
}
export interface PublishResult {
  feed: FeedFile;
  archivedCount: number;
}

export async function publishFeed(inp: PublishInput): Promise<PublishResult> {
  const byId = new Map<string, Card>();
  for (const c of inp.existing) byId.set(c.id, c);
  for (const c of inp.upsert) {
    const ok = validateCard(c);
    if (!ok.ok) throw new Error(`Karta ${c.id} neprošla validací: ${ok.errors.join('; ')}`);
    byId.set(c.id, c);
  }
  for (const id of inp.removeIds) byId.delete(id); // odstranění má přednost
  const sorted = [...byId.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id));
  const active = sorted.slice(0, MAX_ACTIVE);
  const overflow = sorted.slice(MAX_ACTIVE);
  const feed: FeedFile = { version: 1, generatedAt: inp.now.toISOString(), lang: inp.lang, cards: active };

  // sebekontrola: výsledný feed musí projít validátorem bez zamítnutých karet
  const check = validateFeedFile(JSON.parse(JSON.stringify(feed)));
  if (!check.ok || check.rejected.length) throw new Error('Výsledný feed nesplňuje validaci');

  if (!inp.dryRun) {
    if (overflow.length) {
      const byMonth = new Map<string, Card[]>();
      for (const c of overflow) {
        const m = c.publishedAt.slice(0, 7);
        byMonth.set(m, [...(byMonth.get(m) ?? []), c]);
      }
      for (const [m, cards] of byMonth) {
        const file = path.join(inp.feedDir, 'cards-archive', `${m}.json`);
        const prev = new Map<string, Card>();
        try {
          const old = JSON.parse(await readFile(file, 'utf8')) as FeedFile;
          for (const c of old.cards ?? []) prev.set(c.id, c);
        } catch {
          /* nový archiv */
        }
        for (const c of cards) prev.set(c.id, c);
        await writeJsonAtomic(file, { version: 1, generatedAt: inp.now.toISOString(), lang: inp.lang, cards: [...prev.values()] });
      }
    }
    await writeJsonAtomic(path.join(inp.feedDir, 'cards.json'), feed);
  }
  return { feed, archivedCount: overflow.length };
}
