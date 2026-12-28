<script setup>
import { ref, computed, onMounted } from 'vue';
import { isLinkCode, LINK_CODE_LENGTH } from '@shared/protocol.js';
import { isTaken } from '@shared/names.js';
import { roster } from '@/lib/site.js';
import { seatColor } from '@/lib/seats.js';

// "Chi sei?": si tocca il proprio nome nella rubrica degli amici (ci si fida: nessun controllo). Nessuno scrive il
// proprio nome: chi non è in elenco entra come "Player N" e il nome glielo dà chi ha creato la stanza.
const props = defineProps({
   room: { type: String, required: true }, // codice della stanza: serve a sapere quali nomi sono già dentro
   spectateOnly: { type: Boolean, default: false }, // il link era per guardare
   initialCode: { type: String, default: '' }, // codice per continuare da un altro dispositivo (dal link ?codice=)
   linkError: { type: String, default: '' }, // il codice non è andato (sbagliato o scaduto)
});
// link: si entra con il codice preso da un altro dispositivo (si continua la partita al proprio posto)
const emit = defineEmits(['join', 'play-instead', 'link']);

const byCode = ref(!!(props.initialCode || props.linkError));
const code = ref(props.initialCode);
const error = ref('');
const watching = ref(false); // "Voglio solo guardare": il prossimo tocco entra a guardare
const looking = computed(() => props.spectateOnly || watching.value);

const inside = ref([]); // nomi già nella stanza: non si possono toccare…
const started = ref(false); // …tranne a partita iniziata: è qualcuno che torna (e aspetta un posto)
const away = ref([]); // a partita iniziata, i nomi di chi è scollegato
const blocked = (n) => isTaken(n, inside.value) && !started.value;
onMounted(async () => {
   try {
      const res = await fetch(`/parties/room/${props.room}`);
      if (!res.ok) return;
      const data = await res.json();
      inside.value = data.names ?? [];
      away.value = data.away ?? [];
      started.value = data.started === true;
   } catch {
      // senza risposta restano tutti liberi: il server controlla comunque
   }
});

const enter = (name) => emit('join', name, { spectator: looking.value });

function submitCode() {
   const clean = code.value.trim();
   if (!isLinkCode(clean)) error.value = `Il codice è di ${LINK_CODE_LENGTH} cifre.`;
   else emit('link', clean);
}
</script>

<template>
   <form v-if="byCode" class="panel join" novalidate @submit.prevent="submitCode">
      <p class="intro muted">
         Sull'altro dispositivo apri l'ingranaggio e tocca "Gioca da un altro dispositivo": ti dà un codice di
         {{ LINK_CODE_LENGTH }} cifre da scrivere qui. Riprendi la partita al tuo posto.
      </p>
      <div class="field">
         <label for="link-code">Codice dall'altro dispositivo</label>
         <input
            id="link-code"
            v-model="code"
            class="input pin"
            inputmode="numeric"
            pattern="[0-9]*"
            :maxlength="LINK_CODE_LENGTH"
            autocomplete="one-time-code"
         />
      </div>
      <p v-if="error || linkError" class="alert" role="alert">{{ error || linkError }}</p>
      <button type="submit" class="btn btn-primary btn-lg">Continua la partita</button>
      <button type="button" class="link" @click="byCode = false">Entra in un altro modo</button>
   </form>

   <section v-else class="panel join" aria-labelledby="who-title">
      <h2 id="who-title" class="who-title">Chi sei?</h2>
      <p v-if="looking" class="muted watch-note">Entri a guardare, senza giocare.</p>
      <div v-if="roster.length" class="names">
         <button
            v-for="(n, i) in roster"
            :key="n"
            type="button"
            class="name-tile"
            :disabled="blocked(n)"
            @click="enter(n)"
         >
            <span class="tile-ava" :style="{ background: seatColor(i) }" aria-hidden="true">{{
               n[0].toUpperCase()
            }}</span>
            <span class="tile-name"
               >{{ n }}<span v-if="isTaken(n, away)" class="tile-in">scollegato</span
               ><span v-else-if="isTaken(n, inside)" class="tile-in">già dentro</span></span
            >
         </button>
      </div>
      <button type="button" class="btn btn-lg" @click="enter('')">
         {{ roster.length ? 'Non sono in elenco' : 'Entra' }}
      </button>

      <button v-if="spectateOnly" type="button" class="link" @click="emit('play-instead')">Voglio giocare</button>
      <template v-else>
         <button type="button" class="link" @click="watching = !watching">
            {{ watching ? 'No, voglio giocare' : 'Voglio solo guardare' }}
         </button>
         <button type="button" class="link" @click="byCode = true">Stai già giocando da un altro dispositivo?</button>
      </template>
   </section>
</template>

<style scoped>
.join {
   display: flex;
   flex-direction: column;
   gap: 14px;
}

.intro {
   margin: 0;
   font-size: 0.92rem;
}

.pin {
   letter-spacing: 0.3em;
   font-variant-numeric: tabular-nums;
}

.alert {
   margin: 0;
   padding: 12px 16px;
   border-radius: 14px;
   background: var(--c-danger-bg-soft);
   border: 1px solid var(--c-danger-line);
   color: var(--c-danger);
   font-weight: 600;
}

.who-title {
   margin: 0;
   font-size: 1.7rem;
}

.names {
   display: grid;
   grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
   gap: 8px;
}

.name-tile {
   display: flex;
   align-items: center;
   gap: 10px;
   min-height: 56px;
   padding: 8px 12px;
   border-radius: 14px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-bg);
   color: var(--c-text);
   font: inherit;
   font-weight: 700;
   text-align: left;
   cursor: pointer;
   transition: border-color 0.15s ease;
}

.name-tile:disabled {
   opacity: 0.45;
   cursor: default;
}

.tile-in {
   display: block;
   color: var(--c-muted);
   font-size: 0.75rem;
   font-weight: 500;
}

.name-tile:hover:not(:disabled) {
   border-color: var(--c-accent);
}

.name-tile:focus-visible {
   outline: 2px solid var(--c-focus);
   outline-offset: 2px;
}

.tile-ava {
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: 36px;
   height: 36px;
   border-radius: 30%;
   color: #14110d;
   font-family: var(--font-display);
   font-weight: 800;
}

.tile-name {
   min-width: 0;
   overflow-wrap: anywhere;
}

.watch-note {
   margin: 0;
   font-size: 0.9rem;
}
</style>
