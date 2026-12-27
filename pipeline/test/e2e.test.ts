import { existsSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { validateFeedFile } from '@zablesk/shared';
import { loadConfig, type Flags } from '../src/config';
import { clearRobotsMemo } from '../src/http';
import { createMockClient, defaultMockHandler } from '../src/mock';
import { parseSources, loadSources } from '../src/sources';
import { parseArgs, runPipeline } from '../src/run';
import { fakeFetch, fixture } from './helpers';

beforeEach(() => clearRobotsMemo());

function fakeClock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
}
const NOW = new Date('2026-12-15T12:00:00Z');
const feedXml = fixture('rss2.xml')
  .replace('https://blog.example.com/alfa?utm_source=rss', 'https://blog.example.com/alfa?utm_source=rss')
  .replace('<description>Krátký popis.</description>', '<description>Druhý příspěvek o modelu Beta.</description>');
const web = {
  'https://blog.example.com/feed.xml': feedXml,
  'https://blog.example.com/alfa?utm_source=rss': fixture('article.html'),
  'https://blog.example.com/dva': fixture('article2.html'),
  'https://cs.wikipedia.org/api/rest_v1/feed/onthisday/selected/12/15': fixture('onthisday.json'),
};

async function setup(flags: Partial<Flags> = {}, env: Record<string, string> = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'zrun-'));
  const cfg = loadConfig(env, { dryRun: false, mock: true, mode: 'ai', ...flags }, root);
  return { root, cfg };
}
const deps = (llm = createMockClient((o) => {
  const base = defaultMockHandler(o) as any;
  // autor si "vymyslí" jádrové tvrzení u druhého článku, kontrolor ho musí zamítnout
  if (o.purpose === 'writer' && o.prompt.includes('Beta')) base.claims[0] = { text: 'Cena je 99 dolarů za milion tokenů', core: true };
  return base;
})) => ({
  llm,
  now: () => NOW,
  http: { fetch: fakeFetch(web), respectRobots: false },
  sources: loadSources(path.join(import.meta.dirname, 'fixtures', 'sources.test.yaml')).filter((s) => s.enabled),
  sleep: async () => {},
  clock: fakeClock(),
  logsDir: null,
});

describe('sources.yaml', () => {
  it('fixture se načte a výchozí enabled=true', () => {
    const s = loadSources(path.join(import.meta.dirname, 'fixtures', 'sources.test.yaml'));
    expect(s).toHaveLength(3);
    expect(s[0].enabled).toBe(true);
    expect(s[2].enabled).toBe(false);
  });
  it('neplatný zdroj vyhodí srozumitelnou chybu', () => {
    expect(() => parseSources('sources:\n  - {id: a, name: A, type: ftp, url: x, tier: official, topics: [tech], language: en}')).toThrow(/Neplatný sources.yaml/);
  });
  it('skutečný pipeline/sources.yaml (pokud existuje) je platný', () => {
    const p = path.join(import.meta.dirname, '..', 'sources.yaml');
    if (existsSync(p)) expect(loadSources(p).length).toBeGreaterThan(0);
  });
});

describe('CLI přepínače', () => {
  it('parseArgs', () => {
    expect(parseArgs(['--dry-run', '--mock', '--source', 'x', '--mode', 'ai'])).toEqual({ dryRun: true, mock: true, source: 'x', mode: 'ai' });
    expect(() => parseArgs(['--mode', 'nope'])).toThrow();
  });
});

