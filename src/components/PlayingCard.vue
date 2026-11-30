<script setup>
import { computed } from 'vue';
import { SUIT_SYMBOLS } from '@shared/cards.js';

// Solo aspetto: tocchi e trascinamenti li gestisce chi la usa. La larghezza arriva dalla variabile CSS --cw
// (così lo stesso componente va bene nella mano, sul tavolo e per la briscola).
const props = defineProps({
   card: { type: Object, default: null }, // { suit, value }; senza carta si vede il dorso (il mazzo)
   glow: { type: Boolean, default: false }, // la carta che sta vincendo la presa
   dim: { type: Boolean, default: false }, // carta della mano che ora non si può giocare
   count: { type: Number, default: null }, // sul dorso: quante carte restano nel mazzo
});

const red = computed(() => props.card?.suit === 'H' || props.card?.suit === 'D');
const label = computed(() => (props.card ? `${props.card.value} ${SUIT_SYMBOLS[props.card.suit]}` : 'Mazzo'));
</script>

<template>
   <span class="card" :class="{ red, glow, dim, back: !card }" role="img" :aria-label="label">
      <template v-if="card">
         <span class="value">{{ card.value }}</span>
         <span class="suit">{{ SUIT_SYMBOLS[card.suit] }}</span>
      </template>
      <span v-else-if="count !== null" class="count">{{ count }}</span>
   </span>
</template>

<style scoped>
/* Le carte restano chiare in entrambi i temi: si leggono meglio e somigliano a quelle vere */
.card {
   --w: var(--cw, 64px);
   display: inline-flex;
   flex-direction: column;
   align-items: center;
   justify-content: center;
   gap: calc(var(--w) * 0.03);
   width: var(--w);
   height: calc(var(--w) * 1.42);
   border: 1px solid #cbc4b8;
   border-radius: calc(var(--w) * 0.14);
   background: #fffdf9;
   color: #1b1d22;
   font-weight: 700;
   font-size: calc(var(--w) * 0.34);
   line-height: 1;
   box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
   flex-shrink: 0;
   user-select: none;
   -webkit-user-select: none;
   transition:
      box-shadow 0.2s ease,
      transform 0.2s ease,
      opacity 0.2s ease;
}

.card.red {
   color: #cf3333;
}

.suit {
   font-size: 1.05em;
}

.card.dim {
   opacity: 0.4;
   box-shadow: none;
}

/* La carta che sta vincendo: alone arancione */
.card.glow {
   border-color: var(--c-accent);
   box-shadow:
      0 0 0 2px var(--c-accent),
      0 0 18px 4px var(--c-focus);
   transform: scale(1.08);
}

/* Dorso: il mazzo */
.card.back {
   border-color: var(--c-accent-line);
   background:
      repeating-linear-gradient(45deg, transparent 0 6px, rgba(255, 138, 61, 0.18) 6px 7px), var(--c-accent-bg);
   color: var(--c-accent-soft);
}

.count {
   padding: 0.1em 0.45em;
   border-radius: 999px;
   background: var(--c-bg);
   color: var(--c-text);
   font-size: 0.85em;
}
</style>
