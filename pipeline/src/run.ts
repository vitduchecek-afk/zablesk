// CLI a orchestrace: npm run start -w pipeline -- [--dry-run] [--mock] [--source <id>] [--mode ai|evergreen|recheck|all]
import { mkdir, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { loadConfig, ConfigError, REPO_ROOT, type Flags, type Mode, type PipelineConfig } from './config';
import { loadSources, type Source } from './sources';
import { loadState, saveState, dayKey } from './state';
import { publishFeed, readFeedCards } from './publish';
import { guardClient, runAi, type Ctx, type Logger, type Outcome } from './core';
import { runEvergreen } from './evergreen';
import { runRecheck } from './recheck';
import { createMockClient } from './mock';
import { createGeminiClient } from './gemini';
import type { LlmClient } from './llm';
import type { FetchOptions } from './http';
import type { Clock } from './rateLimiter';

export function parseArgs(argv: string[]): Flags {
  const flags: Flags = { dryRun: false, mock: false, mode: 'all' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') flags.dryRun = true;
    else if (a === '--mock') flags.mock = true;
    else if (a === '--source') flags.source = argv[++i];
    else if (a === '--mode') {
      const m = argv[++i];
      if (!['ai', 'evergreen', 'recheck', 'all'].includes(m)) throw new ConfigError(`Neznámý --mode "${m}" (ai|evergreen|recheck|all)`);
      flags.mode = m as Mode;
    } else throw new ConfigError(`Neznámý přepínač ${a}`);
  }
  return flags;
}

export function createLogger(logsDir: string | null, now: () => Date): Logger & { lines: string[]; flush(): Promise<void> } {
  const lines: string[] = [];
  let pending: string[] = [];
  return {
    lines,
    info(msg: string) {
      const line = `${now().toISOString()} ${msg}`;
      lines.push(line);
      pending.push(line);
      console.log(msg);
    },
    async flush() {
      if (!logsDir || !pending.length) return;
      await mkdir(logsDir, { recursive: true });
      await appendFile(path.join(logsDir, `run-${dayKey(now())}.log`), pending.join('\n') + '\n', 'utf8');
      pending = [];
    },
  };
}

export interface RunDeps {
  llm?: LlmClient;
  http?: FetchOptions;
  now?: () => Date;
  sources?: Source[];
  sleep?: (ms: number) => Promise<void>;
  clock?: Clock;
  logsDir?: string | null;
}

export interface RunResult {
  outcomes: Outcome[];
  cardsInFeed: number;
  stoppedBy?: string;
  lines: string[];
}

export async function runPipeline(cfg: PipelineConfig, deps: RunDeps = {}): Promise<RunResult> {
  const now = deps.now ?? (() => new Date());
  const log = createLogger(deps.logsDir === undefined ? cfg.paths.logsDir : deps.logsDir, now);
  const flags = cfg.flags;
  log.info(`=== Záblesk pipeline ${now().toISOString()} | režim=${flags.mode} dry-run=${flags.dryRun} mock=${flags.mock} ===`);
  log.info(`Model autora (writer):   ${cfg.modelWriter}`);
  log.info(`Model kontrolora (checker): ${cfg.modelChecker}`);

  let sources = deps.sources ?? loadSources(cfg.paths.sources);
  sources = sources.filter((s) => s.enabled);
  if (flags.source) {
    sources = sources.filter((s) => s.id === flags.source);
    if (!sources.length) throw new ConfigError(`Zdroj "${flags.source}" neexistuje nebo je vypnutý.`);
  }
  const state = await loadState(cfg.paths.stateFile, now());
  // Spotřeba tokenů podle modelu (zapisuje se do logu – ověření, které modely běží a kolik stojí).
  const usage = new Map<string, { calls: number; inTok: number; outTok: number; thinkTok: number }>();
  const rawLlm = deps.llm ?? (flags.mock
    ? createMockClient()
    : createGeminiClient({
        apiKey: cfg.geminiApiKey,
        log: (m) => log.info(m),
        onUsage: (u) => {
          const k = `${u.purpose}:${u.model}`;
          const e = usage.get(k) ?? { calls: 0, inTok: 0, outTok: 0, thinkTok: 0 };
          e.calls++; e.inTok += u.promptTokens; e.outTok += u.outputTokens; e.thinkTok += u.thoughtTokens;
          usage.set(k, e);
        },
      }));
  const llm = guardClient(rawLlm, cfg, state, { sleep: deps.sleep, clock: deps.clock, log: (m) => log.info(m) });
  const http: FetchOptions = deps.http ?? { cacheDir: cfg.paths.cacheDir, cacheTtlMs: 10 * 60_000 };

  const ctx: Ctx = { cfg, llm, state, log, http, now, sources, outcomes: [], upsert: [], removeIds: [], sourceCounts: {} };
  const existing = await readFeedCards(cfg.paths.feedDir);

  if (flags.mode === 'ai' || flags.mode === 'all') await runAi(ctx);
  if ((flags.mode === 'evergreen' || flags.mode === 'all') && !ctx.stoppedBy) await runEvergreen(ctx);
  if ((flags.mode === 'recheck' || flags.mode === 'all') && !ctx.stoppedBy) await runRecheck(ctx, [...existing, ...ctx.upsert]);

  // upsert může obsahovat stejnou kartu víckrát (nová + aktualizace): poslední vyhrává
  const upsert = [...new Map(ctx.upsert.map((c) => [c.id, c])).values()];
  const pub = await publishFeed({
    feedDir: cfg.paths.feedDir,
    existing,
    upsert,
    removeIds: ctx.removeIds,
    lang: cfg.lang,
    now: now(),
    dryRun: flags.dryRun,
  });
  if (!flags.dryRun) await saveState(cfg.paths.stateFile, state);

  const acc = ctx.outcomes.filter((o) => o.status === 'ACCEPTED');
  const rej = ctx.outcomes.filter((o): o is Extract<Outcome, { status: 'REJECTED' }> => o.status === 'REJECTED');
  log.info('--- Zdroje ---');
  for (const [id, n] of Object.entries(ctx.sourceCounts)) log.info(`  ${id}: ${n} položek`);
  log.info('--- Souhrn ---');
  log.info(`přijato: ${acc.length}, zamítnuto: ${rej.length}, odstraněno: ${ctx.removeIds.length}, karet ve feedu: ${pub.feed.cards.length}, archivováno: ${pub.archivedCount}`);
  log.info(`volání LLM dnes: ${state.daily.calls}/${cfg.dailyMaxCalls}, karet dnes: ${state.daily.cards}/${cfg.dailyMaxCards}`);
  for (const [k, e] of usage) log.info(`  spotřeba ${k}: ${e.calls} volání, vstup ${e.inTok} tok., výstup ${e.outTok} tok., přemýšlení ${e.thinkTok} tok.`);
  if (ctx.stoppedBy) log.info(`Běh ukončen předčasně kvůli stropu: ${ctx.stoppedBy}`);
  if (flags.dryRun) {
    // Náhled obsahu, aby šla kvalita karet posoudit ještě před zápisem do feedu.
    for (const c of upsert) {
      log.info(`--- Náhled [${c.topic} | ${c.verification}] ${c.hook}`);
      log.info(`  ${c.body}`);
      log.info(`  Proč: ${c.whyItMatters}`);
      log.info(`  Řekni to: ${c.sayIt}`);
      log.info(`  Zdroj: ${c.sources[0]?.url ?? '-'}`);
    }
    log.info('DRY-RUN: do feedu ani do stavu se nic nezapsalo.');
  }
  log.info('--- Zamítnuté karty ---');
  if (!rej.length) log.info('  (žádné)');
  else {
    log.info(`  ${'ZDROJ'.padEnd(22)} ${'TITULEK'.padEnd(46)} DŮVOD`);
    for (const r of rej) log.info(`  ${r.sourceId.slice(0, 22).padEnd(22)} ${r.title.slice(0, 44).padEnd(46)} ${r.reason}`);
  }
  await log.flush();
  return { outcomes: ctx.outcomes, cardsInFeed: pub.feed.cards.length, stoppedBy: ctx.stoppedBy, lines: log.lines };
}

async function main() {
  dotenv.config({ path: path.join(REPO_ROOT, '.env'), quiet: true });
  try {
    const flags = parseArgs(process.argv.slice(2));
    const cfg = loadConfig(process.env, flags);
    await runPipeline(cfg);
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(e.message);
      process.exit(2);
    }
    console.error(e);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void main();
