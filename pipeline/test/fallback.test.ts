import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { guardClient } from '../src/core';
import type { LlmClient } from '../src/llm';
import { HttpError } from '../src/retry';
import type { State } from '../src/state';

const cfg = loadConfig({ GEMINI_API_KEY: 'k', GEMINI_MODEL_FALLBACK: 'lite', GEMINI_RPM_WRITER: '1000000000' }, { dryRun: true, mock: false, mode: 'ai' });
const state = () => ({ daily: { date: 'x', calls: 0, cards: 0, evergreen: 0 } }) as State;
const req = { model: 'big', system: '', prompt: '', schema: {}, purpose: 'writer' as const };
const daily = () => new HttpError(429, 'Quota exceeded: Generate content requests per day limit exceeded on Free Tier.');

function client(fail: (model: string) => Error | null) {
  const seen: string[] = [];
  const inner: LlmClient = {
    async generateJson<T>(o: { model: string }) {
      seen.push(o.model);
      const e = fail(o.model);
      if (e) throw e;
      return { model: o.model } as T;
    },
  };
  return { seen, llm: guardClient(inner, cfg, state(), { sleep: async () => {} }) };
}

describe('náhradní model', () => {
  it('po vyčerpání denního limitu přepne a hlavní model už nezkouší', async () => {
    const { seen, llm } = client((m) => (m === 'big' ? daily() : null));
    await llm.generateJson(req);
    await llm.generateJson(req);
    expect(seen).toEqual(['big', 'lite', 'lite']);
  });

  it('při přetížení to zkusí 3x a přejde na náhradní', async () => {
    const { seen, llm } = client((m) => (m === 'big' ? new HttpError(503, 'high demand') : null));
    await expect(llm.generateJson(req)).resolves.toEqual({ model: 'lite' });
    expect(seen).toEqual(['big', 'big', 'big', 'lite']);
  });

  it('když dojde limit všem modelům, běh skončí řádně', async () => {
    const { llm } = client(() => daily());
    await expect(llm.generateJson(req)).rejects.toThrow(/denní limit všech/);
    await expect(llm.generateJson(req)).rejects.toThrow(/denní limit všech/);
  });
});
