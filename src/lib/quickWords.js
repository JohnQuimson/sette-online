// Le parole della chat rapida: un tocco e diventano una nuvoletta al tavolo.
// Sono uguali per tutti e stanno sul server (/api/words); le cambia solo il creatore del sito, con il suo PIN.
// Qui se ne tiene una copia per partire subito (anche prima che risponda il server).
import { ref } from 'vue';
import { DEFAULT_WORDS, MAX_WORDS, tidyWords } from '@shared/protocol.js';
import { messageFor } from './rooms.js';

export { MAX_WORDS };

const CACHE_KEY = 'sette-words-cache';
const OWNER_KEY = 'sette-owner';

function read(key) {
   try {
      return localStorage.getItem(key);
   } catch {
      return null;
   }
}
function write(key, value) {
   try {
      localStorage.setItem(key, value);
   } catch {
      // vale solo per questa sessione
   }
}

function cached() {
   try {
      return tidyWords(JSON.parse(read(CACHE_KEY))) ?? [...DEFAULT_WORDS];
   } catch {
      return [...DEFAULT_WORDS];
   }
}

/** Le parole della chat: la stessa lista ovunque nell'app. */
export const quickWords = ref(cached());

function use(words) {
   quickWords.value = words;
   write(CACHE_KEY, JSON.stringify(words));
}

/** Parole arrivate con il resto delle scelte del sito (/api/site). */
export function applyWords(list) {
   const words = tidyWords(list);
   if (words) use(words);
}

/** Rilegge le parole dal server (all'ingresso in una stanza). Senza rete restano quelle che c'erano. */
export async function refreshWords() {
   try {
      const res = await fetch('/api/words');
      if (!res.ok) return;
      const words = tidyWords((await res.json()).words);
      if (words) use(words);
   } catch {
      // senza rete: restano quelle in memoria
   }
}

// ---------- il creatore ----------

// Questo dispositivo è del creatore? Lo diventa quando crea una stanza o salva le parole con il PIN giusto.
// Serve solo a mostrare "Parole della chat": il server controlla comunque il PIN a ogni modifica.
export const isOwner = ref(read(OWNER_KEY) === '1');

// Il PIN resta solo in memoria finché la pagina è aperta (mai salvato), così non lo si riscrive a ogni modifica
let sessionPin = null;
export const hasSessionPin = () => sessionPin !== null;
export const getSessionPin = () => sessionPin;

/** Chiamata quando il PIN del creatore si è rivelato giusto (stanza creata). */
export function rememberOwner(pin) {
   sessionPin = pin;
   isOwner.value = true;
   write(OWNER_KEY, '1');
}

/** Il creatore salva le parole per tutti. Con `pin` lo usa (e lo ricorda), altrimenti quello già dato. */
export async function publishWords(list, pin = sessionPin) {
   const words = tidyWords(list) ?? [];
   let res;
   try {
      res = await fetch('/api/words', {
         method: 'POST',
         headers: { 'content-type': 'application/json' },
         body: JSON.stringify({ pin, words }),
      });
   } catch {
      throw new Error('Non riesco a collegarmi. Controlla la connessione e riprova.');
   }
   const data = await res.json().catch(() => ({}));
   if (!res.ok) {
      if (data.error === 'wrong_pin' || data.error === 'locked') sessionPin = null;
      throw new Error(messageFor(data));
   }
   rememberOwner(pin);
   use(tidyWords(data.words) ?? words);
}

export const resetWords = (pin) => publishWords(DEFAULT_WORDS, pin);
