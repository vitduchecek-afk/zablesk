// 5.1 Měření zdržení: kolik času karta „zaslouží“ a poměr skutečného zdržení k němu.
import { wordCount, type Card } from '@zablesk/shared';
import { feedConfig, type FeedConfig } from './feedConfig';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Text, který uživatel na kartě reálně čte. U opakování je to kratší `recap`. */
export function readableWords(card: Card, isRepeat = false): number {
  if (isRepeat) return wordCount(card.hook) + wordCount(card.recap);
  return wordCount(card.hook) + wordCount(card.body) + wordCount(card.whyItMatters);
}

export function expectedMs(card: Card, isRepeat = false, cfg: FeedConfig = feedConfig): number {
  if (card.type === 'video' && card.video) {
    return Math.min(card.video.durationSec, cfg.videoMaxCountedSec) * 1000;
  }
  const words = readableWords(card, isRepeat);
  const ms = (words / cfg.readingWordsPerMinute) * 60000 + cfg.readingBaseMs;
  return clamp(ms, cfg.expectedMinMs, cfg.expectedMaxMs);
}

export function dwellRatio(activeDwellMs: number, expected: number): number {
  return expected > 0 ? activeDwellMs / expected : 0;
}
