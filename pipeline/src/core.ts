// Jádro zpracování: kontext běhu, hlídaný LLM klient (limity + retry + denní strop), sestavení karty.
import { createHash } from 'node:crypto';
import type { Card, CardSource, Topic } from '@zablesk/shared';
import type { PipelineConfig } from './config';
import type { LlmClient, GenerateJsonOptions } from './llm';
import type { Source } from './sources';
import type { State } from './state';
import type { Cluster } from './normalize';
import { canonicalUrl, clusterItems } from './normalize';
import { fetchText, type FetchOptions } from './http';
import { extractText } from './extract';
import { fetchSource, type RawItem } from './fetchers/index';
import { createRateLimiter, type Clock } from './rateLimiter';
import { HttpError, isDailyQuota, withRetry } from './retry';
import { writeCard } from './author';
import { checkCard } from './checker';
import { assignVerification } from './label';
import { computeWow } from './wow';
import { isRejection, reject, type Rejection } from './types';

export interface Logger {
  info(msg: string): void;
}
export const nullLogger: Logger = { info() {} };

export class CapReachedError extends Error {
  constructor(what: string) {
    super(`Dosažen denní strop: ${what}`);
    this.name = 'CapReachedError';
  }
}

export type Outcome =
  | { status: 'ACCEPTED'; title: string; url: string; sourceId: string; cardId: string; verification: string }
  | { status: 'REJECTED'; title: string; url: string; sourceId: string; reason: string };

export interface Ctx {
  cfg: PipelineConfig;
  llm: LlmClient;
  state: State;
  log: Logger;
  http: FetchOptions;
  now: () => Date;
  sources: Source[];
  outcomes: Outcome[];
  upsert: Card[];
  removeIds: string[];
  sourceCounts: Record<string, number>;
  stoppedBy?: string;
}

export function sha(s: string, n = 10): string {
  return createHash('sha1').update(s).digest('hex').slice(0, n);
}

export function guardClient(
  inner: LlmClient,
  cfg: PipelineConfig,
  state: State,
  opts: { clock?: Clock; sleep?: (ms: number) => Promise<void>; log?: (msg: string) => void } = {},
): LlmClient {
  const lim = {
    writer: createRateLimiter(cfg.rpmWriter, opts.clock),
    checker: createRateLimiter(cfg.rpmChecker, opts.clock),
  };
  const exhausted = new Set<string>(); // modely, kterým v tomto běhu došel denní limit

  async function call<T>(o: GenerateJsonOptions, retries?: number): Promise<T> {
    return withRetry(
      async () => {
        if (state.daily.calls >= cfg.dailyMaxCalls) throw new CapReachedError(`DAILY_MAX_CALLS=${cfg.dailyMaxCalls}`);
        await lim[o.purpose].acquire();
        state.daily.calls++;
        return inner.generateJson<T>(o);
      },
      {
        sleep: opts.sleep,
        retries,
        onRetry: (e, ms, n) => opts.log?.(`  opakuji za ${Math.round(ms / 1000)} s (pokus ${n}): ${(e as Error).message.slice(0, 300)}`),
      },
    );
  }

  return {
    async generateJson<T>(o: GenerateJsonOptions): Promise<T> {
      // Hlavní model a za ním náhradní (GEMINI_MODEL_FALLBACK) pro případ vyčerpaného limitu nebo přetížení.
      const chain = [...new Set([o.model, ...cfg.modelFallbacks])].filter((m) => !exhausted.has(m));
      for (const [i, model] of chain.entries()) {
        const last = i === chain.length - 1;
        try {
          return await call<T>({ ...o, model }, last ? undefined : 2);
        } catch (e) {
          const daily = isDailyQuota(e);
          if (daily) exhausted.add(model);
          const overloaded = e instanceof HttpError && (e.status === 429 || e.status >= 500);
          if (!daily && (last || !overloaded)) throw e;
          if (!last) opts.log?.(`  model ${model} teď nejde (${daily ? 'vyčerpaný denní limit' : 'přetížení'}), zkouším ${chain[i + 1]}`);
        }
      }
      throw new CapReachedError('denní limit všech Gemini modelů (free tier)');
    },
  };
}

