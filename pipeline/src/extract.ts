// Extrakce čitelného textu z HTML (jen v paměti, nikdy se nepublikuje).
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';

export const MAX_TEXT = 12000;

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

export function extractText(html: string, url: string): string {
  let text = '';
  try {
    const { document } = parseHTML(html);
    try {
      // base pro relativní odkazy
      const base = document.createElement('base');
      base.setAttribute('href', url);
      document.head?.appendChild(base);
    } catch {
      /* ignore */
    }
    const article = new Readability(document as unknown as Document).parse();
    text = collapse(article?.textContent ?? '');
  } catch {
    text = '';
  }
  if (text.length < 200) {
    try {
      const { document } = parseHTML(html);
      document.querySelectorAll('script, style, noscript, nav, footer').forEach((n: Element) => n.remove());
      const body = collapse(document.body?.textContent ?? document.documentElement?.textContent ?? '');
      if (body.length > text.length) text = body;
    } catch {
      /* ignore */
    }
  }
  return text.slice(0, MAX_TEXT);
}
