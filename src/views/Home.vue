<script setup>
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { isValidRoomCode, ROOM_CODE_LENGTH } from '@shared/protocol.js';
import { randomRoomCode } from '@/lib/room.js';

const router = useRouter();
const joinCode = ref('');

const cleanCode = computed(() => joinCode.value.trim().toUpperCase());
const canJoin = computed(() => isValidRoomCode(cleanCode.value));

function createRoom() {
   router.push(`/r/${randomRoomCode()}`);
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
         <button type="button" class="btn btn-primary btn-lg" @click="createRoom">Crea una stanza</button>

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
