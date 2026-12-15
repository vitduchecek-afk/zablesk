import { describe, expect, it } from 'vitest';
import { initialAffinity } from '../affinity';
import { composeBatch, explorationRate, type FeedItem, type FeedState } from '../compose';
import { applyDiversity, longestTopicRun, sourceKey } from '../diversity';
import { expectedMs } from '../dwell';
import { applyRevisit, applyView, emptyState } from '../engine';
import { mulberry32 } from '../rng';
import type { ViewSignal } from '../score';
import { card, many } from './fixtures';
import type { Card } from '@zablesk/shared';

const NOW = Date.parse('2026-12-15T12:00:00Z');
const MIN = 60_000;
const DAY = 86_400_000;

function mixedPool(): Card[] {
  return [
    ...many(15, 'ai-news', { freshnessHalfLifeHours: 6 }),
    ...many(10, 'ai-howto'),
    ...many(10, 'history'),
    ...many(8, 'popculture'),
    ...many(8, 'tech'),
    ...many(8, 'science'),
  ];
}

const state = (over: Partial<FeedState> = {}): FeedState => ({ ...emptyState(), ...over });

describe('composeBatch basics', () => {
  it('returns 10 items for a normal pool', () => {
    expect(composeBatch(mixedPool(), state(), NOW, mulberry32(1))).toHaveLength(10);
  });

  it('still returns 10 when every card was already seen', () => {
    const pool = mixedPool();
    const seen = Object.fromEntries(pool.map((c, i) => [c.id, NOW - i * MIN]));
    const b = composeBatch(pool, state({ seen }), NOW, mulberry32(2));
    expect(b).toHaveLength(10);
    expect(b.every((i) => i.kind === 'recycled' || i.kind === 'repeat')).toBe(true);
  });

  it('still returns 10 with a pool of only 3 cards and never puts the same card side by side', () => {
    const pool = [card({ topic: 'history' }), card({ topic: 'science' }), card({ topic: 'tech' })];
    const b = composeBatch(pool, state(), NOW, mulberry32(3));
    expect(b).toHaveLength(10);
    for (let i = 1; i < b.length; i++) expect(b[i].card.id).not.toBe(b[i - 1].card.id);
  });

  it('returns 10 for a single-topic pool (diversity relaxes instead of dropping cards)', () => {
    const b = composeBatch(many(30, 'tech'), state(), NOW, mulberry32(4));
    expect(b).toHaveLength(10);
  });

  it('hides UNVERIFIED by default, including the wow slot', () => {
    const pool = [...mixedPool(), ...many(20, 'science', { verification: 'UNVERIFIED', wowScore: 1 })];
    for (let s = 0; s < 50; s++) {
      const b = composeBatch(pool, state(), NOW, mulberry32(s));
      expect(b.some((i) => i.card.verification === 'UNVERIFIED')).toBe(false);
    }
  });

  it('shows UNVERIFIED when the setting allows it, but never in the wow slot', () => {
    const pool = [...many(20, 'science', { verification: 'UNVERIFIED', wowScore: 1 }), ...many(3, 'history')];
    let sawUnverified = false;
    for (let s = 0; s < 100; s++) {
      const b = composeBatch(pool, state({ showUnverified: true }), NOW, mulberry32(s));
      if (b.some((i) => i.card.verification === 'UNVERIFIED')) sawUnverified = true;
      expect(b.filter((i) => i.kind === 'wow').every((i) => i.card.verification !== 'UNVERIFIED')).toBe(true);
    }
    expect(sawUnverified).toBe(true);
  });

  it('respects hidden topics', () => {
    const b = composeBatch(mixedPool(), state({ hiddenTopics: ['popculture'] }), NOW, mulberry32(5));
    expect(b.some((i) => i.card.topic === 'popculture')).toBe(false);
  });
});

