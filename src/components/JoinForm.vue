<script setup>
import { ref, computed } from 'vue';
import { cleanName, MAX_NAME_LENGTH } from '@shared/protocol.js';
import { isValidPin, PIN_MIN, PIN_MAX } from '@shared/profile.js';
import { registerProfile, loginProfile } from '@/lib/profile.js';
import { setIdentity } from '@/lib/identity.js';

// Come entri in stanza: da ospite (solo il nome) oppure con un profilo (nome + PIN), che ti fa ritrovare lo
// stesso giocatore da qualsiasi dispositivo.
const props = defineProps({
   initialName: { type: String, default: '' },
   spectateOnly: { type: Boolean, default: false }, // il link era per guardare: basta il nome
});
const emit = defineEmits(['join', 'play-instead']);

const MODES = [
   { id: 'guest', label: 'Ospite' },
   { id: 'login', label: 'Accedi' },
   { id: 'create', label: 'Registrati' },
];

const mode = ref('guest');
const name = ref(props.initialName);
const pin = ref('');
const pin2 = ref('');
const busy = ref(false);
const error = ref('');

const needsPin = computed(() => mode.value !== 'guest');
const submitLabel = computed(() =>
   props.spectateOnly
      ? 'Guarda la partita'
      : { guest: 'Entra come ospite', login: 'Accedi ed entra', create: 'Crea profilo ed entra' }[mode.value],
);

const problem = computed(() => {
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
      <div v-if="!spectateOnly" class="tabs" role="tablist" aria-label="Come vuoi entrare">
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

      <p class="intro muted">
         <template v-if="spectateOnly">
            Stai per guardare la partita senza giocare: non vedrai le carte di nessuno.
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

      <div class="field">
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

      <p v-if="error" class="alert" role="alert">{{ error }}</p>

      <button type="submit" class="btn btn-primary btn-lg" :disabled="busy">
         {{ busy ? 'Un attimo…' : submitLabel }}
      </button>

      <!-- Alternativa a giocare: guardare soltanto -->
      <button v-if="spectateOnly" type="button" class="link" @click="emit('play-instead')">Voglio giocare</button>
      <button v-else-if="mode === 'guest'" type="button" class="link" @click="watchOnly">Entra solo a guardare</button>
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
</style>
