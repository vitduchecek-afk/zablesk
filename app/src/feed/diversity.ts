// Diverzita: max. 2 po sobě stejné téma a max. 2 po sobě stejný zdroj (i přes hranici dávek).
// Když to s danými kartami nejde splnit, pravidlo se povolí místo toho, aby karty zmizely.
import type { Card } from '@zablesk/shared';
import { feedConfig, type FeedConfig } from './feedConfig';

type Item = { card: Card };

export function sourceKey(card: Card): string {
  const url = card.sources[0]?.url;
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function tailRun<T extends Item>(seq: T[], key: (c: Card) => string, value: string): number {
  let n = 0;
  for (let i = seq.length - 1; i >= 0 && key(seq[i].card) === value; i--) n++;
  return n;
}

function fits<T extends Item>(seq: T[], cand: T, cfg: FeedConfig): boolean {
  const last = seq[seq.length - 1];
  if (last && last.card.id === cand.card.id) return false;
  if (tailRun(seq, (c) => c.topic, cand.card.topic) >= cfg.maxSameTopicInRow) return false;
  if (tailRun(seq, sourceKey, sourceKey(cand.card)) >= cfg.maxSameSourceInRow) return false;
  return true;
}

export function applyDiversity<T extends Item>(items: T[], previous: Item[] = [], cfg: FeedConfig = feedConfig): T[] {
  const context: Item[] = previous.slice(-cfg.maxSameTopicInRow);
  const remaining = [...items];
  const out: T[] = [];
  while (remaining.length) {
    const seq = [...context, ...out] as T[];
    let idx = remaining.findIndex((c) => fits(seq, c, cfg));
    // Pohled dopředu: když jedno téma převažuje tak, že by na konci zbyl jen on, dej ho teď (pokud smí).
    const counts = new Map<string, number>();
    for (const r of remaining) counts.set(r.card.topic, (counts.get(r.card.topic) ?? 0) + 1);
    const [topT, topN] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const others = remaining.length - topN;
    if (topN > cfg.maxSameTopicInRow * others) {
      const critical = remaining.findIndex((c) => c.card.topic === topT && fits(seq, c, cfg));
      if (critical !== -1) idx = critical;
    }
    if (idx === -1) {
      // Nejde splnit obojí – zkusíme aspoň nedat stejnou kartu vedle sebe, jinak vezmeme první.
      const last = seq[seq.length - 1];
      idx = remaining.findIndex((c) => !last || c.card.id !== last.card.id);
      if (idx === -1) idx = 0;
    }
    out.push(remaining.splice(idx, 1)[0]);
  }
  return out;
}

/** Pomocník pro testy a ladění: nejdelší běh stejného tématu. */
export function longestTopicRun(items: Item[]): number {
  let best = 0;
  let run = 0;
  for (let i = 0; i < items.length; i++) {
    run = i > 0 && items[i].card.topic === items[i - 1].card.topic ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}
