import { describe, expect, it } from 'vitest';
import type { CardSource, SourceTier } from '@zablesk/shared';
import { assignVerification, registrableDomain } from '../src/label';
import { computeWow } from '../src/wow';

const s = (url: string, tier: SourceTier): CardSource => ({ name: 'n', url, tier, publishedAt: null });

describe('assignVerification', () => {
  it('official vyhrává', () => expect(assignVerification([s('https://a.com/1', 'general'), s('https://openai.com/x', 'official')])).toBe('OFFICIAL'));
  it('trusted', () => expect(assignVerification([s('https://ct24.ceskatelevize.cz/x', 'trusted')])).toBe('TRUSTED'));
  it('MULTI: dvě nezávislé domény', () => expect(assignVerification([s('https://a.com/1', 'general'), s('https://b.org/2', 'general')])).toBe('MULTI'));
  it('syndikované kopie na stejné doméně nejsou MULTI', () => {
    expect(assignVerification([s('https://news.a.com/1', 'general'), s('https://www.a.com/2', 'general')])).toBe('UNVERIFIED');
    expect(assignVerification([s('https://x.co.uk/1', 'general'), s('https://y.x.co.uk/2', 'general')])).toBe('UNVERIFIED');
  });
  it('co.uk se počítá jako tři labely', () => {
    expect(registrableDomain('https://www.bbc.co.uk/n')).toBe('bbc.co.uk');
    expect(registrableDomain('https://a.bbc.co.uk/n')).toBe('bbc.co.uk');
    expect(assignVerification([s('https://a.co.uk/1', 'general'), s('https://b.co.uk/2', 'general')])).toBe('MULTI');
  });
  it('REFERENCE: jen referenční zdroj', () => expect(assignVerification([s('https://cs.wikipedia.org/wiki/X', 'reference')])).toBe('REFERENCE'));
  it('UNVERIFIED: jeden obecný zdroj nebo nic', () => {
    expect(assignVerification([s('https://a.com/1', 'general')])).toBe('UNVERIFIED');
    expect(assignVerification([])).toBe('UNVERIFIED');
  });
});

describe('computeWow', () => {
  it('faktory a ořez 0-1', () => {
    expect(computeWow(0.8, 'OFFICIAL')).toBe(0.8);
    expect(computeWow(0.8, 'TRUSTED')).toBe(0.8);
    expect(computeWow(1, 'MULTI')).toBe(0.95);
    expect(computeWow(1, 'REFERENCE')).toBe(0.9);
    expect(computeWow(0.8, 'UNVERIFIED')).toBe(0.4);
    expect(computeWow(5, 'OFFICIAL')).toBe(1);
    expect(computeWow(-1, 'OFFICIAL')).toBe(0);
  });
});
