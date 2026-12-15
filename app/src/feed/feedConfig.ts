// Všechny ladicí koeficienty feed enginu na jednom místě (zadání 5.2–5.5).
// Měň hodnoty tady, logika v ostatních souborech je jen čte.

import type { Verification } from '@zablesk/shared';

export const feedConfig = {
  // --- 5.1 Měření zdržení ---
  readingWordsPerMinute: 230,
  readingBaseMs: 1200,
  expectedMinMs: 2500,
  expectedMaxMs: 20000,
  videoMaxCountedSec: 45,
  visibleThreshold: 0.6,

  // --- 5.2 Skóre zájmu S (rozsah −3 až +4) ---
  skipDwellMs: 800,
  skipScore: -1,
  glanceRatio: 0.3,
  glanceScore: -0.3,
  readRatio: 1.2,
  readScore: 0.5,
  lingerMinScore: 1, // ratio těsně nad 1,2
  lingerMaxScore: 1.5, // ratio 3 a víc
  lingerRatioCap: 3,
  returnedBonus: 1,
  savedBonus: 2,
  sharedBonus: 3,
  openedSourceBonus: 1.5,
  lessLikeThisScore: -3,
  scoreMin: -3,
  scoreMax: 4,

  // --- 5.3 Afinita ---
  affinityDailyDecay: 0.98,
  affinityLearningRate: 0.15,
  affinityMin: -3,
  affinityMax: 5,
  /** Extra snížení tématu i tagů při „Míň takových“ (nad rámec S * rate). */
  lessLikeThisPenalty: 0.5,
  coldStartWeight: 1,
  coldStartMinTopics: 3,
  tagWeightInRelevance: 0.5,

  // --- 5.4 Opakování ---
  repeatMinScore: 1,
  /** Level 0: vrátí se za 20–40 karet (vyšší S = dřív) a nejdřív za 30 min. */
  repeatLevel0MinCards: 20,
  repeatLevel0MaxCards: 40,
  repeatLevel0MinMinutes: 30,
  /** Intervaly levelů 1–4 ve dnech (level 0 je v rámci relace). */
  ladderDays: [0, 1, 3, 7, 21] as readonly number[],
  repeatAdvanceRatio: 0.8,
  repeatDropRatio: 0.3,
  repeatMaxShare: 0.2,

  // --- 5.5 Sestavení dávky ---
  batchSize: 10,
  freshPerBatch: 6,
  repeatsPerBatch: 2,
  explorationStart: 0.15,
  explorationMin: 0.05,
  /** Za kolik pozorování klesne explorace zhruba na třetinu. */
  explorationDecaySamples: 200,
  wowProbability: 0.3,
  wowMinScore: 0.6,
  freshnessWeight: 2,
  verificationBonus: {
    OFFICIAL: 0.6,
    TRUSTED: 0.5,
    MULTI: 0.4,
    REFERENCE: 0.2,
    UNVERIFIED: -0.5,
  } as Record<Verification, number>,
  noiseAmplitude: 0.3,
  maxSameTopicInRow: 2,
  maxSameSourceInRow: 2,
  /** Max. karet jednoho tématu v dávce 10 (uvolní se, když jiná témata nejsou). */
  maxSameTopicPerBatch: 4,

  // --- UX ---
  streakMinCards: 5,
  streakMinRatio: 0.3,
} as const;

export type FeedConfig = typeof feedConfig;
