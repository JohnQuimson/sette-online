<script setup>
import { ref, computed, watch } from 'vue';
import PlayingCard from './PlayingCard.vue';
import { sortHand } from '@shared/cards.js';

// La tua mano. Un tocco gioca la carta; tenendo premuto e trascinando la sposti per riordinarla.
// L'ordine è solo tuo: vive nell'app e il server non lo sa.
const props = defineProps({
   cards: { type: Array, required: true }, // [{ suit, value }]
   playable: { type: Array, required: true }, // carte ammesse adesso (vuoto se non è il tuo turno)
   enabled: { type: Boolean, default: false }, // è il tuo turno e puoi giocare
});
const emit = defineEmits(['play']);

const idOf = (c) => c.value + c.suit;
const byId = computed(() => Object.fromEntries(props.cards.map((c) => [idOf(c), c])));
const isPlayable = (c) => props.playable.some((p) => p.suit === c.suit && p.value === c.value);

// Ordine corrente (id delle carte). Niente riordino automatico: una mano nuova resta nell'ordine in cui è stata
// data, e quando la mano cambia si tiene l'ordine scelto (trascinando o con "Ordina carte") per le carte rimaste.
const order = ref([]);
watch(
   () => props.cards,
   (cards) => {
      const ids = cards.map(idOf);
      const kept = order.value.filter((id) => ids.includes(id));
      const fresh = ids.filter((id) => !kept.includes(id));
      order.value = [...kept, ...fresh];
   },
   { immediate: true },
);

const ordered = computed(() => order.value.map((id) => byId.value[id]).filter(Boolean));

// "Ordina carte": per seme, dalla più bassa alla più alta, alternando semi neri e rossi
const sortHandNow = () => (order.value = sortHand(props.cards).map(idOf));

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
      <button v-if="cards.length > 1" type="button" class="sort-btn" @click="sortHandNow">Ordina carte</button>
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
   </div>
</template>

<style scoped>
.hand-wrap {
   position: relative;
   container-type: inline-size;
   display: flex;
   flex-direction: column;
   align-items: center;
}

.hand {
   /* carte grandi su PC e tablet; si restringono per stare in una riga (7 carte su 375px) e non rubare
      troppa altezza al tavolo sugli schermi bassi */
   --gap: clamp(6px, 1.2cqw, 12px);
   --cw: min(104px, 15dvh, calc((100cqw - var(--gap) * (var(--n) - 1)) / var(--n)));
   display: flex;
   justify-content: center;
   gap: var(--gap);
   padding-top: 14px; /* spazio per il sollevamento della carta */
}

.sort-btn {
   position: absolute;
   top: -6px;
   right: 0;
   z-index: 6;
   padding: 3px 10px;
   border-radius: 999px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-muted);
   font: inherit;
   font-size: 0.75rem;
   font-weight: 600;
   cursor: pointer;
}

.sort-btn:hover {
   color: var(--c-text);
}

.sort-btn:focus-visible {
   outline: none;
   box-shadow: 0 0 0 3px var(--c-focus);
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
</style>
