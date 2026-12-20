<script setup>
import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { MAX_SAY_LENGTH, cleanSay } from '@shared/protocol.js';
import { quickWords, publishWords, resetWords, hasSessionPin, MAX_WORDS } from '@/lib/quickWords.js';

// "Parole della chat": le frasi pronte che diventano una nuvoletta con un tocco. Sono uguali per tutti e le cambia solo
// il creatore del sito: la prima volta chiede il PIN del creatore, poi ogni modifica vale subito per tutti.
const emit = defineEmits(['close']);

const text = ref('');
const input = ref(null);
const closeBtn = ref(null);
const pinField = ref(null);

const locked = ref(!hasSessionPin()); // serve il PIN prima di poter cambiare
const pin = ref('');
const busy = ref(false);
const error = ref('');

async function save(list, withPin) {
   if (busy.value) return false;
   busy.value = true;
   error.value = '';
   try {
      await publishWords(list, withPin);
      locked.value = false;
      return true;
   } catch (e) {
      error.value = e.message;
      if (!hasSessionPin()) locked.value = true;
      return false;
   } finally {
      busy.value = false;
   }
}

async function unlock() {
   if (!/^\d{4,6}$/.test(pin.value)) {
      error.value = 'Il PIN è di 4–6 cifre.';
      return;
   }
   // salva le parole così come sono: se il PIN è giusto, da qui in poi si cambia senza riscriverlo
   if (await save(quickWords.value, pin.value)) {
      pin.value = '';
      await nextTick();
      input.value?.focus();
   }
}

async function add() {
   const clean = cleanSay(text.value);
   if (!clean || quickWords.value.length >= MAX_WORDS) return;
   if (await save([...quickWords.value, clean])) {
      text.value = '';
      input.value?.focus();
   }
}

const remove = (i) => save(quickWords.value.filter((_, k) => k !== i));

function move(i, dir) {
   const list = [...quickWords.value];
   const j = i + dir;
   if (j < 0 || j >= list.length) return;
   [list[i], list[j]] = [list[j], list[i]];
   save(list);
}

async function reset() {
   if (busy.value) return;
   busy.value = true;
   error.value = '';
   try {
      await resetWords();
   } catch (e) {
      error.value = e.message;
   } finally {
      busy.value = false;
   }
}

