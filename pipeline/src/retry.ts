// Opakování s exponenciálním backoffem + jitter při 429/5xx; respektuje Retry-After (sekundy).
export interface RetryOptions {
  retries?: number;
  baseMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export class HttpError extends Error {
  status: number;
  retryAfter?: number;
  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

function isRetryable(e: unknown): boolean {
  const s = (e as { status?: unknown } | null)?.status;
  return typeof s === 'number' && (s === 429 || (s >= 500 && s <= 599));
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const retries = opts.retries ?? 5;
  const baseMs = opts.baseMs ?? 2000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = opts.random ?? Math.random;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= retries || !isRetryable(e)) throw e;
      const ra = (e as { retryAfter?: unknown }).retryAfter;
      const backoff = baseMs * 2 ** attempt;
      const wait = typeof ra === 'number' && ra >= 0 ? ra * 1000 : backoff + Math.floor(random() * baseMs);
      await sleep(wait);
    }
  }
}
