// 5.4 Opakování podle zdržení (náhrada kvízu).
// Žebříček: level 0 = za 20–40 karet ve stejné relaci (min. 30 min) → 1 den → 3 dny → 7 dní → 21 dní → konec.
import { clamp } from './dwell';
import { feedConfig, type FeedConfig } from './feedConfig';

export type RepeatLevel = 0 | 1 | 2 | 3 | 4;

export interface RepeatEntry {
  cardId: string;
  level: RepeatLevel;
  /** Nejdřívější okamžik zobrazení (ms). */
  dueAt: number;
  /** Jen level 0: nejdřív po této pozici ve feedu (počet zobrazených karet). */
  dueAfterIndex: number | null;
  /** 0–1, pravděpodobnost vložení, když je splatné. Roste se S. */
  priority: number;
  createdAt: number;
}

const DAY_MS = 86_400_000;
const MIN_MS = 60_000;

export function priorityFromScore(S: number): number {
  return clamp(0.4 + 0.15 * S, 0, 1);
}

/** Za kolik karet se karta vrátí na levelu 0: S=1 → 40, S=4 → 20 (+ malý šum 0–3). */
export function level0Gap(S: number, rng: () => number, cfg: FeedConfig = feedConfig): number {
  const s = clamp(S, cfg.repeatMinScore, 4);
  const span = cfg.repeatLevel0MaxCards - cfg.repeatLevel0MinCards;
  const base = cfg.repeatLevel0MaxCards - (span * (s - cfg.repeatMinScore)) / (4 - cfg.repeatMinScore);
  return Math.round(base) + Math.floor(rng() * 4);
}

function scheduleLevel(
  cardId: string, level: RepeatLevel, now: number, viewIndex: number, priority: number, createdAt: number,
  gapCards: number, cfg: FeedConfig,
): RepeatEntry {
  if (level === 0) {
    return {
      cardId, level, priority, createdAt,
      dueAt: now + cfg.repeatLevel0MinMinutes * MIN_MS,
      dueAfterIndex: viewIndex + gapCards,
    };
  }
  return { cardId, level, priority, createdAt, dueAt: now + cfg.ladderDays[level] * DAY_MS, dueAfterIndex: null };
}

/** Po prvním zobrazení: naplánuje jen karty, které zaujaly (S ≥ 1). */
export function planAfterFirstView(
  cardId: string, S: number, now: number, viewIndex: number, rng: () => number, cfg: FeedConfig = feedConfig,
): RepeatEntry | null {
  if (S < cfg.repeatMinScore) return null;
  return scheduleLevel(cardId, 0, now, viewIndex, priorityFromScore(S), now, level0Gap(S, rng, cfg), cfg);
}

/**
 * Po zobrazení opakování: zdržení (ratio > 0,8) → level výš, po levelu 4 konec;
 * přeskočení → vypadne z plánu; jinak zůstává na stejném levelu s novým termínem.
 */
export function afterRepeatView(
  e: RepeatEntry, ratio: number, activeDwellMs: number, now: number, viewIndex: number, rng: () => number,
  cfg: FeedConfig = feedConfig,
): RepeatEntry | null {
  const skipped = activeDwellMs < cfg.skipDwellMs || ratio < cfg.repeatDropRatio;
  if (skipped) return null;
  if (ratio > cfg.repeatAdvanceRatio) {
    if (e.level >= 4) return null; // prošla celým žebříčkem
    const next = (e.level + 1) as RepeatLevel;
    return scheduleLevel(e.cardId, next, now, viewIndex, e.priority, e.createdAt, 0, cfg);
  }
  const gap = e.level === 0 ? level0Gap(1, rng, cfg) : 0;
  return scheduleLevel(e.cardId, e.level, now, viewIndex, e.priority, e.createdAt, gap, cfg);
}

export function isDue(e: RepeatEntry, now: number, viewIndex: number): boolean {
  if (now < e.dueAt) return false;
  return e.dueAfterIndex === null || viewIndex >= e.dueAfterIndex;
}
