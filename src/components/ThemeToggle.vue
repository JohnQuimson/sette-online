<script setup>
import { ref, watch } from 'vue';

// Il tema iniziale è già applicato da index.html (prima del caricamento), qui lo leggiamo
const theme = ref(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

watch(theme, (value) => {
   const root = document.documentElement;
   root.setAttribute('data-theme', value);
   root.style.background = ''; // lo sfondo provvisorio di index.html: ora lo gestisce theme.css
   document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', value === 'light' ? '#f2efea' : '#0f1115');
   document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', value);
   try {
      localStorage.setItem('sette-theme', value);
   } catch {
      // archiviazione non disponibile: il tema vale solo per questa sessione
   }
});

function toggle() {
   theme.value = theme.value === 'light' ? 'dark' : 'light';
}
</script>

<template>
   <button
      type="button"
      class="theme-toggle"
      :aria-label="theme === 'light' ? 'Passa al tema scuro' : 'Passa al tema chiaro'"
      :title="theme === 'light' ? 'Tema scuro' : 'Tema chiaro'"
      @click="toggle"
   >
      <svg v-if="theme === 'light'" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
         <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="currentColor" />
      </svg>
      <svg v-else viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
         <circle cx="12" cy="12" r="4.2" fill="currentColor" />
         <g stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path
               d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
            />
         </g>
      </svg>
   </button>
</template>

<style scoped>
.theme-toggle {
   position: fixed;
   top: calc(8px + env(safe-area-inset-top));
   right: calc(12px + env(safe-area-inset-right));
   z-index: 1070;
   width: 40px;
   height: 40px;
   border-radius: 50%;
   display: grid;
   place-items: center;
   padding: 0;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-text);
   box-shadow: var(--c-shadow);
   cursor: pointer;
}

.theme-toggle:hover {
   background: var(--c-hover);
}

.theme-toggle:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}
</style>
