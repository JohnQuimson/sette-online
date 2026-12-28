<script setup>
import { computed, ref, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { canGive } from '@shared/waiting.js';
import { seatColor, initialOf } from '@/lib/seats.js';

// Chi ha perso il posto a partita iniziata aspetta qui: un tocco sul giocatore e si siede al suo posto, con le sue carte
// e i suoi punti. Prima gli offline; sotto chi risulta online (a volte è una connessione rimasta appesa), con conferma.
const props = defineProps({
   waiting: { type: Array, required: true }, // [{ id, name }] — name '' se non è in rubrica
   players: { type: Array, required: true }, // [{ seat, name, vacant, addedBot }]
   me: { type: Number, required: true }, // il posto di chi decide: il suo non si dà
});
const emit = defineEmits(['admit', 'close']);

const matches = (w, p) => !!w.name && w.name.toLowerCase() === p.name.toLowerCase();
// il posto con lo stesso nome per primo: quasi sempre è quello giusto
const groups = (w) => {
   const seats = props.players.filter((p) => canGive(p, props.me)).sort((a, b) => matches(w, b) - matches(w, a));
   return [
      { label: 'Offline', seats: seats.filter((p) => p.vacant) },
      { label: 'Risultano online', seats: seats.filter((p) => !p.vacant) },
   ].filter((g) => g.seats.length);
};
const nameOf = (w) => w.name || 'Qualcuno senza nome';

const asked = ref(null); // { id, seat }: posto di chi risulta online, da confermare
const askedWho = computed(() => props.waiting.find((w) => w.id === asked.value?.id) ?? null);
const askedSeat = computed(() => props.players.find((p) => p.seat === asked.value?.seat) ?? null);

const dialogEl = ref(null);
async function choose(w, p) {
   if (p.vacant) return emit('admit', { id: w.id, seat: p.seat });
   asked.value = { id: w.id, seat: p.seat };
   await nextTick();
   dialogEl.value?.querySelector('.back')?.focus();
}
function confirm() {
   emit('admit', { ...asked.value, force: true });
   asked.value = null;
}

const onKey = (e) => e.key === 'Escape' && (asked.value ? (asked.value = null) : emit('close'));
onMounted(() => {
   window.addEventListener('keydown', onKey);
   dialogEl.value?.querySelector('.tile, .close')?.focus(); // mai su "Rifiuta"
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
   <Teleport to="body">
      <div class="backdrop" @click.self="emit('close')">
         <div ref="dialogEl" class="dialog" role="dialog" aria-modal="true" aria-labelledby="waiting-title">
            <template v-if="askedWho && askedSeat">
               <h2 id="waiting-title">{{ askedSeat.name }} risulta online</h2>
               <p class="note">
                  Se dai il suo posto a {{ nameOf(askedWho) }}, chi lo sta usando adesso esce dal tavolo e va in attesa.
               </p>
               <div class="actions">
                  <button type="button" class="btn btn-primary btn-lg" @click="confirm">Dai il posto</button>
                  <button type="button" class="btn btn-lg back" @click="asked = null">Indietro</button>
               </div>
            </template>

            <template v-else>
               <h2 id="waiting-title">A che posto?</h2>
               <section v-for="w in waiting" :key="w.id" class="who">
                  <div class="who-head">
                     <b>{{ nameOf(w) }}</b>
                     <button type="button" class="link danger" @click="emit('admit', { id: w.id, seat: null })">
                        Rifiuta
                     </button>
                  </div>
                  <template v-for="g in groups(w)" :key="g.label">
                     <p class="sub">{{ g.label }}</p>
                     <div class="names">
                        <button
                           v-for="p in g.seats"
                           :key="p.seat"
                           type="button"
                           class="tile"
                           :class="{ match: matches(w, p) }"
                           @click="choose(w, p)"
                        >
                           <span class="ava" :style="{ background: seatColor(p.seat) }" aria-hidden="true">{{
                              initialOf(p.name)
                           }}</span>
                           <span class="nm">{{ p.name }}</span>
                        </button>
                     </div>
                  </template>
               </section>
               <button type="button" class="link close" @click="emit('close')">Chiudi</button>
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
   grid-template-columns: minmax(0, 1fr);
   place-items: center;
   padding: 12px;
   background: rgba(6, 7, 10, 0.72);
}

.dialog {
   width: min(460px, 100%);
   max-height: calc(100dvh - 24px);
   overflow: auto;
   display: flex;
   flex-direction: column;
   gap: 14px;
   padding: 20px;
   border-radius: 20px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
}

h2 {
   margin: 0;
   font-size: 1.3rem;
   overflow-wrap: anywhere;
}

.names {
   display: grid;
   grid-template-columns: repeat(auto-fill, minmax(116px, 1fr));
   gap: 8px;
}

.tile {
   display: flex;
   align-items: center;
   gap: 10px;
   min-height: 48px;
   padding: 6px 12px;
   border-radius: 12px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-bg);
   color: var(--c-text);
   font: inherit;
   font-weight: 700;
   text-align: left;
   cursor: pointer;
}

.tile:hover {
   border-color: var(--c-accent);
}

.tile:focus-visible {
   outline: 2px solid var(--c-focus);
   outline-offset: 2px;
}

.ava {
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: 30px;
   height: 30px;
   border-radius: 30%;
   color: #14110d;
   font-family: var(--font-display);
   font-weight: 800;
}

.nm {
   min-width: 0;
   overflow-wrap: anywhere;
}

.who {
   display: flex;
   flex-direction: column;
   gap: 10px;
}

.who + .who {
   padding-top: 14px;
   border-top: 1px solid var(--c-line);
}

.who-head {
   display: flex;
   align-items: baseline;
   justify-content: space-between;
   gap: 12px;
}

.who-head b {
   font-size: 1.05rem;
   overflow-wrap: anywhere;
}

.tile.match {
   border-color: var(--c-accent);
}

.sub {
   margin: 4px 0 -2px;
   color: var(--c-muted);
   font-size: 0.85rem;
   font-weight: 600;
}

.actions {
   display: flex;
   flex-wrap: wrap;
   gap: 8px;
}

.note {
   margin: 0;
   color: var(--c-muted);
   font-size: 0.9rem;
}

.close {
   align-self: flex-end;
}
</style>
