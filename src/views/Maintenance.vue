<script setup>
import PlayingCard from '@/components/PlayingCard.vue';

// Pagina unica del sito quando MAINTENANCE (shared/maintenance.js) è true: nient'altro si può aprire.
</script>

<template>
   <main class="maint">
      <div class="fan" aria-hidden="true">
         <span class="fc left"><PlayingCard :card="{ suit: 'S', value: '7' }" /></span>
         <span class="fc right"><PlayingCard :card="{ suit: 'H', value: '7' }" /></span>
      </div>
      <h1><span class="wordmark">Sette</span> in manutenzione</h1>
      <p class="muted">Stiamo sistemando il sito: per ora non si può giocare. Torna a trovarci più tardi.</p>
      <span class="tape" aria-hidden="true"></span>
   </main>
</template>

<style scoped>
.maint {
   flex: 1;
   width: 100%;
   max-width: 520px;
   margin: 0 auto;
   padding: 32px 20px;
   display: flex;
   flex-direction: column;
   align-items: center;
   justify-content: center;
   gap: 14px;
   text-align: center;
}

.fan {
   position: relative;
   width: 168px;
   height: 132px;
   margin-bottom: 8px;
   border-radius: 50%;
   background: var(--felt);
   box-shadow:
      0 0 0 6px #3a2414,
      0 0 0 7px #1a0f08,
      0 18px 40px rgba(0, 0, 0, 0.55);
}

.fc {
   --cw: 64px;
   position: absolute;
   left: 50%;
   top: 50%;
   width: var(--cw);
   filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45));
}

.fc.left {
   transform: translate(-78%, -54%) rotate(-12deg);
}

.fc.right {
   transform: translate(-22%, -50%) rotate(10deg);
}

h1 {
   margin: 0;
   font-size: clamp(1.9rem, 7vw, 2.6rem);
   line-height: 1.1;
}

h1 .wordmark {
   font-size: 1.12em;
}

p {
   margin: 0;
   font-size: 1.05rem;
}

/* nastro giallo e nero da cantiere */
.tape {
   width: min(260px, 70%);
   height: 12px;
   margin-top: 10px;
   border-radius: 999px;
   background: repeating-linear-gradient(-45deg, #f2c14e 0 10px, #17181c 10px 20px);
}
</style>
