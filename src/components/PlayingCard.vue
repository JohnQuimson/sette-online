<script setup>
import { computed } from 'vue';
import { SUIT_SYMBOLS } from '@shared/cards.js';

const props = defineProps({
   card: { type: Object, required: true }, // { suit, value }
   small: { type: Boolean, default: false },
   /** Se true è una carta della mano: si tocca per giocarla */
   playable: { type: Boolean, default: false },
   /** Carta della mano che ora non si può giocare */
   dim: { type: Boolean, default: false },
});
defineEmits(['play']);

const red = computed(() => props.card.suit === 'H' || props.card.suit === 'D');
const label = computed(() => `${props.card.value} ${SUIT_SYMBOLS[props.card.suit]}`);
</script>

<template>
   <button
      v-if="playable"
      type="button"
      class="card playable"
      :class="{ red, small }"
      :aria-label="label"
      @click="$emit('play')"
   >
      <span class="value">{{ card.value }}</span>
      <span class="suit">{{ SUIT_SYMBOLS[card.suit] }}</span>
   </button>
   <span v-else class="card" :class="{ red, small, dim }" role="img" :aria-label="label">
      <span class="value">{{ card.value }}</span>
      <span class="suit">{{ SUIT_SYMBOLS[card.suit] }}</span>
   </span>
</template>

<style scoped>
/* Le carte restano chiare in entrambi i temi: si leggono meglio e somigliano a quelle vere */
.card {
   display: inline-flex;
   flex-direction: column;
   align-items: center;
   justify-content: center;
   gap: 2px;
   width: 64px;
   height: 92px;
   padding: 0;
   border: 1px solid #cbc4b8;
   border-radius: 10px;
   background: #fffdf9;
   color: #1b1d22;
   font: inherit;
   font-weight: 700;
   box-shadow: var(--c-shadow);
   flex-shrink: 0;
}

.card.red {
   color: #cf3333;
}

.value {
   font-size: 1.5rem;
   line-height: 1;
}

.suit {
   font-size: 1.6rem;
   line-height: 1;
}

.card.small {
   width: 44px;
   height: 64px;
   border-radius: 8px;
}

.card.small .value,
.card.small .suit {
   font-size: 1.05rem;
}

button.card {
   cursor: pointer;
   transition: transform 0.12s ease;
}

button.card:hover {
   transform: translateY(-6px);
}

button.card:focus-visible {
   outline: 3px solid var(--c-focus);
   outline-offset: 2px;
}

.card.dim {
   opacity: 0.4;
   box-shadow: none;
}
</style>