export function sourceMap(sources: Source[]): Map<string, Source> {
  return new Map(sources.map((s) => [s.id, s]));
}

const MIN_TEXT = 80;

/** Stáhne text zdrojů (jen v paměti). Zpět vrací jen položky s použitelným textem. */
export async function gatherTexts(ctx: Ctx, cluster: Cluster, maxItems = 3): Promise<{ cluster: Cluster; texts: string[] }> {
  const smap = sourceMap(ctx.sources);
  const items: RawItem[] = [];
  const texts: string[] = [];
  for (const it of cluster.items.slice(0, maxItems)) {
    const src = smap.get(it.sourceId);
    let text = '';
    const summaryOnly = it.videoId || src?.type === 'wikipedia-onthisday';
    if (!summaryOnly) {
      try {
        text = extractText(await fetchText(it.url, ctx.http), it.url);
      } catch (e) {
        ctx.log.info(`  text nelze stáhnout (${it.url}): ${(e as Error).message}; použiji shrnutí z feedu`);
      }
    }
    if (text.length < MIN_TEXT) text = it.summary;
    if (text.length >= MIN_TEXT) {
      items.push(it);
      texts.push(text);
    }
  }
  return { cluster: { key: cluster.key, items }, texts };
}

export const hashTexts = (texts: string[]) => sha(texts.join('\n---\n'), 16);

export function cardId(topic: Topic, clusterKey: string): string {
  return `${topic}-${sha(clusterKey)}`;
}

export interface Built {
  card: Card;
  meta: { sourceUrls: string[]; sourceTitles: string[]; sourceIds: string[]; modelWow: number; contentHash: string };
}

export async function produceCard(
  ctx: Ctx,
  cluster: Cluster,
  mode: 'ai' | 'evergreen',
  prior?: { firstSeenAt: string; id: string },
  pre?: { cluster: Cluster; texts: string[] },
): Promise<Built | Rejection> {
  const { cluster: cl, texts } = pre ?? (await gatherTexts(ctx, cluster));
  if (cl.items.length === 0) return reject('žádný použitelný text zdroje (příliš krátký nebo nedostupný)');
  const smap = sourceMap(ctx.sources);
  const allowed = [...new Set(cl.items.flatMap((i) => smap.get(i.sourceId)?.topics ?? []))] as Topic[];

  const draft = await writeCard(cl, texts, ctx.llm, { model: ctx.cfg.modelWriter, lang: ctx.cfg.lang, allowedTopics: allowed });
  if (isRejection(draft)) return draft;
  const checked = await checkCard(draft, cl, texts, ctx.llm, { model: ctx.cfg.modelChecker });
  if (isRejection(checked)) return checked;

  const now = ctx.now();
  const sources: CardSource[] = [];
  const seen = new Set<string>();
  for (const idx of checked.supportedBy) {
    const it = cl.items[idx];
    const s = smap.get(it.sourceId);
    if (!s || seen.has(canonicalUrl(it.url))) continue;
    seen.add(canonicalUrl(it.url));
    sources.push({ name: s.name, url: it.url, tier: s.tier, publishedAt: it.publishedAt });
  }
  if (sources.length === 0) return reject('žádný zdroj nepodporuje tvrzení');
  const verification = assignVerification(sources);
  const dates = sources.map((s) => (s.publishedAt ? Date.parse(s.publishedAt) : NaN)).filter((n) => !Number.isNaN(n) && n <= now.getTime());
  const publishedAt = mode === 'ai' && dates.length ? new Date(Math.min(...dates)).toISOString() : now.toISOString();
  const topic = draft.topic;
  const wiki = sources.some((s) => /wikipedia\.org/i.test(s.url));
  // Video karta: shluk obsahuje video z kurátorského kanálu → vloží se oficiální přehrávač.
  const vid = cl.items.find((i) => i.videoId && i.videoDurationSec);
  const card: Card = {
    id: prior?.id ?? cardId(topic, cluster.key),
    type: vid ? 'video' : 'text',
    ...(vid ? { video: { provider: 'youtube' as const, videoId: vid.videoId!, channelName: vid.channelName ?? smap.get(vid.sourceId)?.name ?? 'YouTube', durationSec: vid.videoDurationSec! } } : {}),
    topic,
    tags: draft.tags,
    hook: draft.hook,
    body: draft.body,
    whyItMatters: draft.whyItMatters,
    sayIt: draft.sayIt,
    recap: draft.recap,
    ...(draft.tease ? { tease: draft.tease } : {}),
    publishedAt,
    firstSeenAt: prior?.firstSeenAt ?? now.toISOString(),
    verifiedAt: now.toISOString(),
    verification,
    sources,
    claims: checked.claims,
    freshnessHalfLifeHours: mode === 'ai' && topic === 'ai-news' ? 6 : null,
    wowScore: computeWow(draft.modelWow, verification),
    lang: ctx.cfg.lang,
    ...(wiki ? { attribution: 'Parafráze textu z Wikipedie (CC BY-SA 4.0)' } : {}),
  };
  return { card, meta: { sourceUrls: cl.items.map((i) => i.url), sourceTitles: cl.items.map((i) => i.title), sourceIds: cl.items.map((i) => i.sourceId), modelWow: draft.modelWow, contentHash: hashTexts(texts) } };
}

