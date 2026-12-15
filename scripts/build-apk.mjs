// Sestaví podepsané APK do dist/zablesk.apk jedním příkazem: npm run apk
// Kroky: webová část (Vite) → zkopírování do Android projektu (Capacitor) → Gradle assembleRelease → kopie do dist/.
// Do APK se nedostane žádný API klíč: z .env se čte jen veřejná adresa feedu (FEED_BASE_URL).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const debug = process.argv.includes('--debug');

function envFromDotenv() {
  const out = {};
  const p = path.join(root, '.env');
  if (!existsSync(p)) return out;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(FEED_BASE_URL)\s*=\s*(.*)\s*$/); // čteme VÝHRADNĚ veřejnou adresu feedu
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

function run(cmd, args, opts = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const q = (s) => (isWin && /\s/.test(s) ? `"${s}"` : s);
  const r = spawnSync(q(cmd), args, { stdio: 'inherit', shell: isWin, ...opts });
  if (r.status !== 0) {
    console.error(`\nChyba: příkaz skončil s kódem ${r.status}.`);
    process.exit(r.status ?? 1);
  }
}

const dot = envFromDotenv();
let feedUrl = (process.env.FEED_BASE_URL ?? dot.FEED_BASE_URL ?? '').trim();
// Stačí zadat adresu stránek (https://jmeno.github.io/zablesk) – soubor cards.json se doplní sám.
if (feedUrl && !/\.json$/i.test(feedUrl)) feedUrl = feedUrl.replace(/\/+$/, '') + '/cards.json';
if (feedUrl && !/^https:\/\//.test(feedUrl)) {
  console.error('FEED_BASE_URL musí začínat https://');
  process.exit(1);
}
console.log(feedUrl ? `Adresa feedu: ${feedUrl}` : 'FEED_BASE_URL není nastavená – aplikace poběží jen se vstupními (seed) kartami.');

// Java a Android SDK: výchozí cesty z instalace na tomto počítači, lze přebít proměnnými prostředí.
const env = { ...process.env, VITE_FEED_URL: feedUrl };
env.JAVA_HOME ??= 'C:\\Program Files\\Microsoft\\jdk-21.0.13.103-hotspot';
env.ANDROID_HOME ??= 'D:\\Android\\Sdk';
if (isWin) {
  // Uživatelské jméno s diakritikou rozbíjí dočasné soubory Javy/Gradlu → dočasná složka mimo profil.
  env.GRADLE_USER_HOME ??= 'D:\\Android\\gradle-home';
  env.JAVA_TOOL_OPTIONS ??= '-Djdk.net.unixdomain.tmpdir=D:\\Android\\tmp -Djava.io.tmpdir=D:\\Android\\tmp';
  mkdirSync('D:\\Android\\tmp', { recursive: true });
}

run('node', ['scripts/check-no-anthropic.mjs'], { cwd: root });
run('npm', ['run', 'build', '-w', 'app'], { cwd: root, env });
run('npx', ['cap', 'sync', 'android'], { cwd: path.join(root, 'app'), env });

const android = path.join(root, 'app', 'android');
const task = debug ? 'assembleDebug' : 'assembleRelease';
run(path.join(android, isWin ? 'gradlew.bat' : 'gradlew'), [task, '--no-daemon'], { cwd: android, env });

const built = debug
  ? path.join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
  : path.join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(built)) {
  const unsigned = path.join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release-unsigned.apk');
  if (existsSync(unsigned)) {
    console.error('\nAPK vzniklo NEPODEPSANÉ – chybí D:\\zablesk-klice\\keystore.properties (viz README, část Podpis).');
  } else console.error(`\nAPK nenalezeno: ${built}`);
  process.exit(1);
}
mkdirSync(path.join(root, 'dist'), { recursive: true });
const target = path.join(root, 'dist', debug ? 'zablesk-debug.apk' : 'zablesk.apk');
copyFileSync(built, target);
console.log(`\nHotovo: ${target}`);
