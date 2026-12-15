// Lokální úložiště (IndexedDB přes Dexie). Všechna uživatelská data zůstávají jen v zařízení.
import Dexie, { type Table } from 'dexie';
import type { Card } from '@zablesk/shared';

export interface ViewRow {
  id?: number;
  cardId: string;
  ts: number;
  S: number;
  ratio: number;
  dwellMs: number;
  isRepeat: boolean;
  skipped: boolean;
}

export interface SavedRow {
  cardId: string;
  savedAt: number;
}

export interface KvRow {
  key: string;
  value: unknown;
}

export class ZableskDb extends Dexie {
  cards!: Table<Card, string>;
  views!: Table<ViewRow, number>;
  saved!: Table<SavedRow, string>;
  kv!: Table<KvRow, string>;

  constructor(name = 'zablesk') {
    super(name);
    this.version(1).stores({
      cards: 'id, topic, publishedAt',
      views: '++id, cardId, ts',
      saved: 'cardId, savedAt',
      kv: 'key',
    });
  }
}

export const db = new ZableskDb();

export async function kvGet<T>(d: ZableskDb, key: string, fallback: T): Promise<T> {
  const row = await d.kv.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export async function kvSet<T>(d: ZableskDb, key: string, value: T): Promise<void> {
  await d.kv.put({ key, value });
}