describe('diversity', () => {
  it('never shows 3 of the same topic in a row when the pool allows it', () => {
    const pool = mixedPool();
    for (let s = 0; s < 100; s++) {
      const prev: FeedItem[] = [{ card: card({ topic: 'ai-news' }), kind: 'fresh' }, { card: card({ topic: 'ai-news' }), kind: 'fresh' }];
      const b = composeBatch(pool, state({ recent: prev, affinity: initialAffinity(['ai-news', 'ai-howto', 'tech'], NOW) }), NOW, mulberry32(s));
      expect(longestTopicRun([...prev, ...b])).toBeLessThanOrEqual(2);
    }
  });

  it('limits the same source to 2 in a row', () => {
    const items = [
      ...many(4, 'history', { sources: [{ name: 'A', url: 'https://a.cz/1', tier: 'trusted', publishedAt: null }] }),
      ...many(2, 'tech'),
      ...many(2, 'science'),
    ].map((c) => ({ card: c }));
    const out = applyDiversity(items);
    for (let i = 2; i < out.length; i++) {
      const same = [out[i], out[i - 1], out[i - 2]].every((x) => sourceKey(x.card) === 'a.cz');
      expect(same).toBe(false);
    }
  });
});

describe('slots', () => {
  it('wow appears in roughly 30 % of batches', () => {
    const pool = [...mixedPool(), ...many(40, 'science', { wowScore: 0.9 })];
    let wows = 0;
    const rng = mulberry32(42);
    for (let i = 0; i < 1000; i++) if (composeBatch(pool, state(), NOW, rng).some((x) => x.kind === 'wow')) wows++;
    expect(wows / 1000).toBeGreaterThan(0.25);
    expect(wows / 1000).toBeLessThan(0.35);
  });

  it('exploration rate starts at 0.15, falls with data, never below 0.05', () => {
    expect(explorationRate(0)).toBeCloseTo(0.15, 10);
    expect(explorationRate(200)).toBeLessThan(0.15);
    expect(explorationRate(100000)).toBe(0.05);
  });

  it('exploration picks the topic with the lowest affinity', () => {
    const aff = initialAffinity(['ai-news', 'ai-howto', 'tech', 'history', 'science'], NOW);
    let explored = 0;
    for (let s = 0; s < 300; s++) {
      const b = composeBatch(mixedPool(), state({ affinity: aff }), NOW, mulberry32(s));
      for (const i of b.filter((x) => x.kind === 'explore')) {
        explored++;
        expect(i.card.topic).toBe('popculture');
      }
    }
    expect(explored).toBeGreaterThan(20);
  });

  it('a fresher ai-news card ranks above an older one with equal affinity', () => {
    const newer = card({ topic: 'ai-news', freshnessHalfLifeHours: 6, publishedAt: new Date(NOW - 1 * 3600_000).toISOString() });
    const older = card({ topic: 'ai-news', freshnessHalfLifeHours: 6, publishedAt: new Date(NOW - 48 * 3600_000).toISOString() });
    const b = composeBatch([older, newer, ...many(20, 'history')], state(), NOW, () => 0.99);
    const pos = (c: Card) => b.findIndex((i) => i.card.id === c.id);
    expect(pos(newer)).toBeGreaterThanOrEqual(0);
    expect(pos(older) === -1 || pos(newer) < pos(older)).toBe(true);
  });

  it('caps repeats at 2 per batch', () => {
    const pool = mixedPool();
    const repeats = pool.slice(0, 8).map((c) => ({ cardId: c.id, level: 1 as const, dueAt: NOW - 1, dueAfterIndex: null, priority: 1, createdAt: NOW - DAY }));
    const seen = Object.fromEntries(pool.slice(0, 8).map((c) => [c.id, NOW - DAY]));
    const b = composeBatch(pool, state({ repeats, seen }), NOW, mulberry32(9));
    expect(b.filter((i) => i.kind === 'repeat').length).toBeLessThanOrEqual(2);
  });
});

