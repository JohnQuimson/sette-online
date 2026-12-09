<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { placeChanges } from '@shared/stats.js';
import { seatColor, initialOf } from '@/lib/seats.js';

// Riepilogo di fine mano: chi ha centrato la dichiarazione, i punti della mano, il totale e come è cambiata la
// classifica. Si chiude da solo quando il dealer dà le carte, oppure con "Continua".
const props = defineProps({
   view: { type: Object, required: true }, // vedi viewFor() in shared/game.js
   players: { type: Array, required: true }, // [{ seat, name }]
});
const emit = defineEmits(['close']);

const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;
const hand = computed(() => props.view.lastHand);
const finished = computed(() => props.view.phase === 'finished');

const rows = computed(() => {
   const h = hand.value;
   const changes = placeChanges(props.view.totals, h.points);
   return props.view.totals
      .map((total, seat) => ({
         seat,
         name: nameOf(seat),
         bid: h.bids[seat],
         taken: h.taken[seat],
         exact: h.bids[seat] === h.taken[seat],
         points: h.points[seat],
         total,
         place: changes[seat].after,
         delta: changes[seat].delta,
         me: seat === props.view.seat,
      }))
      .sort((a, b) => a.place - b.place || a.seat - b.seat);
});

const hits = computed(() => rows.value.filter((r) => r.exact).length);
const title = computed(() =>
   finished.value ? 'Ultimo turno concluso' : `Turno ${hand.value.handIndex + 1} di 14 concluso`,
);
const next = computed(() => (finished.value ? '' : `Poi dà le carte ${nameOf(props.view.dealer)}.`));

const moveText = (r) => (r.delta > 0 ? `sale di ${r.delta}` : r.delta < 0 ? `scende di ${-r.delta}` : 'resta');

