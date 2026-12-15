import { describe, expect, it } from 'vitest';
import { channelIdFrom, fetchYoutubeChannel, MissingYoutubeKeyError, parseIsoDuration, parseVideos } from '../src/fetchers/youtube';

describe('youtube data api', () => {
  it('parses ISO 8601 durations', () => {
    expect(parseIsoDuration('PT1M5S')).toBe(65);
    expect(parseIsoDuration('PT1H')).toBe(3600);
    expect(parseIsoDuration('P0D')).toBe(0);
  });
  it('extracts the channel id', () => {
    expect(channelIdFrom('https://www.youtube.com/channel/UCYO_jab_esuFRV4b17AJtAw')).toBe('UCYO_jab_esuFRV4b17AJtAw');
  });
  it('keeps short embeddable videos and drops long, live and non-embeddable ones', () => {
    const json = JSON.stringify({ items: [
      { id: 'aaaaaaaaaaa', snippet: { title: 'Krátké', description: 'Popis', publishedAt: '2026-12-14T10:00:00Z', channelTitle: 'K', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT8M' }, status: { embeddable: true } },
      { id: 'bbbbbbbbbbb', snippet: { title: 'Dlouhé' }, contentDetails: { duration: 'PT1H' } },
      { id: 'ccccccccccc', snippet: { title: 'Živě', liveBroadcastContent: 'live' }, contentDetails: { duration: 'PT5M' } },
      { id: 'ddddddddddd', snippet: { title: 'Zakázané' }, contentDetails: { duration: 'PT5M' }, status: { embeddable: false } },
    ] });
    const items = parseVideos(json, 'yt');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ videoId: 'aaaaaaaaaaa', videoDurationSec: 480, channelName: 'K', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' });
  });
  it('without a key it fails with a clear, skippable error', async () => {
    await expect(fetchYoutubeChannel('UCYO_jab_esuFRV4b17AJtAw', 'yt', {}, undefined)).rejects.toBeInstanceOf(MissingYoutubeKeyError);
  });
  it('sends the key in a header, never in the URL', async () => {
    const urls: string[] = [];
    const headers: Record<string, string>[] = [];
    const fetch = (async (u: string, init: { headers: Record<string, string> }) => {
      urls.push(u); headers.push(init.headers);
      if (u.includes('/channels')) return new Response(JSON.stringify({ items: [{ contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] }));
      if (u.includes('/playlistItems')) return new Response(JSON.stringify({ items: [{ contentDetails: { videoId: 'aaaaaaaaaaa' } }] }));
      return new Response(JSON.stringify({ items: [] }));
    }) as never;
    await fetchYoutubeChannel('UCYO_jab_esuFRV4b17AJtAw', 'yt', { fetch }, 'SECRET');
    expect(urls.every((u) => !u.includes('SECRET'))).toBe(true);
    expect(headers.every((h) => h['x-goog-api-key'] === 'SECRET')).toBe(true);
  });
});
