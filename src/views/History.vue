<script setup>
import { ref } from 'vue';
import HistoryList from '@/components/HistoryList.vue';

// La pagina /storico: le ultime partite finite di tutto il sito (l'elenco è in HistoryList).
const count = ref(0);
const list = ref(null);
</script>

<template>
   <main class="history">
      <header class="head">
         <router-link to="/" class="back link">← Torna all'inizio</router-link>
         <h1>Storico delle partite</h1>
         <p v-if="list?.status === 'ready' && count" class="lead">
            {{ count === 1 ? '1 partita finita' : `Le ultime ${count} partite finite` }}, dalla più recente.
         </p>
      </header>

      <HistoryList ref="list" @count="count = $event" />
   </main>
</template>

<style scoped>
.history {
   flex: 1;
   width: 100%;
   max-width: 680px;
   margin: 0 auto;
   padding: 20px 16px 48px;
   display: flex;
   flex-direction: column;
   gap: 16px;
}

.head {
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.back {
   align-self: flex-start;
   font-size: 0.95rem;
}

h1 {
   margin: 4px 0 0;
   font-size: clamp(1.8rem, 6vw, 2.4rem);
   font-weight: 800;
   letter-spacing: -0.015em;
}

.lead {
   margin: 0;
   color: var(--c-muted);
}
</style>
