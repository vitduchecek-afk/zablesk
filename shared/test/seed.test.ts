import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateFeedFile, type Topic } from '../src/index';

const seed = JSON.parse(readFileSync(new URL('../../seed/cards.json', import.meta.url), 'utf8'));

describe('seed/cards.json', () => {
  const r = validateFeedFile(seed);

  it('is a valid feed with no rejected cards', () => {
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.rejected).toEqual([]);
  });

  it('has at least 30 cards with the planned topic mix', () => {
    if (!r.ok) throw new Error('invalid');
    const cards = r.feed.cards;
    expect(cards.length).toBeGreaterThanOrEqual(30);
    const count = (t: Topic) => cards.filter((c) => c.topic === t).length;
    expect(count('ai-news')).toBeGreaterThanOrEqual(5);
    expect(count('ai-howto')).toBeGreaterThanOrEqual(7);
    expect(count('history')).toBeGreaterThanOrEqual(8);
    expect(cards.filter((c) => c.wowScore >= 0.7).length).toBeGreaterThanOrEqual(4);
    expect(cards.filter((c) => c.tease).length).toBeGreaterThanOrEqual(2);
  });

  it('every card has a label, a source link and a date; no UNVERIFIED in seed', () => {
    if (!r.ok) throw new Error('invalid');
    for (const c of r.feed.cards) {
      expect(c.verification).not.toBe('UNVERIFIED');
      expect(c.sources[0].url).toMatch(/^https:\/\//);
      expect(Number.isNaN(Date.parse(c.publishedAt))).toBe(false);
      if (c.sources.some((s) => s.url.includes('wikipedia.org'))) expect(c.attribution).toMatch(/CC BY-SA/);
      expect(c.freshnessHalfLifeHours === null).toBe(c.topic !== 'ai-news');
    }
  });
});
