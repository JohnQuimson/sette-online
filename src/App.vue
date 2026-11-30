<template>
   <div class="layout">
      <router-view />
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
