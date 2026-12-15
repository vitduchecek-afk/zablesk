// Deterministický mock LLM klient (žádná síť). Slouží pro testy a `--mock` běh.
import type { GenerateJsonOptions, LlmClient } from './llm';

export type MockHandler = (o: GenerateJsonOptions) => unknown | Promise<unknown>;

export function createMockClient(handler: MockHandler = defaultMockHandler): LlmClient & { calls: GenerateJsonOptions[] } {
  const calls: GenerateJsonOptions[] = [];
  return {
    calls,
    async generateJson<T>(o: GenerateJsonOptions): Promise<T> {
      calls.push(o);
      return (await handler(o)) as T;
    },
  };
}

export function parseSourcesFromPrompt(prompt: string): { index: number; title: string; url: string; text: string }[] {
  const out: { index: number; title: string; url: string; text: string }[] = [];
  const re = /\[ZDROJ (\d+)\] ([^\n]*)\n<<<\n([\s\S]*?)\n>>>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(prompt))) {
    const head = m[2];
    const bar = head.lastIndexOf(' | ');
    out.push({
      index: Number(m[1]),
      title: bar >= 0 ? head.slice(0, bar) : head,
      url: bar >= 0 ? head.slice(bar + 3) : '',
      text: m[3],
    });
  }
  return out;
}

export function splitSentences(text: string): string[] {
  return (text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? []).map((s) => s.trim()).filter((s) => s.length > 15);
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const clip = (s: string, n: number) => {
  const w = words(s);
  return w.length <= n ? s.trim() : w.slice(0, n).join(' ') + '…';
};

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function contentTokens(s: string): string[] {
  return (norm(s).match(/[a-z]{5,}|\d+/g) ?? []).map((t) => t.slice(0, 5));
}

/** Výchozí mock: autor postaví kartu z prvních vět, kontrolor ověří shodou slov v textu zdroje. */
export function defaultMockHandler(o: GenerateJsonOptions): unknown {
  if (o.purpose === 'writer') {
    const topics = /Povolená témata: ([^\n]+)/.exec(o.prompt)?.[1]?.split(',').map((s) => s.trim()) ?? ['tech'];
    const srcs = parseSourcesFromPrompt(o.prompt);
    const first = srcs[0];
    const sentences = splitSentences(srcs.map((s) => s.text).join(' '));
    const lead = sentences[0] ?? first?.title ?? 'Bez textu';
    const bodySentences = sentences.slice(0, 3);
    return {
      hook: clip(first?.title ?? lead, 8),
      body: clip(bodySentences.join(' '), 55),
      whyItMatters: clip(sentences[1] ?? lead, 25),
      sayIt: clip(`Prý platí, že ${lead.charAt(0).toLowerCase()}${lead.slice(1)}`, 28),
      recap: clip(lead, 18),
      topic: topics[0],
      tags: [],
      modelWow: 0.6,
      claims: bodySentences.map((s, i) => ({ text: clip(s, 30), core: i === 0 })),
    };
  }
  const srcs = parseSourcesFromPrompt(o.prompt);
  const claims = [...o.prompt.matchAll(/\[TVRZENÍ (\d+)\] ([^\n]*)/g)].map((m) => ({ index: Number(m[1]), text: m[2] }));
  return {
    results: claims.map((c) => {
      const toks = contentTokens(c.text);
      const idx = srcs
        .filter((s) => {
          const have = new Set(contentTokens(s.text));
          return toks.length > 0 && toks.filter((t) => have.has(t)).length / toks.length >= 0.8;
        })
        .map((s) => s.index);
      return { index: c.index, supported: idx.length > 0, sourceIndexes: idx };
    }),
  };
}
