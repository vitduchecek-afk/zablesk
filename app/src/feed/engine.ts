// Spojení všech pravidel: co se stane se stavem feedu po zhlédnutí jedné karty.
// Čisté funkce – UI je volá a výsledný stav ukládá do IndexedDB.
import { updateAffinities } from './affinity';
import { dwellRatio } from './dwell';
import type { FeedItem, FeedState } from './compose';
import { feedConfig, type FeedConfig } from './feedConfig';
import { afterRepeatView, planAfterFirstView } from './repetition';
import { interestScore, type ViewSignal } from './score';

const RECENT_KEEP = 4;

export function emptyState(): FeedState {
  return { affinity: {}, repeats: [], seen: {}, viewIndex: 0, recent: [], hiddenTopics: [], showUnverified: false };
}

export function applyView(
  state: FeedState, item: FeedItem, sig: ViewSignal, now: number, rng: () => number, cfg: FeedConfig = feedConfig,
): { state: FeedState; S: number } {
  const S = interestScore(sig, cfg);
  const id = item.card.id;
  const affinity = updateAffinities(state.affinity, item.card, S, now, { lessLikeThis: sig.lessLikeThis }, cfg);

  const existing = state.repeats.find((r) => r.cardId === id);
  let repeats = state.repeats.filter((r) => r.cardId !== id);
  if (!sig.lessLikeThis) {
    if (item.kind === 'repeat' && existing) {
      const next = afterRepeatView(existing, dwellRatio(sig.activeDwellMs, sig.expectedMs), sig.activeDwellMs, now, state.viewIndex, rng, cfg);
      if (next) repeats.push(next);
    } else if (existing) {
      repeats.push(existing); // karta už v plánu je, běžné zobrazení plán nemění
    } else {
      const plan = planAfterFirstView(id, S, now, state.viewIndex, rng, cfg);
      if (plan) repeats.push(plan);
    }
  }

  return {
    S,
    state: {
      ...state,
      affinity,
      repeats,
      seen: { ...state.seen, [id]: now },
      viewIndex: state.viewIndex + 1,
      recent: [...state.recent, item].slice(-RECENT_KEEP),
    },
  };
}

/** Uživatel se scrollem vrátil na už viděnou kartu: +1 k zájmu a karta se zařadí k opakování. */
export function applyRevisit(
  state: FeedState, item: FeedItem, now: number, rng: () => number, cfg: FeedConfig = feedConfig,
): FeedState {
  const affinity = updateAffinities(state.affinity, item.card, cfg.returnedBonus, now, {}, cfg);
  const has = state.repeats.some((r) => r.cardId === item.card.id);
  const plan = has ? null : planAfterFirstView(item.card.id, cfg.returnedBonus, now, state.viewIndex, rng, cfg);
  return { ...state, affinity, repeats: plan ? [...state.repeats, plan] : state.repeats };
}
