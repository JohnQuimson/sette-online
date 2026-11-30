<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import PokerTable from './PokerTable.vue';
import Hand from './Hand.vue';
import TimerSelect from './TimerSelect.vue';

// La partita vista dal tuo posto. Non decide nulla: mostra la vista del server e inoltra i tocchi.
const props = defineProps({
   view: { type: Object, required: true }, // vedi viewFor() in shared/game.js
   players: { type: Array, required: true }, // [{ seat, name, online }]
   timer: { type: Object, required: true }, // { seconds, paused, remainingMs } dal server
   timerAt: { type: Number, required: true }, // quando è arrivato `timer` (Date.now() locale)
   isHost: { type: Boolean, default: false },
});
const emit = defineEmits(['bid', 'play', 'pause', 'settings']);

const SHOW_TRICK_MS = 2500; // la presa chiusa resta sul tavolo prima di sparire

const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;

const bidding = computed(() => props.view.phase === 'bidding');
const finished = computed(() => props.view.phase === 'finished');
const paused = computed(() => props.timer.paused);
const seats = computed(() => Array.from({ length: props.view.playerCount }, (_, i) => i));
const bidOptions = computed(() => Array.from({ length: props.view.cards + 1 }, (_, i) => i));
const winners = computed(() => (props.view.ranking ?? []).filter((r) => r.place === 1));

// ---------- presa appena chiusa: resta sul tavolo e poi sparisce ----------

const shown = ref(null);
let showTimer = null;

watch(
   () => props.view.lastTrick?.n,
   (n, before) => {
      if (!n || n === before) return;
      shown.value = props.view.lastTrick;
      clearTimeout(showTimer);
      showTimer = setTimeout(() => (shown.value = null), SHOW_TRICK_MS);
   },
);

// ---------- tempo rimasto ----------

const now = ref(Date.now());
const tick = setInterval(() => (now.value = Date.now()), 250);
onBeforeUnmount(() => {
   clearInterval(tick);
   clearTimeout(showTimer);
});

const msLeft = computed(() => {
   const r = props.timer.remainingMs;
   if (r === null || r === undefined) return null;
   return paused.value ? r : Math.max(0, r - (now.value - props.timerAt));
});
const secondsLeft = computed(() => (msLeft.value === null ? null : Math.ceil(msLeft.value / 1000)));
const timeFraction = computed(() =>
   msLeft.value === null || !props.timer.seconds ? null : Math.min(1, msLeft.value / (props.timer.seconds * 1000)),
);

// ---------- cosa si può fare ----------

const myTurn = computed(() => props.view.turn === props.view.seat);
// durante la presa mostrata e in pausa non si tocca niente: così nessuno gioca "al buio"
const canAct = computed(() => myTurn.value && !shown.value && !paused.value && !finished.value);

const turnText = computed(() => {
   if (finished.value) return 'Partita finita';
   if (paused.value) return 'In pausa';
   if (myTurn.value) return bidding.value ? 'Tocca a te: quante prese farai?' : 'Tocca a te!';
   return `Tocca a ${nameOf(props.view.turn)}`;
});

const stepText = computed(() => {
   if (finished.value) return '';
   return bidding.value ? 'dichiarazioni' : `presa ${props.view.trickNo} di ${props.view.cards}`;
});

const clock = computed(() => {
   const s = secondsLeft.value;
   return s === null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
});
</script>

