// Pojistka z tvrdého omezení č. 1: v kódu aplikace ani pipeline nesmí být volání Claude/Anthropic.
// Prochází app/src, pipeline/src, shared/src a hledá zakázané vzory. Spouští se v testech i v CI.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['app/src', 'pipeline/src', 'shared/src', 'app/capacitor.config.ts'];
const FORBIDDEN = [/@anthropic-ai\//i, /api\.anthropic\.com/i, /\bfrom\s+['"]anthropic['"]/i, /\bclaude\s+-p\b/i, /spawn\(\s*['"]claude['"]/i];

function* walk(p) {
  let st;
  try { st = statSync(p); } catch { return; }
  if (st.isDirectory()) for (const f of readdirSync(p)) yield* walk(join(p, f));
  else if (/\.(ts|tsx|js|mjs|cjs|json)$/.test(p)) yield p;
}

const hits = [];
for (const r of ROOTS) for (const f of walk(r)) {
  const text = readFileSync(f, 'utf8');
  for (const re of FORBIDDEN) if (re.test(text)) hits.push(`${f}: ${re}`);
}
if (hits.length) {
  console.error('ZAKÁZÁNO – nalezeno volání Anthropic/Claude:\n' + hits.join('\n'));
  process.exit(1);
}
console.log('OK – žádné volání Anthropic/Claude v kódu.');
