// Wikipedie "On this day" (selected). URL šablona obsahuje {MM} a {DD}.
import type { RawItem } from './types';
import { stripHtml } from './types';

export function wikipediaUrl(template: string, date: Date): string {
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return template.replace('{MM}', mm).replace('{DD}', dd);
}

export function parseOnThisDay(json: string, sourceId: string): RawItem[] {
  const data = JSON.parse(json) as { selected?: Array<any> };
  const out: RawItem[] = [];
  for (const ev of data.selected ?? []) {
    const page = Array.isArray(ev.pages) ? ev.pages[0] : undefined;
    const url: unknown = page?.content_urls?.desktop?.page;
    if (typeof url !== 'string') continue;
    const text = stripHtml(String(ev.text ?? ''));
    const extract = stripHtml(String(page?.extract ?? ''));
    out.push({
      sourceId,
      title: String(page?.title ?? text).slice(0, 200),
      url,
      publishedAt: null,
      summary: `${ev.year ?? ''}: ${text} ${extract}`.trim().slice(0, 2000),
    });
  }
  return out;
}
