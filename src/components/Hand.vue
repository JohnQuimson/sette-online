<script setup>
import { ref, computed, watch } from 'vue';
import PlayingCard from './PlayingCard.vue';

// La tua mano. Un tocco gioca la carta; tenendo premuto e trascinando la sposti per riordinarla.
// L'ordine è solo tuo: vive nell'app e il server non lo sa.
const props = defineProps({
   cards: { type: Array, required: true }, // [{ suit, value }]
   playable: { type: Array, required: true }, // carte ammesse adesso (vuoto se non è il tuo turno)
   enabled: { type: Boolean, default: false }, // è il tuo turno e puoi giocare
});
const emit = defineEmits(['play']);

const idOf = (c) => c.value + c.suit;
const SUIT_ORDER = ['S', 'H', 'C', 'D']; // alterna nero e rosso
const VALUE_ORDER = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];

const byId = computed(() => Object.fromEntries(props.cards.map((c) => [idOf(c), c])));
const isPlayable = (c) => props.playable.some((p) => p.suit === c.suit && p.value === c.value);

function sortIds(ids) {
   const card = (id) => byId.value[id];
   return [...ids].sort(
      (a, b) =>
         SUIT_ORDER.indexOf(card(a).suit) - SUIT_ORDER.indexOf(card(b).suit) ||
         VALUE_ORDER.indexOf(card(a).value) - VALUE_ORDER.indexOf(card(b).value),
   );
}

// Ordine corrente (id delle carte). Quando la mano cambia si tiene l'ordine scelto per le carte rimaste;
// una mano nuova parte ordinata per seme e valore.
const order = ref([]);
watch(
   () => props.cards,
   (cards) => {
      const ids = cards.map(idOf);
      const kept = order.value.filter((id) => ids.includes(id));
      const fresh = ids.filter((id) => !kept.includes(id));
      order.value = kept.length ? [...kept, ...sortIds(fresh)] : sortIds(ids);
   },
   { immediate: true },
);

const ordered = computed(() => order.value.map((id) => byId.value[id]).filter(Boolean));
const sortAgain = () => (order.value = sortIds(order.value));

// ---------- tocco e trascinamento ----------

const els = {};
const dragId = ref(null);
const dragDx = ref(0);
let press = null; // { id, x, pointerId, centers, moved }
const MOVE_THRESHOLD = 10; // sotto questa distanza è un tocco, non un trascinamento

function down(event, card) {
   if (event.button > 0) return;
   const centers = {};
   for (const [id, el] of Object.entries(els)) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      centers[id] = r.left + r.width / 2;
   }
   press = { id: idOf(card), x: event.clientX, pointerId: event.pointerId, centers, moved: false };
   event.currentTarget.setPointerCapture?.(event.pointerId);
}

function move(event) {
   if (!press || event.pointerId !== press.pointerId) return;
   const dx = event.clientX - press.x;
   if (!press.moved && Math.abs(dx) > MOVE_THRESHOLD) {
      press.moved = true;
      dragId.value = press.id;
   }
   if (press.moved) dragDx.value = dx;
}

function up(event, card) {
   if (!press || event.pointerId !== press.pointerId) return;
   const { id, centers, moved } = press;
   const dx = dragDx.value;
   reset();

   if (moved) {
      // la carta va dove l'hai lasciata: davanti a tutte quelle che stanno alla sua sinistra
      const center = centers[id] + dx;
      const others = order.value.filter((o) => o !== id);
      const index = others.filter((o) => centers[o] < center).length;
      others.splice(index, 0, id);
      order.value = others;
   } else if (props.enabled && isPlayable(card)) {
      emit('play', card);
   }
}

function reset() {
   press = null;
   dragId.value = null;
   dragDx.value = 0;
}

function key(event, card) {
   if ((event.key === 'Enter' || event.key === ' ') && props.enabled && isPlayable(card)) {
      event.preventDefault();
      emit('play', card);
   }
}
</script>

<template>
   <div class="hand-wrap">
      <div class="hand" :style="{ '--n': ordered.length }" role="group" aria-label="Le tue carte">
         <div
            v-for="c in ordered"
            :key="idOf(c)"
            :ref="(el) => (els[idOf(c)] = el)"
            class="slot"
            :class="{ ready: enabled && isPlayable(c), dragging: dragId === idOf(c) }"
            :style="dragId === idOf(c) ? { transform: `translateX(${dragDx}px)` } : null"
            :tabindex="enabled && isPlayable(c) ? 0 : -1"
            role="button"
            :aria-disabled="!(enabled && isPlayable(c))"
            @pointerdown="down($event, c)"
            @pointermove="move"
            @pointerup="up($event, c)"
            @pointercancel="reset"
            @keydown="key($event, c)"
         >
            <PlayingCard :card="c" :dim="enabled && !isPlayable(c)" />
         </div>
      </div>
      <button v-if="ordered.length > 1" type="button" class="link sort" @click="sortAgain">Ordina</button>
   </div>
</template>

<style scoped>
.hand-wrap {
   container-type: inline-size;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 4px;
}

.hand {
   /* le carte si restringono per stare in una sola riga (7 carte su 375px) */
   --cw: min(76px, calc((100cqw - 6px * (var(--n) - 1)) / var(--n)));
   display: flex;
   justify-content: center;
   gap: 6px;
   padding-top: 14px; /* spazio per il sollevamento della carta */
}

.slot {
   touch-action: pan-y; /* lo scorrimento verticale resta della pagina, quello orizzontale è nostro */
   cursor: default;
   border-radius: 10px;
   transition: transform 0.15s ease;
}

.slot.ready {
   cursor: pointer;
}

.slot.ready:hover,
.slot.ready:focus-visible {
   transform: translateY(-10px);
   outline: none;
}

.slot.ready :deep(.card) {
   border-color: var(--c-accent);
}

.slot.dragging {
   position: relative;
   z-index: 5;
   transition: none;
   cursor: grabbing;
   filter: drop-shadow(0 8px 12px rgba(0, 0, 0, 0.45));
}

.sort {
   font-size: 0.85rem;
}
</style>
