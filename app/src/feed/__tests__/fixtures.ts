import type { Card, Topic, Verification } from '@zablesk/shared';

let n = 0;
export function card(over: Partial<Card> = {}): Card {
  n += 1;
  return {
    id: `card-${n}`,
    type: 'text',
    topic: 'history',
    tags: [],
    hook: 'Krátký háček o pár slovech',
    body: 'Tělo karty má zhruba dvacet slov, aby se dalo spočítat očekávané zdržení a nic dalšího neřešit v tomto testu vůbec.',
    whyItMatters: 'Protože to je důležité.',
    sayIt: 'Řekni to takhle.',
    recap: 'Krátká připomínka.',
    publishedAt: '2026-12-01T00:00:00Z',
    firstSeenAt: '2026-12-01T00:00:00Z',
    verifiedAt: '2026-12-01T00:00:00Z',
    verification: 'TRUSTED',
    sources: [{ name: 'Zdroj', url: `https://example${n % 7}.org/${n}`, tier: 'trusted', publishedAt: null }],
    claims: [],
    freshnessHalfLifeHours: null,
    wowScore: 0.2,
    lang: 'cs',
    ...over,
  };
}

export function many(count: number, topic: Topic, over: Partial<Card> = {}): Card[] {
  return Array.from({ length: count }, () => card({ topic, ...over }));
}

export function verified(v: Verification): Partial<Card> {
  return { verification: v };
}
