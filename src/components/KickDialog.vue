<script setup>
import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue';

// L'host sceglie chi espellere. A partita iniziata il posto non si libera: al suo posto gioca un bot.
const props = defineProps({
   players: { type: Array, required: true }, // chi si può espellere: [{ seat, name, online }]
});
const emit = defineEmits(['close', 'kick']);

const chosen = ref(null); // il giocatore per cui si chiede conferma
const dialogEl = ref(null);
const keepBtn = ref(null);

async function choose(p) {
   chosen.value = p;
   await nextTick();
   keepBtn.value?.focus(); // di base si sceglie l'opzione che non fa danni
}

const onKey = (e) => e.key === 'Escape' && (chosen.value ? (chosen.value = null) : emit('close'));
onMounted(() => {
   window.addEventListener('keydown', onKey);
   dialogEl.value?.querySelector('button')?.focus(); // il primo giocatore, oppure "Chiudi"
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
   <Teleport to="body">
      <div class="backdrop" @click.self="emit('close')">
         <div ref="dialogEl" class="dialog" role="dialog" aria-modal="true" aria-labelledby="kick-title">
            <template v-if="!chosen">
               <h2 id="kick-title">Chi vuoi espellere?</h2>
               <p v-if="!players.length" class="muted">Non c’è nessun altro giocatore da espellere.</p>
               <ul v-else class="list">
                  <li v-for="p in players" :key="p.seat">
                     <button type="button" class="row" @click="choose(p)">
                        <span class="dot" :class="{ on: p.online }" aria-hidden="true"></span>
                        <span class="name">{{ p.name }}</span>
                        <span class="muted state">{{ p.online ? 'online' : 'scollegato' }}</span>
                     </button>
                  </li>
               </ul>
               <div class="actions">
                  <button type="button" class="btn btn-lg" @click="emit('close')">Chiudi</button>
               </div>
            </template>

            <template v-else>
               <h2 id="kick-title">Espellere {{ chosen.name }}?</h2>
               <p class="muted">
                  {{ chosen.name }} esce dalla stanza e non può più rientrare. Per non fermare la partita, al suo posto
                  giocherà un bot fino alla fine.
               </p>
               <div class="actions">
                  <button type="button" class="btn btn-lg danger" @click="emit('kick', chosen.seat)">
                     Espelli {{ chosen.name }}
                  </button>
                  <button ref="keepBtn" type="button" class="btn btn-lg" @click="chosen = null">Indietro</button>
               </div>
            </template>
         </div>
      </div>
   </Teleport>
</template>

<style scoped>
.backdrop {
   position: fixed;
   inset: 0;
   z-index: 2200;
   display: grid;
   grid-template-columns: minmax(0, 1fr); /* la colonna non si allarga oltre lo schermo */
   place-items: center;
   padding: 12px;
   background: rgba(8, 10, 14, 0.72);
}

.dialog {
   width: min(440px, 100%);
   max-height: calc(100dvh - 24px);
   overflow: auto;
   display: flex;
   flex-direction: column;
   gap: 12px;
   padding: 20px;
   border-radius: 22px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   box-shadow: var(--c-shadow);
}

h2,
p {
   margin: 0;
}

h2 {
   font-size: 1.3rem;
}

.list {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.row {
   width: 100%;
   min-height: 52px;
   display: flex;
   align-items: center;
   gap: 10px;
   padding: 0 14px;
   border: 1px solid var(--c-line);
   border-radius: 14px;
   background: var(--c-inset);
   color: var(--c-text);
   font: inherit;
   text-align: left;
   cursor: pointer;
}

.row:hover {
   border-color: var(--c-line-strong);
}

.row:focus-visible {
   outline: 3px solid var(--c-focus);
}

.name {
   flex: 1;
   font-weight: 700;
   font-size: 1.05rem;
}

.state {
   font-size: 0.85rem;
}

.dot {
   width: 10px;
   height: 10px;
   border-radius: 50%;
   background: var(--c-line-strong);
}

.dot.on {
   background: var(--c-success);
}

.actions {
   display: flex;
   flex-wrap: wrap;
   gap: 8px;
   justify-content: flex-end;
}

.danger {
   background: var(--c-danger-bg-soft);
   border-color: var(--c-danger-line);
   color: var(--c-danger);
}
</style>
