import { describe, expect, it } from 'vitest';
import { afterRepeatView, isDue, level0Gap, planAfterFirstView, type RepeatEntry } from '../repetition';

const DAY = 86_400_000;
const MIN = 60_000;
const NOW = Date.parse('2026-12-15T12:00:00Z');
const zero = () => 0;

describe('planAfterFirstView', () => {
  it('does not schedule cards with S < 1', () => {
    expect(planAfterFirstView('a', 0.5, NOW, 10, zero)).toBeNull();
    expect(planAfterFirstView('a', -1, NOW, 10, zero)).toBeNull();
  });

  it('higher S comes back sooner: S=4 → +20 cards, S=1 → +40 cards', () => {
    expect(planAfterFirstView('a', 4, NOW, 10, zero)!.dueAfterIndex).toBe(30);
    expect(planAfterFirstView('a', 1, NOW, 10, zero)!.dueAfterIndex).toBe(50);
    expect(level0Gap(2.5, zero)).toBe(30);
  });

  it('adds up to 3 cards of noise', () => {
    expect(level0Gap(4, () => 0.99)).toBe(23);
  });

  it('higher S gets higher insertion priority', () => {
    expect(planAfterFirstView('a', 4, NOW, 0, zero)!.priority).toBeGreaterThan(planAfterFirstView('a', 1, NOW, 0, zero)!.priority);
  });

  it('level 0 needs both the card gap and 30 minutes', () => {
    const e = planAfterFirstView('a', 4, NOW, 0, zero)!;
    expect(isDue(e, NOW + 60 * MIN, 15)).toBe(false); // jen 15 karet
    expect(isDue(e, NOW + 10 * MIN, 40)).toBe(false); // jen 10 minut
    expect(isDue(e, NOW + 30 * MIN, 20)).toBe(true);
  });
});

describe('afterRepeatView – ladder', () => {
  const start = planAfterFirstView('a', 3, NOW, 0, zero)!;

  it('ratio > 0.8 advances to level 1, due the next day', () => {
    const e = afterRepeatView(start, 0.9, 5000, NOW, 30, zero)!;
    expect(e.level).toBe(1);
    expect(e.dueAt).toBe(NOW + DAY);
    expect(e.dueAfterIndex).toBeNull();
    expect(isDue(e, NOW + DAY - 1, 1000)).toBe(false);
    expect(isDue(e, NOW + DAY, 0)).toBe(true);
  });

  it('walks 1 → 2 → 3 → 4 with 3, 7, 21 days and then ends', () => {
    let e: RepeatEntry | null = { ...start, level: 1, dueAt: NOW, dueAfterIndex: null };
    const gaps: number[] = [];
    let t = NOW;
    for (let i = 0; i < 3; i++) {
      e = afterRepeatView(e!, 1.0, 5000, t, 0, zero);
      gaps.push((e!.dueAt - t) / DAY);
      t = e!.dueAt;
    }
    expect(gaps).toEqual([3, 7, 21]);
    expect(e!.level).toBe(4);
    expect(afterRepeatView(e!, 1.0, 5000, t, 0, zero)).toBeNull();
  });

  it('a skip drops the card from the plan', () => {
    expect(afterRepeatView(start, 0.9, 500, NOW, 0, zero)).toBeNull(); // < 800 ms
    expect(afterRepeatView(start, 0.1, 2000, NOW, 0, zero)).toBeNull(); // letmý pohled
  });

  it('a lukewarm view keeps the level with a new date', () => {
    const lvl2: RepeatEntry = { ...start, level: 2, dueAt: NOW, dueAfterIndex: null };
    const e = afterRepeatView(lvl2, 0.5, 3000, NOW, 0, zero)!;
    expect(e.level).toBe(2);
    expect(e.dueAt).toBe(NOW + 3 * DAY);
  });
});
