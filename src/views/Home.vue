<script setup>
import { ref, computed, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { isValidRoomCode, ROOM_CODE_LENGTH } from '@shared/protocol.js';
import { isValidPin } from '@shared/profile.js';
import { createRoom, CreateError } from '@/lib/rooms.js';

const router = useRouter();
const joinCode = ref('');

const cleanCode = computed(() => joinCode.value.trim().toUpperCase());
const canJoin = computed(() => isValidRoomCode(cleanCode.value));

// Creare una stanza richiede il PIN del creatore: il bottone apre il campo del PIN
const creating = ref(false);
const pin = ref('');
const pinInput = ref(null);
const busy = ref(false);
const createError = ref('');

async function openCreate() {
   creating.value = true;
   await nextTick();
   pinInput.value?.focus();
}

function cancelCreate() {
   creating.value = false;
   pin.value = '';
   createError.value = '';
}

async function create() {
   if (busy.value) return;
   if (!isValidPin(pin.value)) {
      createError.value = 'Il PIN è di 4–6 cifre.';
      return;
   }
   busy.value = true;
   createError.value = '';
   try {
      const code = await createRoom(pin.value);
      router.push(`/r/${code}`);
   } catch (e) {
      createError.value = e instanceof CreateError ? e.message : 'Qualcosa è andato storto. Riprova.';
      pin.value = '';
      await nextTick();
      pinInput.value?.focus();
   } finally {
      busy.value = false;
   }
}

function join() {
   if (canJoin.value) router.push(`/r/${cleanCode.value}`);
}
</script>

<template>
   <main class="home">
      <header class="hero">
         <div class="logo" aria-hidden="true">7</div>
         <h1>Sette online</h1>
      </header>

      <section class="panel actions">
         <button v-if="!creating" type="button" class="btn btn-primary btn-lg" @click="openCreate">Crea stanza</button>

         <form v-else class="create" @submit.prevent="create">
            <div class="field">
               <label for="creator-pin">PIN del creatore</label>
               <input
                  id="creator-pin"
                  ref="pinInput"
                  v-model="pin"
                  class="input code-input"
                  type="password"
                  inputmode="numeric"
                  autocomplete="off"
                  maxlength="6"
                  placeholder="4–6 cifre"
                  :aria-invalid="!!createError"
                  aria-describedby="create-error"
               />
            </div>
            <p v-if="createError" id="create-error" class="alert" role="alert">{{ createError }}</p>
            <button type="submit" class="btn btn-primary btn-lg" :disabled="busy">
               {{ busy ? 'Un attimo…' : 'Crea stanza' }}
            </button>
            <button type="button" class="link" @click="cancelCreate">Annulla</button>
         </form>

         <div class="divider"><span>oppure</span></div>

         <form class="join" @submit.prevent="join">
            <div class="field">
               <label for="room-code">Codice della stanza</label>
               <input
                  id="room-code"
                  v-model="joinCode"
                  class="input code-input"
                  :maxlength="ROOM_CODE_LENGTH"
                  autocomplete="off"
                  autocapitalize="characters"
                  spellcheck="false"
                  placeholder="es. K7XQ"
               />
            </div>
            <button type="submit" class="btn btn-lg" :disabled="!canJoin">Entra</button>
         </form>
      </section>

      <footer class="home-foot">
         <router-link to="/tutorial" class="tutorial-link">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
               <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2" />
               <path
                  d="M9.5 9.2a2.6 2.6 0 115 .9c0 1.6-2.5 1.8-2.5 3.6"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
               />
               <circle cx="12" cy="17" r="1.2" fill="currentColor" />
            </svg>
            Tutorial
         </router-link>
         <span class="signature">© 2026 · John H. Quimson</span>
         <router-link to="/storico" class="tutorial-link history-link">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
               <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2" />
               <path d="M12 7v5l3.2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
            Storico
         </router-link>
      </footer>
   </main>
</template>

<style scoped>
.home {
   flex: 1;
   width: 100%;
   max-width: 440px;
   margin: 0 auto;
   padding: 24px 16px;
   display: flex;
   flex-direction: column;
   gap: 24px;
}

.hero {
   text-align: center;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 8px;
}

.hero p {
   margin: 0;
}

.logo {
   width: 72px;
   height: 72px;
   border-radius: 50%;
   display: grid;
   place-items: center;
   border: 3px solid var(--c-line-strong);
   color: var(--c-accent);
   font-size: 2.4rem;
   font-weight: 700;
}

h1 {
   font-size: 2.2rem;
}

.actions {
   display: flex;
   flex-direction: column;
   gap: 18px;
}

.divider {
   display: flex;
   align-items: center;
   gap: 12px;
   color: var(--c-faint);
   font-size: 0.85rem;
}

.divider::before,
.divider::after {
   content: '';
   flex: 1;
   height: 1px;
   background: var(--c-line);
}

.home-foot {
   margin-top: auto;
   display: grid;
   grid-template-columns: 1fr auto 1fr;
   align-items: end;
   gap: 8px;
}

/* nel piede della Home la firma non si sposta da sola: ci pensa la griglia */
.home-foot .signature {
   margin-top: 0;
   padding-top: 0;
}

.tutorial-link {
   justify-self: start;
   display: inline-flex;
   align-items: center;
   gap: 6px;
   padding: 8px 4px;
   min-height: 44px;
   color: var(--c-muted);
   font-size: 0.95rem;
   font-weight: 600;
   text-decoration: none;
}

@media (max-width: 420px) {
   .home-foot .signature {
      font-size: 0.7rem;
      letter-spacing: 0.04em;
      white-space: nowrap;
   }
}

.history-link {
   justify-self: end;
}

.tutorial-link:hover {
   color: var(--c-accent);
}

.tutorial-link:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
   border-radius: 8px;
}

.create {
   display: flex;
   flex-direction: column;
   gap: 12px;
}

.create .link {
   align-self: center;
}

.join {
   display: grid;
   grid-template-columns: 1fr auto;
   align-items: end;
   gap: 10px;
}

.code-input {
   text-transform: uppercase;
   letter-spacing: 0.2em;
   font-weight: 700;
}
</style>
