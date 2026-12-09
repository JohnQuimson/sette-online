<script setup>
import { ref, computed, watch } from 'vue';
import { cleanStake } from '@shared/protocol.js';
import { formatMoney } from '@/lib/money.js';

// Partita a soldi, solo per l'host: acceso/spento, quota a testa e chi vince.
// Si usa in sala d'attesa e, a partita in corso, dal menu dell'ingranaggio. Non salva nulla: manda al server.
const props = defineProps({
   stake: { type: Number, default: 0 }, // quota a testa in euro (0 = non a soldi)
   paidPlaces: { type: Number, default: 1 }, // 1 = vince solo il primo, 2 = anche il secondo
   playerCount: { type: Number, required: true },
   idPrefix: { type: String, default: 'money' },
});
const emit = defineEmits(['stake', 'paid-places']);

const toText = (value) => (value ? String(value).replace('.', ',') : '');
const stakeOn = ref(props.stake > 0); // acceso anche prima di aver scritto una quota valida
const stakeInput = ref(toText(props.stake)); // la quota mentre la si scrive
watch(
   () => props.stake,
   (value) => {
      stakeInput.value = toText(value);
      if (value > 0) stakeOn.value = true;
   },
);

const on = computed(() => props.stake > 0 || stakeOn.value);
const pot = computed(() => props.stake * props.playerCount);

function toggle(checked) {
   stakeOn.value = checked;
   if (!checked) emit('stake', 0);
   else if (cleanStake(stakeInput.value)) save();
}
function save() {
   const value = cleanStake(stakeInput.value);
   if (!value) {
      stakeInput.value = toText(props.stake);
      return;
   }
   if (value !== props.stake) emit('stake', value);
}
</script>

<template>
   <div class="money">
      <label class="check">
         <span>Partita a soldi</span>
         <input type="checkbox" role="switch" :checked="on" @change="toggle($event.target.checked)" />
      </label>
      <template v-if="on">
         <div class="field stake-field">
            <label :for="`${idPrefix}-stake`">Quota a testa (€)</label>
            <input
               :id="`${idPrefix}-stake`"
               v-model="stakeInput"
               class="input"
               inputmode="decimal"
               autocomplete="off"
               placeholder="es. 5"
               :aria-describedby="`${idPrefix}-hint`"
               @change="save"
               @keydown.enter.prevent="save"
            />
            <p :id="`${idPrefix}-hint`" class="muted small-hint">
               <template v-if="stake > 0">In tutto ci giochiamo {{ formatMoney(pot) }}.</template>
            </p>
         </div>
         <div class="seg" role="radiogroup" aria-label="Chi vince i soldi">
            <button
               v-for="opt in [1, 2]"
               :key="opt"
               type="button"
               role="radio"
               class="seg-btn"
               :class="{ on: paidPlaces === opt }"
               :aria-checked="paidPlaces === opt"
               @click="opt !== paidPlaces && emit('paid-places', opt)"
            >
               {{ opt === 1 ? 'Vince solo il primo' : 'Vince anche il secondo' }}
            </button>
         </div>
      </template>
   </div>
</template>

<style scoped>
.money {
   display: flex;
   flex-direction: column;
   gap: 12px;
}

.check {
   display: flex;
   align-items: center;
   justify-content: space-between;
   gap: 12px;
   min-height: 44px;
   font-size: 1.05rem;
   font-weight: 700;
   cursor: pointer;
}

/* la casella disegnata come interruttore */
.check input {
   appearance: none;
   position: relative;
   flex-shrink: 0;
   width: 52px;
   height: 30px;
   margin: 0;
   border-radius: 999px;
   background: var(--c-line-strong);
   cursor: pointer;
   transition: background-color 0.15s;
}

.check input::after {
   content: '';
   position: absolute;
   left: 3px;
   top: 3px;
   width: 24px;
   height: 24px;
   border-radius: 50%;
   background: #fff;
   transition: translate 0.15s;
}

.check input:checked {
   background: var(--c-accent);
}

.check input:checked::after {
   translate: 22px 0;
}

.check input:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

.stake-field .input {
   max-width: 160px;
}

.small-hint {
   margin: 6px 0 0;
   font-size: 0.85rem;
}

.seg {
   display: grid;
   grid-template-columns: 1fr 1fr;
   gap: 6px;
}

.seg-btn {
   min-height: 48px;
   padding: 6px 10px;
   border-radius: 12px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface);
   color: var(--c-text);
   font: inherit;
   font-size: 0.9rem;
   font-weight: 600;
   cursor: pointer;
}

.seg-btn.on {
   background: var(--c-accent-bg);
   border-color: var(--c-accent);
   color: var(--c-accent-soft);
}

.seg-btn:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}
</style>
