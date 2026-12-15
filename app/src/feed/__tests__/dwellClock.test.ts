import { describe, expect, it } from 'vitest';
import { DwellClock } from '../dwellClock';

describe('DwellClock', () => {
  it('counts only while the card is active, the app is in front and nothing is paused', () => {
    let t = 0;
    const c = new DwellClock(() => t);
    c.setActive('a');
    t = 1000;
    c.setAppActive(false); // zamčená obrazovka
    t = 5000;
    c.setAppActive(true);
    t = 6000;
    c.setPaused(true); // otevřený zdroj
    t = 9000;
    c.setPaused(false);
    t = 9500;
    c.setActive('b');
    t = 10000;
    expect(c.peek('a')).toBe(2500);
    expect(c.peek('b')).toBe(500);
  });

  it('take returns and resets the value', () => {
    let t = 0;
    const c = new DwellClock(() => t);
    c.setActive('a');
    t = 2000;
    expect(c.take('a')).toBe(2000);
    t = 2500;
    expect(c.peek('a')).toBe(500);
  });
});
