<script setup>
// "C'è una nuova versione": galleggia in alto su qualsiasi pagina, senza spostare niente (src/lib/update.js)
import { updateNotice, updating, updateError, applyUpdate, dismissUpdate } from '@/lib/update.js';
</script>

<template>
   <div v-if="updateNotice" class="update" role="status">
      <span class="text">{{ updateError || 'Nuova versione disponibile' }}</span>
      <button type="button" class="go" :disabled="updating" @click="applyUpdate">
         {{ updating ? 'Aggiorno…' : 'Aggiorna' }}
      </button>
      <button v-if="!updating" type="button" class="close" aria-label="Chiudi l'avviso" @click="dismissUpdate">
         <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
         </svg>
      </button>
   </div>
</template>

<style scoped>
.update {
   position: fixed;
   top: calc(8px + env(safe-area-inset-top));
   left: 50%;
   transform: translateX(-50%);
   z-index: 1900;
   display: flex;
   align-items: center;
   gap: 4px;
   width: max-content;
   max-width: calc(100% - 16px);
   padding: 4px 4px 4px 16px;
   border: 1px solid var(--c-accent);
   border-radius: 14px;
   background: var(--c-surface-2);
   color: var(--c-text);
   font-size: 0.92rem;
   font-weight: 600;
}

.text {
   margin-right: 8px;
}

.go,
.close {
   min-height: 44px;
   border: 0;
   border-radius: 10px;
   font: inherit;
   cursor: pointer;
}

.go {
   padding: 0 16px;
   background: var(--c-accent);
   color: var(--c-accent-ink);
   font-weight: 700;
}

.go:hover:not(:disabled) {
   background: var(--c-accent-hover);
}

.go:disabled {
   cursor: default;
}

.close {
   display: grid;
   place-items: center;
   width: 44px;
   background: none;
   color: var(--c-muted);
}

.close:hover {
   color: var(--c-text);
}

.go:focus-visible,
.close:focus-visible {
   outline: 2px solid var(--c-text);
   outline-offset: 1px;
}
</style>