const doneBtn = ref(null);
const onKey = (e) => e.key === 'Escape' && emit('close');
onMounted(() => {
   window.addEventListener('keydown', onKey);
   doneBtn.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
   <Teleport to="body">
      <div class="backdrop" @click.self="emit('close')">
         <section class="card" role="dialog" aria-modal="true" aria-labelledby="summary-title">
            <header>
               <h2 id="summary-title">{{ title }}</h2>
               <p class="muted">
                  {{ hits }} su {{ rows.length }} {{ hits === 1 ? 'ha centrato' : 'hanno centrato' }} la dichiarazione.
               </p>
            </header>

            <div class="scroll">
               <table>
                  <caption class="sr-only">
                     Risultato della mano, in ordine di classifica
                  </caption>
                  <thead>
                     <tr>
                        <th scope="col" class="pos">#</th>
                        <th scope="col" class="who">Giocatore</th>
                        <th scope="col">Dich.</th>
                        <th scope="col">Prese</th>
                        <th scope="col">Punti</th>
                        <th scope="col">Totale</th>
                     </tr>
                  </thead>
                  <tbody>
                     <tr
                        v-for="(r, i) in rows"
                        :key="r.seat"
                        :class="{ me: r.me, exact: r.exact }"
                        :style="{ '--i': i }"
                     >
                        <td class="pos">
                           <span class="place">{{ r.place }}°</span>
                           <span
                              class="move"
                              :class="{ up: r.delta > 0, down: r.delta < 0 }"
                              :aria-label="moveText(r)"
                              :title="moveText(r)"
                           >
                              <template v-if="r.delta > 0">▲{{ r.delta }}</template>
                              <template v-else-if="r.delta < 0">▼{{ -r.delta }}</template>
                              <template v-else>–</template>
                           </span>
                        </td>
                        <th scope="row" class="who">
                           <span class="rava" :style="{ background: seatColor(r.seat) }" aria-hidden="true">{{
                              initialOf(r.name)
                           }}</span>{{ r.name }}<span v-if="r.me" class="tag">tu</span>
                        </th>
                        <td>{{ r.bid }}</td>
                        <td>
                           {{ r.taken }}
                           <span class="mark" :class="r.exact ? 'ok' : 'no'" aria-hidden="true">{{
                              r.exact ? '✓' : '✗'
                           }}</span>
                           <span class="sr-only">{{ r.exact ? 'centrata' : 'sbagliata' }}</span>
                        </td>
                        <td class="pts">+{{ r.points }}</td>
                        <td class="total">{{ r.total }}</td>
                     </tr>
                  </tbody>
               </table>
            </div>

            <footer>
               <p v-if="next" class="muted next">{{ next }}</p>
               <button ref="doneBtn" type="button" class="btn btn-primary btn-lg" @click="emit('close')">
                  {{ finished ? 'Vedi la classifica finale' : 'Continua' }}
               </button>
            </footer>
         </section>
      </div>
   </Teleport>
</template>

<style scoped>
.backdrop {
   position: fixed;
   inset: 0;
   z-index: 2100;
   display: grid;
   grid-template-columns: minmax(0, 1fr); /* la colonna non si allarga oltre lo schermo */
   place-items: center;
   padding: 12px;
   background: rgba(6, 7, 10, 0.72);
   backdrop-filter: blur(3px);
   animation: fade 0.2s ease-out;
}

.card {
   width: min(680px, 100%);
   min-width: 0;
   max-height: calc(100dvh - 24px);
   display: flex;
   flex-direction: column;
   gap: 10px;
   padding: 20px 20px 16px;
   border-radius: 24px;
   background: linear-gradient(180deg, var(--c-surface-2), var(--c-surface) 140px);
   border: 1px solid var(--c-line-strong);
   box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.05),
      0 30px 80px rgba(0, 0, 0, 0.6);
}

header h2 {
   margin: 0;
   font-size: 1.45rem;
   font-weight: 800;
   letter-spacing: -0.01em;
}

header p {
   margin: 2px 0 0;
}

.scroll {
   overflow: auto;
   min-height: 0;
}

table {
   width: 100%;
   border-collapse: collapse;
   font-variant-numeric: tabular-nums;
}

th,
td {
   padding: 8px 10px;
   text-align: center;
   border-bottom: 1px solid var(--c-line);
   white-space: nowrap;
}

thead th {
   font-size: 0.78rem;
   font-weight: 600;
   color: var(--c-muted);
   text-transform: uppercase;
   letter-spacing: 0.04em;
}

.who {
   text-align: left;
   font-weight: 700;
   max-width: 11em;
   overflow: hidden;
   text-overflow: ellipsis;
}

.rava {
   display: inline-grid;
   place-items: center;
   width: 24px;
   height: 24px;
   margin-right: 8px;
   border-radius: 50%;
   color: #121316;
   font-size: 0.75rem;
   font-weight: 800;
   vertical-align: middle;
}

.pos {
   text-align: left;
   width: 5.2em;
}

.place {
   display: inline-block;
   min-width: 1.8em;
   font-weight: 700;
   color: var(--c-accent);
}

.move {
   font-size: 0.78rem;
   color: var(--c-faint);
}

.move.up {
   color: var(--c-success);
}

.move.down {
   color: var(--c-danger);
}

.mark.ok {
   color: var(--c-success);
   font-weight: 700;
}

.mark.no {
   color: var(--c-danger);
}

.pts {
   font-weight: 700;
   color: var(--c-muted);
}

tr.exact .pts {
   color: var(--c-success);
}

.total {
   font-weight: 800;
   font-size: 1.1rem;
}

tr.me {
   background: var(--c-accent-bg);
}

tr.me th,
tr.me td {
   border-bottom-color: var(--c-accent-line);
}

.tag {
   margin-left: 6px;
   padding: 1px 7px;
   border-radius: 999px;
   background: var(--c-surface-2);
   color: var(--c-muted);
   font-size: 0.68rem;
   font-weight: 600;
}

tbody tr {
   animation: row-in 0.35s ease-out both;
   animation-delay: calc(var(--i) * 45ms);
}

footer {
   display: flex;
   flex-wrap: wrap;
   align-items: center;
   justify-content: space-between;
   gap: 8px 12px;
}

.next {
   margin: 0;
   font-size: 0.92rem;
}

footer .btn {
   margin-left: auto;
   min-height: 52px;
}

@keyframes fade {
   from {
      opacity: 0;
   }
}

@keyframes row-in {
   from {
      opacity: 0;
      transform: translateY(8px);
   }
}

/* telefono in orizzontale: poca altezza, tutto più compatto */
@media (max-height: 460px) {
   .card {
      padding: 10px 14px;
      gap: 6px;
   }

   header h2 {
      font-size: 1.1rem;
   }

   th,
   td {
      padding: 4px 8px;
   }
}

@media (prefers-reduced-motion: reduce) {
   .backdrop,
   tbody tr {
      animation: none;
   }
}
</style>
