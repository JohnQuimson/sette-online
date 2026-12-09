<script setup>
import { TURN_SECONDS_OPTIONS } from '@shared/protocol.js';

// Quanto tempo ha ognuno per muovere. Lo cambia solo chi ha creato la stanza: un tocco e vale subito.
defineProps({
   modelValue: { type: Number, required: true },
   id: { type: String, default: 'turn-seconds' },
});
defineEmits(['update:modelValue']);

const label = (s) => (s === 0 ? 'Nessuno' : s >= 120 ? `${s / 60} min` : `${s} s`);
const full = (s) => (s === 0 ? 'Nessun limite' : `${s} secondi`);
</script>

<template>
   <div class="field">
      <span :id="id" class="label">Tempo per ogni mossa</span>
      <div class="chips" role="radiogroup" :aria-labelledby="id">
         <button
            v-for="s in TURN_SECONDS_OPTIONS"
            :key="s"
            type="button"
            role="radio"
            class="chip"
            :class="{ on: s === modelValue }"
            :aria-checked="s === modelValue"
            :aria-label="full(s)"
            @click="s !== modelValue && $emit('update:modelValue', s)"
         >
            {{ label(s) }}
         </button>
      </div>
   </div>
</template>

<style scoped>
.label {
   font-size: 0.85rem;
   font-weight: 600;
   color: var(--c-muted);
}

.chips {
   display: grid;
   grid-template-columns: repeat(4, minmax(0, 1fr));
   gap: 4px;
   padding: 4px;
   border-radius: 14px;
   background: var(--c-inset);
   border: 1px solid var(--c-line);
}

.chip {
   min-height: 44px;
   padding: 0 4px;
   border: 0;
   border-radius: 10px;
   background: transparent;
   color: var(--c-muted);
   font: inherit;
   font-size: 0.92rem;
   font-weight: 600;
   cursor: pointer;
}

.chip:hover {
   color: var(--c-text);
}

.chip.on {
   background: var(--c-surface-2);
   color: var(--c-text);
   font-weight: 700;
}

.chip:focus-visible {
   outline: none;
   box-shadow: 0 0 0 3px var(--c-focus);
}
</style>
