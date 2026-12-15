import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateFeedFile, type Card } from '@zablesk/shared';
import { publishFeed } from '../src/publish';
import { emptyState, loadState, saveState } from '../src/state';

const card = (i: number, over: Partial<Card> = {}): Card => ({
  id: `tech-${i}`, type: 'text', topic: 'tech', tags: [], hook: 'Hook', body: 'Tělo karty.', whyItMatters: 'Proč.', sayIt: 'Řekni.', recap: 'Připomínka.',
  publishedAt: new Date(Date.UTC(2026, 10, 1) + i * 3600_000).toISOString(), firstSeenAt: '2026-12-01T00:00:00Z', verifiedAt: '2026-12-01T00:00:00Z',
  verification: 'OFFICIAL', sources: [{ name: 'Z', url: 'https://a.com/' + i, tier: 'official', publishedAt: null }],
  claims: [{ text: 'x', status: 'supported' }], freshnessHalfLifeHours: null, wowScore: 0.5, lang: 'cs', ...over,
});

describe('publish', () => {
  it('feed projde validateFeedFile bez zamítnutých karet', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'zfeed-'));
    await publishFeed({ feedDir: dir, existing: [], upsert: [card(1), card(2)], removeIds: [], lang: 'cs', now: new Date(), dryRun: false });
    const v = validateFeedFile(JSON.parse(await readFile(path.join(dir, 'cards.json'), 'utf8')));
    expect(v.ok && v.rejected.length).toBe(0);
    expect(v.ok && v.feed.cards.map((c) => c.id)).toEqual(['tech-2', 'tech-1']);
  });
  it('dry-run nic nezapíše', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'zfeed-'));
    await publishFeed({ feedDir: dir, existing: [], upsert: [card(1)], removeIds: [], lang: 'cs', now: new Date(), dryRun: true });
    expect(await readdir(dir)).toEqual([]);
  });
  it('nad 500 karet: nejstarší do archivu podle měsíce, odstranění funguje', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'zfeed-'));
    const many = Array.from({ length: 505 }, (_, i) => card(i));
    const r = await publishFeed({ feedDir: dir, existing: [], upsert: many, removeIds: ['tech-504'], lang: 'cs', now: new Date(), dryRun: false });
    expect(r.feed.cards).toHaveLength(500);
    expect(r.feed.cards.some((c) => c.id === 'tech-504')).toBe(false);
    expect(r.archivedCount).toBe(4);
    const arch = JSON.parse(await readFile(path.join(dir, 'cards-archive', '2026-11.json'), 'utf8'));
    expect(arch.cards).toHaveLength(4);
  });
  it('neplatná karta shodí publikaci', async () => {
    await expect(publishFeed({ feedDir: os.tmpdir(), existing: [], upsert: [card(1, { hook: '' })], removeIds: [], lang: 'cs', now: new Date(), dryRun: true })).rejects.toThrow();
  });
});

describe('state', () => {
  it('uloží a načte; nový den vynuluje počítadla', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'zstate-'));
    const f = path.join(dir, 'state', 'state.json');
    const s = emptyState(new Date('2026-12-15T10:00:00Z'));
    s.daily.calls = 5;
    await saveState(f, s);
    expect((await loadState(f, new Date('2026-12-15T20:00:00Z'))).daily.calls).toBe(5);
    expect((await loadState(f, new Date('2026-12-16T01:00:00Z'))).daily.calls).toBe(0);
  });
});
