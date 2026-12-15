import type { Source } from '../sources';
import { fetchText, type FetchOptions } from '../http';
import { parseFeed } from './rss';
import { parseHn } from './hn';
import { parseOnThisDay, wikipediaUrl } from './wikipedia';
import { parseChangelog } from './changelog';
import type { RawItem } from './types';

export type { RawItem } from './types';

export async function fetchSource(source: Source, http: FetchOptions, today: Date = new Date()): Promise<RawItem[]> {
  switch (source.type) {
    case 'rss':
    case 'atom':
    case 'youtube-rss':
      return parseFeed(await fetchText(source.url, http), source.id);
    case 'hn-algolia':
      return parseHn(await fetchText(source.url, http), source.id, source.minPoints ?? 0);
    case 'wikipedia-onthisday':
      return parseOnThisDay(await fetchText(wikipediaUrl(source.url, today), http), source.id);
    case 'html-changelog':
      return parseChangelog(await fetchText(source.url, http), source.url, source.id);
  }
}
