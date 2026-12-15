// React hook, který spojuje feed engine (čisté funkce) s UI, měřením zdržení a úložištěm.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Card } from '@zablesk/shared';
import { SYNC_DELAY_MS } from '../config/appConfig';
import { db } from '../db/db';
import {
  currentStreak, learnedToday, loadFeedState, loadInitialCards, loadQueue, saveFeedState, saveQueue,
  syncRemoteFeed, type Settings,
} from '../db/store';
import { onForegroundChange, openExternal, shareText, tick } from '../platform/native';
import { composeBatch, type FeedItem, type FeedState } from './compose';
import { sourceKey } from './diversity';
import { dwellRatio, expectedMs } from './dwell';
import { DwellClock } from './dwellClock';
import { applyRevisit, applyView, emptyState } from './engine';
import { feedConfig } from './feedConfig';
import { mulberry32 } from './rng';
import { isSkip } from './score';

interface Visit {
  saved: boolean;
  shared: boolean;
  opened: boolean;
  less: boolean;
  returned: boolean;
  finalized: boolean;
  revisitApplied: boolean;
}

const newVisit = (): Visit => ({
  saved: false, shared: false, opened: false, less: false, returned: false, finalized: false, revisitApplied: false,
});

/** Karty, které se smí ve feedu objevit podle nastavení (blokované domény, UNVERIFIED, důvěryhodné domény). */
export function buildPool(cards: Card[], s: Settings): Card[] {
  const rules = new Map(s.sourceRules.map((r) => [r.domain.replace(/^www\./, '').toLowerCase(), r.rule]));
  return cards.filter((c) => {
    const rule = rules.get(sourceKey(c));
    if (rule === 'blocked') return false;
    if (c.verification === 'UNVERIFIED' && !s.showUnverified && rule !== 'trusted') return false;
    return true;
  });
}

/** Jak daleko od aktuální karty se už zdržení uzavře a započítá (karta „odešla z okna“). */
const FINALIZE_DISTANCE = 3;
const EXTEND_WHEN_LEFT = 5;

