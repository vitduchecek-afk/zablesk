import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import identity from './app.identity.json' with { type: 'json' }

const repoRoot = fileURLToPath(new URL('..', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Název v <title> z app.identity.json
    { name: 'app-name', transformIndexHtml: (html: string) => html.replace('%APP_NAME%', identity.name) },
  ],
  // Relativní cesty: aplikace běží z file/https schématu v Capacitoru i z libovolné podsložky jako PWA.
  base: './',
  server: { fs: { allow: [repoRoot] } },
  build: { target: 'es2022', assetsInlineLimit: 0 },
})
