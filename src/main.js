import { createApp } from 'vue';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import './theme.css';
import App from './App.vue';
import router from './router.js';

createApp(App).use(router).mount('#app');
