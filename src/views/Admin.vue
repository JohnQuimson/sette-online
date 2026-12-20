<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import { cleanLook, DEFAULT_LOOK, cleanName, MAX_NAME_LENGTH, MAX_ROSTER } from '@shared/protocol.js';
import PlayingCard from '@/components/PlayingCard.vue';
import QuickWordsDialog from '@/components/QuickWordsDialog.vue';
import { look, roster, applyLook, adminLogin, saveLook, saveRoster, refreshSite } from '@/lib/site.js';
import { hasSessionPin, quickWords } from '@/lib/quickWords.js';

// La pagina /admin, solo per il creatore del sito (PIN del creatore): aspetto per tutti, rubrica degli amici, parole
// della chat. Il PIN resta solo in memoria finché la pagina è aperta; il server lo controlla a ogni salvataggio.
const unlocked = ref(hasSessionPin());
const pin = ref('');
const busy = ref(false);
const error = ref('');
const section = ref('look'); // look | friends | words
refreshSite();

async function login() {
   if (!/^\d{4,6}$/.test(pin.value)) {
      error.value = 'Il PIN è di 4–6 cifre.';
      return;
   }
   busy.value = true;
   error.value = '';
   try {
      await adminLogin(pin.value);
      unlocked.value = true;
      pin.value = '';
   } catch (e) {
      error.value = e.message;
   } finally {
      busy.value = false;
   }
}

// ---------- Aspetto ----------
const draft = ref(cleanLook(look.value));
watch(look, (v) => {
   if (!changed.value) draft.value = cleanLook(v);
});
const changed = computed(() => JSON.stringify(draft.value) !== JSON.stringify(look.value));
const preview = ref(null);
watch(
   [draft, preview],
   () => {
      if (preview.value) applyLook(draft.value, preview.value);
   },
   { deep: true, immediate: true },
);
const saved = ref('');

const COLORS = [
   { key: 'felt', label: 'Panno', swatches: ['#5e1b26', '#1f5a3e', '#16324f', '#3b2a4a', '#2b2b2b'] },
   { key: 'rail', label: 'Bordo del tavolo', swatches: ['#1e1512', '#3a2418', '#111111', '#4a3b2a', '#22262c'] },
   { key: 'back', label: 'Dorso delle carte', swatches: ['#b8323c', '#1f4f8a', '#1f6a4a', '#5b3a8a', '#222222'] },
   { key: 'face', label: 'Fronte delle carte', swatches: ['#fbf7ef', '#ffffff', '#f3ead8', '#e9eef2'] },
   {
      key: 'accent',
      label: 'Colore del "tocca a te"',
      swatches: ['#f5c451', '#ff8a3d', '#4cc38a', '#7fb7ff', '#f28b82'],
   },
];
const PATTERNS = [
   { id: 'righe', label: 'Righe' },
   { id: 'quadri', label: 'Quadri' },
   { id: 'tinta', label: 'Tinta unita' },
];
const NUMBERS = [
   { id: 'moderni', label: 'Moderni' },
   { id: 'classici', label: 'Classici' },
];

async function publishLook() {
   busy.value = true;
   error.value = '';
   try {
      await saveLook(draft.value);
      saved.value = 'Salvato: lo vedono tutti al prossimo ingresso.';
      setTimeout(() => (saved.value = ''), 3000);
   } catch (e) {
      error.value = e.message;
   } finally {
      busy.value = false;
   }
}
const resetDraft = () => (draft.value = { ...DEFAULT_LOOK });

// ---------- Amici ----------
const newFriend = ref('');
const editing = ref(-1);
const editName = ref('');
const editField = ref(null);

async function storeRoster(list) {
   busy.value = true;
   error.value = '';
   try {
      await saveRoster(list);
      return true;
   } catch (e) {
      error.value = e.message;
      return false;
   } finally {
      busy.value = false;
   }
}
async function addFriend() {
   const name = cleanName(newFriend.value);
   if (!name || roster.value.length >= MAX_ROSTER) return;
   if (roster.value.some((n) => n.toLowerCase() === name.toLowerCase())) {
      error.value = `${name} è già in rubrica.`;
      return;
   }
   if (await storeRoster([...roster.value, name])) newFriend.value = '';
}
async function startEdit(i) {
   editing.value = i;
   editName.value = roster.value[i];
   await nextTick();
   (Array.isArray(editField.value) ? editField.value[0] : editField.value)?.select();
}
async function confirmEdit(i) {
   const name = cleanName(editName.value);
   if (!name) return;
   const list = [...roster.value];
   list[i] = name;
   if (await storeRoster(list)) editing.value = -1;
}
const removeFriend = (i) => storeRoster(roster.value.filter((_, k) => k !== i));

