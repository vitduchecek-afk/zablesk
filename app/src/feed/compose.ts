// 5.5 Sestavení dávky 10 karet: 6 čerstvých, 2 opakování, 1 explorace, občas 1 „wow“.
// Čistá funkce: stejný vstup + stejný generátor náhody = stejná dávka (testovatelné).
import type { Card, Topic } from '@zablesk/shared';
import { TOPICS } from '@zablesk/shared';
import { decayed, relevance, topicKey, totalSamples, type AffinityMap } from './affinity';
import { applyDiversity } from './diversity';
import { feedConfig, type FeedConfig } from './feedConfig';
import { isDue, type RepeatEntry } from './repetition';

export type ItemKind = 'fresh' | 'repeat' | 'explore' | 'wow' | 'recycled';

export interface FeedItem {
  card: Card;
  kind: ItemKind;
}

export interface FeedState {
  affinity: AffinityMap;
  repeats: RepeatEntry[];
  /** cardId → kdy byla karta naposledy zobrazena (ms). */
  seen: Record<string, number>;
  /** Kolik karet už uživatel celkem prošel (pozice ve feedu). */
  viewIndex: number;
  /** Posledních pár zobrazených položek – kvůli diverzitě na hranici dávek. */
  recent: FeedItem[];
  hiddenTopics: Topic[];
  showUnverified: boolean;
}

const HOUR_MS = 3_600_000;

/** Explorace: začíná na 0,15 a s množstvím dat klesá, nikdy pod 0,05. */
export function explorationRate(samples: number, cfg: FeedConfig = feedConfig): number {
  const decayedRate = cfg.explorationStart * Math.exp(-samples / cfg.explorationDecaySamples);
  return Math.max(cfg.explorationMin, decayedRate);
}

export function freshnessBonus(card: Card, now: number, cfg: FeedConfig = feedConfig): number {
  if (!card.freshnessHalfLifeHours) return 0;
  const ageH = Math.max(0, (now - Date.parse(card.publishedAt)) / HOUR_MS);
  return cfg.freshnessWeight * Math.pow(0.5, ageH / card.freshnessHalfLifeHours);
}

export function freshScore(card: Card, a: AffinityMap, now: number, rng: () => number, cfg: FeedConfig = feedConfig): number {
  return (
    relevance(card, a, now, cfg) +
    freshnessBonus(card, now, cfg) +
    cfg.verificationBonus[card.verification] +
    cfg.noiseAmplitude * rng()
  );
}

function eligibleCards(pool: Card[], state: FeedState): Card[] {
  const hidden = new Set(state.hiddenTopics);
  return pool.filter((c) => !hidden.has(c.topic) && (state.showUnverified || c.verification !== 'UNVERIFIED'));
}

function insertAt<T>(arr: T[], item: T, index: number): void {
  arr.splice(Math.max(0, Math.min(arr.length, index)), 0, item);
}

