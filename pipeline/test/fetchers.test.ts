import { describe, expect, it } from 'vitest';
import { parseFeed } from '../src/fetchers/rss';
import { parseHn } from '../src/fetchers/hn';
import { parseOnThisDay, wikipediaUrl } from '../src/fetchers/wikipedia';
import { parseChangelog } from '../src/fetchers/changelog';
import { fixture } from './helpers';

describe('fetchery', () => {
  it('RSS 2.0', () => {
    const items = parseFeed(fixture('rss2.xml'), 's');
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ sourceId: 's', title: 'Nový model Alfa vydán', publishedAt: '2026-12-14T10:00:00.000Z' });
    expect(items[0].summary).toContain('Firma vydala model Alfa.');
    expect(items[0].summary).not.toContain('<');
  });
  it('Atom', () => {
    const items = parseFeed(fixture('atom.xml'), 's');
    expect(items.map((i) => i.url)).toEqual([
      'https://github.com/org/repo/releases/tag/v2.1.0',
      'https://github.com/org/repo/releases/tag/v2.0.9',
    ]);
    expect(items[0].summary).toBe('Přidána podpora pluginů.');
    expect(items[1].publishedAt).toBe('2026-12-10T08:00:00.000Z');
  });
  it('YouTube RSS: videoId a media:description', () => {
    const [v] = parseFeed(fixture('youtube.xml'), 'yt');
    expect(v.videoId).toBe('abc123XYZ_-');
    expect(v.summary).toContain('Vysvětlení fungování');
    expect(v.url).toBe('https://www.youtube.com/watch?v=abc123XYZ_-');
  });
  it('nesmyslný XML formát = chyba', () => {
    expect(() => parseFeed('<html></html>', 's')).toThrow();
  });
  it('HN: filtr minPoints a fallback URL', () => {
    const items = parseHn(fixture('hn.json'), 'hn', 100);
    expect(items.map((i) => i.title)).toEqual(['Show HN: Rychlý nástroj', 'Ask HN: Něco']);
    expect(items[1].url).toBe('https://news.ycombinator.com/item?id=1002');
  });
  it('Wikipedie on this day: šablona URL a události', () => {
    expect(wikipediaUrl('https://x/{MM}/{DD}', new Date('2026-03-07T10:00:00Z'))).toBe('https://x/03/07');
    const items = parseOnThisDay(fixture('onthisday.json'), 'w');
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe('https://cs.wikipedia.org/wiki/Tramvaj');
    expect(items[0].summary).toContain('1891');
    expect(items[0].summary).toContain('kolejové vozidlo');
  });
  it('changelog: nadpisy s odkazy, relativní URL, bez kotev', () => {
    const items = parseChangelog(fixture('changelog.html'), 'https://example.com/news', 'c');
    expect(items.map((i) => i.url)).toEqual(['https://example.com/news/model-x', 'https://example.com/news/api-update']);
    expect(items[0].summary).toBe('Dec 12, 2026');
  });
});

describe('rss 1.0 / rdf', () => {
  it('parses RDF items (Nature)', async () => {
    const { parseFeed } = await import('../src/fetchers/rss');
    const xml = `<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <channel rdf:about="x"><title>Nature</title></channel>
      <item rdf:about="https://www.nature.com/articles/a1"><title>Nový objev</title><link>https://www.nature.com/articles/a1</link><description>Popis objevu</description><dc:date>2026-12-14</dc:date></item>
      <item rdf:about="https://www.nature.com/articles/a2"><title>Druhý</title><link>https://www.nature.com/articles/a2</link></item>
    </rdf:RDF>`;
    const items = parseFeed(xml, 'nature');
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ title: 'Nový objev', url: 'https://www.nature.com/articles/a1', summary: 'Popis objevu' });
    expect(items[0].publishedAt).toMatch(/^2026-12-14/);
  });
});
