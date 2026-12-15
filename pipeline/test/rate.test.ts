import { describe, expect, it } from 'vitest';
import { createRateLimiter, type Clock } from '../src/rateLimiter';
import { HttpError, withRetry } from '../src/retry';

function fakeClock(): Clock & { t: number; sleeps: number[] } {
  const c = {
    t: 0,
    sleeps: [] as number[],
    now() {
      return c.t;
    },
    async sleep(ms: number) {
      c.sleeps.push(ms);
      c.t += ms;
    },
  };
  return c;
}

describe('rateLimiter', () => {
  it('první požadavek hned, další podle rpm', async () => {
    const clock = fakeClock();
    const rl = createRateLimiter(10, clock); // 1 za 6 s
    await rl.acquire();
    expect(clock.t).toBe(0);
    await rl.acquire();
    expect(clock.t).toBeGreaterThanOrEqual(6000);
    await rl.acquire();
    expect(clock.t).toBeGreaterThanOrEqual(12000);
    expect(clock.t).toBeLessThan(12100);
  });
  it('po nečinnosti dovolí nejvýš rpm požadavků naráz, pak čeká', async () => {
    const clock = fakeClock();
    const rl = createRateLimiter(3, clock);
    clock.t = 600000;
    for (let i = 0; i < 3; i++) await rl.acquire();
    const before = clock.t;
    await rl.acquire();
    expect(clock.t - before).toBeGreaterThanOrEqual(19000);
  });
});

describe('withRetry', () => {
  it('429 a pak úspěch, s exponenciálním backoffem', async () => {
    const waits: number[] = [];
    let n = 0;
    const r = await withRetry(
      async () => {
        if (++n < 3) throw new HttpError(429, 'limit');
        return 'ok';
      },
      { baseMs: 1000, sleep: async (ms) => void waits.push(ms), random: () => 0 },
    );
    expect(r).toBe('ok');
    expect(waits).toEqual([1000, 2000]);
  });
  it('respektuje Retry-After (sekundy)', async () => {
    const waits: number[] = [];
    let n = 0;
    await withRetry(
      async () => {
        if (++n === 1) throw new HttpError(429, 'limit', 7);
      },
      { sleep: async (ms) => void waits.push(ms) },
    );
    expect(waits).toEqual([7000]);
  });
  it('neopakuje 4xx (např. 400) a po vyčerpání pokusů chybu předá', async () => {
    let n = 0;
    await expect(withRetry(async () => { n++; throw new HttpError(400, 'x'); }, { sleep: async () => {} })).rejects.toThrow('x');
    expect(n).toBe(1);
    n = 0;
    await expect(withRetry(async () => { n++; throw new HttpError(503, 'y'); }, { retries: 2, sleep: async () => {} })).rejects.toThrow('y');
    expect(n).toBe(3);
  });
});