export function composeBatch(
  pool: Card[], state: FeedState, now: number, rng: () => number, cfg: FeedConfig = feedConfig,
): FeedItem[] {
  // Když uživatel skryje úplně všechno, raději ukážeme cokoli, než aby feed skončil.
  let eligible = eligibleCards(pool, state);
  if (eligible.length === 0) eligible = pool.filter((c) => c.verification !== 'UNVERIFIED');
  if (eligible.length === 0) eligible = pool;
  if (eligible.length === 0) return [];

  const byId = new Map(eligible.map((c) => [c.id, c]));
  const used = new Set<string>();
  const take = (c: Card) => used.add(c.id);
  const size = cfg.batchSize;

  // 1) Splatná opakování (max 20 % dávky). Vyšší priorita (vyšší S) = větší šance na vložení.
  const due = state.repeats
    .filter((r) => byId.has(r.cardId) && isDue(r, now, state.viewIndex))
    .sort((a, b) => b.priority - a.priority || a.dueAt - b.dueAt);
  const repeatCap = Math.min(cfg.repeatsPerBatch, Math.floor(size * cfg.repeatMaxShare));
  const repeats: FeedItem[] = [];
  const skippedDue: RepeatEntry[] = [];
  for (const r of due) {
    if (repeats.length >= repeatCap) { skippedDue.push(r); continue; }
    if (rng() < r.priority) {
      const c = byId.get(r.cardId)!;
      repeats.push({ card: c, kind: 'repeat' });
      take(c);
    } else skippedDue.push(r);
  }

  const unseen = () => eligible.filter((c) => !(c.id in state.seen) && !used.has(c.id));
  const scored = new Map<string, number>();
  const scoreOf = (c: Card) => {
    if (!scored.has(c.id)) scored.set(c.id, freshScore(c, state.affinity, now, rng, cfg));
    return scored.get(c.id)!;
  };

  // 2) „Wow“ slot: nepředvídatelně (p ≈ 0,3), nikdy UNVERIFIED, ideálně z oblíbeného tématu.
  let wow: FeedItem | null = null;
  if (rng() < cfg.wowProbability) {
    const cands = unseen().filter((c) => c.wowScore >= cfg.wowMinScore && c.verification !== 'UNVERIFIED');
    if (cands.length) {
      const pick = cands
        .map((c) => ({ c, s: c.wowScore + 0.3 * Math.max(0, relevance(c, state.affinity, now, cfg)) + 0.2 * rng() }))
        .sort((a, b) => b.s - a.s)[0].c;
      wow = { card: pick, kind: 'wow' };
      take(pick);
    }
  }

  // 3) Explorace: téma s nejnižší afinitou (tam, kde o uživateli nic nevíme).
  let explore: FeedItem | null = null;
  if (rng() < explorationRate(totalSamples(state.affinity), cfg)) {
    const cands = unseen();
    if (cands.length) {
      const topicsPresent = TOPICS.filter((t) => cands.some((c) => c.topic === t));
      const weakest = topicsPresent
        .map((t) => ({ t, w: decayed(state.affinity[topicKey(t)], now, cfg) + 0.01 * rng() }))
        .sort((a, b) => a.w - b.w)[0].t;
      const pick = cands.filter((c) => c.topic === weakest).sort((a, b) => scoreOf(b) - scoreOf(a))[0];
      explore = { card: pick, kind: 'explore' };
      take(pick);
    }
  }

  // 4) Čerstvé karty seřazené podle skóre – doplní zbytek dávky.
  const slotsLeft = size - repeats.length - (wow ? 1 : 0) - (explore ? 1 : 0);
  // Strop na téma v dávce, aby se feed nezacyklil do jednoho tématu; když jiná témata chybí, strop se uvolní.
  const ranked = unseen().sort((a, b) => scoreOf(b) - scoreOf(a));
  const perTopic = new Map<string, number>();
  for (const it of [...repeats, ...(wow ? [wow] : []), ...(explore ? [explore] : [])]) {
    perTopic.set(it.card.topic, (perTopic.get(it.card.topic) ?? 0) + 1);
  }
  const fresh: FeedItem[] = [];
  const overflow: Card[] = [];
  for (const c of ranked) {
    if (fresh.length >= slotsLeft) break;
    const n = perTopic.get(c.topic) ?? 0;
    if (n >= cfg.maxSameTopicPerBatch) { overflow.push(c); continue; }
    perTopic.set(c.topic, n + 1);
    fresh.push({ card: c, kind: 'fresh' });
  }
  for (const c of overflow) {
    if (fresh.length >= slotsLeft) break;
    fresh.push({ card: c, kind: 'fresh' });
  }
  fresh.forEach((f) => take(f.card));

  // 5) Došly nové karty? Doplň další splatná opakování a pak dávno viděné karty – feed nesmí skončit.
  const filler: FeedItem[] = [];
  let missing = slotsLeft - fresh.length;
  for (const r of skippedDue) {
    if (missing <= 0) break;
    const c = byId.get(r.cardId)!;
    if (used.has(c.id)) continue;
    filler.push({ card: c, kind: 'repeat' });
    take(c);
    missing--;
  }
  if (missing > 0) {
    // Karty čekající v plánu opakování se nerecyklují – vrátí se v pravý čas jako opakování.
    const planned = new Set(state.repeats.map((r) => r.cardId));
    const recycled = eligible
      .filter((c) => !used.has(c.id) && !planned.has(c.id))
      .sort((a, b) => (state.seen[a.id] ?? 0) - (state.seen[b.id] ?? 0));
    // Při velmi malém poolu se karty mohou v dávce zopakovat (diverzita pak hlídá, aby nebyly vedle sebe).
    const source = recycled.length ? recycled : [...eligible].sort((a, b) => (state.seen[a.id] ?? 0) - (state.seen[b.id] ?? 0));
    for (let i = 0; missing > 0; i++, missing--) {
      filler.push({ card: source[i % source.length], kind: 'recycled' });
    }
  }

  // Poskládání: čerstvé + výplň, opakování rozprostřená, explorace a wow na náhodných pozicích.
  const batch: FeedItem[] = [...fresh, ...filler];
  repeats.forEach((r, i) => insertAt(batch, r, Math.round(((i + 1) * batch.length) / (repeats.length + 1)) + i));
  if (explore) insertAt(batch, explore, 1 + Math.floor(rng() * batch.length));
  if (wow) insertAt(batch, wow, Math.floor(rng() * (batch.length + 1)));

  return applyDiversity(batch, state.recent, cfg);
}