const wordsOpen = ref(false);

const SAMPLE = [
   { suit: 'H', value: 'K' },
   { suit: 'S', value: '7' },
   { suit: 'D', value: 'A' },
   { suit: 'C', value: '10' },
];
</script>

<template>
   <main class="admin">
      <header class="head">
         <router-link to="/" class="wordmark home">sette</router-link>
         <span class="tag">Admin</span>
         <router-link to="/" class="link back">Torna in Home</router-link>
      </header>

      <!-- Prima il PIN del creatore -->
      <form v-if="!unlocked" class="panel gate" novalidate @submit.prevent="login">
         <h1>Admin</h1>
         <label for="admin-pin">PIN del creatore</label>
         <input
            id="admin-pin"
            v-model="pin"
            class="input pin"
            type="password"
            inputmode="numeric"
            autocomplete="off"
            maxlength="6"
            autofocus
         />
         <p v-if="error" class="err" role="alert">{{ error }}</p>
         <button type="submit" class="btn btn-primary btn-lg" :disabled="busy">Entra</button>
      </form>

      <div v-else class="layout">
         <nav class="menu" aria-label="Sezioni">
            <button type="button" :class="{ on: section === 'look' }" @click="section = 'look'">Aspetto</button>
            <button type="button" :class="{ on: section === 'friends' }" @click="section = 'friends'">
               Amici <span class="count">{{ roster.length }}</span>
            </button>
            <button type="button" :class="{ on: section === 'words' }" @click="section = 'words'">
               Parole della chat <span class="count">{{ quickWords.length }}</span>
            </button>
         </nav>

         <!-- Aspetto: vale per tutti -->
         <section v-if="section === 'look'" class="panel look">
            <div class="controls">
               <h2>Aspetto</h2>
               <div v-for="c in COLORS" :key="c.key" class="row">
                  <span class="row-label">{{ c.label }}</span>
                  <div class="swatches">
                     <button
                        v-for="sw in c.swatches"
                        :key="sw"
                        type="button"
                        class="swatch"
                        :class="{ on: draft[c.key] === sw }"
                        :style="{ background: sw }"
                        :aria-label="`${c.label}: ${sw}`"
                        @click="draft[c.key] = sw"
                     ></button>
                     <label class="custom" :aria-label="`${c.label}: altro colore`">
                        <input v-model="draft[c.key]" type="color" />
                     </label>
                  </div>
               </div>
               <div class="row">
                  <span class="row-label">Motivo del dorso</span>
                  <div class="seg">
                     <button
                        v-for="p in PATTERNS"
                        :key="p.id"
                        type="button"
                        :class="{ on: draft.pattern === p.id }"
                        @click="draft.pattern = p.id"
                     >
                        {{ p.label }}
                     </button>
                  </div>
               </div>
               <div class="row">
                  <span class="row-label">Numeri delle carte</span>
                  <div class="seg">
                     <button
                        v-for="n in NUMBERS"
                        :key="n.id"
                        type="button"
                        :class="{ on: draft.numbers === n.id }"
                        @click="draft.numbers = n.id"
                     >
                        {{ n.label }}
                     </button>
                  </div>
               </div>
               <p v-if="error" class="err" role="alert">{{ error }}</p>
               <p v-if="saved" class="ok" role="status">{{ saved }}</p>
               <div class="actions">
                  <button
                     type="button"
                     class="btn btn-primary btn-lg"
                     :disabled="busy || !changed"
                     @click="publishLook"
                  >
                     Salva per tutti
                  </button>
                  <button type="button" class="link" @click="resetDraft">Rimetti quelli di base</button>
               </div>
            </div>

            <div ref="preview" class="preview" aria-label="Anteprima">
               <span class="kicker">Anteprima</span>
               <div class="mini-table">
                  <div class="mini-felt">
                     <div class="mini-cards">
                        <PlayingCard v-for="c in SAMPLE" :key="c.suit + c.value" :card="c" />
                     </div>
                     <div class="mini-deck"><PlayingCard /></div>
                  </div>
               </div>
               <div class="mini-turn">
                  <span class="mini-kicker">Tocca a te</span>
                  <button type="button" class="btn btn-primary" tabindex="-1">Raccogli carte</button>
               </div>
            </div>
         </section>

         <!-- Rubrica degli amici: all'ingresso si tocca il proprio nome -->
         <section v-else-if="section === 'friends'" class="panel friends">
            <h2>Amici</h2>
            <ul class="names">
               <li v-for="(n, i) in roster" :key="n">
                  <form v-if="editing === i" class="edit" @submit.prevent="confirmEdit(i)">
                     <input
                        ref="editField"
                        v-model="editName"
                        class="input"
                        :maxlength="MAX_NAME_LENGTH"
                        aria-label="Nuovo nome"
                     />
                     <button type="submit" class="btn" :disabled="busy">Salva</button>
                     <button type="button" class="link" @click="editing = -1">Annulla</button>
                  </form>
                  <template v-else>
                     <span class="ava">{{ n[0].toUpperCase() }}</span>
                     <span class="name">{{ n }}</span>
                     <button type="button" class="link" @click="startEdit(i)">Rinomina</button>
                     <button type="button" class="link danger" @click="removeFriend(i)">Togli</button>
                  </template>
               </li>
               <li v-if="!roster.length" class="empty muted">Nessun amico in rubrica.</li>
            </ul>
            <form class="add" @submit.prevent="addFriend">
               <label for="new-friend" class="sr-only">Nome dell'amico</label>
               <input
                  id="new-friend"
                  v-model="newFriend"
                  class="input"
                  :maxlength="MAX_NAME_LENGTH"
                  placeholder="Nome"
                  autocomplete="off"
               />
               <button type="submit" class="btn btn-primary" :disabled="busy || !newFriend.trim()">Aggiungi</button>
            </form>
            <p v-if="error" class="err" role="alert">{{ error }}</p>
         </section>

         <!-- Parole della chat -->
         <section v-else class="panel words">
            <h2>Parole della chat</h2>
            <ul class="chips">
               <li v-for="w in quickWords" :key="w">{{ w }}</li>
            </ul>
            <button type="button" class="btn btn-primary btn-lg" @click="wordsOpen = true">Modifica le parole</button>
         </section>
      </div>

      <QuickWordsDialog v-if="wordsOpen" @close="wordsOpen = false" />
   </main>
