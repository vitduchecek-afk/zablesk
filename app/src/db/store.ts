// Načítání a ukládání stavu: karty (seed / cache / vzdálený feed), nastavení, stav feed enginu, statistiky.
import { validateFeedFile, type Card, type Topic } from '@zablesk/shared';
import seedJson from '../../../seed/cards.json';
import { DEFAULT_FEED_URL } from '../config/appConfig';
import type { FeedItem, FeedState, ItemKind } from '../feed/compose';
import { emptyState } from '../feed/engine';
import { feedConfig } from '../feed/feedConfig';
import { kvGet, kvSet, type ZableskDb } from './db';

// ---------- Nastavení ----------
export interface SourceRule {
  domain: string;
  rule: 'trusted' | 'blocked';
}

export interface GuardSettings {
  enabled: boolean;
  remindAfterMin: number;
  dailyLimitMin: number | null;
}

export interface Settings {
  onboarded: boolean;
  selectedTopics: Topic[];
  hiddenTopics: Topic[];
  showUnverified: boolean;
  feedUrl: string;
  sourceRules: SourceRule[];
  guard: GuardSettings;
}

export const defaultSettings = (): Settings => ({
  onboarded: false,
  selectedTopics: [],
  hiddenTopics: [],
  showUnverified: false,
  feedUrl: DEFAULT_FEED_URL,
  sourceRules: [],
  guard: { enabled: false, remindAfterMin: 30, dailyLimitMin: null },
});

export async function loadSettings(d: ZableskDb, defaultUrl: string = DEFAULT_FEED_URL): Promise<Settings> {
  const s = { ...defaultSettings(), ...(await kvGet<Partial<Settings>>(d, 'settings', {})) };
  // Prázdná adresa = výchozí. Starší sestavení bez adresy si ji uložilo prázdnou.
  return { ...s, feedUrl: s.feedUrl || defaultUrl };
}

export async function saveSettings(d: ZableskDb, s: Settings): Promise<void> {
  await kvSet(d, 'settings', s);
}

// ---------- Karty ----------
/** Seed je přibalený v aplikaci, takže první karta je k dispozici i bez sítě. */
export function seedCards(): Card[] {
  const r = validateFeedFile(seedJson);
  return r.ok ? r.feed.cards : [];
}

export async function loadInitialCards(d: ZableskDb): Promise<Card[]> {
  const count = await d.cards.count();
  if (count === 0) {
    const seed = seedCards();
    await d.cards.bulkPut(seed);
    return seed;
  }
  return d.cards.toArray();
}

const RECHECK_WINDOW_MS = 48 * 3_600_000;

/**
 * Stáhne publikovaný feed, zvaliduje ho a sloučí s lokální cache.
 * Čerstvé karty (< 48 h), které z feedu zmizely, pipeline stáhla – smažou se (kromě uložených).
 */
export async function syncRemoteFeed(
  d: ZableskDb, url: string, now: number, fetchFn: typeof fetch = fetch,
): Promise<{ status: 'ok' | 'not-modified' | 'skipped' | 'error'; added: number; updated: number; removed: number; message?: string }> {
  const none = { added: 0, updated: 0, removed: 0 };
  if (!url) return { status: 'skipped', ...none };
  try {
    const etag = await kvGet<string | null>(d, `etag:${url}`, null);
    const res = await fetchFn(url, { headers: etag ? { 'If-None-Match': etag } : {}, cache: 'no-cache' });
    if (res.status === 304) return { status: 'not-modified', ...none };
    if (!res.ok) return { status: 'error', ...none, message: `Feed vrátil HTTP ${res.status}` };
    const parsed = validateFeedFile(await res.json());
    if (!parsed.ok) return { status: 'error', ...none, message: parsed.errors.join('; ') };

    const remote = parsed.feed.cards;
    const remoteIds = new Set(remote.map((c) => c.id));
    const local = await d.cards.toArray();
    const localIds = new Set(local.map((c) => c.id));
    const savedIds = new Set((await d.saved.toArray()).map((s) => s.cardId));
    const seedIds = new Set(seedCards().map((c) => c.id));

    const toRemove = local
      .filter((c) => !remoteIds.has(c.id) && !seedIds.has(c.id) && !savedIds.has(c.id))
      .filter((c) => now - Date.parse(c.publishedAt) < RECHECK_WINDOW_MS)
      .map((c) => c.id);

    await d.transaction('rw', d.cards, d.kv, async () => {
      await d.cards.bulkPut(remote);
      await d.cards.bulkDelete(toRemove);
      const newTag = res.headers.get('ETag');
      if (newTag) await kvSet(d, `etag:${url}`, newTag);
      await kvSet(d, 'lastSyncAt', now);
    });
    const added = remote.filter((c) => !localIds.has(c.id)).length;
    return { status: 'ok', added, updated: remote.length - added, removed: toRemove.length };
  } catch (e) {
    return { status: 'error', ...none, message: e instanceof Error ? e.message : String(e) };
  }
}

