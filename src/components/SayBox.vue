<script setup>
import { ref, nextTick, onBeforeUnmount } from 'vue';
import { MAX_SAY_LENGTH, SAY_COOLDOWN_MS, cleanSay } from '@shared/protocol.js';

// Nuvolette al tavolo: un tocco sul fumetto apre le frasi pronte e il campo per scrivere.
// Una frase pronta si manda con un tocco; il testo scritto con Invio. Dopo l'invio si chiude.
const emit = defineEmits(['say']);

const QUICK = ['Coño!', 'Hijo de puta!', 'Putangina', 'Godo', 'Frozen', 'Lasciala', 'Prendi'];

const open = ref(false);
const text = ref('');
const input = ref(null);
const waiting = ref(false); // appena mandata: per un attimo non se ne manda un'altra (il server le ignorerebbe)
let waitTimer = null;

async function toggle() {
   open.value = !open.value;
   if (open.value) {
      await nextTick();
      // sul telefono la tastiera coprirebbe il tavolo: il campo si attiva solo se lo tocchi
      if (window.matchMedia('(hover: hover)').matches) input.value?.focus();
   }
}

function send(value) {
   const clean = cleanSay(value);
   if (!clean || waiting.value) return;
   emit('say', clean);
   text.value = '';
   open.value = false;
   waiting.value = true;
   clearTimeout(waitTimer);
   waitTimer = setTimeout(() => (waiting.value = false), SAY_COOLDOWN_MS);
}

function onKey(e) {
   if (e.key === 'Escape') open.value = false;
}

onBeforeUnmount(() => clearTimeout(waitTimer));
</script>

<template>
   <div class="saybox" @keydown="onKey">
      <form v-if="open" id="say-panel" class="panel" @submit.prevent="send(text)">
         <div class="quick" role="group" aria-label="Frasi pronte">
            <button v-for="q in QUICK" :key="q" type="button" class="q" :disabled="waiting" @click="send(q)">
               {{ q }}
            </button>
         </div>
         <div class="row">
            <label for="say-input" class="sr-only">Scrivi una nuvoletta</label>
            <input
               id="say-input"
               ref="input"
               v-model="text"
               type="text"
               :maxlength="MAX_SAY_LENGTH"
               placeholder="Scrivi qualcosa…"
               autocomplete="off"
               enterkeyhint="send"
            />
            <button type="submit" class="send" :disabled="!text.trim() || waiting" aria-label="Manda">
               <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 12l16-8-6 16-2.5-6.5z" />
               </svg>
            </button>
         </div>
      </form>

      <button
         type="button"
         class="toggle"
         :class="{ on: open }"
         :aria-expanded="open"
         aria-controls="say-panel"
         :aria-label="open ? 'Chiudi le nuvolette' : 'Scrivi una nuvoletta'"
         :title="open ? 'Chiudi' : 'Scrivi una nuvoletta'"
         @click="toggle"
      >
         <svg v-if="!open" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
         </svg>
         <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
   </div>
</template>

<style scoped>
.saybox {
   position: absolute;
   left: 10px;
   bottom: 10px;
   z-index: 8;
   display: flex;
   flex-direction: column;
   align-items: flex-start;
   gap: 8px;
}

.toggle {
   display: grid;
   place-items: center;
   width: 44px;
   height: 44px;
   border-radius: 50%;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface);
   color: var(--c-text);
   cursor: pointer;
}

.toggle:hover,
.toggle.on {
   border-color: var(--c-accent);
   color: var(--c-accent);
}

.toggle svg {
   width: 21px;
   height: 21px;
   fill: none;
   stroke: currentColor;
   stroke-width: 1.9;
   stroke-linejoin: round;
   stroke-linecap: round;
}

.panel {
   width: min(300px, calc(100vw - 40px));
   padding: 10px;
   display: flex;
   flex-direction: column;
   gap: 8px;
   border-radius: 14px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
}

.quick {
   display: flex;
   flex-wrap: wrap;
   gap: 6px;
}

.q {
   min-height: 34px;
   padding: 0 11px;
   border-radius: 999px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-text);
   font: inherit;
   font-size: 0.85rem;
   font-weight: 600;
   cursor: pointer;
}

.q:hover:not(:disabled) {
   border-color: var(--c-accent);
}

.row {
   display: flex;
   gap: 6px;
}

input {
   flex: 1;
   min-width: 0;
   height: 40px;
   padding: 0 12px;
   border-radius: 10px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-bg);
   color: var(--c-text);
   font: inherit;
   font-size: 16px; /* sotto i 16px Safari su iPhone ingrandisce la pagina */
}

input:focus {
   outline: none;
   border-color: var(--c-accent);
}

.send {
   display: grid;
   place-items: center;
   width: 40px;
   height: 40px;
   flex-shrink: 0;
   border-radius: 10px;
   border: none;
   background: var(--c-accent);
   color: var(--c-accent-ink);
   cursor: pointer;
}

.send:disabled,
.q:disabled {
   opacity: 0.45;
   cursor: default;
}

.send svg {
   width: 18px;
   height: 18px;
   fill: currentColor;
}
</style>
