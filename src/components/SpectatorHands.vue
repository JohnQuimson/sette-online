<script setup>
import { computed } from 'vue';
import { VALUES } from '@shared/cards.js';
import PlayingCard from './PlayingCard.vue';

// Le mani di tutti i giocatori, per lo spettatore che l'host ha autorizzato. Le carte restano qui finché non sono giocate.
const props = defineProps({
   view: { type: Object, required: true }, // view.hands: [mano di ogni posto]
   players: { type: Array, required: true }, // [{ seat, name }]
});

const SUIT_ORDER = { C: 0, D: 1, H: 2, S: 3 };
const sorted = (hand) =>
   [...hand].sort(
      (a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || VALUES.indexOf(a.value) - VALUES.indexOf(b.value),
   );

const rows = computed(() =>
   props.view.hands.map((hand, seat) => ({
      seat,
      name: props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`,
      cards: sorted(hand),
   })),
);
</script>

<template>
   <section class="hands" aria-label="Le carte di tutti">
      <div v-for="r in rows" :key="r.seat" class="row" :class="{ turn: view.turn === r.seat }">
         <span class="who">
            <span v-if="view.dealer === r.seat" class="dealer" title="Dealer">D</span>
            {{ r.name }}
         </span>
         <span class="cards">
            <PlayingCard v-for="c in r.cards" :key="c.suit + c.value" :card="c" />
            <span v-if="!r.cards.length" class="muted none">–</span>
         </span>
      </div>
   </section>
</template>

<style scoped>
.hands {
   --cw: clamp(26px, 3.4vw, 40px);
   display: grid;
   grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
   gap: 8px 12px;
   align-content: start;
   max-height: 100%;
   overflow-y: auto;
   padding: 2px 4px;
}

.row {
   display: flex;
   flex-direction: column;
   gap: 3px;
   padding: 5px 8px 6px;
   border-radius: 12px;
   background: var(--c-surface);
   border: 1px solid transparent;
   min-width: 0;
}

.row.turn {
   border-color: var(--c-accent);
   background: var(--c-accent-bg);
}

.who {
   font-size: 0.8rem;
   font-weight: 700;
   white-space: nowrap;
   overflow: hidden;
   text-overflow: ellipsis;
}

.dealer {
   display: inline-grid;
   place-items: center;
   width: 1.3em;
   height: 1.3em;
   margin-right: 3px;
   border-radius: 50%;
   background: #fffdf9;
   color: #1b1d22;
   font-size: 0.75em;
}

.cards {
   display: flex;
   min-height: calc(var(--cw) * 1.42);
}

/* le carte si sovrappongono: in sette ci stanno nello spazio di una riga */
.cards > :deep(.card) {
   box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}

.cards > :deep(.card + .card) {
   margin-left: calc(var(--cw) * -0.42);
}

.none {
   align-self: center;
}
</style>
