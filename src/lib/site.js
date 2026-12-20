// Le scelte del creatore valide per tutti: aspetto del sito (colori di tavolo e carte, accento) e rubrica degli amici.
// Stanno sul server (/api/site); qui se ne tiene una copia per partire subito con i colori giusti.
// L'aspetto diventa variabili CSS sulla pagina (--felt, --rail, --card-back…), lette da tavolo e carte.
import { ref } from 'vue';
import { cleanLook, tidyRoster, DEFAULT_LOOK } from '@shared/protocol.js';
import { messageFor } from './rooms.js';
import { getSessionPin, rememberOwner, applyWords } from './quickWords.js';

const CACHE_KEY = 'sette-site-cache';

function readCache() {
   try {
      return JSON.parse(localStorage.getItem(CACHE_KEY)) ?? {};
   } catch {
      return {};
   }
}
function writeCache(data) {
   try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
   } catch {
      // vale solo per questa sessione
   }
}

const cache = readCache();
export const look = ref(cleanLook(cache.look ?? DEFAULT_LOOK));
export const roster = ref(tidyRoster(cache.roster) ?? []);

const PATTERNS = {
   righe: 'repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.16) 0 2px, transparent 2px 7px)',
   quadri:
      'repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.14) 0 2px, transparent 2px 8px), repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.14) 0 2px, transparent 2px 8px)',
   tinta: 'none',
};

// testo leggibile sull'accento: scuro se l'accento è chiaro, chiaro se è scuro
function inkFor(hex) {
   const n = parseInt(hex.slice(1), 16);
   const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
   return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1a1405' : '#ffffff';
}

/** Mette l'aspetto sulla pagina (anche solo per l'anteprima, senza salvarlo). */
export function applyLook(value, el = document.documentElement) {
   const l = cleanLook(value);
   el.style.setProperty('--felt', l.felt);
   el.style.setProperty('--rail', l.rail);
   el.style.setProperty('--card-back', l.back);
   el.style.setProperty('--card-back-pattern', PATTERNS[l.pattern]);
   el.style.setProperty('--card-face', l.face);
   el.style.setProperty('--c-accent', l.accent);
   el.style.setProperty('--c-accent-ink', inkFor(l.accent));
   el.style.setProperty(
      '--font-card',
      l.numbers === 'classici' ? "'Fraunces Variable', Georgia, serif" : 'var(--font-display)',
   );
}

function use(data) {
   if (data.look) look.value = cleanLook(data.look);
   if (data.roster) roster.value = tidyRoster(data.roster) ?? [];
   if (data.words) applyWords(data.words);
   applyLook(look.value);
   writeCache({ look: look.value, roster: roster.value });
}

/** Rilegge dal server (all'avvio e all'ingresso in una stanza). Senza rete resta la copia. */
export async function refreshSite() {
   try {
      const res = await fetch('/api/site');
      if (res.ok) use(await res.json());
   } catch {
      // senza rete: resta la copia
   }
}

async function post(path, body) {
   let res;
   try {
      res = await fetch(path, {
         method: 'POST',
         headers: { 'content-type': 'application/json' },
         body: JSON.stringify(body),
      });
   } catch {
      throw new Error('Non riesco a collegarmi. Controlla la connessione e riprova.');
   }
   const data = await res.json().catch(() => ({}));
   if (!res.ok) throw new Error(messageFor(data));
   return data;
}

/** Entra nell'admin: controlla il PIN del creatore e, se è giusto, lo ricorda finché la pagina è aperta. */
export async function adminLogin(pin) {
   await post('/api/admin', { pin });
   rememberOwner(pin);
}

export async function saveLook(value) {
   const data = await post('/api/look', { pin: getSessionPin(), look: value });
   use({ look: data.look });
}

export async function saveRoster(names) {
   const data = await post('/api/roster', { pin: getSessionPin(), names });
   use({ roster: data.roster });
}

applyLook(look.value);
