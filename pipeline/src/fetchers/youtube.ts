// Videa z kurátorských YouTube kanálů přes oficiální YouTube Data API v3 (RSS /feeds/videos.xml zakazuje robots.txt).
// Potřebuje volitelný klíč YOUTUBE_API_KEY; bez něj se video zdroje přeskočí s jasnou hláškou.
// Spotřeba kvóty: channels.list 1 + playlistItems.list 1 + videos.list 1 = 3 jednotky na kanál a běh (limit 10 000/den).
// Videa se nikdy nestahují – karta jen vloží oficiální přehrávač.
import { fetchText, type FetchOptions } from '../http';
import type { RawItem } from './types';

const API = 'https://www.googleapis.com/youtube/v3';
/** Delší videa se do krátkého feedu nehodí. */
export const MAX_VIDEO_SEC = 15 * 60;

export class MissingYoutubeKeyError extends Error {
  constructor() {
    super('Chybí YOUTUBE_API_KEY – video zdroje přeskakuji (volitelné, viz README).');
    this.name = 'MissingYoutubeKeyError';
  }
}

/** ISO 8601 délka (PT1H2M3S) → sekundy. */
export function parseIsoDuration(d: string): number {
  const m = d.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  const [, D, H, M, S] = m.map((x) => Number(x ?? 0));
  return D * 86400 + H * 3600 + M * 60 + S;
}

export function channelIdFrom(url: string): string {
  const m = url.match(/(UC[\w-]{22})/);
  if (!m) throw new Error(`Neplatné ID YouTube kanálu: ${url}`);
  return m[1];
}

interface VideoJson {
  items?: Array<{
    id: string;
    snippet?: { title?: string; description?: string; publishedAt?: string; channelTitle?: string; liveBroadcastContent?: string };
    contentDetails?: { duration?: string };
    status?: { embeddable?: boolean };
  }>;
}

/** Převod odpovědi videos.list na položky (vyřadí živé přenosy, nevložitelná a příliš dlouhá videa). */
export function parseVideos(json: string, sourceId: string): RawItem[] {
  const data = JSON.parse(json) as VideoJson;
  const out: RawItem[] = [];
  for (const v of data.items ?? []) {
    const sn = v.snippet ?? {};
    const dur = parseIsoDuration(v.contentDetails?.duration ?? '');
    if (!sn.title || dur <= 0 || dur > MAX_VIDEO_SEC) continue;
    if (sn.liveBroadcastContent && sn.liveBroadcastContent !== 'none') continue;
    if (v.status && v.status.embeddable === false) continue;
    out.push({
      sourceId,
      title: sn.title,
      url: `https://www.youtube.com/watch?v=${v.id}`,
      publishedAt: sn.publishedAt ?? null,
      summary: (sn.description ?? '').slice(0, 5000),
      videoId: v.id,
      videoDurationSec: dur,
      channelName: sn.channelTitle,
    });
  }
  return out;
}

export async function fetchYoutubeChannel(url: string, sourceId: string, http: FetchOptions, apiKey: string | undefined): Promise<RawItem[]> {
  if (!apiKey) throw new MissingYoutubeKeyError();
  const o: FetchOptions = { ...http, respectRobots: false, headers: { 'x-goog-api-key': apiKey } };
  const ch = JSON.parse(await fetchText(`${API}/channels?part=contentDetails&id=${channelIdFrom(url)}`, o)) as {
    items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }>;
  };
  const uploads = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) return [];
  const pl = JSON.parse(await fetchText(`${API}/playlistItems?part=contentDetails&maxResults=8&playlistId=${uploads}`, o)) as {
    items?: Array<{ contentDetails?: { videoId?: string } }>;
  };
  const ids = (pl.items ?? []).map((i) => i.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return [];
  return parseVideos(await fetchText(`${API}/videos?part=snippet,contentDetails,status&id=${ids.join(',')}`, o), sourceId);
}