const onKey = (e) => e.key === 'Escape' && emit('close');
onMounted(async () => {
   window.addEventListener('keydown', onKey);
   await nextTick();
   (locked.value ? pinField.value : closeBtn.value)?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
   <Teleport to="body">
      <div class="backdrop" @click.self="emit('close')">
         <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="words-title">
            <header class="head">
               <div>
                  <h2 id="words-title">Parole della chat</h2>
                  <p class="sub">Le vedono tutti al tavolo. Le cambi solo tu: valgono subito per tutti.</p>
               </div>
               <button ref="closeBtn" type="button" class="x" aria-label="Chiudi" @click="emit('close')">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                     <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
                  </svg>
               </button>
            </header>

            <form v-if="locked" class="add pin-form" @submit.prevent="unlock">
               <label for="owner-pin" class="pin-label">PIN del creatore, per cambiarle</label>
               <input
                  id="owner-pin"
                  ref="pinField"
                  v-model="pin"
                  type="password"
                  inputmode="numeric"
                  maxlength="6"
                  autocomplete="off"
                  placeholder="PIN"
               />
               <button type="submit" class="btn btn-primary" :disabled="busy || pin.length < 4">Sblocca</button>
            </form>

            <p v-if="error" class="error" role="alert">{{ error }}</p>

            <ol v-if="quickWords.length" class="list" :class="{ off: locked }">
               <li v-for="(w, i) in quickWords" :key="w" class="row">
                  <span class="word">{{ w }}</span>
                  <button
                     type="button"
                     class="icon"
                     :disabled="locked || busy || i === 0"
                     :aria-label="`Sposta su: ${w}`"
                     @click="move(i, -1)"
                  >
                     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
                  </button>
                  <button
                     type="button"
                     class="icon"
                     :disabled="locked || busy || i === quickWords.length - 1"
                     :aria-label="`Sposta giù: ${w}`"
                     @click="move(i, 1)"
                  >
                     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                  </button>
                  <button
                     type="button"
                     class="icon danger"
                     :disabled="locked || busy"
                     :aria-label="`Togli: ${w}`"
                     @click="remove(i)"
                  >
                     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
               </li>
            </ol>
            <p v-else class="empty">Nessuna parola: aggiungine una qui sotto.</p>

            <form v-if="!locked" class="add" @submit.prevent="add">
               <label for="new-word" class="sr-only">Nuova parola</label>
               <input
                  id="new-word"
                  ref="input"
                  v-model="text"
                  type="text"
                  :maxlength="MAX_SAY_LENGTH"
                  placeholder="Nuova parola o frase…"
                  autocomplete="off"
                  enterkeyhint="done"
                  :disabled="busy || quickWords.length >= MAX_WORDS"
               />
               <button
                  type="submit"
                  class="btn btn-primary"
                  :disabled="busy || !text.trim() || quickWords.length >= MAX_WORDS"
               >
                  Aggiungi
               </button>
            </form>
            <p class="foot">
               <span>{{ quickWords.length }} su {{ MAX_WORDS }} · uguali per tutti</span>
               <button v-if="!locked" type="button" class="link" :disabled="busy" @click="reset">
                  Rimetti quelle iniziali
               </button>
            </p>
         </section>
      </div>
   </Teleport>
</template>

<style scoped>
.pin-form {
   flex-wrap: wrap;
}

.pin-label {
   flex: 1 0 100%;
   font-size: 0.85rem;
   font-weight: 600;
}

.error {
   margin: 0;
   color: var(--c-danger, #ff6b6b);
   font-size: 0.85rem;
}

.list.off {
   opacity: 0.75;
}

.backdrop {
   position: fixed;
   inset: 0;
   z-index: 2000;
   display: grid;
   place-items: center;
   padding: 16px;
   background: rgba(5, 6, 8, 0.72);
}

.sheet {
   width: min(460px, 100%);
   max-height: calc(100dvh - 32px);
   overflow: auto;
   display: flex;
   flex-direction: column;
   gap: 14px;
   padding: 20px;
   border-radius: 20px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
}

.head {
   display: flex;
   align-items: flex-start;
   justify-content: space-between;
   gap: 12px;
}

h2 {
   margin: 0;
   font-size: 1.25rem;
}

.sub {
   margin: 4px 0 0;
   color: var(--c-muted);
   font-size: 0.9rem;
}

.x {
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: 40px;
   height: 40px;
   border-radius: 50%;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-text);
   cursor: pointer;
}

.list {
   margin: 0;
   padding: 0;
   list-style: none;
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.row {
   display: flex;
   align-items: center;
   gap: 4px;
   padding: 4px 4px 4px 14px;
   border-radius: 12px;
   background: var(--c-surface-2);
   border: 1px solid var(--c-line);
}

.word {
   flex: 1;
   min-width: 0;
   font-weight: 600;
   overflow-wrap: anywhere;
}

.icon {
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: 38px;
   height: 38px;
   border-radius: 10px;
   border: 0;
   background: transparent;
   color: var(--c-muted);
   cursor: pointer;
}

.icon:hover:not(:disabled) {
   background: var(--c-surface);
   color: var(--c-text);
}

.icon.danger:hover {
   color: var(--c-danger);
}

.icon:disabled {
   opacity: 0.3;
   cursor: default;
}

.icon svg {
   width: 18px;
   height: 18px;
   fill: none;
   stroke: currentColor;
   stroke-width: 2.2;
   stroke-linecap: round;
   stroke-linejoin: round;
}

.empty {
   margin: 0;
   color: var(--c-muted);
}

.add {
   display: flex;
   gap: 8px;
}

.add input {
   flex: 1;
   min-width: 0;
   height: 44px;
   padding: 0 12px;
   border-radius: 12px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-bg);
   color: var(--c-text);
   font: inherit;
   font-size: 16px;
}

.add input:focus {
   outline: none;
   border-color: var(--c-accent);
}

.foot {
   margin: 0;
   display: flex;
   flex-wrap: wrap;
   justify-content: space-between;
   gap: 8px;
   color: var(--c-muted);
   font-size: 0.82rem;
}
</style>