describe('end-to-end s mock klientem', () => {
  it('jedna karta přijata, druhá zamítnuta s důvodem; feed je validní', async () => {
    const { cfg } = await setup();
    const res = await runPipeline(cfg, deps());
    const acc = res.outcomes.filter((o) => o.status === 'ACCEPTED');
    const rej = res.outcomes.filter((o) => o.status === 'REJECTED');
    expect(acc).toHaveLength(1);
    expect(rej).toHaveLength(1);
    expect((rej[0] as { reason: string }).reason).toMatch(/jádro karty neověřeno/);
    expect(res.lines.join('\n')).toContain('Model kontrolora (checker): gemini-3.5-flash-lite');
    expect(res.lines.join('\n')).toContain('--- Zamítnuté karty ---');

    const feed = JSON.parse(await readFile(path.join(cfg.paths.feedDir, 'cards.json'), 'utf8'));
    const v = validateFeedFile(feed);
    expect(v.ok && v.rejected).toEqual([]);
    expect(feed.cards).toHaveLength(1);
    const c = feed.cards[0];
    expect(c.verification).toBe('OFFICIAL');
    expect(c.freshnessHalfLifeHours).toBe(6);
    expect(c.id).toMatch(/^ai-news-[0-9a-f]{10}$/);
    // celý text zdroje se do feedu nikdy nezapisuje
    expect(JSON.stringify(feed)).not.toContain('Vývojáři mohou začít okamžitě pomocí dokumentace');
  });

  it('idempotence: druhý běh nic nepřidá a nevolá LLM', async () => {
    const { cfg } = await setup();
    await runPipeline(cfg, deps());
    const llm2 = createMockClient();
    const res2 = await runPipeline(cfg, deps(llm2));
    expect(res2.outcomes).toHaveLength(0);
    expect(llm2.calls).toHaveLength(0);
    expect(res2.cardsInFeed).toBe(1);
  });

  it('dry-run nezapíše feed ani stav', async () => {
    const { cfg } = await setup({ dryRun: true });
    await runPipeline(cfg, deps());
    expect(existsSync(path.join(cfg.paths.feedDir, 'cards.json'))).toBe(false);
    expect(existsSync(cfg.paths.stateFile)).toBe(false);
  });

  it('denní strop karet: běh skončí řádně a zaloguje to', async () => {
    const { cfg } = await setup({}, { DAILY_MAX_CARDS: '1' });
    const res = await runPipeline(cfg, deps(createMockClient(defaultMockHandler)));
    expect(res.outcomes.filter((o) => o.status === 'ACCEPTED')).toHaveLength(1);
    expect(res.stoppedBy).toContain('DAILY_MAX_CARDS=1');
  });

  it('denní strop volání LLM: zastaví se bez pádu', async () => {
    const { cfg } = await setup({}, { DAILY_MAX_CALLS: '1' });
    const res = await runPipeline(cfg, deps());
    expect(res.stoppedBy).toContain('DAILY_MAX_CALLS');
    expect(res.cardsInFeed).toBe(0);
  });

  it('evergreen: karta z Wikipedie s REFERENCE a atribucí', async () => {
    const { cfg } = await setup({ mode: 'evergreen' });
    const d = deps();
    const res = await runPipeline(cfg, d);
    expect(res.outcomes.filter((o) => o.status === 'ACCEPTED')).toHaveLength(1);
    const feed = JSON.parse(await readFile(path.join(cfg.paths.feedDir, 'cards.json'), 'utf8'));
    expect(feed.cards[0]).toMatchObject({ verification: 'REFERENCE', topic: 'history', freshnessHalfLifeHours: null });
    expect(feed.cards[0].attribution).toContain('CC BY-SA');
  });

  it('recheck: zdroj 404 odstraní kartu', async () => {
    const { cfg } = await setup();
    await runPipeline(cfg, deps());
    // 404 na zdroji
    const gone = deps();
    gone.http = { fetch: fakeFetch({ ...web, 'https://blog.example.com/alfa?utm_source=rss': 404 }), respectRobots: false };
    const r2 = await runPipeline({ ...cfg, flags: { ...cfg.flags, mode: 'recheck' } }, gone);
    expect(r2.cardsInFeed).toBe(0);
    expect(r2.lines.join('\n')).toContain('REMOVED');
  });

  it('recheck: nezávislá doména hlásí totéž -> povýšení na MULTI', async () => {
    const { cfg } = await setup();
    const srcA = { id: 'a', name: 'Blog A', type: 'rss' as const, url: 'https://blog.example.com/feed.xml', tier: 'general' as const, topics: ['ai-news' as const], language: 'en', enabled: true };
    const srcB = { ...srcA, id: 'b', name: 'Web B', url: 'https://other.example.org/feed.xml' };
    const feedB = feedXml.replace(/https:\/\/blog\.example\.com/g, 'https://other.example.org');
    const d1 = deps();
    d1.sources = [srcA];
    await runPipeline(cfg, d1);
    const before = JSON.parse(await readFile(path.join(cfg.paths.feedDir, 'cards.json'), 'utf8'));
    expect(before.cards[0].verification).toBe('UNVERIFIED');
    const d2 = deps();
    d2.sources = [srcA, srcB];
    d2.http = { fetch: fakeFetch({ ...web, 'https://other.example.org/feed.xml': feedB, 'https://other.example.org/alfa?utm_source=rss': fixture('article.html') }), respectRobots: false };
    const r2 = await runPipeline({ ...cfg, flags: { ...cfg.flags, mode: 'recheck' } }, d2);
    expect(r2.lines.join('\n')).toContain('UPGRADED');
    const after = JSON.parse(await readFile(path.join(cfg.paths.feedDir, 'cards.json'), 'utf8'));
    expect(after.cards[0].verification).toBe('MULTI');
    expect(after.cards[0].sources).toHaveLength(2);
  });

  it('recheck: změněný obsah zdroje spustí nové psaní a kontrolu', async () => {
    const { cfg } = await setup();
    await runPipeline(cfg, deps());
    const changed = deps();
    changed.http = { fetch: fakeFetch({ ...web, 'https://blog.example.com/alfa?utm_source=rss': fixture('article.html').replace('200 tisíc', '300 tisíc') }), respectRobots: false };
    const r2 = await runPipeline({ ...cfg, flags: { ...cfg.flags, mode: 'recheck' } }, changed);
    expect(r2.lines.join('\n')).toContain('UPDATED');
    expect(r2.cardsInFeed).toBe(1);
  });
});

