// Token bucket: max `rpm` požadavků za minutu, awaitable.
export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}
export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

export interface RateLimiter {
  acquire(): Promise<void>;
}

export function createRateLimiter(rpm: number, clock: Clock = realClock): RateLimiter {
  const perMs = rpm / 60000; // tokenů za ms
  let tokens = rpm >= 1 ? 1 : rpm; // začínáme s jedním tokenem (žádné nárazové dávky)
  let last = clock.now();
  let queue: Promise<void> = Promise.resolve();

  const take = async () => {
    for (;;) {
      const t = clock.now();
      tokens = Math.min(Math.max(1, rpm), tokens + (t - last) * perMs);
      last = t;
      if (tokens >= 1 - 1e-9) {
        tokens -= 1;
        return;
      }
      await clock.sleep(Math.ceil((1 - tokens) / perMs));
    }
  };
  return {
    acquire() {
      const p = queue.then(take);
      queue = p.catch(() => undefined);
      return p;
    },
  };
}
