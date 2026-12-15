// 5.2 Skóre zájmu S. Implicitní signály (zdržení) jsou základ, explicitní (uložit, sdílet) se přičítají.
import { clamp, dwellRatio } from './dwell';
import { feedConfig, type FeedConfig } from './feedConfig';

export interface ViewSignal {
  cardId: string;
  activeDwellMs: number;
  expectedMs: number;
  /** Uživatel se na kartu vrátil scrollem zpět. */
  returned: boolean;
  saved: boolean;
  shared: boolean;
  openedSource: boolean;
  lessLikeThis: boolean;
  /** Karta byla zobrazena jako opakování („Vracíme se k tomu“). */
  isRepeat: boolean;
}

export function isSkip(activeDwellMs: number, cfg: FeedConfig = feedConfig): boolean {
  return activeDwellMs < cfg.skipDwellMs;
}

/** Skóre jen ze zdržení (bez explicitních akcí). */
export function dwellScore(activeDwellMs: number, expected: number, cfg: FeedConfig = feedConfig): number {
  if (isSkip(activeDwellMs, cfg)) return cfg.skipScore;
  const ratio = dwellRatio(activeDwellMs, expected);
  if (ratio < cfg.glanceRatio) return cfg.glanceScore;
  if (ratio <= cfg.readRatio) return cfg.readScore;
  // Zůstal déle: lineárně od 1 (ratio 1,2) do 1,5 (ratio 3, strop).
  const t = (Math.min(ratio, cfg.lingerRatioCap) - cfg.readRatio) / (cfg.lingerRatioCap - cfg.readRatio);
  return cfg.lingerMinScore + t * (cfg.lingerMaxScore - cfg.lingerMinScore);
}

export function interestScore(sig: ViewSignal, cfg: FeedConfig = feedConfig): number {
  // „Míň takových“ je výslovný nesouhlas – přebíjí všechno ostatní.
  if (sig.lessLikeThis) return cfg.lessLikeThisScore;
  let s = dwellScore(sig.activeDwellMs, sig.expectedMs, cfg);
  if (sig.returned) s += cfg.returnedBonus;
  if (sig.saved) s += cfg.savedBonus;
  if (sig.shared) s += cfg.sharedBonus;
  if (sig.openedSource) s += cfg.openedSourceBonus;
  return clamp(s, cfg.scoreMin, cfg.scoreMax);
}