describe('evergreen: stejný článek ve dvou jazycích', () => {
  it('z české a anglické Wikipedie o téže věci vznikne jen jedna karta', async () => {
    const { cfg } = await setup({ mode: 'evergreen' });
    const api = (lang: string) => `https://${lang}.wikipedia.org/api/rest_v1/feed/onthisday/selected/12/15`;
    const event = (lang: string) => JSON.stringify({ selected: [{ text: 'Loď vyplula na výpravu.', year: 1831, pages: [{ title: 'HMS_Beagle', content_urls: { desktop: { page: `https://${lang}.wikipedia.org/wiki/HMS_Beagle` } }, extract: 'HMS Beagle byla britská výzkumná loď, která v roce 1831 vyplula z anglického přístavu na dlouhou cestu kolem světa. Na palubě cestoval přírodovědec Charles Darwin a během plavby sbíral vzorky hornin, rostlin a živočichů. Poznatky z výpravy později využil ve své knize o původu druhů. Loď předtím mapovala pobřeží Jižní Ameriky a po návratu sloužila při průzkumu Austrálie.' }] }] });
    const sources = parseSources(`sources:
  - { id: w-cs, name: cs, type: wikipedia-onthisday, url: '${api('cs').replace('12/15', '{MM}/{DD}')}', tier: reference, topics: [history], language: cs }
  - { id: w-en, name: en, type: wikipedia-onthisday, url: '${api('en').replace('12/15', '{MM}/{DD}')}', tier: reference, topics: [history], language: en }`);
    const res = await runPipeline(cfg, { ...deps(), sources, http: { fetch: fakeFetch({ [api('cs')]: event('cs'), [api('en')]: event('en') }), respectRobots: false } });
    expect(res.outcomes.filter((o) => o.status === 'ACCEPTED')).toHaveLength(1);
  });
});
