// Kanonická URL, podobnost titulků a shlukování článků o stejné události.
import type { RawItem } from './fetchers/types';

const TRACKING = /^(utm_.*|fbclid|gclid|ref|ref_src|mc_cid|mc_eid)$/i;

export function canonicalUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return url.trim();
  }
  u.protocol = 'https:';
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  if (u.port === '443' || u.port === '80') u.port = '';
  const keep: [string, string][] = [];
  for (const [k, v] of u.searchParams) if (!TRACKING.test(k)) keep.push([k, v]);
  keep.sort((a, b) => a[0].localeCompare(b[0]));
  u.search = '';
  for (const [k, v] of keep) u.searchParams.append(k, v);
  let out = u.toString();
  // koncové lomítko pryč (i před query)
  out = out.replace(/\/(?=(\?|$))/, '');
  return out;
}

function normTitle(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function trigrams(s: string): Set<string> {
  const t = ` ${s} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= t.length; i++) out.add(t.slice(i, i + 3));
  return out;
}

export function titleSimilarity(a: string, b: string): number {
  const A = trigrams(normTitle(a));
  const B = trigrams(normTitle(b));
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const g of A) if (B.has(g)) inter++;
  return inter / (A.size + B.size - inter);
}

export interface Cluster {
  key: string;
  items: RawItem[];
}

const WINDOW_MS = 48 * 3600_000;

function withinWindow(a: RawItem, b: RawItem): boolean {
  if (!a.publishedAt || !b.publishedAt) return true;
  return Math.abs(Date.parse(a.publishedAt) - Date.parse(b.publishedAt)) <= WINDOW_MS;
}

export function clusterItems(items: RawItem[], threshold = 0.55): Cluster[] {
  const clusters: Cluster[] = [];
  for (const it of items) {
    const canon = canonicalUrl(it.url);
    const hit = clusters.find((c) =>
      c.items.some(
        (m) => canonicalUrl(m.url) === canon || (titleSimilarity(m.title, it.title) >= threshold && withinWindow(m, it)),
      ),
    );
    if (hit) hit.items.push(it);
    else clusters.push({ key: canon, items: [it] });
  }
  return clusters;
}
