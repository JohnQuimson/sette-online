<script setup>
import { ref, computed, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { isValidRoomCode, ROOM_CODE_LENGTH } from '@shared/protocol.js';
import { isValidPin } from '@shared/profile.js';
import { createRoom, CreateError } from '@/lib/rooms.js';
import PlayingCard from '@/components/PlayingCard.vue';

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
         <!-- il 7 di picche e il 7 di cuori a ventaglio sul panno, come l'icona dell'app -->
         <div class="fan" aria-hidden="true">
            <span class="fc left"><PlayingCard :card="{ suit: 'S', value: '7' }" /></span>
            <span class="fc right"><PlayingCard :card="{ suit: 'H', value: '7' }" /></span>
         </div>
         <h1><span class="wordmark">Sette</span> <span class="online">online</span></h1>
         <p class="tagline">Il nostro gioco di prese, ognuno dal suo dispositivo.</p>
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
   max-width: 460px;
   margin: 0 auto;
   padding: 32px 16px 20px;
   display: flex;
   flex-direction: column;
   gap: 28px;
}

.hero {
   margin-top: auto;
   text-align: center;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 10px;
}

/* le due carte a ventaglio su un disco di panno */
.fan {
   position: relative;
   width: 168px;
   height: 132px;
   margin-bottom: 6px;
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
   transform-origin: 50% 90%;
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
   font-size: 2.6rem;
   line-height: 1.05;
}

h1 .wordmark {
   font-size: 1.15em;
}

.online {
   font-weight: 600;
   color: var(--c-text);
}

.tagline {
   margin: 0;
   color: var(--c-muted);
   font-size: 0.98rem;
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
   font-size: 0.78rem;
   font-weight: 700;
   letter-spacing: 0.12em;
   text-transform: uppercase;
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
   padding: 8px 12px;
   min-height: 44px;
   border-radius: 999px;
   color: var(--c-muted);
   font-size: 0.95rem;
   font-weight: 600;
   text-decoration: none;
   transition:
      color 0.15s,
      background 0.15s;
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
   background: var(--c-surface);
}

.tutorial-link:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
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
   grid-template-columns: minmax(0, 1fr) auto;
   align-items: end;
   gap: 10px;
}

.code-input {
   min-width: 0;
   width: 100%;
   text-transform: uppercase;
   letter-spacing: 0.2em;
   font-weight: 700;
}

.code-input::placeholder {
   text-transform: none;
   letter-spacing: 0.02em;
   font-weight: 500;
}
</style>
