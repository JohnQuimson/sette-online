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
   flat: { type: Boolean, default: false }, // telefono in orizzontale: carte in riga, senza ventaglio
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

// Le carte un po' a ventaglio, come tenute in mano: ruotate verso l'esterno e più basse ai lati.
// Usa `rotate` e `translate` (non `transform`), così il sollevamento e il trascinamento si sommano.
function fanStyle(index) {
   if (props.flat) return {};
   const n = ordered.value.length;
   const t = index - (n - 1) / 2;
   const step = Math.min(3, 12 / Math.max(1, n));
   return { rotate: `${(t * step).toFixed(2)}deg`, translate: `0 ${(t * t * 0.8).toFixed(1)}px` };
}

// "Ordina": per seme, alternando semi neri e rossi; "basse prima" (dalla più bassa alla più alta) o "alte prima"
// (lo stesso ordine al contrario). Solo un tocco, mai automatico.
const sortHandNow = (descending = false) => (order.value = sortHand(props.cards, { descending }).map(idOf));
defineExpose({ sortHandNow }); // sul telefono in orizzontale i pulsanti stanno nella colonna a destra (Game.vue)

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
      <div v-if="cards.length > 1 && !flat" class="sort-btn" role="group" aria-label="Ordina le carte">
         <span class="sort-label">Ordina</span>
         <button type="button" title="Per seme, dalla più bassa alla più alta" @click="sortHandNow(false)">
            Crescente
         </button>
         <button type="button" title="Per seme, dalla più alta alla più bassa" @click="sortHandNow(true)">
            Decrescente
         </button>
      </div>
      <div class="hand" :style="{ '--n': ordered.length }" role="group" aria-label="Le tue carte">
         <div
            v-for="(c, i) in ordered"
            :key="idOf(c)"
            :ref="(el) => (els[idOf(c)] = el)"
            class="slot"
            :class="{ ready: enabled && isPlayable(c), low: enabled && !isPlayable(c), dragging: dragId === idOf(c) }"
            :style="dragId === idOf(c) ? { transform: `translateX(${dragDx}px)` } : fanStyle(i)"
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
   /* 28px di margine: le carte ai lati, ruotate a ventaglio, non escono dallo schermo */
   --cw: min(104px, 15dvh, calc((100cqw - 28px - var(--gap) * (var(--n) - 1)) / var(--n)));
   display: flex;
   justify-content: center;
   gap: var(--gap);
   padding-top: 14px; /* spazio per il sollevamento della carta */
   padding-bottom: 12px; /* e per il ventaglio: le carte ai lati scendono un po' */
}

.sort-btn {
   position: absolute;
   top: -6px;
   right: 0;
   z-index: 6;
   display: flex;
   align-items: center;
   padding: 2px 2px 2px 10px;
   border-radius: 999px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface);
   color: var(--c-muted);
   font-size: 0.75rem;
   font-weight: 600;
}

.sort-label {
   margin-right: 4px;
}

.sort-btn button {
   padding: 3px 9px;
   border: 0;
   border-radius: 999px;
   background: transparent;
   color: var(--c-text);
   font: inherit;
   cursor: pointer;
}

.sort-btn button:hover {
   background: var(--c-surface-2);
}

/* Quando le carte riempiono tutta la larghezza (tablet in verticale) "Ordina carte" coprirebbe l'ultima carta:
   si sposta sopra la mano. Sugli schermi bassi (telefono in orizzontale) le carte sono piccole e non serve. */
@media (min-height: 600px) {
   @container (max-width: 820px) {
      .hand {
         padding-top: 44px;
      }

      .sort-btn {
         top: 0;
      }
   }
}

.sort-btn button:focus-visible {
   outline: none;
   box-shadow: 0 0 0 3px var(--c-focus);
}

.slot {
   touch-action: pan-y; /* lo scorrimento verticale resta della pagina, quello orizzontale è nostro */
   cursor: default;
   border-radius: 10px;
   transform-origin: 50% 120%;
   transition:
      transform 0.15s ease,
      rotate 0.2s ease,
      translate 0.2s ease;
}

.slot.ready {
   cursor: pointer;
   transform: translateY(-8px);
}

.slot.ready:hover,
.slot.ready:focus-visible {
   transform: translateY(-18px);
   outline: none;
}

/* quando tocca a te le carte che non puoi giocare scendono un po' */
.slot.low {
   transform: translateY(6px);
}

/* le carte che puoi giocare hanno un filo del colore d'accento */
.slot.ready :deep(.card) {
   box-shadow:
      0 0 0 2px var(--c-accent),
      0 6px 16px rgba(0, 0, 0, 0.45);
}

.slot.dragging {
   position: relative;
   z-index: 5;
   transition: none;
   cursor: grabbing;
   filter: drop-shadow(0 8px 12px rgba(0, 0, 0, 0.45));
}

/* Telefono in orizzontale: carte in riga, sempre della stessa misura, senza ventaglio */
@media (orientation: landscape) and (max-height: 540px) and (min-width: 600px) {
   .hand {
      --gap: 6px;
      --cw: min(66px, 19dvh, calc((100cqw - 8px - var(--gap) * (var(--n) - 1)) / var(--n)));
      padding-top: 14px;
      padding-bottom: 4px;
   }

   .slot.low {
      transform: translateY(3px);
   }
}

/* Telefono in verticale: carte sempre della stessa misura (la mano non cambia altezza a ogni presa). Quando sono tante
   si coprono un po', come tenute in mano: valore e seme in alto a sinistra restano in vista. */
@media (max-width: 599px) and (orientation: portrait) {
   .hand {
      --cw: min(74px, 12dvh);
      --step: min(6px, (100cqw - 24px - var(--cw) * var(--n)) / max(1, var(--n) - 1));
      gap: 0;
      padding-top: 42px;
      padding-bottom: 10px;
   }

   .slot + .slot {
      margin-left: var(--step);
   }

   /* coperte in parte: devono restare opache, altrimenti si vede quella sotto */
   .slot :deep(.card.dim) {
      opacity: 1;
      filter: brightness(0.5) saturate(0.4);
   }

   .slot :deep(.card) {
      box-shadow: -2px 0 6px rgba(0, 0, 0, 0.35);
   }

   .slot.ready :deep(.card) {
      box-shadow:
         0 0 0 2px var(--c-accent),
         -2px 0 8px rgba(0, 0, 0, 0.45);
   }
}

/* Telefoni piccoli in verticale (iPhone SE con le barre di Safari): ogni pixel serve al tavolo */
@media (max-width: 599px) and (max-height: 600px) and (orientation: portrait) {
   .hand {
      --cw: 10.5dvh;
      padding-top: 36px;
      padding-bottom: 6px;
   }
}
</style>
