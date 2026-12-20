// Le parole della chat rapida: un tocco e diventano una nuvoletta al tavolo.
// Ognuno ha le sue, salvate su questo dispositivo (si cambiano da "Parole della chat").
import { ref } from 'vue';
import { cleanSay } from '@shared/protocol.js';

export const DEFAULT_WORDS = ['Coño!', 'Hijo de puta!', 'Putangina', 'Godo', 'Frozen', 'Lasciala', 'Prendi'];
export const MAX_WORDS = 16;

const KEY = 'sette-quick-words';

function load() {
   try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(saved)) return tidy(saved);
   } catch {
      // niente di salvato o archiviazione non disponibile
   }
   return [...DEFAULT_WORDS];
}

/** Pulite, senza doppioni e al massimo MAX_WORDS. */
function tidy(list) {
   const out = [];
   for (const w of list) {
      const clean = cleanSay(w);
      if (clean && !out.includes(clean)) out.push(clean);
   }
   return out.slice(0, MAX_WORDS);
}

/** Le parole di questo dispositivo: la stessa lista ovunque nell'app (chat, finestra delle parole). */
export const quickWords = ref(load());

export function saveWords(list) {
   quickWords.value = tidy(list);
   try {
      localStorage.setItem(KEY, JSON.stringify(quickWords.value));
   } catch {
      // vale solo per questa sessione
   }
}

export const resetWords = () => saveWords(DEFAULT_WORDS);
