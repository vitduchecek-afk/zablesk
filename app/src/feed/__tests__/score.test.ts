import { describe, expect, it } from 'vitest';
import { expectedMs, dwellRatio } from '../dwell';
import { interestScore, type ViewSignal } from '../score';
import { card } from './fixtures';

const sig = (activeDwellMs: number, over: Partial<ViewSignal> = {}): ViewSignal => ({
  cardId: 'x',
  activeDwellMs,
  expectedMs: 10000,
  returned: false,
  saved: false,
  shared: false,
  openedSource: false,
  lessLikeThis: false,
  isRepeat: false,
  ...over,
});

describe('expectedMs', () => {
  it('clamps short text to 2500 ms', () => {
    expect(expectedMs(card({ hook: 'Ahoj', body: 'Krátce.', whyItMatters: 'Tak.' }))).toBe(2500);
  });
  it('uses words / 230 * 60000 + 1200 in the middle range', () => {
    const body = Array(46).fill('slovo').join(' ');
    // hook 2 + body 46 + why 2 = 50 slov → 50/230*60000 + 1200
    const ms = expectedMs(card({ hook: 'dvě slova', body, whyItMatters: 'dvě slova' }));
    expect(ms).toBeCloseTo((50 / 230) * 60000 + 1200, 5);
  });
  it('clamps very long text to 20000 ms', () => {
    expect(expectedMs(card({ body: Array(200).fill('slovo').join(' ') }))).toBe(20000);
  });
  it('uses min(duration, 45) seconds for video', () => {
    const v = card({ type: 'video', video: { provider: 'youtube', videoId: 'abcdefghijk', channelName: 'K', durationSec: 120 } });
    expect(expectedMs(v)).toBe(45000);
    const s = card({ type: 'video', video: { provider: 'youtube', videoId: 'abcdefghijk', channelName: 'K', durationSec: 30 } });
    expect(expectedMs(s)).toBe(30000);
  });
  it('repeat uses the shorter recap', () => {
    const c = card({ body: Array(60).fill('slovo').join(' ') });
    expect(expectedMs(c, true)).toBeLessThan(expectedMs(c, false));
  });
  it('dwellRatio divides', () => {
    expect(dwellRatio(5000, 10000)).toBe(0.5);
    expect(dwellRatio(5000, 0)).toBe(0);
  });
});

describe('interestScore', () => {
  it('skip under 800 ms → −1', () => expect(interestScore(sig(600))).toBe(-1));
  it('glance (ratio < 0.3) → −0.3', () => expect(interestScore(sig(2000))).toBe(-0.3));
  it('read (ratio 0.3–1.2) → +0.5', () => {
    expect(interestScore(sig(3000))).toBe(0.5);
    expect(interestScore(sig(10000))).toBe(0.5);
    expect(interestScore(sig(12000))).toBe(0.5);
  });
  it('linger scales from +1 to +1.5 with ratio capped at 3', () => {
    expect(interestScore(sig(21000))).toBeCloseTo(1.25, 5);
    expect(interestScore(sig(30000))).toBeCloseTo(1.5, 5);
    expect(interestScore(sig(90000))).toBeCloseTo(1.5, 5);
  });
  it('adds explicit signals', () => {
    expect(interestScore(sig(10000, { saved: true }))).toBe(2.5);
    expect(interestScore(sig(10000, { returned: true }))).toBe(1.5);
    expect(interestScore(sig(10000, { openedSource: true }))).toBe(2);
  });
  it('clamps to +4', () => {
    expect(interestScore(sig(30000, { saved: true, shared: true, returned: true, openedSource: true }))).toBe(4);
  });
  it('less-like-this → −3 regardless of anything else', () => {
    expect(interestScore(sig(30000, { saved: true, lessLikeThis: true }))).toBe(-3);
  });
});
