import { createApp } from 'vue';
// Inter per i testi, Bricolage Grotesque per titoli, numeri e carte (restyling 20/12)
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource-variable/bricolage-grotesque/index.css';
import '@fontsource-variable/fraunces/index.css'; // numeri "classici" delle carte (si sceglie nell'admin)
import './theme.css';
import App from './App.vue';
import router from './router.js';
import { refreshSite } from './lib/site.js';
import { watchUpdates } from './lib/update.js';

refreshSite(); // aspetto e rubrica scelti dal creatore
watchUpdates(); // avvisa se c'è una versione nuova del sito

// Niente zoom su telefono e tablet. Chrome rispetta user-scalable=no (index.html); Safari su iPhone/iPad lo ignora,
// quindi qui si fermano il pizzico (gesture*) e lo zoom a due dita. Il doppio tocco lo ferma touch-action in theme.css.
const stopZoom = (e) => e.preventDefault();
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stopZoom);
document.addEventListener(
   'touchmove',
   (e) => {
      if (e.touches.length > 1 || (e.scale !== undefined && e.scale !== 1)) e.preventDefault();
   },
   { passive: false },
);

createApp(App).use(router).mount('#app');
