import { describe, expect, it } from 'vitest';
import { buildBody, createGeminiClient, extractJsonText } from '../src/gemini';
import { HttpError } from '../src/retry';

const opts = { model: 'gemini-test', system: 'S', prompt: 'P', schema: { type: 'object', properties: { a: { type: 'string' } } }, purpose: 'writer' as const };

function okResponse(text: string) {
  return new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
  }), { status: 200 });
}

describe('gemini client', () => {
  it('sends the key only in the x-goog-api-key header and parses JSON', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return okResponse('{"a":"b"}'); }) as unknown as typeof fetch;
    const usage: unknown[] = [];
    const c = createGeminiClient({ apiKey: 'SECRET', fetchFn, onUsage: (u) => usage.push(u) });
    expect(await c.generateJson(opts)).toEqual({ a: 'b' });
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
    expect(calls[0].url).not.toContain('SECRET');
    expect((calls[0].init.headers as Record<string, string>)['x-goog-api-key']).toBe('SECRET');
    expect(usage).toHaveLength(1);
  });

  it('falls back to an older schema variant on HTTP 400 and remembers it', async () => {
    const seen: string[] = [];
    const fetchFn = (async (_u: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const v = body.generationConfig.responseJsonSchema ? 'jsonSchema' : body.generationConfig.responseSchema ? 'responseSchema' : 'promptOnly';
      seen.push(v);
      if (v === 'jsonSchema') return new Response(JSON.stringify({ error: { message: 'Unknown name "responseJsonSchema"' } }), { status: 400 });
      return okResponse('```json\n{"a":"x"}\n```');
    }) as unknown as typeof fetch;
    const c = createGeminiClient({ apiKey: 'k', fetchFn });
    await c.generateJson(opts);
    await c.generateJson(opts);
    expect(seen).toEqual(['jsonSchema', 'responseSchema', 'responseSchema']);
  });

  it('throws HttpError with status and Retry-After on 429 (handled by withRetry)', async () => {
    const fetchFn = (async () => new Response('{"error":{"message":"quota","status":"RESOURCE_EXHAUSTED"}}', { status: 429, headers: { 'Retry-After': '7' } })) as unknown as typeof fetch;
    const c = createGeminiClient({ apiKey: 'k', fetchFn });
    const e = (await c.generateJson(opts).catch((x: unknown) => x)) as HttpError;
    expect(e).toBeInstanceOf(HttpError);
    expect(e.status).toBe(429);
    expect(e.retryAfter).toBe(7);
  });

  it('invalid JSON from the model surfaces as SyntaxError (author rejects the card)', async () => {
    const fetchFn = (async () => okResponse('tohle není json')) as unknown as typeof fetch;
    await expect(createGeminiClient({ apiKey: 'k', fetchFn }).generateJson(opts)).rejects.toBeInstanceOf(SyntaxError);
  });

  it('builds bodies for every variant', () => {
    expect(buildBody(opts, 'responseSchema').generationConfig).toMatchObject({ responseSchema: { type: 'OBJECT' } });
    expect(JSON.stringify(buildBody(opts, 'promptOnly'))).toContain('JSON Schema');
    expect(extractJsonText('```json\n{}\n```')).toBe('{}');
  });
});
