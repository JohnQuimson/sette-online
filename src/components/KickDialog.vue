<script setup>
import { computed, ref, nextTick, onMounted, onBeforeUnmount } from 'vue';

// L'host sceglie chi espellere (un giocatore o uno spettatore) e a quale spettatore far vedere le carte di tutti. A partita iniziata il posto di un giocatore non si
// libera: al suo posto gioca un bot. L'espulso esce soltanto: dal link può rientrare.
const props = defineProps({
   players: { type: Array, required: true }, // [{ seat, name, online }]
   spectators: { type: Array, default: () => [] }, // [{ id, name, cards }]
   replaceWithBot: { type: Boolean, default: true }, // a mano iniziata un giocatore espulso lo sostituisce un bot
});
const emit = defineEmits(['close', 'kick', 'reveal']);

const people = computed(() => [
   ...props.players.map((p) => ({ kind: 'player', key: 'p' + p.seat, name: p.name, online: p.online, seat: p.seat })),
   ...props.spectators.map((s) => ({
      kind: 'spectator',
      key: 's' + s.id,
      name: s.name,
      online: true,
      id: s.id,
      cards: s.cards === true,
   })),
]);

const chosen = ref(null); // la persona per cui si chiede conferma
const dialogEl = ref(null);
const keepBtn = ref(null);

async function choose(p) {
   chosen.value = p;
   await nextTick();
   keepBtn.value?.focus(); // di base si sceglie l'opzione che non fa danni
}

// cosa si manda al server: il posto del giocatore oppure l'id dello spettatore
const payload = (p) => (p.kind === 'player' ? { seat: p.seat } : { spectator: p.id });

const onKey = (e) => e.key === 'Escape' && (chosen.value ? (chosen.value = null) : emit('close'));
onMounted(() => {
   window.addEventListener('keydown', onKey);
   dialogEl.value?.querySelector('button')?.focus(); // la prima persona, oppure "Chiudi"
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
   <Teleport to="body">
      <div class="backdrop" @click.self="emit('close')">
         <div ref="dialogEl" class="dialog" role="dialog" aria-modal="true" aria-labelledby="kick-title">
            <template v-if="!chosen">
               <h2 id="kick-title">Espelli e spettatori</h2>
               <p v-if="!people.length" class="muted">Non c’è nessun altro.</p>
               <p v-else-if="spectators.length" class="muted">
                  Tocca un nome per espellerlo. Con l’occhio fai vedere a uno spettatore le carte di tutti: lo sapranno
                  anche i giocatori.
               </p>
               <ul v-if="people.length" class="list">
                  <li v-for="p in people" :key="p.key" class="item">
                     <button type="button" class="row" @click="choose(p)">
                        <span class="dot" :class="{ on: p.online }" aria-hidden="true"></span>
                        <span class="name">{{ p.name }}</span>
                        <span class="muted state">{{
                           p.kind === 'spectator' ? 'guarda' : p.online ? 'online' : 'scollegato'
                        }}</span>
                     </button>
                     <button
                        v-if="p.kind === 'spectator'"
                        type="button"
                        class="eye"
                        :class="{ on: p.cards }"
                        :aria-pressed="p.cards"
                        :title="p.cards ? 'Smetti di fargli vedere le carte' : 'Fagli vedere le carte di tutti'"
                        @click="emit('reveal', { spectator: p.id, on: !p.cards })"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <path
                              d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linejoin="round"
                           />
                           <circle cx="12" cy="12" r="3" fill="currentColor" />
                           <path
                              v-if="!p.cards"
                              d="M4 20L20 4"
                              stroke="currentColor"
                              stroke-width="2.4"
                              stroke-linecap="round"
                           />
                        </svg>
                        <span class="sr-only">{{ p.cards ? 'Vede le carte' : 'Non vede le carte' }}</span>
                     </button>
                  </li>
               </ul>
               <div class="actions">
                  <button type="button" class="btn btn-lg" @click="emit('close')">Chiudi</button>
               </div>
            </template>

            <template v-else>
               <h2 id="kick-title">Espellere {{ chosen.name }}?</h2>
               <p v-if="chosen.kind === 'player'" class="muted">
                  {{ chosen.name }} esce dalla stanza. Se riapre il link può rientrare.
                  <template v-if="replaceWithBot">
                     Per non fermare la partita, al suo posto giocherà un bot fino alla fine.
                  </template>
                  <template v-else
                     >Il tavolo ricomincia con chi resta: posti ed estrazione del dealer da rifare.</template
                  >
               </p>
               <p v-else class="muted">
                  {{ chosen.name }} esce dalla stanza. Se riapre il link può rientrare a guardare.
               </p>
               <div class="actions">
                  <button type="button" class="btn btn-lg danger" @click="emit('kick', payload(chosen))">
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
   background: rgba(6, 7, 10, 0.72);
   backdrop-filter: blur(3px);
}

.dialog {
   width: min(440px, 100%);
   max-height: calc(100dvh - 24px);
   overflow: auto;
   display: flex;
   flex-direction: column;
   gap: 12px;
   padding: 20px;
   border-radius: 24px;
   background: linear-gradient(180deg, var(--c-surface-2), var(--c-surface) 140px);
   border: 1px solid var(--c-line-strong);
   box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.05),
      0 30px 80px rgba(0, 0, 0, 0.6);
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

.item {
   display: flex;
   gap: 6px;
}

.eye {
   flex-shrink: 0;
   width: 52px;
   display: grid;
   place-items: center;
   border: 1px solid var(--c-line);
   border-radius: 14px;
   background: var(--c-inset);
   color: var(--c-muted);
   cursor: pointer;
}

.eye.on {
   background: var(--c-accent);
   border-color: var(--c-accent);
   color: var(--c-accent-ink);
}

.eye:focus-visible {
   outline: 3px solid var(--c-focus);
}

.row {
   flex: 1;
   min-width: 0;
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
