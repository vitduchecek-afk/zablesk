// Svislý feed s přichytáváním. Vykresluje jen aktuální kartu ± 3 (předrender), ostatní pozice jsou prázdné bloky.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { FeedItem } from '../feed/compose';
import { CardView } from './CardView';

const WINDOW = 3;

interface Props {
  items: FeedItem[];
  active: number;
  savedIds: Set<string>;
  onActive: (i: number) => void;
  onSave: (i: number) => void;
  onShare: (i: number) => void;
  onSource: (i: number, url: string) => void;
  onLess: (i: number) => void;
  renderMedia?: (item: FeedItem, isActive: boolean, index: number) => React.ReactNode;
}

export function FeedView({ items, active, savedIds, onActive, onSave, onShare, onSource, onLess, renderMedia }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const onActiveRef = useRef(onActive);
  onActiveRef.current = onActive;

  // Po startu skoč na uloženou pozici (obnova stavu po restartu).
  const positioned = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || positioned.current || items.length === 0) return;
    positioned.current = true;
    el.scrollTop = active * el.clientHeight;
    onActiveRef.current(active);
    // Měřítko pro kritérium přijetí „první karta do 1 s“ (čte ho ladicí obrazovka a testy).
    performance.mark('zablesk:first-card');
  }, [items.length, active]);

  // Aktivní karta = ta, která je vidět z ≥ 60 %.
  const observer = useRef<IntersectionObserver | null>(null);
  useEffect(() => {
    observer.current = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio >= 0.6) {
            onActiveRef.current(Number((e.target as HTMLElement).dataset.index));
          }
        }
      },
      { root: scroller.current, threshold: [0.6] },
    );
    scroller.current?.querySelectorAll<HTMLElement>('.slot').forEach((s) => observer.current!.observe(s));
    return () => observer.current?.disconnect();
  }, []);

  const slotRef = (el: HTMLElement | null) => {
    if (el && observer.current) observer.current.observe(el);
  };

  /** Po „Míň takových“ plynule přejet na další kartu. */
  const goNext = (i: number) => {
    onLess(i);
    const el = scroller.current;
    if (el) el.scrollTo({ top: (i + 1) * el.clientHeight, behavior: 'smooth' });
  };

  return (
    <div className="feed" ref={scroller} role="feed" aria-busy={items.length === 0}>
      {items.map((item, i) => (
        <section key={i} className="slot" data-index={i} ref={slotRef} aria-setsize={-1} aria-posinset={i + 1}>
          {Math.abs(i - active) <= WINDOW ? (
            <CardView
              card={item.card}
              kind={item.kind}
              index={i}
              isActive={i === active}
              saved={savedIds.has(item.card.id)}
              onSave={onSave}
              onShare={onShare}
              onSource={onSource}
              onLess={goNext}
              media={renderMedia?.(item, i === active, i)}
            />
          ) : null}
        </section>
      ))}
    </div>
  );
}
