// RSS 2.0, Atom a YouTube RSS (yt:videoId + media:description).
import { XMLParser } from 'fast-xml-parser';
import type { RawItem } from './types';
import { stripHtml, toIso } from './types';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', processEntities: true });

function txt(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('#text' in o) return txt(o['#text']);
  }
  return '';
}
const arr = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function atomLink(link: unknown): string {
  const links = arr(link as Record<string, unknown> | string) as Array<Record<string, unknown> | string>;
  let fallback = '';
  for (const l of links) {
    if (typeof l === 'string') return l;
    const href = txt(l['@_href']);
    const rel = txt(l['@_rel']);
    if (!rel || rel === 'alternate') return href;
    fallback ||= href;
  }
  return fallback;
}

export function parseFeed(xml: string, sourceId: string, max = 50): RawItem[] {
  const doc = parser.parse(xml) as Record<string, any>;
  const out: RawItem[] = [];
  // RSS 2.0 (<rss><channel><item>) a RSS 1.0/RDF (<rdf:RDF><item>, např. Nature) mají stejné položky.
  const rdf = doc['rdf:RDF'];
  if (doc.rss?.channel || rdf) {
    const items = doc.rss?.channel ? doc.rss.channel.item : (rdf.item ?? rdf.channel?.item);
    for (const it of arr<any>(items)) {
      const url = txt(it.link).trim();
      const title = stripHtml(txt(it.title));
      if (!url || !title) continue;
      out.push({
        sourceId,
        title,
        url,
        publishedAt: toIso(txt(it.pubDate) || txt(it['dc:date'])),
        summary: stripHtml(txt(it['content:encoded']) || txt(it.description)).slice(0, 2000),
      });
    }
  } else if (doc.feed) {
    for (const e of arr<any>(doc.feed.entry)) {
      const url = atomLink(e.link).trim();
      const title = stripHtml(txt(e.title));
      if (!url || !title) continue;
      const videoId = txt(e['yt:videoId']).trim() || undefined;
      const mediaDesc = txt(e['media:group']?.['media:description']);
      const item: RawItem = {
        sourceId,
        title,
        url,
        publishedAt: toIso(txt(e.published) || txt(e.updated)),
        summary: stripHtml(mediaDesc || txt(e.content) || txt(e.summary)).slice(0, 2000),
      };
      if (videoId) item.videoId = videoId;
      out.push(item);
    }
  } else {
    throw new Error('Neznámý formát feedu (ani RSS, RDF, ani Atom)');
  }
  return out.slice(0, max);
}
