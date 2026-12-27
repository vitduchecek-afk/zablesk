import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ZableskDb } from '../db';
import {
  currentStreak, defaultSettings, learnedToday, loadFeedState, loadInitialCards, loadQueue, loadSettings,
  saveFeedState, saveQueue, saveSettings, seedCards, stuckThisWeek, syncRemoteFeed, wipeAll,
} from '../store';
import { emptyState } from '../../feed/engine';
import { card } from '../../feed/__tests__/fixtures';

let d: ZableskDb;
let n = 0;
beforeEach(async () => {
  d = new ZableskDb(`test-${++n}`);
  await d.open();
});

const NOW = Date.parse('2026-12-15T12:00:00');
const feedResponse = (cards: unknown[], status = 200, etag = 'v1') =>
  (async () => new Response(status === 304 ? null : JSON.stringify({ version: 1, generatedAt: '2026-12-15T10:00:00Z', lang: 'cs', cards }), {
    status, headers: { ETag: etag, 'Content-Type': 'application/json' },
  })) as unknown as typeof fetch;

describe('settings', () => {
  it('an empty address saved by an older build falls back to the built-in one', async () => {
    await saveSettings(d, { ...defaultSettings(), feedUrl: '' });
    expect((await loadSettings(d, 'https://example.test/cards.json')).feedUrl).toBe('https://example.test/cards.json');
  });
  it('keeps an address the user typed', async () => {
    await saveSettings(d, { ...defaultSettings(), feedUrl: 'https://mine.test/cards.json' });
    expect((await loadSettings(d, 'https://example.test/cards.json')).feedUrl).toBe('https://mine.test/cards.json');
  });
});

describe('bootstrap', () => {
  it('an empty database starts from the bundled seed (offline first run)', async () => {
    const cards = await loadInitialCards(d);
    expect(cards.length).toBeGreaterThanOrEqual(30);
    expect(await d.cards.count()).toBe(cards.length);
  });

  it('a second start reads the cache instead of the seed', async () => {
    await d.cards.put(card({ id: 'only-one' }));
    const cards = await loadInitialCards(d);
    expect(cards.map((c) => c.id)).toEqual(['only-one']);
  });

  it('restores the saved queue and active position after restart', async () => {
    const cs = [card(), card(), card()];
    const byId = new Map(cs.map((c) => [c.id, c]));
    await saveQueue(d, cs.map((c) => ({ card: c, kind: 'fresh' as const })), 1);
    const q = await loadQueue(d, byId);
    expect(q!.items.map((i) => i.card.id)).toEqual(cs.map((c) => c.id));
    expect(q!.active).toBe(1);
  });

  it('round-trips the feed engine state', async () => {
    const c = card();
    const st = { ...emptyState(), viewIndex: 7, seen: { [c.id]: NOW }, recent: [{ card: c, kind: 'fresh' as const }] };
    await saveFeedState(d, st);
    const back = await loadFeedState(d, new Map([[c.id, c]]));
    expect(back.viewIndex).toBe(7);
    expect(back.recent[0].card.id).toBe(c.id);
  });
});

describe('syncRemoteFeed', () => {
  it('skips when no URL is configured', async () => {
    expect((await syncRemoteFeed(d, '', NOW)).status).toBe('skipped');
  });

  it('adds new cards and drops invalid ones', async () => {
    const good = card({ id: 'remote-1' });
    const r = await syncRemoteFeed(d, 'https://x/cards.json', NOW, feedResponse([good, { id: 'bad' }]));
    expect(r).toMatchObject({ status: 'ok', added: 1 });
    expect(await d.cards.get('remote-1')).toBeTruthy();
    expect(await d.cards.get('bad')).toBeUndefined();
  });

  it('removes fresh cards withdrawn by the pipeline, but keeps saved and older ones', async () => {
    const fresh = card({ id: 'withdrawn', publishedAt: new Date(NOW - 3_600_000).toISOString() });
    const savedFresh = card({ id: 'saved', publishedAt: new Date(NOW - 3_600_000).toISOString() });
    const old = card({ id: 'old', publishedAt: '2026-01-01T00:00:00Z' });
    await d.cards.bulkPut([fresh, savedFresh, old]);
    await d.saved.put({ cardId: 'saved', savedAt: NOW });
    const r = await syncRemoteFeed(d, 'https://x/cards.json', NOW, feedResponse([card({ id: 'new' })]));
    expect(r.removed).toBe(1);
    expect(await d.cards.get('withdrawn')).toBeUndefined();
    expect(await d.cards.get('saved')).toBeTruthy();
    expect(await d.cards.get('old')).toBeTruthy();
  });

  it('reports network errors without throwing', async () => {
    const failing = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const r = await syncRemoteFeed(d, 'https://x/cards.json', NOW, failing);
    expect(r).toMatchObject({ status: 'error', message: 'offline' });
  });

  it('handles 304 Not Modified', async () => {
    const r = await syncRemoteFeed(d, 'https://x/cards.json', NOW, feedResponse([], 304));
    expect(r.status).toBe('not-modified');
  });
});

describe('stats', () => {
  const DAY = 86_400_000;
  async function read(cardId: string, ts: number, ratio = 0.8, S = 0.5) {
    await d.views.add({ cardId, ts, S, ratio, dwellMs: 4000, isRepeat: false, skipped: false });
  }

  it('counts distinct cards learned today', async () => {
    await read('a', NOW); await read('a', NOW); await read('b', NOW); await read('c', NOW, 0.1);
    await read('d', NOW - DAY);
    expect(await learnedToday(d, NOW)).toBe(2);
  });

  it('streak counts consecutive days with ≥ 5 cards and tolerates an unfinished today', async () => {
    for (let day = 1; day <= 3; day++) for (let i = 0; i < 5; i++) await read(`d${day}-${i}`, NOW - day * DAY);
    expect(await currentStreak(d, NOW)).toBe(3);
    for (let i = 0; i < 5; i++) await read(`today-${i}`, NOW);
    expect(await currentStreak(d, NOW)).toBe(4);
  });

  it('stuck this week lists cards with the highest S', async () => {
    await read('low', NOW, 1, 0.5); await read('high', NOW, 2, 3); await read('mid', NOW, 1.5, 1.2);
    await read('old', NOW - 8 * DAY, 3, 4);
    expect((await stuckThisWeek(d, NOW)).map((x) => x.cardId)).toEqual(['high', 'mid']);
  });

  it('wipeAll clears every table', async () => {
    await loadInitialCards(d); await read('a', NOW);
    await wipeAll(d);
    expect(await d.cards.count()).toBe(0);
    expect(await d.views.count()).toBe(0);
    expect(seedCards().length).toBeGreaterThan(0);
  });
});
