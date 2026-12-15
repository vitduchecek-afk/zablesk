// 5.3 Afinita: váha zájmu pro každé téma a tag, s pomalým zapomínáním.
// A[t] = A[t] * 0,98^(dny od poslední aktualizace) + S * 0,15
import type { Card, Topic } from '@zablesk/shared';
import { clamp } from './dwell';
import { feedConfig, type FeedConfig } from './feedConfig';

export interface AffinityEntry {
  weight: number;
  /** ms od epochy – kdy se váha naposledy měnila. */
  updatedAt: number;
  /** Kolik pozorování do váhy přispělo (pro exploraci). */
  samples: number;
}
/** Klíče: `topic:<Topic>` a `tag:<tag>`. */
export type AffinityMap = Record<string, AffinityEntry>;

const DAY_MS = 86_400_000;
export const topicKey = (t: Topic) => `topic:${t}`;
export const tagKey = (t: string) => `tag:${t.toLowerCase()}`;

export function decayed(e: AffinityEntry | undefined, now: number, cfg: FeedConfig = feedConfig): number {
  if (!e) return 0;
  const days = Math.max(0, (now - e.updatedAt) / DAY_MS);
  return e.weight * Math.pow(cfg.affinityDailyDecay, days);
}

function bump(a: AffinityMap, key: string, delta: number, now: number, cfg: FeedConfig): void {
  const prev = a[key];
  a[key] = {
    weight: clamp(decayed(prev, now, cfg) + delta, cfg.affinityMin, cfg.affinityMax),
    updatedAt: now,
    samples: (prev?.samples ?? 0) + 1,
  };
}

/** Vrací NOVOU mapu (čistá funkce). */
export function updateAffinities(
  a: AffinityMap,
  card: Card,
  S: number,
  now: number,
  opts: { lessLikeThis?: boolean } = {},
  cfg: FeedConfig = feedConfig,
): AffinityMap {
  const next: AffinityMap = { ...a };
  const extra = opts.lessLikeThis ? -cfg.lessLikeThisPenalty : 0;
  const delta = S * cfg.affinityLearningRate + extra;
  bump(next, topicKey(card.topic), delta, now, cfg);
  for (const t of card.tags) bump(next, tagKey(t), delta, now, cfg);
  return next;
}

export function assertColdStart(selected: Topic[], cfg: FeedConfig = feedConfig): void {
  if (new Set(selected).size < cfg.coldStartMinTopics) {
    throw new Error(`Vyber aspoň ${cfg.coldStartMinTopics} témata.`);
  }
}

/** Cold start: vybraná témata dostanou počáteční váhu, ostatní 0 (zkouší je explorace). */
export function initialAffinity(selected: Topic[], now: number, cfg: FeedConfig = feedConfig): AffinityMap {
  assertColdStart(selected, cfg);
  const a: AffinityMap = {};
  for (const t of new Set(selected)) a[topicKey(t)] = { weight: cfg.coldStartWeight, updatedAt: now, samples: 0 };
  return a;
}

export function relevance(card: Card, a: AffinityMap, now: number, cfg: FeedConfig = feedConfig): number {
  const topic = decayed(a[topicKey(card.topic)], now, cfg);
  if (card.tags.length === 0) return topic;
  const tags = card.tags.reduce((s, t) => s + decayed(a[tagKey(t)], now, cfg), 0) / card.tags.length;
  return topic + cfg.tagWeightInRelevance * tags;
}

export function totalSamples(a: AffinityMap): number {
  let s = 0;
  for (const [k, e] of Object.entries(a)) if (k.startsWith('topic:')) s += e.samples;
  return s;
}
