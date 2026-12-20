<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue';

// "Gioca da un altro dispositivo": il codice (6 cifre, 10 minuti, una volta sola) da scrivere sull'altro dispositivo,
// oppure il link che lo contiene. Lì si riprende la partita al proprio posto, anche a partita iniziata.
const props = defineProps({
   roomCode: { type: String, required: true },
   info: { type: Object, default: null }, // { code, expiresAt } dal server; null mentre arriva
});
const emit = defineEmits(['close', 'renew']);

const closeBtn = ref(null);
const copied = ref(false);
const now = ref(Date.now());
const tick = setInterval(() => (now.value = Date.now()), 1000);

const link = computed(() => (props.info ? `${location.origin}/r/${props.roomCode}?codice=${props.info.code}` : ''));
const minutesLeft = computed(() => (props.info ? Math.ceil((props.info.expiresAt - now.value) / 60000) : 0));
const expired = computed(() => props.info && props.info.expiresAt <= now.value);
const digits = computed(() => (props.info ? props.info.code.split('') : []));

async function copy() {
   try {
      await navigator.clipboard.writeText(link.value);
      copied.value = true;
      setTimeout(() => (copied.value = false), 2000);
   } catch {
      // se non si può copiare, il link si legge comunque qui sotto
   }
}

const onKey = (e) => e.key === 'Escape' && emit('close');
onMounted(async () => {
   window.addEventListener('keydown', onKey);
   await nextTick();
   closeBtn.value?.focus();
});
onBeforeUnmount(() => {
   window.removeEventListener('keydown', onKey);
   clearInterval(tick);
});
</script>

<template>
   <Teleport to="body">
      <div class="backdrop" @click.self="emit('close')">
         <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="link-title">
            <header class="head">
               <h2 id="link-title">Gioca da un altro dispositivo</h2>
               <button ref="closeBtn" type="button" class="x" aria-label="Chiudi" @click="emit('close')">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                     <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
                  </svg>
               </button>
            </header>

            <ol class="steps">
               <li>
                  Sull'altro dispositivo apri il link della stanza <b>{{ roomCode }}</b>.
               </li>
               <li>Tocca <b>"Stai già giocando da un altro dispositivo?"</b> e scrivi questo codice.</li>
            </ol>

            <p v-if="!info" class="muted">Un attimo…</p>
            <template v-else>
               <p class="code" :class="{ old: expired }" :aria-label="`Codice ${info.code}`">
                  <span v-for="(d, i) in digits" :key="i">{{ d }}</span>
               </p>
               <p class="muted small">
                  <template v-if="expired">Il codice è scaduto.</template>
                  <template v-else>Vale ancora {{ minutesLeft }} min e si usa una volta sola.</template>
                  <button type="button" class="link" @click="emit('renew')">Nuovo codice</button>
               </p>

               <div class="or"><span>oppure manda a te stesso il link</span></div>
               <div class="linkrow">
                  <input
                     class="linkbox"
                     :value="link"
                     readonly
                     aria-label="Link con il codice"
                     @focus="$event.target.select()"
                  />
                  <button type="button" class="btn" @click="copy">{{ copied ? 'Copiato' : 'Copia' }}</button>
               </div>
            </template>

            <p class="note">
               Chi ha il codice o il link entra al tuo posto: non mandarlo ad altri. Puoi restare collegato su tutti e
               due i dispositivi.
            </p>
         </section>
      </div>
   </Teleport>
</template>

<style scoped>
.backdrop {
   position: fixed;
   inset: 0;
   z-index: 2000;
   display: grid;
   place-items: center;
   padding: 16px;
   background: rgba(5, 6, 8, 0.72);
}

.sheet {
   width: min(460px, 100%);
   max-height: calc(100dvh - 32px);
   overflow: auto;
   display: flex;
   flex-direction: column;
   gap: 14px;
   padding: 20px;
   border-radius: 20px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
}

.head {
   display: flex;
   align-items: center;
   justify-content: space-between;
   gap: 12px;
}

h2 {
   margin: 0;
   font-size: 1.25rem;
}

.x {
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: 40px;
   height: 40px;
   border-radius: 50%;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-text);
   cursor: pointer;
}

.steps {
   margin: 0;
   padding-left: 1.2em;
   display: flex;
   flex-direction: column;
   gap: 6px;
   color: var(--c-muted);
   font-size: 0.92rem;
}

.steps b {
   color: var(--c-text);
}

.code {
   margin: 4px 0 0;
   display: flex;
   justify-content: center;
   gap: 8px;
}

.code span {
   display: grid;
   place-items: center;
   width: 48px;
   height: 60px;
   border-radius: 12px;
   background: var(--c-bg);
   border: 1px solid var(--c-line-strong);
   font-size: 2rem;
   font-weight: 800;
   font-variant-numeric: tabular-nums;
}

.code.old span {
   opacity: 0.4;
   text-decoration: line-through;
}

.small {
   margin: 0;
   display: flex;
   flex-wrap: wrap;
   justify-content: center;
   align-items: baseline;
   gap: 4px 10px;
   font-size: 0.85rem;
   text-align: center;
}

.or {
   display: flex;
   align-items: center;
   gap: 10px;
   color: var(--c-muted);
   font-size: 0.78rem;
   text-transform: uppercase;
   letter-spacing: 0.06em;
}

.or::before,
.or::after {
   content: '';
   flex: 1;
   height: 1px;
   background: var(--c-line);
}

.linkrow {
   display: flex;
   gap: 8px;
}

.linkbox {
   flex: 1;
   min-width: 0;
   height: 44px;
   padding: 0 12px;
   border-radius: 12px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-bg);
   color: var(--c-muted);
   font: inherit;
   font-size: 0.85rem;
}

.note {
   margin: 0;
   padding: 10px 12px;
   border-radius: 12px;
   background: var(--c-surface-2);
   color: var(--c-muted);
   font-size: 0.82rem;
}
</style>
