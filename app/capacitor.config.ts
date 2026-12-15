import type { CapacitorConfig } from '@capacitor/cli';
import { readFileSync } from 'node:fs';

// Název a ID aplikace: JEDINÉ místo je app/app.identity.json (čte ho i webová část).
const identity = JSON.parse(readFileSync(new URL('./app.identity.json', import.meta.url), 'utf8')) as { name: string; id: string };
const APP_NAME = identity.name;
const APP_ID = identity.id;

const config: CapacitorConfig = {
  appId: APP_ID,
  appName: APP_NAME,
  webDir: 'dist',
  android: {
    // https:// schéma = WebView má platný původ (origin), který YouTube přehrávač vyžaduje.
    // (androidScheme je v Capacitoru 6+ výchozí 'https'; uvádíme výslovně.)
    allowMixedContent: false,
    backgroundColor: '#15171f',
  },
  server: {
    androidScheme: 'https',
    hostname: 'zablesk.app',
  },
  plugins: {
    SplashScreen: { launchShowDuration: 0 },
    // Aplikace je vždy tmavá → světlé ikony stavového řádku i v telefonu se světlým režimem.
    SystemBars: { style: 'DARK' },
  },
};

export default config;
