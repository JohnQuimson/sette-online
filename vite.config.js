import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
   plugins: [vue()],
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
