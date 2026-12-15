import { describe, expect, it } from 'vitest';
import {
  assertColdStart, decayed, initialAffinity, relevance, tagKey, topicKey, totalSamples, updateAffinities,
} from '../affinity';
import { card } from './fixtures';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-15T12:00:00Z');

describe('affinity', () => {
  it('decays by 0.98 per day', () => {
    expect(decayed({ weight: 1, updatedAt: NOW - 10 * DAY, samples: 1 }, NOW)).toBeCloseTo(Math.pow(0.98, 10), 10);
    expect(decayed(undefined, NOW)).toBe(0);
  });

  it('adds S * 0.15 to topic and tags and does not mutate input', () => {
    const a = {};
    const c = card({ topic: 'science', tags: ['Vesmir'] });
    const b = updateAffinities(a, c, 2, NOW);
    expect(b[topicKey('science')].weight).toBeCloseTo(0.3, 10);
    expect(b[tagKey('vesmir')].weight).toBeCloseTo(0.3, 10);
    expect(b[topicKey('science')].samples).toBe(1);
    expect(a).toEqual({});
  });

  it('applies decay before the update', () => {
    const a = { [topicKey('tech')]: { weight: 1, updatedAt: NOW - 5 * DAY, samples: 3 } };
    const b = updateAffinities(a, card({ topic: 'tech' }), 1, NOW);
    expect(b[topicKey('tech')].weight).toBeCloseTo(Math.pow(0.98, 5) + 0.15, 10);
  });

  it('clamps to [−3, 5]', () => {
    let a = {};
    for (let i = 0; i < 50; i++) a = updateAffinities(a, card({ topic: 'tech' }), 4, NOW);
    expect(a[topicKey('tech') as keyof typeof a]).toMatchObject({ weight: 5 });
    let z = {};
    for (let i = 0; i < 50; i++) z = updateAffinities(z, card({ topic: 'tech' }), -3, NOW, { lessLikeThis: true });
    expect(z[topicKey('tech') as keyof typeof z]).toMatchObject({ weight: -3 });
  });

  it('less-like-this lowers topic and tags extra', () => {
    const c = card({ topic: 'popculture', tags: ['film'] });
    const plain = updateAffinities({}, c, -3, NOW);
    const less = updateAffinities({}, c, -3, NOW, { lessLikeThis: true });
    expect(less[topicKey('popculture')].weight).toBeLessThan(plain[topicKey('popculture')].weight);
    expect(less[tagKey('film')].weight).toBeLessThan(plain[tagKey('film')].weight);
  });
});

describe('cold start', () => {
  it('requires at least 3 distinct topics', () => {
    expect(() => assertColdStart(['history', 'history', 'tech'])).toThrow();
    expect(() => assertColdStart(['history', 'science', 'tech'])).not.toThrow();
  });

  it('gives selected topics weight 1 and others nothing', () => {
    const a = initialAffinity(['ai-news', 'history', 'science'], NOW);
    expect(a[topicKey('ai-news')].weight).toBe(1);
    expect(a[topicKey('popculture')]).toBeUndefined();
    expect(totalSamples(a)).toBe(0);
  });

  it('relevance prefers selected topics', () => {
    const a = initialAffinity(['ai-news', 'history', 'science'], NOW);
    expect(relevance(card({ topic: 'history' }), a, NOW)).toBeGreaterThan(relevance(card({ topic: 'popculture' }), a, NOW));
  });

  it('relevance adds half of the average tag weight', () => {
    const a = {
      [topicKey('tech')]: { weight: 1, updatedAt: NOW, samples: 1 },
      [tagKey('gpu')]: { weight: 2, updatedAt: NOW, samples: 1 },
    };
    expect(relevance(card({ topic: 'tech', tags: ['gpu', 'cpu'] }), a, NOW)).toBeCloseTo(1 + 0.5 * 1, 10);
  });
});
