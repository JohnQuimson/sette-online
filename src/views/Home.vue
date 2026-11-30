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

      <footer class="signature" aria-label="Autore">© 2026 · John H. Quimson</footer>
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