</template>

<style scoped>
.admin {
   flex: 1;
   width: 100%;
   max-width: 1160px;
   margin: 0 auto;
   padding: 22px 20px 48px;
   display: flex;
   flex-direction: column;
   gap: 22px;
}

.head {
   display: flex;
   align-items: center;
   gap: 12px;
}

.home {
   font-size: 1.9rem;
   text-decoration: none;
   color: var(--c-text);
}

.tag {
   padding: 3px 10px;
   border-radius: 999px;
   background: var(--c-accent);
   color: var(--c-accent-ink);
   font-size: 0.75rem;
   font-weight: 800;
   letter-spacing: 0.08em;
   text-transform: uppercase;
}

.back {
   margin-left: auto;
}

.gate {
   align-self: center;
   width: min(100%, 380px);
   display: flex;
   flex-direction: column;
   gap: 12px;
}

.gate h1 {
   margin: 0 0 6px;
   font-size: 1.8rem;
}

.pin {
   font-size: 1.6rem;
   letter-spacing: 0.4em;
   text-align: center;
}

.err {
   margin: 0;
   color: var(--c-danger);
   font-weight: 600;
}

.ok {
   margin: 0;
   color: var(--c-success);
   font-weight: 600;
}

.layout {
   display: grid;
   grid-template-columns: 220px minmax(0, 1fr);
   gap: 22px;
   align-items: start;
}

.menu {
   display: flex;
   flex-direction: column;
   gap: 4px;
}

.menu button {
   display: flex;
   align-items: center;
   justify-content: space-between;
   min-height: 46px;
   padding: 0 14px;
   border: 1px solid transparent;
   border-radius: 12px;
   background: transparent;
   color: var(--c-muted);
   font: inherit;
   font-weight: 700;
   text-align: left;
   cursor: pointer;
}

.menu button.on {
   background: var(--c-surface);
   border-color: var(--c-line-strong);
   color: var(--c-text);
}

.count {
   font-size: 0.8rem;
   color: var(--c-faint);
}

.panel h2 {
   margin: 0 0 6px;
   font-size: 1.4rem;
}