/** Zpracuje shluk, zapíše výsledek do ctx (outcomes, state, upsert). Vrací true, pokud vznikla karta. */
export async function processCluster(ctx: Ctx, cluster: Cluster, mode: 'ai' | 'evergreen'): Promise<boolean> {
  const first = cluster.items[0];
  const keys = cluster.items.map((i) => canonicalUrl(i.url));
  const nowIso = ctx.now().toISOString();
  let res: Built | Rejection;
  try {
    res = await produceCard(ctx, cluster, mode);
  } catch (e) {
    if (e instanceof CapReachedError) throw e;
    const reason = `chyba při zpracování: ${(e as Error).message}`;
    ctx.log.info(`REJECTED  ${first.title} - ${reason}`);
    ctx.outcomes.push({ status: 'REJECTED', title: first.title, url: first.url, sourceId: first.sourceId, reason });
    return false; // nezapisujeme do state, příště to zkusíme znovu
  }
  if (isRejection(res)) {
    ctx.log.info(`REJECTED  ${first.title} - ${res.reason}`);
    ctx.outcomes.push({ status: 'REJECTED', title: first.title, url: first.url, sourceId: first.sourceId, reason: res.reason });
    for (const k of keys) ctx.state.processed[k] = { at: nowIso, outcome: 'rejected', cardId: null, reason: res.reason };
    return false;
  }
  const { card, meta } = res;
  if (ctx.state.cards[card.id]) {
    ctx.log.info(`PŘESKOČENO ${first.title} - karta ${card.id} už existuje`);
    for (const k of keys) ctx.state.processed[k] = { at: nowIso, outcome: 'accepted', cardId: card.id };
    return false;
  }
  ctx.log.info(`ACCEPTED  ${first.title} -> ${card.id} [${card.verification}] wow=${card.wowScore}`);
  ctx.outcomes.push({ status: 'ACCEPTED', title: first.title, url: first.url, sourceId: first.sourceId, cardId: card.id, verification: card.verification });
  for (const k of keys) ctx.state.processed[k] = { at: nowIso, outcome: 'accepted', cardId: card.id };
  ctx.state.cards[card.id] = { id: card.id, topic: card.topic, mode, firstSeenAt: card.firstSeenAt, clusterKey: cluster.key, ...meta };
  ctx.state.daily.cards++;
  if (mode === 'evergreen') ctx.state.daily.evergreen++;
  ctx.upsert.push(card);
  return true;
}

export const MAX_PER_SOURCE = 10;
export const MAX_AGE_HOURS = 72;

