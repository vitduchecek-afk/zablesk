// Hacker News přes Algolia (JSON), filtr minPoints.
import type { RawItem } from './types';

export function parseHn(json: string, sourceId: string, minPoints = 0): RawItem[] {
  const data = JSON.parse(json) as { hits?: Array<Record<string, unknown>> };
  const out: RawItem[] = [];
  for (const h of data.hits ?? []) {
    const points = typeof h.points === 'number' ? h.points : 0;
    const title = typeof h.title === 'string' ? h.title.trim() : '';
    if (!title || points < minPoints) continue;
    const url = typeof h.url === 'string' && h.url ? h.url : `https://news.ycombinator.com/item?id=${String(h.objectID)}`;
    const created = typeof h.created_at === 'string' ? Date.parse(h.created_at) : NaN;
    out.push({
      sourceId,
      title,
      url,
      publishedAt: Number.isNaN(created) ? null : new Date(created).toISOString(),
      summary: `${title} (Hacker News, ${points} bodů)`,
    });
  }
  return out;
}