// ---------- Stav feed enginu a fronta ----------
interface StoredFeedState extends Omit<FeedState, 'recent' | 'hiddenTopics' | 'showUnverified'> {
  recent: { id: string; kind: ItemKind }[];
}

export interface StoredQueue {
  items: { id: string; kind: ItemKind }[];
  active: number;
}

export async function loadFeedState(d: ZableskDb, cardsById: Map<string, Card>): Promise<FeedState> {
  const s = await kvGet<StoredFeedState | null>(d, 'feedState', null);
  if (!s) return emptyState();
  return {
    ...emptyState(),
    ...s,
    recent: s.recent.flatMap((r) => (cardsById.has(r.id) ? [{ card: cardsById.get(r.id)!, kind: r.kind }] : [])),
  };
}

export async function saveFeedState(d: ZableskDb, s: FeedState): Promise<void> {
  const { recent, hiddenTopics: _h, showUnverified: _u, ...rest } = s;
  void _h; void _u;
  await kvSet<StoredFeedState>(d, 'feedState', { ...rest, recent: recent.map((r) => ({ id: r.card.id, kind: r.kind })) });
}

export async function loadQueue(d: ZableskDb, cardsById: Map<string, Card>): Promise<{ items: FeedItem[]; active: number } | null> {
  const q = await kvGet<StoredQueue | null>(d, 'queue', null);
  if (!q) return null;
  const items = q.items.flatMap((i) => (cardsById.has(i.id) ? [{ card: cardsById.get(i.id)!, kind: i.kind }] : []));
  if (items.length === 0) return null;
  return { items, active: Math.min(q.active, items.length - 1) };
}

export async function saveQueue(d: ZableskDb, items: FeedItem[], active: number): Promise<void> {
  // Ukládáme okno kolem aktuální karty, ne celou historii relace.
  const start = Math.max(0, active - 3);
  await kvSet<StoredQueue>(d, 'queue', {
    items: items.slice(start, active + 15).map((i) => ({ id: i.card.id, kind: i.kind })),
    active: active - start,
  });
}

// ---------- Statistiky (jen lokálně) ----------
export function localDayKey(ts: number): string {
  const dt = new Date(ts);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function startOfLocalDay(ts: number): number {
  const dt = new Date(ts);
  dt.setHours(0, 0, 0, 0);
  return dt.getTime();
}

/** „Dnes ses dozvěděl: N věcí“ – různé karty dnes přečtené s ratio > 0,3. */
export async function learnedToday(d: ZableskDb, now: number): Promise<number> {
  const rows = await d.views.where('ts').aboveOrEqual(startOfLocalDay(now)).toArray();
  return new Set(rows.filter((r) => r.ratio > feedConfig.streakMinRatio).map((r) => r.cardId)).size;
}

/** Denní série: po sobě jdoucí dny s ≥ 5 kartami (ratio > 0,3). Dnešek se počítá, jakmile je splněn. */
export async function currentStreak(d: ZableskDb, now: number): Promise<number> {
  const since = startOfLocalDay(now) - 400 * 86_400_000;
  const rows = await d.views.where('ts').aboveOrEqual(since).toArray();
  const perDay = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.ratio <= feedConfig.streakMinRatio) continue;
    const k = localDayKey(r.ts);
    if (!perDay.has(k)) perDay.set(k, new Set());
    perDay.get(k)!.add(r.cardId);
  }
  const ok = (ts: number) => (perDay.get(localDayKey(ts))?.size ?? 0) >= feedConfig.streakMinCards;
  let day = startOfLocalDay(now);
  if (!ok(day)) day -= 86_400_000; // dnešek ještě běží – série se nepřerušila
  let streak = 0;
  while (ok(day + 12 * 3_600_000)) {
    streak++;
    day -= 86_400_000;
  }
  return streak;
}

/** „Co ti utkvělo tento týden“: karty s nejvyšším S za 7 dní. */
export async function stuckThisWeek(d: ZableskDb, now: number, limit = 10): Promise<{ cardId: string; S: number }[]> {
  const rows = await d.views.where('ts').aboveOrEqual(now - 7 * 86_400_000).toArray();
  const best = new Map<string, number>();
  for (const r of rows) best.set(r.cardId, Math.max(best.get(r.cardId) ?? -Infinity, r.S));
  return [...best.entries()]
    .filter(([, S]) => S >= 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([cardId, S]) => ({ cardId, S }));
}

// ---------- Export a smazání ----------
export async function exportAll(d: ZableskDb): Promise<string> {
  const [views, saved, kv] = await Promise.all([d.views.toArray(), d.saved.toArray(), d.kv.toArray()]);
  return JSON.stringify({ exportedAt: new Date().toISOString(), app: 'zablesk', views, saved, kv }, null, 2);
}

export async function wipeAll(d: ZableskDb): Promise<void> {
  await d.transaction('rw', [d.cards, d.views, d.saved, d.kv], async () => {
    await Promise.all([d.cards.clear(), d.views.clear(), d.saved.clear(), d.kv.clear()]);
  });
}