/** Stáhne položky ze zdrojů; chyby jednoho zdroje nezastaví ostatní. */
export async function collectItems(ctx: Ctx, sources: Source[]): Promise<RawItem[]> {
  const all: RawItem[] = [];
  for (const s of sources) {
    try {
      const items = await fetchSource(s, ctx.http, ctx.now());
      ctx.sourceCounts[s.id] = (ctx.sourceCounts[s.id] ?? 0) + items.length;
      ctx.log.info(`zdroj ${s.id}: ${items.length} položek`);
      all.push(...items);
    } catch (e) {
      ctx.sourceCounts[s.id] ??= 0;
      ctx.log.info(`zdroj ${s.id}: CHYBA ${(e as Error).message}`);
    }
  }
  return all;
}

export function capsReached(ctx: Ctx, mode: 'ai' | 'evergreen'): string | null {
  if (ctx.state.daily.cards >= ctx.cfg.dailyMaxCards) return `DAILY_MAX_CARDS=${ctx.cfg.dailyMaxCards}`;
  if (ctx.state.daily.calls >= ctx.cfg.dailyMaxCalls) return `DAILY_MAX_CALLS=${ctx.cfg.dailyMaxCalls}`;
  if (mode === 'evergreen' && ctx.state.daily.evergreen >= ctx.cfg.evergreenPerDay) return `EVERGREEN_PER_DAY=${ctx.cfg.evergreenPerDay}`;
  return null;
}

/** Režim ai: aktuální zprávy ze všech zdrojů kromě evergreen. */
export async function runAi(ctx: Ctx): Promise<void> {
  const srcs = ctx.sources.filter((s) => s.type !== 'wikipedia-onthisday');
  const items = await collectItems(ctx, srcs);
  const cutoff = ctx.now().getTime() - MAX_AGE_HOURS * 3600_000;
  const perSource = new Map<string, number>();
  const fresh = items
    .filter((i) => !i.publishedAt || Date.parse(i.publishedAt) >= cutoff)
    .sort((a, b) => Date.parse(b.publishedAt ?? '') - Date.parse(a.publishedAt ?? '') || 0)
    .filter((i) => {
      const n = perSource.get(i.sourceId) ?? 0;
      perSource.set(i.sourceId, n + 1);
      return n < (ctx.sources.find((x) => x.id === i.sourceId)?.maxPerRun ?? MAX_PER_SOURCE);
    })
    .filter((i) => !ctx.state.processed[canonicalUrl(i.url)]);
  // Úspora free tieru: v jednom běhu jen N shluků, přednost mají oficiální zdroje a nejčerstvější zprávy.
  // Zbytek se zpracuje v dalších bězích (pipeline běží každých 15 minut).
  const smap = sourceMap(ctx.sources);
  const tierRank = { official: 0, trusted: 1, reference: 2, general: 3 } as const;
  const rank = (cl: Cluster) => Math.min(...cl.items.map((i) => tierRank[smap.get(i.sourceId)?.tier ?? 'general']));
  const newest = (cl: Cluster) => Math.max(...cl.items.map((i) => Date.parse(i.publishedAt ?? '') || 0));
  const allClusters = clusterItems(fresh).sort((a, b) => rank(a) - rank(b) || newest(b) - newest(a));
  const clusters = allClusters.slice(0, ctx.cfg.maxClustersPerRun);
  ctx.log.info(`režim ai: ${items.length} položek, ${fresh.length} nových, ${allClusters.length} shluků, zpracuji ${clusters.length} (MAX_CLUSTERS_PER_RUN=${ctx.cfg.maxClustersPerRun})`);
  for (const cl of clusters) {
    const cap = capsReached(ctx, 'ai');
    if (cap) {
      ctx.stoppedBy = cap;
      ctx.log.info(`STOP: ${cap} - končím řádně, zbylé shluky příště`);
      return;
    }
    try {
      await processCluster(ctx, cl, 'ai');
    } catch (e) {
      if (e instanceof CapReachedError) {
        ctx.stoppedBy = e.message;
        ctx.log.info(`STOP: ${e.message} - končím řádně`);
        return;
      }
      throw e;
    }
  }
}
