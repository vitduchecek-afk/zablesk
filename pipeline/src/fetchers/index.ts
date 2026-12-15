import type { Source } from '../sources';
import { fetchText, type FetchOptions } from '../http';
import { parseFeed } from './rss';
import { parseHn } from './hn';
import { parseOnThisDay, wikipediaUrl } from './wikipedia';
import { parseChangelog } from './changelog';
import { githubApiUrl, parseGithubReleases } from './github';
import { fetchYoutubeChannel } from './youtube';
import type { RawItem } from './types';

export type { RawItem } from './types';

export async function fetchSource(source: Source, http: FetchOptions, today: Date = new Date()): Promise<RawItem[]> {
  switch (source.type) {
    case 'rss':
    case 'atom':
    case 'youtube-rss':
      return parseFeed(await fetchText(source.url, http), source.id);
    // Oficiální API (ne crawling): robots.txt je určený pro prohledávače webu, API mají vlastní podmínky použití,
    // které dodržujeme (popisný User-Agent, nízká frekvence, cache, backoff). Proto zde robots nekontrolujeme.
    case 'hn-algolia':
      return parseHn(await fetchText(source.url, { ...http, respectRobots: false }), source.id, source.minPoints ?? 0);
    case 'wikipedia-onthisday':
      return parseOnThisDay(await fetchText(wikipediaUrl(source.url, today), { ...http, respectRobots: false }), source.id);
    case 'youtube-api':
      return fetchYoutubeChannel(source.url, source.id, http, process.env.YOUTUBE_API_KEY?.trim() || undefined);
    case 'github-releases': {
      const { api, label } = githubApiUrl(source.url);
      return parseGithubReleases(await fetchText(api, { ...http, respectRobots: false }), source.id, label);
    }
    case 'html-changelog':
      return parseChangelog(await fetchText(source.url, http), source.url, source.id);
  }
}
