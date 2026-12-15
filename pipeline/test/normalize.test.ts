import { describe, expect, it } from 'vitest';
import { canonicalUrl, clusterItems, titleSimilarity } from '../src/normalize';
import { extractText, MAX_TEXT } from '../src/extract';
import { fixture } from './helpers';
import type { RawItem } from '../src/fetchers/types';

const item = (title: string, url: string, publishedAt: string | null = '2026-12-14T10:00:00Z', sourceId = 's'): RawItem => ({
  sourceId, title, url, publishedAt, summary: '',
});

describe('canonicalUrl', () => {
  it('https, host malými, bez utm/fbclid/gclid/ref, lomítka a fragmentu', () => {
    expect(canonicalUrl('http://Blog.Example.com/a/?utm_source=x&fbclid=1&gclid=2&ref=hn&id=5#top')).toBe('https://blog.example.com/a?id=5');
    expect(canonicalUrl('https://www.example.com/')).toBe('https://www.example.com');
  });
  it('www se zachovává; pořadí parametrů nerozhoduje', () => {
    expect(canonicalUrl('https://www.a.com/x?b=1&a=2')).toBe(canonicalUrl('https://www.a.com/x/?a=2&b=1'));
    expect(canonicalUrl('https://www.a.com/x')).not.toBe(canonicalUrl('https://a.com/x'));
  });
});

describe('titleSimilarity', () => {
  it('shodné = 1, podobné vysoké, odlišné nízké', () => {
    expect(titleSimilarity('OpenAI vydalo nový model', 'openai vydalo nový model!')).toBe(1);
    expect(titleSimilarity('OpenAI vydalo nový model GPT', 'OpenAI vydalo nový model')).toBeGreaterThan(0.55);
    expect(titleSimilarity('Recept na bábovku', 'Kvantové počítače v praxi')).toBeLessThan(0.2);
  });
});

describe('clusterItems', () => {
  it('stejná kanonická URL a podobné titulky do 48 h se spojí', () => {
    const cl = clusterItems([
      item('Model Alfa vydán', 'https://a.com/x?utm_source=1'),
      item('Jiná věc o počasí', 'https://b.com/p'),
      item('Model Alfa vydán dnes', 'https://c.com/y', '2026-12-14T20:00:00Z'),
      item('Něco úplně jiného', 'https://a.com/x/', '2026-12-14T11:00:00Z'),
    ]);
    expect(cl).toHaveLength(2);
    expect(cl[0].items).toHaveLength(3);
  });
  it('podobné titulky starší než 48 h se nespojí', () => {
    const cl = clusterItems([item('Model Alfa vydán', 'https://a.com/1', '2026-12-10T10:00:00Z'), item('Model Alfa vydán', 'https://b.com/2', '2026-12-14T10:00:00Z')]);
    expect(cl).toHaveLength(2);
  });
});

describe('extractText', () => {
  it('vytáhne článek a ořízne menu/patičku', () => {
    const t = extractText(fixture('article.html'), 'https://blog.example.com/alfa');
    expect(t).toContain('Firma Příklad dnes oznámila model Alfa');
    expect(t).not.toContain('Patička');
    expect(t).not.toMatch(/\s{2,}/);
  });
  it('fallback na body a limit délky', () => {
    const html = `<html><body><div>${'slovo '.repeat(5000)}</div></body></html>`;
    expect(extractText(html, 'https://x.com/').length).toBeLessThanOrEqual(MAX_TEXT);
    expect(extractText('<html><body>Krátký text</body></html>', 'https://x.com/')).toBe('Krátký text');
  });
});