/* Aspetto */
.look {
   display: grid;
   grid-template-columns: minmax(0, 1fr) minmax(260px, 380px);
   gap: 28px;
}

.controls {
   display: flex;
   flex-direction: column;
   gap: 14px;
}

.row {
   display: flex;
   flex-direction: column;
   gap: 8px;
}

.row-label {
   font-weight: 600;
   font-size: 0.92rem;
}

.swatches {
   display: flex;
   flex-wrap: wrap;
   gap: 8px;
}

.swatch,
.custom {
   width: 36px;
   height: 36px;
   border-radius: 10px;
   border: 2px solid var(--c-line-strong);
   cursor: pointer;
   padding: 0;
}

.swatch.on {
   outline: 2px solid var(--c-text);
   outline-offset: 2px;
}

.custom {
   position: relative;
   overflow: hidden;
   display: grid;
   place-items: center;
   background: conic-gradient(#f28b82, #f5c451, #8dd3a7, #7fb7ff, #c9a7ff, #f28b82);
}

.custom input {
   position: absolute;
   inset: 0;
   opacity: 0;
   cursor: pointer;
}

.seg {
   display: inline-flex;
   align-self: flex-start;
   padding: 3px;
   border-radius: 12px;
   background: var(--c-bg);
   border: 1px solid var(--c-line-strong);
}

.seg button {
   min-height: 38px;
   padding: 0 14px;
   border: 0;
   border-radius: 9px;
   background: transparent;
   color: var(--c-muted);
   font: inherit;
   font-weight: 700;
   cursor: pointer;
}

.seg button.on {
   background: var(--c-text);
   color: var(--c-bg);
}

.actions {
   display: flex;
   align-items: center;
   flex-wrap: wrap;
   gap: 16px;
   margin-top: 6px;
}

.preview {
   display: flex;
   flex-direction: column;
   gap: 12px;
   position: sticky;
   top: 20px;
   align-self: start;
}

.kicker,
.mini-kicker {
   font-size: 0.72rem;
   font-weight: 800;
   letter-spacing: 0.14em;
   text-transform: uppercase;
   color: var(--c-faint);
}

.mini-table {
   aspect-ratio: 1.5;
   position: relative;
}

.mini-felt {
   position: absolute;
   inset: 0;
   border-radius: 9999px;
   background: var(--felt);
   border: 12px solid var(--rail);
   display: flex;
   align-items: center;
   justify-content: center;
   gap: 14px;
}

.mini-cards {
   display: flex;
   gap: 6px;
}

.mini-cards > *,
.mini-deck > * {
   width: 48px;
}

.mini-turn {
   display: flex;
   flex-direction: column;
   gap: 8px;
   padding: 14px;
   border-radius: 14px;
   border: 2px solid var(--c-accent);
   background: var(--c-panel);
}

.mini-kicker {
   color: var(--c-accent);
}

/* Amici */
.friends,
.words {
   display: flex;
   flex-direction: column;
   gap: 14px;
   max-width: 640px;
}

.names {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.names li {
   display: flex;
   align-items: center;
   gap: 12px;
   min-height: 52px;
   padding: 6px 12px;
   border-radius: 12px;
   background: var(--c-bg);
   border: 1px solid var(--c-line);
}

.names .ava {
   display: grid;
   place-items: center;
   width: 34px;
   height: 34px;
   border-radius: 30%;
   background: var(--c-surface-2);
   font-family: var(--font-display);
   font-weight: 800;
}

.names .name {
   flex: 1;
   font-weight: 700;
}

.names .empty {
   justify-content: center;
}

.edit,
.add {
   display: flex;
   flex: 1;
   gap: 8px;
   align-items: center;
}

.edit .input,
.add .input {
   flex: 1;
}

.link.danger {
   color: var(--c-danger);
}

.chips {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-wrap: wrap;
   gap: 8px;
}

.chips li {
   padding: 8px 14px;
   border-radius: 999px;
   background: var(--c-bg);
   border: 1px solid var(--c-line-strong);
   font-weight: 600;
}

.words .btn {
   align-self: flex-start;
}

@media (max-width: 899px) {
   .layout {
      grid-template-columns: minmax(0, 1fr);
   }

   .menu {
      flex-direction: row;
      overflow-x: auto;
   }

   .menu button {
      flex: 0 0 auto;
   }

   .look {
      grid-template-columns: minmax(0, 1fr);
   }

   .preview {
      position: static;
      order: -1;
   }
}
</style>
