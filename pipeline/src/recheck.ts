// Režim recheck: karty mladší než 48 h znovu ověří proti zdrojům.
import type { Card } from '@zablesk/shared';
import { fetchText } from './http';
import { HttpError } from './retry';
import { extractText } from './extract';
import { canonicalUrl, titleSimilarity } from './normalize';
import { assignVerification, registrableDomain } from './label';
import { computeWow } from './wow';
import { verifyClaims } from './checker';
import { isRejection } from './types';
import { collectItems, hashTexts, produceCard, sourceMap, CapReachedError, type Ctx } from './core';
import type { RawItem } from './fetchers/index';

export const RECHECK_WINDOW_MS = 48 * 3600_000;

export async function runRecheck(ctx: Ctx, existing: Card[]): Promise<void> {
  const nowMs = ctx.now().getTime();
  const justMade = new Set(ctx.upsert.map((c) => c.id));
  const recent = Object.values(ctx.state.cards).filter((m) => m.mode === 'ai' && !justMade.has(m.id) && nowMs - Date.parse(m.firstSeenAt) < RECHECK_WINDOW_MS);
  ctx.log.info(`režim recheck: ${recent.length} karet mladších než 48 h`);
  if (!recent.length) return;
  const fresh = { ...ctx, http: { ...ctx.http, cacheTtlMs: 0 } } as Ctx;
  const smap = sourceMap(ctx.sources);
  const cards = new Map(existing.map((c) => [c.id, c]));
  let feedItems: RawItem[] | null = null;

  for (const meta of recent) {
    const card = cards.get(meta.id);
    if (!card) continue;
    try {
      // 1) znovu stáhnout zdroje
      const live: { it: RawItem; text: string }[] = [];
      let gone = 0;
      for (let i = 0; i < meta.sourceUrls.length; i++) {
        const url = meta.sourceUrls[i];
        const it: RawItem = {
          sourceId: meta.sourceIds[i],
          title: meta.sourceTitles[i],
          url,
          publishedAt: card.sources.find((s) => canonicalUrl(s.url) === canonicalUrl(url))?.publishedAt ?? null,
          summary: '',
        };
        try {
          live.push({ it, text: extractText(await fetchText(url, fresh.http), url) });
        } catch (e) {
          if (e instanceof HttpError && (e.status === 404 || e.status === 410)) gone++;
          else ctx.log.info(`  recheck ${meta.id}: zdroj ${url} dočasně nedostupný (${(e as Error).message})`);
        }
      }
      if (gone === meta.sourceUrls.length) {
        ctx.log.info(`REMOVED   ${card.hook} - všechny zdroje vrací 404/410`);
        ctx.removeIds.push(meta.id);
        delete ctx.state.cards[meta.id];
        continue;
      }

      let current = card;
      const usable = live.filter((l) => l.text.length >= 80);
      // 2) změna obsahu -> znovu autor + kontrolor
      if (usable.length) {
        const texts = usable.map((l) => l.text);
        if (hashTexts(texts) !== meta.contentHash) {
          ctx.log.info(`  recheck ${meta.id}: obsah zdroje se změnil, přepočítávám`);
          const cluster = { key: meta.clusterKey, items: usable.map((l) => l.it) };
          const res = await produceCard(ctx, cluster, 'ai', { id: meta.id, firstSeenAt: meta.firstSeenAt }, { cluster, texts });
          if (isRejection(res)) {
            ctx.log.info(`REMOVED   ${card.hook} - po změně zdroje neprošla kontrolou: ${res.reason}`);
            ctx.outcomes.push({ status: 'REJECTED', title: card.hook, url: meta.sourceUrls[0], sourceId: meta.sourceIds[0], reason: `recheck: ${res.reason}` });
            ctx.removeIds.push(meta.id);
            delete ctx.state.cards[meta.id];
            continue;
          }
          current = res.card;
          Object.assign(meta, res.meta);
          ctx.upsert.push(current);
          ctx.log.info(`UPDATED   ${current.hook} [${current.verification}]`);
        }
      }

      // 3) povýšení na MULTI: nezávislá doména hlásí tutéž událost
      if (current.verification === 'REFERENCE' || current.verification === 'UNVERIFIED') {
        feedItems ??= await collectItems(ctx, ctx.sources.filter((s) => s.type !== 'wikipedia-onthisday'));
        const known = new Set(current.sources.map((s) => registrableDomain(s.url)));
        const cand = feedItems.find(
          (it) =>
            !known.has(registrableDomain(it.url)) &&
            meta.sourceTitles.some((t) => titleSimilarity(t, it.title) >= 0.55) &&
            (!it.publishedAt || Math.abs(Date.parse(it.publishedAt) - Date.parse(current.publishedAt)) <= RECHECK_WINDOW_MS),
        );
        const csrc = cand && smap.get(cand.sourceId);
        if (cand && csrc) {
          let text = '';
          try {
            text = extractText(await fetchText(cand.url, fresh.http), cand.url);
          } catch {
            /* použijeme shrnutí */
          }
          if (text.length < 80) text = cand.summary;
          const cluster = { key: cand.url, items: [cand] };
          const verdicts = await verifyClaims(current.claims.map((c) => c.text), cluster, [text], ctx.llm, { model: ctx.cfg.modelChecker });
          if (Array.isArray(verdicts) && verdicts.length && verdicts.every((v) => v.supported)) {
            const sources = [...current.sources, { name: csrc.name, url: cand.url, tier: csrc.tier, publishedAt: cand.publishedAt }];
            const verification = assignVerification(sources);
            current = { ...current, sources, verification, verifiedAt: ctx.now().toISOString(), wowScore: computeWow(meta.modelWow ?? 0.5, verification) };
            ctx.upsert.push(current);
            meta.sourceUrls.push(cand.url);
            meta.sourceTitles.push(cand.title);
            meta.sourceIds.push(cand.sourceId);
            ctx.log.info(`UPGRADED  ${current.hook} -> ${verification} (nový zdroj ${registrableDomain(cand.url)})`);
          }
        }
      }
    } catch (e) {
      if (e instanceof CapReachedError) {
        ctx.stoppedBy = e.message;
        ctx.log.info(`STOP: ${e.message} - končím recheck řádně`);
        return;
      }
      ctx.log.info(`  recheck ${meta.id}: chyba ${(e as Error).message}`);
    }
  }
}
