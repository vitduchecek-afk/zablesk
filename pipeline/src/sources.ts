import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { z } from 'zod';
import { TOPICS } from '@zablesk/shared';

export const SourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['rss', 'atom', 'youtube-rss', 'wikipedia-onthisday', 'html-changelog', 'hn-algolia', 'github-releases', 'youtube-api']),
  url: z.string().min(1),
  tier: z.enum(['official', 'trusted', 'reference', 'general']),
  topics: z.array(z.enum(TOPICS)).min(1),
  language: z.string().min(2),
  enabled: z.boolean().default(true),
  minPoints: z.number().int().nonnegative().optional(),
  /** Max. položek z tohoto zdroje za běh (např. arXiv, HN). */
  maxPerRun: z.number().int().positive().optional(),
  refreshMinutes: z.number().int().positive().optional(),
});
export const SourcesFileSchema = z.object({ sources: z.array(SourceSchema) });

export type Source = z.infer<typeof SourceSchema>;

export function parseSources(text: string): Source[] {
  const data = parse(text);
  const r = SourcesFileSchema.safeParse(data);
  if (!r.success) {
    throw new Error('Neplatný sources.yaml: ' + r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  const ids = new Set<string>();
  for (const s of r.data.sources) {
    if (ids.has(s.id)) throw new Error(`Neplatný sources.yaml: duplicitní id ${s.id}`);
    ids.add(s.id);
  }
  return r.data.sources;
}

export function loadSources(path: string): Source[] {
  return parseSources(readFileSync(path, 'utf8'));
}
