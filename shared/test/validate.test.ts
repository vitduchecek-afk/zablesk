import { describe, expect, it } from 'vitest';
import { validateCard, validateFeedFile, wordCount, type Card } from '../src/index';

export function makeCard(over: Partial<Card> = {}): Card {
  return {
    id: 'c1',
    type: 'text',
    topic: 'history',
    tags: ['rim'],
    hook: 'Římané měli beton, který se sám opravoval',
    body: 'Vápenné úlomky v římském betonu reagují s vodou a zalévají praskliny.',
    whyItMatters: 'Inspiruje dnešní odolnější stavební materiály.',
    sayIt: 'Římský beton se uměl sám zacelit.',
    recap: 'Římský beton se díky vápnu sám opravoval.',
    publishedAt: '2023-01-06T00:00:00Z',
    firstSeenAt: '2026-12-15T08:00:00Z',
    verifiedAt: '2026-12-15T08:00:00Z',
    verification: 'TRUSTED',
    sources: [{ name: 'MIT News', url: 'https://news.mit.edu/x', tier: 'trusted', publishedAt: null }],
    claims: [{ text: 'Vápenné úlomky zacelují praskliny.', status: 'supported' }],
    freshnessHalfLifeHours: null,
    wowScore: 0.8,
    lang: 'cs',
    ...over,
  };
}

describe('wordCount', () => {
  it('counts words separated by whitespace', () => {
    expect(wordCount('  jedna dvě\ttři\nčtyři ')).toBe(4);
    expect(wordCount('')).toBe(0);
  });
});

describe('validateCard', () => {
  it('accepts a valid card', () => {
    const r = validateCard(makeCard());
    expect(r.ok).toBe(true);
  });

  it('rejects a card without sources', () => {
    const r = validateCard(makeCard({ sources: [] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toContain('sources');
  });

  it('rejects a hook that is far too long', () => {
    const r = validateCard(makeCard({ hook: Array(20).fill('slovo').join(' ') }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toContain('hook');
  });

  it('rejects a video card without video info', () => {
    const r = validateCard(makeCard({ type: 'video' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toContain('video');
  });

  it('rejects a non-http source url and unknown topic', () => {
    const r = validateCard({
      ...makeCard(),
      topic: 'sport',
      sources: [{ name: 'x', url: 'javascript:alert(1)', tier: 'general', publishedAt: null }],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join(' ')).toContain('topic');
      expect(r.errors.join(' ')).toContain('url');
    }
  });

  it('rejects wowScore out of range and non-object input', () => {
    expect(validateCard(makeCard({ wowScore: 1.5 })).ok).toBe(false);
    expect(validateCard(null).ok).toBe(false);
    expect(validateCard('karta').ok).toBe(false);
  });
});

describe('validateFeedFile', () => {
  it('drops one bad card and keeps the rest', () => {
    const r = validateFeedFile({
      version: 1,
      generatedAt: '2026-12-15T08:00:00Z',
      lang: 'cs',
      cards: [makeCard({ id: 'a' }), makeCard({ id: 'b', sources: [] }), makeCard({ id: 'c' })],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.feed.cards.map((c) => c.id)).toEqual(['a', 'c']);
      expect(r.rejected).toHaveLength(1);
      expect(r.rejected[0].id).toBe('b');
    }
  });

  it('rejects a file with wrong version or missing cards', () => {
    expect(validateFeedFile({ version: 2, cards: [] }).ok).toBe(false);
    expect(validateFeedFile({ version: 1 }).ok).toBe(false);
  });
});
