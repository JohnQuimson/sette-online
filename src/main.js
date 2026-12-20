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

refreshSite(); // aspetto e rubrica scelti dal creatore

createApp(App).use(router).mount('#app');