// --- Kritérium přijetí: karta, u které zůstanu déle, se skutečně vrátí podle žebříčku ---
describe('acceptance: lingering card returns along the ladder', () => {
  function sig(item: FeedItem, ratio: number): ViewSignal {
    const exp = expectedMs(item.card, item.kind === 'repeat');
    return { cardId: item.card.id, activeDwellMs: Math.max(900, ratio * exp), expectedMs: exp, returned: false, saved: false, shared: false, openedSource: false, lessLikeThis: false, isRepeat: item.kind === 'repeat' };
  }

  it('comes back after ≥20 cards and 30 min, then +1, +3, +7, +21 days, then retires', () => {
    const pool = [...mixedPool(), ...many(200, 'history'), ...many(200, 'science'), ...many(200, 'tech')];
    const rng = mulberry32(7);
    let st = state({ affinity: initialAffinity(['history', 'science', 'tech'], NOW) });
    let t = NOW;
    let target: string | null = null;
    const returns: { t: number; idx: number; level: number }[] = [];
    let firstIdx = 0;

    // Uživatel čte normálně (ratio 0,6 = S 0,5, nic se neplánuje); první kartu „prožije“ (ratio 2,5).
    for (let step = 0; step < 3000 && returns.length < 5; step++) {
      const batch = composeBatch(pool, st, t, rng);
      for (const item of batch) {
        let ratio = 0.6;
        if (target === null) { target = item.card.id; ratio = 2.5; firstIdx = st.viewIndex; }
        else if (item.card.id === target) {
          expect(item.kind).toBe('repeat');
          const lvl = st.repeats.find((r) => r.cardId === target)!.level;
          returns.push({ t, idx: st.viewIndex, level: lvl });
          ratio = 1.0; // znovu se zdržím → postup o level
        }
        st = applyView(st, item, sig(item, ratio), t, rng).state;
        t += 15_000; // 15 s na kartu
      }
      // Mezi dávkami: když je karta naplánovaná na další dny, uživatel aplikaci zavře a vrátí se v den splatnosti.
      const plan = target ? st.repeats.find((r) => r.cardId === target) : undefined;
      if (plan && plan.level > 0 && t < plan.dueAt) t = plan.dueAt;
    }

    expect(returns.map((r) => r.level)).toEqual([0, 1, 2, 3, 4]);
    expect(returns[0].idx - firstIdx).toBeGreaterThanOrEqual(20);
    expect(returns[0].t - NOW).toBeGreaterThanOrEqual(30 * MIN);
    const gapsDays = returns.slice(1).map((r, i) => (r.t - returns[i].t) / DAY);
    expect(gapsDays[0]).toBeGreaterThanOrEqual(1);
    expect(gapsDays[1]).toBeGreaterThanOrEqual(3);
    expect(gapsDays[2]).toBeGreaterThanOrEqual(7);
    expect(gapsDays[3]).toBeGreaterThanOrEqual(21);
    expect(st.repeats.find((r) => r.cardId === target)).toBeUndefined(); // po levelu 4 končí
  });

  it('a card skipped on its repeat drops out of the plan', () => {
    const c = card();
    const item: FeedItem = { card: c, kind: 'fresh' };
    const rng = mulberry32(1);
    let st = applyView(state(), item, sig(item, 2.5), NOW, rng).state;
    expect(st.repeats).toHaveLength(1);
    st = applyView(st, { card: c, kind: 'repeat' }, { ...sig({ card: c, kind: 'repeat' }, 0), activeDwellMs: 300 }, NOW + DAY, rng).state;
    expect(st.repeats).toHaveLength(0);
  });

  it('scrolling back to a card schedules it for repetition', () => {
    const item: FeedItem = { card: card(), kind: 'fresh' };
    const st = applyRevisit(state(), item, NOW, mulberry32(1));
    expect(st.repeats).toHaveLength(1);
  });
});
