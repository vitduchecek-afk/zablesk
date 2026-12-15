// HTML changelog / news stránka: nadpisy s odkazy (best effort).
import { parseHTML } from 'linkedom';
import type { RawItem } from './types';

export function parseChangelog(html: string, baseUrl: string, sourceId: string, max = 30): RawItem[] {
  const { document } = parseHTML(html);
  const out: RawItem[] = [];
  const seen = new Set<string>();
  for (const h of Array.from(document.querySelectorAll('h1, h2, h3, h4')) as Element[]) {
    const a = h.querySelector('a[href]') ?? (h.closest('a[href]') as Element | null);
    const title = (h.textContent ?? '').replace(/\s+/g, ' ').trim();
    const href = a?.getAttribute('href');
    if (!title || !href || href.startsWith('#') || /^(javascript|mailto):/i.test(href)) continue;
    let url: string;
    try {
      url = new URL(href, baseUrl).toString();
    } catch {
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    const next = h.nextElementSibling?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    out.push({ sourceId, title, url, publishedAt: null, summary: next.slice(0, 500) });
    if (out.length >= max) break;
  }
  return out;
}
