import { createApp } from 'vue';
// Manrope per tutta l'interfaccia, Playfair Display per la scritta "Sette" (gli indici delle carte sono in theme.css)
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import '@fontsource/playfair-display/latin-800.css';
import './theme.css';
import App from './App.vue';
import router from './router.js';

createApp(App).use(router).mount('#app');
