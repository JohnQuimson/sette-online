// Nuova versione del sito. Ogni build ha un numero (__BUILD__) scritto anche in /version.json, che non finisce mai
// nella copia salvata dal service worker: se i due numeri sono diversi, chi sta guardando ha il sito vecchio.
// La pagina non si ricarica mai da sola (si potrebbe essere a metà partita): decide chi tocca "Aggiorna".
import { ref, computed } from 'vue';

const CURRENT = __BUILD__;
const CHECK_EVERY_MS = 5 * 60 * 1000;
const MIN_GAP_MS = 20 * 1000; // tornando più volte sulla pagina non si chiede ogni volta
const INSTALL_MAX_MS = 15 * 1000;

const latest = ref(CURRENT);
const dismissed = ref(''); // la versione per cui si è chiuso l'avviso: resta la voce nell'ingranaggio

export const updateReady = computed(() => latest.value !== CURRENT);
export const updateNotice = computed(() => updateReady.value && dismissed.value !== latest.value);
export const updating = ref(false);
export const updateError = ref('');

export function dismissUpdate() {
   dismissed.value = latest.value;
}

async function fetchVersion() {
   const res = await fetch('/version.json', { cache: 'no-store' });
   if (!res.ok) throw new Error('version');
   const { build } = await res.json();
   if (typeof build !== 'string' || !build) throw new Error('version');
   return build;
}

let lastCheck = 0;
async function check() {
   if (Date.now() - lastCheck < MIN_GAP_MS) return;
   lastCheck = Date.now();
   try {
      latest.value = await fetchVersion();
   } catch {
      // senza rete: si riprova al prossimo giro
   }
}

export function watchUpdates() {
   if (import.meta.env.DEV) return;
   check();
   setInterval(check, CHECK_EVERY_MS);
   // l'app riaperta dalla schermata Home o la scheda ritrovata dopo ore
   document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
   });
   window.addEventListener('online', check);
}

/** Aspetta che il service worker nuovo sia attivo (skipWaiting: lo diventa appena ha scaricato tutto). */
function activated(worker) {
   return new Promise((resolve) => {
      const done = () => {
         if (worker.state === 'activated') resolve(true);
         else if (worker.state === 'redundant') resolve(false);
      };
      worker.addEventListener('statechange', done);
      done();
      setTimeout(() => resolve(false), INSTALL_MAX_MS);
   });
}

/** Scarica la versione nuova e ricarica la pagina. Nome, posto e preferenze restano (sono in localStorage). */
export async function applyUpdate() {
   if (updating.value) return;
   updating.value = true;
   updateError.value = '';
   try {
      await fetchVersion(); // senza rete non si tocca la copia salvata
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
         let ok = true;
         try {
            await reg.update();
            const next = reg.installing ?? reg.waiting;
            if (next) ok = await activated(next);
         } catch {
            ok = false;
         }
         // non si è installata: via la copia vecchia, la pagina si ricarica dalla rete (e la copia si rifà da sola)
         if (!ok) await reg.unregister();
      }
      location.reload();
   } catch {
      updating.value = false;
      updateError.value = 'Non riesco a collegarmi. Riprova.';
   }
}
