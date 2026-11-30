<script setup>
import { TURN_SECONDS_OPTIONS } from '@shared/protocol.js';

// Quanto tempo ha ognuno per muovere. Lo cambia solo chi ha creato la stanza.
defineProps({
   modelValue: { type: Number, required: true },
   id: { type: String, default: 'turn-seconds' },
});
defineEmits(['update:modelValue']);

const label = (s) => (s === 0 ? 'Nessun limite' : `${s} secondi`);
</script>

<template>
   <div class="field">
      <label :for="id">Tempo per ogni mossa</label>
      <select
         :id="id"
         class="input"
         :value="modelValue"
         @change="$emit('update:modelValue', Number($event.target.value))"
      >
         <option v-for="s in TURN_SECONDS_OPTIONS" :key="s" :value="s">{{ label(s) }}</option>
      </select>
   </div>
</template>
