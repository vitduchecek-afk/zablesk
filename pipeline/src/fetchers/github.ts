// GitHub releases přes oficiální REST API (api.github.com). Atom feed /releases.atom zakazuje robots.txt,
// proto používáme API, které GitHub pro programový přístup výslovně nabízí (bez klíče 60 požadavků/h).
import type { RawItem } from './types';

export function parseGithubReleases(json: string, sourceId: string, repoLabel: string): RawItem[] {
  const data = JSON.parse(json) as Array<Record<string, unknown>>;
  if (!Array.isArray(data)) return [];
  const out: RawItem[] = [];
  for (const r of data) {
    if (r.draft === true || r.prerelease === true) continue;
    const url = typeof r.html_url === 'string' ? r.html_url : '';
    const tag = typeof r.tag_name === 'string' ? r.tag_name : '';
    const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : tag;
    if (!url || !name) continue;
    const body = typeof r.body === 'string' ? r.body : '';
    const published = typeof r.published_at === 'string' ? r.published_at : null;
    out.push({
      sourceId,
      title: `${repoLabel} ${name}`.trim(),
      url,
      publishedAt: published,
      summary: body.slice(0, 6000),
    });
  }
  return out;
}

/** https://github.com/owner/repo nebo owner/repo → https://api.github.com/repos/owner/repo/releases?per_page=5 */
export function githubApiUrl(url: string): { api: string; label: string } {
  const m = url.match(/github\.com\/([^/]+)\/([^/?#]+)/) ?? url.match(/^([^/]+)\/([^/]+)$/);
  if (!m) throw new Error(`Neplatný GitHub repozitář: ${url}`);
  return { api: `https://api.github.com/repos/${m[1]}/${m[2]}/releases?per_page=5`, label: m[2] };
}
