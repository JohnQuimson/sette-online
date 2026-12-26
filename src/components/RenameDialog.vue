<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { cleanName, MAX_NAME_LENGTH } from '@shared/protocol.js';
import { rosterName, isTaken } from '@shared/names.js';
import { roster } from '@/lib/site.js';
import { seatColor, initialOf } from '@/lib/seats.js';

// Solo l'host: dà il nome a un giocatore. Un tocco su un nome della rubrica e fatto; se manca si scrive.
const props = defineProps({
   players: { type: Array, required: true }, // [{ seat, name, addedBot }]
   seat: { type: Number, required: true }, // -1: prima si sceglie il giocatore
   taken: { type: Array, default: () => [] }, // altri nomi occupati (chi guarda)
});
const emit = defineEmits(['rename', 'close']);

const people = computed(() => props.players.filter((p) => !p.addedBot));
const chosen = ref(props.seat);
const target = computed(() => props.players.find((p) => p.seat === chosen.value) ?? null);
const used = computed(() => [...props.players.map((p) => p.name), ...props.taken]);
const free = computed(() => roster.value.filter((n) => !isTaken(n, used.value)));

const typed = ref('');
const error = ref('');
function save() {
   const clean = cleanName(typed.value);
   if (!clean) return;
   const name = rosterName(clean, roster.value) ?? clean;
   if (isTaken(name, used.value)) error.value = `${name} è già nella stanza.`;
   else emit('rename', { seat: chosen.value, name });
}

const dialogEl = ref(null);
const onKey = (e) => e.key === 'Escape' && emit('close');
onMounted(() => {
   window.addEventListener('keydown', onKey);
   dialogEl.value?.querySelector('button')?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
   <Teleport to="body">
      <div class="backdrop" @click.self="emit('close')">
         <div ref="dialogEl" class="dialog" role="dialog" aria-modal="true" aria-labelledby="rename-title">
            <template v-if="!target">
               <h2 id="rename-title">Nomi dei giocatori</h2>
               <div class="names">
                  <button v-for="p in people" :key="p.seat" type="button" class="tile" @click="chosen = p.seat">
                     <span class="ava" :style="{ background: seatColor(p.seat) }" aria-hidden="true">{{
                        initialOf(p.name)
                     }}</span>
                     <span class="nm">{{ p.name }}</span>
                  </button>
               </div>
            </template>

            <template v-else>
               <h2 id="rename-title">Chi è {{ target.name }}?</h2>
               <div v-if="free.length" class="names">
                  <button
                     v-for="n in free"
                     :key="n"
                     type="button"
                     class="tile"
                     @click="emit('rename', { seat: chosen, name: n })"
                  >
                     <span class="nm">{{ n }}</span>
                  </button>
               </div>
               <form class="other" @submit.prevent="save">
                  <label for="rename-other">{{ free.length ? 'Un altro nome' : 'Nome' }}</label>
                  <div class="row">
                     <input
                        id="rename-other"
                        v-model="typed"
                        class="input"
                        :maxlength="MAX_NAME_LENGTH"
                        autocomplete="off"
                        autocapitalize="words"
                        @input="error = ''"
                     />
                     <button type="submit" class="btn" :disabled="!typed.trim()">Salva</button>
                  </div>
                  <p v-if="error" class="error" role="alert">{{ error }}</p>
               </form>
            </template>
            <button type="button" class="link close" @click="emit('close')">Annulla</button>
         </div>
      </div>
   </Teleport>
</template>

<style scoped>
.backdrop {
   position: fixed;
   inset: 0;
   z-index: 2200;
   display: grid;
   grid-template-columns: minmax(0, 1fr);
   place-items: center;
   padding: 12px;
   background: rgba(6, 7, 10, 0.72);
}

.dialog {
   width: min(460px, 100%);
   max-height: calc(100dvh - 24px);
   overflow: auto;
   display: flex;
   flex-direction: column;
   gap: 14px;
   padding: 20px;
   border-radius: 20px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
}

h2 {
   margin: 0;
   font-size: 1.3rem;
   overflow-wrap: anywhere;
}

.names {
   display: grid;
   grid-template-columns: repeat(auto-fill, minmax(116px, 1fr));
   gap: 8px;
}

.tile {
   display: flex;
   align-items: center;
   gap: 10px;
   min-height: 48px;
   padding: 6px 12px;
   border-radius: 12px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-bg);
   color: var(--c-text);
   font: inherit;
   font-weight: 700;
   text-align: left;
   cursor: pointer;
}

.tile:hover {
   border-color: var(--c-accent);
}

.tile:focus-visible {
   outline: 2px solid var(--c-focus);
   outline-offset: 2px;
}

.ava {
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: 30px;
   height: 30px;
   border-radius: 30%;
   color: #14110d;
   font-family: var(--font-display);
   font-weight: 800;
}

.nm {
   min-width: 0;
   overflow-wrap: anywhere;
}

.other label {
   display: block;
   margin-bottom: 6px;
   font-size: 0.9rem;
   color: var(--c-muted);
}

.row {
   display: flex;
   gap: 8px;
}

.row .input {
   flex: 1;
   min-width: 0;
}

.error {
   margin: 8px 0 0;
   color: var(--c-danger);
   font-weight: 600;
}

.close {
   align-self: flex-end;
}
</style>