<template>
   <div class="game">
      <!-- Sempre visibile: mano, carte a testa, di chi è il turno -->
      <header class="bar">
         <div class="line1">
            <span class="hand-no">Mano {{ Math.min(view.handIndex + 1, view.handsTotal) }}/{{ view.handsTotal }}</span>
            <span v-if="!finished" class="sep">·</span>
            <span v-if="!finished">{{ view.cards }} {{ view.cards === 1 ? 'carta' : 'carte' }} a testa</span>
            <span v-if="stepText" class="sep">·</span>
            <span v-if="stepText" class="muted">{{ stepText }}</span>
         </div>
         <div class="line2" :class="{ mine: myTurn && !finished && !paused }" aria-live="polite">
            <span class="turn">{{ turnText }}</span>
            <span class="side">
               <span v-if="clock && !paused && !finished" class="clock" :class="{ low: secondsLeft <= 5 }">{{
                  clock
               }}</span>
               <button
                  v-if="isHost && !finished && !paused"
                  type="button"
                  class="link pause"
                  @click="emit('pause', true)"
               >
                  Pausa
               </button>
            </span>
         </div>
      </header>

      <!-- Fine partita -->
      <section v-if="finished" class="panel final" aria-labelledby="final-title">
         <h2 id="final-title">
            <template v-if="winners.length > 1"
               >Vittoria condivisa: {{ winners.map((w) => nameOf(w.seat)).join(', ') }}</template
            >
            <template v-else>Ha vinto {{ nameOf(winners[0].seat) }}</template>
         </h2>
         <ol class="ranking">
            <li v-for="r in view.ranking" :key="r.seat" :class="{ me: r.seat === view.seat }">
               <span class="place">{{ r.place }}°</span>
               <span class="who">{{ nameOf(r.seat) }}</span>
               <span class="pts">{{ r.points }}</span>
            </li>
         </ol>
      </section>

      <!-- Tavolo -->
      <PokerTable :view="view" :players="players" :shown="shown" :time-fraction="paused ? null : timeFraction">
         <div v-if="paused" class="paused" role="status">
            <p class="paused-title">Partita in pausa</p>
            <template v-if="isHost">
               <TimerSelect
                  id="pause-timer"
                  :model-value="timer.seconds"
                  @update:model-value="emit('settings', $event)"
               />
               <button type="button" class="btn btn-primary btn-lg" @click="emit('pause', false)">Riprendi</button>
            </template>
            <p v-else class="muted">Aspettiamo che {{ nameOf(0) }} riprenda.</p>
         </div>
      </PokerTable>

      <!-- Dichiarazione: un tocco e fatto -->
      <section v-if="bidding && canAct" class="panel" aria-label="Dichiarazione">
         <div class="bid-grid">
            <button
               v-for="n in bidOptions"
               :key="n"
               type="button"
               class="btn bid"
               :disabled="n === view.forbiddenBid"
               @click="emit('bid', n)"
            >
               {{ n }}
            </button>
         </div>
         <p v-if="view.forbiddenBid !== null" class="muted hint">Da dealer non puoi dire {{ view.forbiddenBid }}.</p>
      </section>

      <!-- La mia mano -->
      <Hand
         v-if="view.hand.length"
         :cards="view.hand"
         :playable="view.playable"
         :enabled="canAct && !bidding"
         @play="emit('play', $event)"
      />

      <!-- Tabellone punti -->
      <details v-if="view.history.length" class="board">
         <summary class="link">Tabellone</summary>
         <div class="scroll">
            <table>
               <thead>
                  <tr>
                     <th>Mano</th>
                     <th v-for="seat in seats" :key="seat">{{ nameOf(seat) }}</th>
                  </tr>
               </thead>
               <tbody>
                  <tr v-for="h in view.history" :key="h.handIndex">
                     <th>{{ h.handIndex + 1 }}</th>
                     <td v-for="seat in seats" :key="seat" :class="{ exact: h.bids[seat] === h.taken[seat] }">
                        {{ h.points[seat] }}
                     </td>
                  </tr>
               </tbody>
               <tfoot>
                  <tr>
                     <th>Totale</th>
                     <td v-for="seat in seats" :key="seat">{{ view.totals[seat] }}</td>
                  </tr>
               </tfoot>
            </table>
         </div>
      </details>
   </div>
</template>

<style scoped>
.game {
   display: flex;
   flex-direction: column;
   gap: 12px;
}

/* Barra sempre in vista in cima */
.bar {
   position: sticky;
   top: 0;
   z-index: 10;
   padding: 8px 4px 10px;
   background: var(--c-bg);
   border-bottom: 1px solid var(--c-line);
   display: flex;
   flex-direction: column;
   gap: 2px;
}

.line1 {
   display: flex;
   align-items: baseline;
   flex-wrap: wrap;
   gap: 6px;
   font-size: 0.95rem;
}

.hand-no {
   font-weight: 700;
}

.sep {
   color: var(--c-faint);
}

.side {
   display: flex;
   align-items: baseline;
   gap: 14px;
}

.pause {
   font-size: 0.9rem;
   font-weight: 500;
}

.line2 {
   display: flex;
   align-items: baseline;
   justify-content: space-between;
   gap: 12px;
   font-size: 1.25rem;
   font-weight: 700;
   color: var(--c-muted);
}

.line2.mine {
   color: var(--c-accent);
   font-size: 1.4rem;
}

.clock {
   font-variant-numeric: tabular-nums;
   color: var(--c-text);
}

.clock.low {
   color: var(--c-danger);
}

.paused {
   position: absolute;
   inset: 12% 10%;
   z-index: 6;
   display: flex;
   flex-direction: column;
   align-items: center;
   justify-content: center;
   gap: 12px;
   padding: 16px;
   border-radius: 20px;
   background: color-mix(in srgb, var(--c-bg) 90%, transparent);
   border: 1px solid var(--c-line-strong);
   text-align: center;
}

.paused p {
   margin: 0;
}

.paused-title {
   font-size: 1.3rem;
   font-weight: 700;
}

.bid-grid {
   display: grid;
   grid-template-columns: repeat(auto-fit, minmax(64px, 1fr));
   gap: 8px;
}

.bid {
   min-height: 64px;
   font-size: 1.5rem;
   font-weight: 700;
}

.hint {
   margin: 10px 0 0;
   font-size: 0.9rem;
   text-align: center;
}

.final h2 {
   font-size: 1.3rem;
   margin-bottom: 12px;
}

.ranking {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.ranking li {
   display: flex;
   align-items: center;
   gap: 12px;
   min-height: 48px;
   padding: 0 14px;
   border-radius: 12px;
   background: var(--c-inset);
}

.ranking li.me {
   box-shadow: inset 0 0 0 1px var(--c-accent-line);
}

.place {
   width: 2.2ch;
   font-weight: 700;
   color: var(--c-accent);
}

.who {
   flex: 1;
   font-weight: 600;
}

.pts {
   font-weight: 700;
   font-size: 1.2rem;
}

.board summary {
   cursor: pointer;
   display: inline-block;
}

.scroll {
   overflow-x: auto;
   margin-top: 10px;
}

table {
   border-collapse: collapse;
   width: 100%;
   font-variant-numeric: tabular-nums;
}

th,
td {
   padding: 6px 10px;
   text-align: center;
   border-bottom: 1px solid var(--c-line);
   white-space: nowrap;
}

td.exact {
   color: var(--c-success);
   font-weight: 700;
}

tfoot th,
tfoot td {
   font-weight: 700;
   border-bottom: none;
}
</style>
