import { describe, expect, it } from 'vitest';
import { writeCard, buildAuthorPrompt, authorSchema } from '../src/author';
import { checkCard } from '../src/checker';
import { createMockClient } from '../src/mock';
import { isRejection } from '../src/types';
import type { Cluster } from '../src/normalize';

const cluster: Cluster = {
  key: 'k',
  items: [{ sourceId: 's', title: 'Model Alfa vydán', url: 'https://blog.example.com/alfa', publishedAt: null, summary: '' }],
};
const text = 'Firma Příklad oznámila model Alfa. Model podporuje kontext 200 tisíc tokenů. Cena je 3 dolary za milion tokenů.';
const cfg = { model: 'm', lang: 'cs' };

const goodDraft = {
  hook: 'Model Alfa je venku',
  body: 'Firma Příklad oznámila model Alfa s kontextem 200 tisíc tokenů.',
  whyItMatters: 'Delší kontext.',
  sayIt: 'Vyšel nový model.',
  recap: 'Nový model Alfa.',
  topic: 'ai-news',
  tags: ['model'],
  modelWow: 0.7,
  claims: [
    { text: 'Firma Příklad oznámila model Alfa', core: true },
    { text: 'Model podporuje kontext 200 tisíc tokenů', core: false },
  ],
};

describe('autor', () => {
  it('prompt obsahuje zdroje a schéma nemá $ref', () => {
    const p = buildAuthorPrompt(cluster, [text], 'cs');
    expect(p).toContain('[ZDROJ 0]');
    expect(p).toContain(text);
    expect(JSON.stringify(authorSchema())).not.toContain('$ref');
  });
  it('platný JSON projde', async () => {
    const r = await writeCard(cluster, [text], createMockClient(() => goodDraft), cfg);
    expect(isRejection(r)).toBe(false);
  });
  it('neplatný JSON (řetězec, který nejde parsovat) = Rejection', async () => {
    const r = await writeCard(cluster, [text], createMockClient(() => 'tohle není json {'), cfg);
    expect(r).toMatchObject({ rejected: true });
    expect((r as { reason: string }).reason).toContain('JSON');
  });
  it('výjimka SyntaxError z klienta = Rejection', async () => {
    const r = await writeCard(cluster, [text], createMockClient(() => { throw new SyntaxError('Unexpected token'); }), cfg);
    expect(isRejection(r)).toBe(true);
  });
  it('nesplněné schéma / limity = Rejection s důvodem', async () => {
    const noClaims = await writeCard(cluster, [text], createMockClient(() => ({ ...goodDraft, claims: [] })), cfg);
    expect(noClaims).toMatchObject({ rejected: true });
    const longHook = await writeCard(cluster, [text], createMockClient(() => ({ ...goodDraft, hook: 'a '.repeat(20) })), cfg);
    expect((longHook as { reason: string }).reason).toContain('hook');
    const noCore = await writeCard(cluster, [text], createMockClient(() => ({ ...goodDraft, claims: [{ text: 'x y z', core: false }] })), cfg);
    expect(isRejection(noCore)).toBe(true);
  });
});

describe('kontrolor', () => {
  it('odstraní nepodložené nejádrové tvrzení a vrátí podporující zdroje', async () => {
    const draft = (await writeCard(cluster, [text], createMockClient(() => ({
      ...goodDraft,
      claims: [...goodDraft.claims, { text: 'Firma má sídlo na Měsíci', core: false }],
    })), cfg)) as Exclude<Awaited<ReturnType<typeof writeCard>>, { rejected: true }>;
    const checked = await checkCard(draft, cluster, [text], createMockClient(), { model: 'c' });
    expect(isRejection(checked)).toBe(false);
    if (isRejection(checked)) return;
    expect(checked.claims.map((c) => c.text)).toEqual(['Firma Příklad oznámila model Alfa', 'Model podporuje kontext 200 tisíc tokenů']);
    expect(checked.claims.every((c) => c.status === 'supported')).toBe(true);
    expect(checked.removedClaims).toEqual(['Firma má sídlo na Měsíci']);
    expect(checked.supportedBy).toEqual([0]);
  });
  it('padne-li jádro, je to Rejection "jádro karty neověřeno"', async () => {
    const draft = (await writeCard(cluster, [text], createMockClient(() => ({
      ...goodDraft,
      claims: [{ text: 'Cena je 99 dolarů za milion tokenů', core: true }],
    })), cfg)) as any;
    const checked = await checkCard(draft, cluster, [text], createMockClient(), { model: 'c' });
    expect(isRejection(checked)).toBe(true);
    expect((checked as { reason: string }).reason).toMatch(/^jádro karty neověřeno: .*99 dolarů/);
  });
  it('použije volání purpose=checker s modelem kontrolora', async () => {
    const draft = (await writeCard(cluster, [text], createMockClient(() => goodDraft), cfg)) as any;
    const mock = createMockClient();
    await checkCard(draft, cluster, [text], mock, { model: 'model-kontrolor' });
    expect(mock.calls[0]).toMatchObject({ purpose: 'checker', model: 'model-kontrolor' });
  });
  it('podložené tvrzení bez uvedeného zdroje se bere jako nepodložené', async () => {
    const draft = (await writeCard(cluster, [text], createMockClient(() => goodDraft), cfg)) as any;
    const checked = await checkCard(draft, cluster, [text], createMockClient(() => ({ results: [{ index: 0, supported: true, sourceIndexes: [] }, { index: 1, supported: true, sourceIndexes: [0] }] })), { model: 'c' });
    expect(isRejection(checked)).toBe(true);
  });
});
