<script setup>
import { MAINTENANCE } from '@shared/maintenance.js';
import Maintenance from '@/views/Maintenance.vue';
import UpdateNotice from '@/components/UpdateNotice.vue';
</script>

<template>
   <div class="layout">
      <!-- in manutenzione (shared/maintenance.js) qualsiasi indirizzo mostra solo l'avviso -->
      <Maintenance v-if="MAINTENANCE" />
      <router-view v-else />
      <UpdateNotice />
   </div>
</template>

<style>
.layout {
   min-height: 100vh;
   min-height: 100dvh;
   display: flex;
   flex-direction: column;
   /* notch e barra home su iPad/iPhone */
   padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
}
</style>
