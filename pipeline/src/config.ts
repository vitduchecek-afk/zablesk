// Konfigurace pipeline z prostředí (.env). Žádné klíče v kódu.
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export type Mode = 'ai' | 'evergreen' | 'recheck' | 'all';
export interface Flags {
  dryRun: boolean;
  mock: boolean;
  source?: string;
  mode: Mode;
}

export interface PipelineConfig {
  geminiApiKey: string;
  modelWriter: string;
  modelChecker: string;
  modelFallbacks: string[];
  lang: string;
  rpmWriter: number;
  rpmChecker: number;
  dailyMaxCards: number;
  dailyMaxCalls: number;
  evergreenPerDay: number;
  maxClustersPerRun: number;
  flags: Flags;
  paths: {
    root: string;
    sources: string;
    cacheDir: string;
    stateFile: string;
    logsDir: string;
    feedDir: string;
  };
}

export const PIPELINE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = path.resolve(PIPELINE_DIR, '..');

function num(env: NodeJS.ProcessEnv, name: string, def: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return def;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new ConfigError(`Neplatná hodnota ${name}="${raw}" (čekám kladné číslo).`);
  return n;
}

export function loadConfig(env: NodeJS.ProcessEnv, flags: Flags, root: string = REPO_ROOT): PipelineConfig {
  const key = (env.GEMINI_API_KEY ?? '').trim();
  if (!flags.mock && !key) {
    throw new ConfigError(
      'Chybí GEMINI_API_KEY. Zkopíruj .env.example do .env a doplň klíč z https://aistudio.google.com/apikey',
    );
  }
  const pipelineDir = path.join(root, 'pipeline');
  return {
    geminiApiKey: key,
    modelWriter: (env.GEMINI_MODEL_WRITER ?? '').trim() || 'gemini-3.8-flash',
    modelChecker: (env.GEMINI_MODEL_CHECKER ?? '').trim() || 'gemini-3.5-flash-lite',
    modelFallbacks: ((env.GEMINI_MODEL_FALLBACK ?? '').trim() || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite')
      .split(',').map((m) => m.trim()).filter(Boolean),
    lang: (env.CONTENT_LANG ?? '').trim() || 'cs',
    rpmWriter: num(env, 'GEMINI_RPM_WRITER', 10),
    rpmChecker: num(env, 'GEMINI_RPM_CHECKER', 15),
    dailyMaxCards: num(env, 'DAILY_MAX_CARDS', 60),
    dailyMaxCalls: num(env, 'DAILY_MAX_CALLS', 400),
    evergreenPerDay: num(env, 'EVERGREEN_PER_DAY', 20),
    maxClustersPerRun: num(env, 'MAX_CLUSTERS_PER_RUN', 8),
    flags,
    paths: {
      root,
      sources: path.join(pipelineDir, 'sources.yaml'),
      cacheDir: path.join(pipelineDir, '.cache'),
      stateFile: path.join(pipelineDir, 'state', 'state.json'),
      logsDir: path.join(pipelineDir, 'logs'),
      feedDir: path.join(root, 'feed'),
    },
  };
}
