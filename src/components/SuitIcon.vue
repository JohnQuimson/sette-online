<script setup>
import { SUIT_PATHS } from '@/lib/suits.js';

// Il seme disegnato come sulle carte, grande quanto il testo: da usare nelle frasi al posto di ♠ ♥ ♦ ♣.
// Rosso o nero lo decide il colore del testo intorno (currentColor), oppure `colored`.
const props = defineProps({
   suit: { type: String, required: true }, // S, H, D, C
   colored: { type: Boolean, default: false }, // cuori e quadri in rosso, picche e fiori in nero
});
const NAMES = { S: 'picche', H: 'cuori', D: 'quadri', C: 'fiori' };
</script>

<template>
   <svg
      class="suit-icon"
      :class="{ colored, red: suit === 'H' || suit === 'D' }"
      viewBox="0 0 100 100"
      role="img"
      :aria-label="NAMES[props.suit]"
   >
      <path :d="SUIT_PATHS[suit]" fill="currentColor" />
   </svg>
</template>

<style scoped>
.suit-icon {
   display: inline-block;
   width: 0.9em;
   height: 0.9em;
   vertical-align: -0.08em;
}

.colored {
   color: #1b1d22;
}

.colored.red {
   color: #cf3333;
}
</style>
