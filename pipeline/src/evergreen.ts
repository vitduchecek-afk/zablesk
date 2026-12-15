// Režim evergreen: z Wikipedie "On this day" a referenčních zdrojů vyrobí až EVERGREEN_PER_DAY karet denně.
import { canonicalUrl } from './normalize';
import { capsReached, CapReachedError, collectItems, processCluster, type Ctx } from './core';

export async function runEvergreen(ctx: Ctx): Promise<void> {
  const srcs = ctx.sources.filter((s) => s.type === 'wikipedia-onthisday' || s.tier === 'reference');
  const items = (await collectItems(ctx, srcs)).filter((i) => !ctx.state.processed[canonicalUrl(i.url)]);
  ctx.log.info(`režim evergreen: ${items.length} nových kandidátů`);
  for (const it of items) {
    const cap = capsReached(ctx, 'evergreen');
    if (cap) {
      ctx.stoppedBy = cap;
      ctx.log.info(`STOP: ${cap} - končím řádně`);
      return;
    }
    try {
      await processCluster(ctx, { key: canonicalUrl(it.url), items: [it] }, 'evergreen');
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
