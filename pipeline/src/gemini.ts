// Skutečný Gemini klient přes REST (bez SDK). Žádné jiné LLM – Claude/Anthropic se nikdy nevolá.
// Ověřeno 2026-12-15: POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent,
// klíč v hlavičce x-goog-api-key, text v candidates[0].content.parts[].text, spotřeba v usageMetadata.
//
// Názvy polí pro strukturovaný JSON výstup se v dokumentaci mění. Klient proto zkouší varianty od nejnovější
// a první, která projde, si zapamatuje. Výstup se vždy znovu validuje v author/checker (nevěříme modelu).
import { HttpError } from './retry';
import type { GenerateJsonOptions, LlmClient } from './llm';

export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const REQUEST_TIMEOUT_MS = 90_000;

type Variant = 'jsonSchema' | 'responseSchema' | 'promptOnly';
const VARIANTS: Variant[] = ['jsonSchema', 'responseSchema', 'promptOnly'];

export interface GeminiUsage {
  model: string;
  purpose: string;
  promptTokens: number;
  outputTokens: number;
  thoughtTokens: number;
}

export interface GeminiClientOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
  onUsage?: (u: GeminiUsage) => void;
  log?: (msg: string) => void;
}

/** Gemini podporuje jen podmnožinu OpenAPI; pro variantu responseSchema převedeme typy na velká písmena. */
function toOpenApiSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(toOpenApiSchema);
  if (s && typeof s === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s)) out[k] = k === 'type' && typeof v === 'string' ? v.toUpperCase() : toOpenApiSchema(v);
    return out;
  }
  return s;
}

export function buildBody(o: GenerateJsonOptions, variant: Variant): Record<string, unknown> {
  const prompt =
    variant === 'promptOnly'
      ? `${o.prompt}\n\nOdpověz POUZE platným JSON objektem podle tohoto JSON Schema (žádný další text):\n${JSON.stringify(o.schema)}`
      : o.prompt;
  const generationConfig: Record<string, unknown> = { responseMimeType: 'application/json', temperature: 0.4 };
  if (variant === 'jsonSchema') generationConfig.responseJsonSchema = o.schema;
  if (variant === 'responseSchema') generationConfig.responseSchema = toOpenApiSchema(o.schema);
  return {
    systemInstruction: { parts: [{ text: o.system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig,
  };
}

/** Odstraní případné ```json ohraničení, které modely občas přidají. */
export function extractJsonText(t: string): string {
  const m = t.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return m ? m[1] : t.trim();
}

export function createGeminiClient(opts: GeminiClientOptions): LlmClient {
  const fetchFn = opts.fetchFn ?? fetch;
  let working: Variant | null = null;

  async function call(o: GenerateJsonOptions, variant: Variant): Promise<unknown> {
    const res = await fetchFn(`${GEMINI_BASE}/models/${encodeURIComponent(o.model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': opts.apiKey },
      body: JSON.stringify(buildBody(o, variant)),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((e: unknown) => {
      // Zaseknutý dotaz bereme jako 504, aby se zopakoval s backoffem.
      if ((e as Error).name === 'TimeoutError') throw new HttpError(504, `Gemini (${o.model}) neodpověděl do ${REQUEST_TIMEOUT_MS / 1000} s`);
      throw e;
    });
    const text = await res.text();
    if (!res.ok) {
      const ra = Number(res.headers.get('Retry-After'));
      let msg = text.slice(0, 400);
      try {
        msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? msg;
      } catch { /* ponech surový text */ }
      // Nikdy nelogujeme klíč; chybová zpráva od Googlu ho neobsahuje.
      throw new HttpError(res.status, `Gemini ${res.status} (${o.model}): ${msg}`, Number.isFinite(ra) && ra > 0 ? ra : undefined);
    }
    const data = JSON.parse(text) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
      promptFeedback?: { blockReason?: string };
    };
    if (data.promptFeedback?.blockReason) throw new Error(`Gemini zablokoval vstup: ${data.promptFeedback.blockReason}`);
    opts.onUsage?.({
      model: o.model,
      purpose: o.purpose,
      promptTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
      thoughtTokens: data.usageMetadata?.thoughtsTokenCount ?? 0,
    });
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const out = parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('');
    if (!out) throw new Error(`Gemini vrátil prázdnou odpověď (finishReason=${data.candidates?.[0]?.finishReason ?? '?'})`);
    return JSON.parse(extractJsonText(out)); // SyntaxError → autor/kontrolor kartu zamítne s důvodem
  }

  return {
    async generateJson<T>(o: GenerateJsonOptions): Promise<T> {
      const order = working ? [working] : VARIANTS;
      let lastErr: unknown;
      for (const v of order) {
        try {
          const r = await call(o, v);
          if (working !== v) opts.log?.(`Gemini: strukturovaný výstup přes variantu "${v}"`);
          working = v;
          return r as T;
        } catch (e) {
          // 400 = server nezná pole schématu → zkus starší variantu. Ostatní chyby (429, 5xx, JSON) pošli dál.
          if (e instanceof HttpError && e.status === 400 && !working) {
            lastErr = e;
            continue;
          }
          throw e;
        }
      }
      throw lastErr;
    },
  };
}
