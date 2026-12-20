<script setup>
import { ref, computed } from 'vue';
import { cleanName, MAX_NAME_LENGTH, isLinkCode, LINK_CODE_LENGTH } from '@shared/protocol.js';
import { isValidPin, PIN_MIN, PIN_MAX } from '@shared/profile.js';
import { registerProfile, loginProfile } from '@/lib/profile.js';
import { setIdentity } from '@/lib/identity.js';
import { roster } from '@/lib/site.js';
import { seatColor } from '@/lib/seats.js';

// Come entri in stanza: da ospite (solo il nome) oppure con un profilo (nome + PIN), che ti fa ritrovare lo
// stesso giocatore da qualsiasi dispositivo.
const props = defineProps({
   initialName: { type: String, default: '' },
   spectateOnly: { type: Boolean, default: false }, // il link era per guardare: basta il nome
   initialCode: { type: String, default: '' }, // codice per continuare da un altro dispositivo (dal link ?codice=)
   linkError: { type: String, default: '' }, // il codice non è andato (sbagliato o scaduto)
});
// link: si entra con il codice preso da un altro dispositivo (si continua la partita al proprio posto)
const emit = defineEmits(['join', 'play-instead', 'link']);

const MODES = [
   { id: 'guest', label: 'Ospite' },
   { id: 'login', label: 'Accedi' },
   { id: 'create', label: 'Registrati' },
];

const mode = ref(props.initialCode || props.linkError ? 'code' : 'guest'); // guest | login | create | code
const code = ref(props.initialCode);
const name = ref(props.initialName);
const pin = ref('');
const pin2 = ref('');
const busy = ref(false);
const error = ref('');

// "Chi sei?": se il creatore ha una rubrica degli amici, si tocca il proprio nome (ci si fida: nessun controllo).
// Chi non è in elenco scrive il nome come prima.
const manual = ref(false);
const watching = ref(false); // "Voglio solo guardare": il prossimo nome toccato entra a guardare
const pick = computed(() => roster.value.length > 0 && mode.value === 'guest' && !manual.value);
const pickName = (n) => emit('join', n, { spectator: props.spectateOnly || watching.value });

const needsPin = computed(() => mode.value === 'login' || mode.value === 'create');
const submitLabel = computed(() =>
   props.spectateOnly
      ? 'Guarda la partita'
      : {
           guest: 'Entra come ospite',
           login: 'Accedi ed entra',
           create: 'Crea profilo ed entra',
           code: 'Continua la partita',
        }[mode.value],
);

const problem = computed(() => {
   if (mode.value === 'code') return isLinkCode(code.value.trim()) ? '' : `Il codice è di ${LINK_CODE_LENGTH} cifre.`;
   if (!cleanName(name.value)) return 'Scrivi il tuo nome.';
   if (!needsPin.value) return '';
   if (!isValidPin(pin.value)) return `Il PIN è di ${PIN_MIN}–${PIN_MAX} cifre.`;
   if (mode.value === 'create' && pin.value !== pin2.value) return 'I due PIN non coincidono.';
   return '';
});

function choose(id) {
   mode.value = id;
   error.value = '';
   pin.value = '';
   pin2.value = '';
}

// Entra a guardare senza giocare: basta il nome
function watchOnly() {
   const clean = cleanName(name.value);
   if (!clean) {
      error.value = 'Scrivi il tuo nome.';
      return;
   }
   emit('join', clean, { spectator: true });
}

async function submit() {
   if (busy.value) return;
   const clean = cleanName(name.value);
   if (problem.value) {
      error.value = problem.value;
      return;
   }
   if (mode.value === 'code') {
      emit('link', code.value.trim());
      return;
   }
   if (mode.value === 'guest') {
      emit('join', clean, { spectator: props.spectateOnly });
      return;
   }
   busy.value = true;
   error.value = '';
   try {
      const profile =
         mode.value === 'create' ? await registerProfile(clean, pin.value) : await loginProfile(clean, pin.value);
      setIdentity({ token: profile.token, name: profile.name });
      emit('join', profile.name, {});
   } catch (e) {
      error.value = e.message;
      if (e.code === 'not_found') mode.value = 'login'; // resta dov'è: il messaggio suggerisce di crearlo
   } finally {
      busy.value = false;
   }
}
</script>

