// Preferenze personali del tavolo ("Il mio tavolo" in sala d'attesa): valgono solo su questo dispositivo.
import { ref, watch } from 'vue';

function stored(key, fallback, allowed) {
   let value = fallback;
   try {
      const saved = localStorage.getItem(key);
      if (allowed.includes(saved)) value = saved;
   } catch {
      /* localStorage non disponibile: si usa il valore di base */
   }
   const r = ref(value);
   watch(r, (v) => {
      try {
         localStorage.setItem(key, v);
      } catch {
         /* niente */
      }
   });
   return r;
}

export const cardSize = stored('sette-card-size', 'small', ['small', 'large']); // carte della mano
export const actionsSide = stored('sette-actions-side', 'right', ['right', 'left']); // colonna delle azioni
