export interface RawItem {
  sourceId: string;
  title: string;
  url: string;
  publishedAt: string | null;
  summary: string;
  videoId?: string;
  videoDurationSec?: number;
  channelName?: string;
}

export function stripHtml(s: string): string {
  return s
    .replace(/<\/?(b|i|em|strong|a|span|code|u|small|mark)(\s[^>]*)?>/gi, '')
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function toIso(s: unknown): string | null {
  if (typeof s !== 'string' || !s.trim()) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
