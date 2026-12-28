import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

// Il numero di questa build: dentro l'app e in /version.json. Se non coincidono c'è una versione nuova (src/lib/update.js)
const BUILD = new Date().toISOString();
const versionFile = {
   name: 'sette-version',
   apply: 'build',
   generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) });
   },
};

export default defineConfig({
   define: { __BUILD__: JSON.stringify(BUILD) },
   plugins: [
      vue(),
      versionFile,
      // PWA: si installa sulla schermata Home e si apre come un'app. Il service worker salva solo l'app
      // (html, js, css, font, icone); stanze, profili e storico passano sempre dalla rete.
      VitePWA({
         registerType: 'autoUpdate', // la versione nuova si scarica da sola; per vederla si tocca "Aggiorna"
         includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'],
         manifest: {
            name: 'Sette online',
            short_name: 'Sette',
            description: 'Gioca a Sette con i tuoi amici, ognuno da casa sua.',
            lang: 'it',
            start_url: '/',
            scope: '/',
            display: 'standalone',
            background_color: '#0f1115',
            theme_color: '#0f1115',
            icons: [
               { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
               { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
               { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
         },
         workbox: {
            // version.json resta fuori: va sempre letto dalla rete
            globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
            // le pagine dell'app (es. /r/K7QX) si aprono anche dalla copia salvata...
            navigateFallback: '/index.html',
            // ...ma stanze e API non vanno mai prese dalla copia
            navigateFallbackDenylist: [/^\/parties\//, /^\/api\//],
            cleanupOutdatedCaches: true,
         },
      }),
   ],
   resolve: {
      alias: {
         '@': fileURLToPath(new URL('./src', import.meta.url)),
         '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
      },
   },
   server: {
      // prove con amici fuori casa tramite tunnel Cloudflare gratuito (cloudflared tunnel --url http://localhost:5173)
      allowedHosts: ['.trycloudflare.com'],
      // in sviluppo le stanze girano su wrangler dev (porta 8787)
      proxy: {
         '/parties': { target: 'http://localhost:8787', ws: true },
         '/api': { target: 'http://localhost:8787' },
      },
   },
   test: {
      include: ['shared/**/*.test.js', 'server/**/*.test.js'],
   },
});