<template>
   <form class="panel join" novalidate @submit.prevent="submit">
      <!-- Chi sei? Un tocco sul proprio nome -->
      <div v-if="pick" class="who">
         <h2 class="who-title">Chi sei?</h2>
         <div class="names">
            <button v-for="(n, i) in roster" :key="n" type="button" class="name-tile" @click="pickName(n)">
               <span class="tile-ava" :style="{ background: seatColor(i) }" aria-hidden="true">{{
                  n[0].toUpperCase()
               }}</span>
               <span class="tile-name">{{ n }}</span>
            </button>
         </div>
         <p v-if="watching || spectateOnly" class="muted watch-note">Tocca il tuo nome per guardare senza giocare.</p>
      </div>

      <div v-if="!pick && !spectateOnly && mode !== 'code'" class="tabs" role="tablist" aria-label="Come vuoi entrare">
         <button
            v-for="m in MODES"
            :id="'tab-' + m.id"
            :key="m.id"
            type="button"
            role="tab"
            class="tab"
            :class="{ on: mode === m.id }"
            :aria-selected="mode === m.id"
            @click="choose(m.id)"
         >
            {{ m.label }}
         </button>
      </div>

      <p v-if="!pick" class="intro muted">
         <template v-if="spectateOnly">
            Stai per guardare la partita senza giocare: non vedrai le carte di nessuno.
         </template>
         <template v-else-if="mode === 'code'">
            Stai già giocando da un altro dispositivo? Lì apri l'ingranaggio e tocca "Gioca da un altro dispositivo": ti
            dà un codice di {{ LINK_CODE_LENGTH }} cifre da scrivere qui. Riprendi la partita al tuo posto.
         </template>
         <template v-else-if="mode === 'guest'">Basta il nome. Su questo dispositivo ritrovi il tuo posto.</template>
         <template v-else-if="mode === 'login'">
            Con il tuo profilo ritrovi lo stesso giocatore anche da un altro dispositivo.
         </template>
         <template v-else>
            Scegli un nome e un PIN di {{ PIN_MIN }}–{{ PIN_MAX }} cifre. Il PIN non si può recuperare: scegline uno che
            ricordi.
         </template>
      </p>

      <div v-if="mode === 'code'" class="field">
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

      <div v-else-if="!pick" class="field">
         <label for="player-name">{{ mode === 'guest' ? 'Come ti chiami?' : 'Nome del profilo' }}</label>
         <input
            id="player-name"
            v-model="name"
            class="input"
            :maxlength="MAX_NAME_LENGTH"
            autocomplete="username"
            autocapitalize="words"
         />
      </div>

      <div v-if="needsPin" class="field">
         <label for="player-pin">PIN</label>
         <input
            id="player-pin"
            v-model="pin"
            class="input pin"
            type="password"
            inputmode="numeric"
            pattern="[0-9]*"
            :maxlength="PIN_MAX"
            :autocomplete="mode === 'create' ? 'new-password' : 'current-password'"
         />
      </div>

      <div v-if="mode === 'create'" class="field">
         <label for="player-pin2">Ripeti il PIN</label>
         <input
            id="player-pin2"
            v-model="pin2"
            class="input pin"
            type="password"
            inputmode="numeric"
            pattern="[0-9]*"
            :maxlength="PIN_MAX"
            autocomplete="new-password"
         />
      </div>

      <p v-if="error || (mode === 'code' && linkError)" class="alert" role="alert">{{ error || linkError }}</p>

      <button v-if="!pick" type="submit" class="btn btn-primary btn-lg" :disabled="busy">
         {{ busy ? 'Un attimo…' : submitLabel }}
      </button>

      <!-- Alternativa a giocare: guardare soltanto -->
      <button v-if="spectateOnly" type="button" class="link" @click="emit('play-instead')">Voglio giocare</button>
      <template v-else-if="pick">
         <button type="button" class="link" @click="watching = !watching">
            {{ watching ? 'No, voglio giocare' : 'Voglio solo guardare' }}
         </button>
         <button type="button" class="link" @click="manual = true">Non sei in elenco? Scrivi il tuo nome</button>
      </template>
      <button v-else-if="mode === 'guest'" type="button" class="link" @click="watchOnly">Entra solo a guardare</button>
      <button v-if="!spectateOnly && mode !== 'code'" type="button" class="link" @click="choose('code')">
         Stai già giocando da un altro dispositivo?
      </button>
      <button v-if="manual && mode === 'guest' && roster.length" type="button" class="link" @click="manual = false">
         Torna all'elenco dei nomi
      </button>
      <button v-if="mode === 'code'" type="button" class="link" @click="choose('guest')">Entra in un altro modo</button>
   </form>
</template>

<style scoped>
.join {
   display: flex;
   flex-direction: column;
   gap: 14px;
}

.tabs {
   display: flex;
   gap: 4px;
   padding: 4px;
   border-radius: 14px;
   background: var(--c-inset);
}

.tab {
   flex: 1;
   min-height: 44px;
   padding: 0 10px;
   border: 0;
   border-radius: 10px;
   background: transparent;
   color: var(--c-muted);
   font: inherit;
   font-weight: 600;
   cursor: pointer;
}

.tab.on {
   background: var(--c-surface-2);
   color: var(--c-text);
   box-shadow: inset 0 0 0 1px var(--c-accent-line);
}

.tab:focus-visible {
   outline: 3px solid var(--c-focus);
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

.who {
   display: flex;
   flex-direction: column;
   gap: 14px;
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

.name-tile:hover {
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
