// Stav pipeline v JSON souboru: zpracované URL, publikované karty (pro re-check), denní počítadla.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface ProcessedEntry {
  at: string;
  outcome: 'accepted' | 'rejected';
  cardId: string | null;
  reason?: string;
}
export interface PublishedMeta {
  id: string;
  topic: string;
  mode: 'ai' | 'evergreen';
  firstSeenAt: string;
  sourceUrls: string[];
  sourceTitles: string[];
  sourceIds: string[];
  modelWow: number;
  contentHash: string;
  clusterKey: string;
}
export interface DailyCounters {
  date: string;
  calls: number;
  cards: number;
  evergreen: number;
}
export interface State {
  version: 1;
  processed: Record<string, ProcessedEntry>;
  cards: Record<string, PublishedMeta>;
  daily: DailyCounters;
}

export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
export const emptyState = (now: Date): State => ({
  version: 1,
  processed: {},
  cards: {},
  daily: { date: dayKey(now), calls: 0, cards: 0, evergreen: 0 },
});

export async function loadState(file: string, now: Date): Promise<State> {
  let s: State;
  try {
    s = JSON.parse(await readFile(file, 'utf8')) as State;
    if (s.version !== 1 || typeof s.processed !== 'object' || typeof s.cards !== 'object') throw new Error('bad state');
  } catch {
    s = emptyState(now);
  }
  if (!s.daily || s.daily.date !== dayKey(now)) s.daily = { date: dayKey(now), calls: 0, cards: 0, evergreen: 0 };
  s.daily.evergreen ??= 0;
  return s;
}

export async function saveState(file: string, state: State): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  await writeFile(tmp, JSON.stringify(state, null, 2), 'utf8');
  await rename(tmp, file);
}