export function useFeed(settings: Settings) {
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [active, setActive] = useState(0);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [learned, setLearned] = useState(0);
  const [streak, setStreak] = useState(0);
  const [cardsVersion, setCardsVersion] = useState(0);

  const cardsRef = useRef<Card[]>([]);
  const stateRef = useRef<FeedState>(emptyState());
  const itemsRef = useRef<FeedItem[]>([]);
  const activeRef = useRef(0);
  const visits = useRef(new Map<number, Visit>());
  const clock = useRef(new DwellClock());
  const rng = useRef(mulberry32(Date.now() & 0xffffffff));
  const resumedIdx = useRef<number | null>(null);
  const saveTimer = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const pool = useMemo(() => buildPool(cardsRef.current, settings), [settings, cardsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const poolRef = useRef(pool);
  poolRef.current = pool;

  const setItemsBoth = (next: FeedItem[]) => {
    itemsRef.current = next;
    setItems(next);
  };

  const refreshStats = useCallback(async () => {
    const now = Date.now();
    setLearned(await learnedToday(db, now));
    setStreak(await currentStreak(db, now));
  }, []);

  const persistSoon = useCallback(() => {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void saveFeedState(db, stateRef.current);
      void saveQueue(db, itemsRef.current, activeRef.current);
    }, 600);
  }, []);

  /** Připojí další dávku karet na konec fronty. */
  const extend = useCallback(() => {
    const now = Date.now();
    const queued = itemsRef.current.slice(activeRef.current);
    const queuedIds = new Set(queued.map((i) => i.card.id));
    const st = stateRef.current;
    const seen = { ...st.seen };
    for (const id of queuedIds) if (!(id in seen)) seen[id] = now; // ve frontě = už vybráno
    const batch = composeBatch(poolRef.current, {
      ...st,
      seen,
      repeats: st.repeats.filter((r) => !queuedIds.has(r.cardId)),
      recent: itemsRef.current.slice(-2),
      hiddenTopics: settingsRef.current.hiddenTopics,
      showUnverified: true, // filtr UNVERIFIED už udělal buildPool (kvůli důvěryhodným doménám)
    }, now, rng.current);
    setItemsBoth([...itemsRef.current, ...batch]);
  }, []);

  /** Uzavře zdržení karty na pozici `index` a promítne ho do feed enginu. */
  const finalize = useCallback((index: number) => {
    const v = visits.current.get(index);
    const item = itemsRef.current[index];
    if (!v || v.finalized || !item) return;
    v.finalized = true;
    const now = Date.now();
    const dwell = clock.current.take(String(index));
    const isRepeat = item.kind === 'repeat';
    const exp = expectedMs(item.card, isRepeat);
    const { state, S } = applyView(stateRef.current, item, {
      cardId: item.card.id, activeDwellMs: dwell, expectedMs: exp, returned: v.returned, saved: v.saved,
      shared: v.shared, openedSource: v.opened, lessLikeThis: v.less, isRepeat,
    }, now, rng.current);
    stateRef.current = state;
    void db.views.add({
      cardId: item.card.id, ts: now, S, ratio: dwellRatio(dwell, exp), dwellMs: Math.round(dwell), isRepeat,
      skipped: isSkip(dwell),
    }).then(refreshStats);
    persistSoon();
  }, [persistSoon, refreshStats]);

  const finalizeAll = useCallback(() => {
    for (const [i, v] of visits.current) if (!v.finalized) finalize(i);
  }, [finalize]);

  // ---- Start: karty z cache/seedu ihned, vzdálený feed až potom na pozadí ----
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const cards = await loadInitialCards(db);
      cardsRef.current = cards;
      const byId = new Map(cards.map((c) => [c.id, c]));
      stateRef.current = await loadFeedState(db, byId);
      setSavedIds(new Set((await db.saved.toArray()).map((s) => s.cardId)));
      poolRef.current = buildPool(cards, settingsRef.current);
      const q = await loadQueue(db, byId);
      if (q) {
        itemsRef.current = q.items;
        activeRef.current = q.active;
        setActive(q.active);
        setItems(q.items);
        if (q.items.length - q.active < EXTEND_WHEN_LEFT) extend();
      } else {
        extend();
      }
      setCardsVersion((x) => x + 1);
      setReady(true);
      void refreshStats();

      window.setTimeout(async () => {
        const r = await syncRemoteFeed(db, settingsRef.current.feedUrl, Date.now());
        if (r.status === 'ok' && (r.added || r.removed || r.updated)) {
          cardsRef.current = await db.cards.toArray();
          setCardsVersion((x) => x + 1);
        }
      }, SYNC_DELAY_MS);
    })();
  }, [extend, refreshStats]);

  // ---- Změna nastavení: zahodit z fronty (mimo okno kolem aktuální karty) karty, které už nevyhovují ----
  useEffect(() => {
    if (!ready) return;
    const ok = new Set(pool.map((c) => c.id));
    const hidden = new Set(settings.hiddenTopics);
    // Navštívené pozice se nesmí posunout (zdržení je vedené podle pozice ve frontě).
    const keepUntil = Math.max(activeRef.current + FINALIZE_DISTANCE, ...visits.current.keys());
    const next = itemsRef.current.filter((it, i) => i <= keepUntil || (ok.has(it.card.id) && !hidden.has(it.card.topic)));
    if (next.length !== itemsRef.current.length) setItemsBoth(next);
    if (next.length - activeRef.current < EXTEND_WHEN_LEFT) extend();
  }, [pool, settings.hiddenTopics, ready, extend]);

  // ---- Popředí / pozadí ----
  useEffect(() => {
    return onForegroundChange((isActive) => {
      clock.current.setAppActive(isActive);
      if (!isActive) {
        finalizeAll();
        resumedIdx.current = activeRef.current;
        void saveFeedState(db, stateRef.current);
        void saveQueue(db, itemsRef.current, activeRef.current);
      } else {
        clock.current.take(String(activeRef.current)); // zdržení po návratu se k uzavřené kartě nepočítá
      }
    });
  }, [finalizeAll]);

  /** Volá FeedView, když se karta stane viditelnou z ≥ 60 %. */
  const onActive = useCallback((idx: number) => {
    const prev = activeRef.current;
    if (idx === prev && visits.current.has(idx)) return;
    activeRef.current = idx;
    setActive(idx);
    clock.current.setActive(String(idx));

    const v = visits.current.get(idx);
    if (!v) visits.current.set(idx, newVisit());
    else if (v.finalized) {
      if (!v.revisitApplied && resumedIdx.current !== idx) {
        stateRef.current = applyRevisit(stateRef.current, itemsRef.current[idx], Date.now(), rng.current);
        v.revisitApplied = true;
      }
    } else if (idx !== prev) v.returned = true;
    resumedIdx.current = null;

    for (const [i, vv] of visits.current) {
      if (!vv.finalized && Math.abs(i - idx) > FINALIZE_DISTANCE) finalize(i);
    }
    if (idx >= itemsRef.current.length - EXTEND_WHEN_LEFT) extend();
    if (idx !== prev) void tick();
    persistSoon();
  }, [extend, finalize, persistSoon]);

  const visitAt = (i: number) => {
    let v = visits.current.get(i);
    if (!v) { v = newVisit(); visits.current.set(i, v); }
    return v;
  };

  const toggleSave = useCallback(async (i: number) => {
    const item = itemsRef.current[i];
    if (!item) return;
    const id = item.card.id;
    const isSaved = savedIds.has(id);
    if (isSaved) await db.saved.delete(id);
    else await db.saved.put({ cardId: id, savedAt: Date.now() });
    visitAt(i).saved = !isSaved;
    setSavedIds((prev) => {
      const n = new Set(prev);
      if (isSaved) n.delete(id); else n.add(id);
      return n;
    });
  }, [savedIds]);

  const share = useCallback(async (i: number) => {
    const c = itemsRef.current[i]?.card;
    if (!c) return;
    if (await shareText(c.hook, c.sayIt, c.sources[0].url)) visitAt(i).shared = true;
  }, []);

  const openSource = useCallback((i: number, url: string) => {
    visitAt(i).opened = true;
    clock.current.setPaused(true); // čtení zdroje se do zdržení nepočítá
    void openExternal(url, () => clock.current.setPaused(false));
  }, []);

  /** „Míň takových“: −3, snížení váhy tématu i tagů a vyřazení stejného tématu z fronty dál než za oknem. */
  const lessLikeThis = useCallback((i: number) => {
    const item = itemsRef.current[i];
    if (!item) return;
    visitAt(i).less = true;
    finalize(i);
    const keepUntil = Math.max(i + 1, ...visits.current.keys());
    setItemsBoth(itemsRef.current.filter((it, k) => k <= keepUntil || it.card.topic !== item.card.topic));
    if (itemsRef.current.length - i < EXTEND_WHEN_LEFT) extend();
  }, [extend, finalize]);

  const unsave = useCallback(async (id: string) => {
    await db.saved.delete(id);
    setSavedIds((prev) => {
      const n = new Set(prev);
      n.delete(id);
      return n;
    });
  }, []);

  const setFeedHidden = useCallback((v: boolean) => clock.current.setHidden(v), []);

  return {
    ready, unsave, setFeedHidden, items, active, savedIds, learned, streak, onActive, toggleSave, share, openSource, lessLikeThis,
    debug: () => ({ state: stateRef.current, pool: poolRef.current.length, cfg: feedConfig }),
  };
}
