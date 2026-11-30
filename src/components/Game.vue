<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { SUIT_SYMBOLS } from '@shared/cards.js';
import { bidOrder } from '@shared/rules.js';
import { sound } from '@/lib/sound.js';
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
const emit = defineEmits(['deal', 'bid', 'play', 'collect', 'pause', 'settings']);

// Tempi delle animazioni (ms)
const COLLECT_READY_MS = 1200; // a presa completa, il tempo per capire chi ha preso prima del pulsante "Raccogli"
const COLLECT_MS = 700; // le carte raccolte volano verso chi le ha prese
const BIDS_HOLD_MS = 1600; // i numeri dichiarati restano grandi ancora un attimo dopo l'ultima dichiarazione
const SHUFFLE_MS = 2500; // il dealer mescola prima di poter dare le carte

const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;

const bidding = computed(() => props.view.phase === 'bidding');
const dealingPhase = computed(() => props.view.phase === 'dealing');
const collectingPhase = computed(() => props.view.phase === 'collecting');
const finished = computed(() => props.view.phase === 'finished');
const paused = computed(() => props.timer.paused);
const seats = computed(() => Array.from({ length: props.view.playerCount }, (_, i) => i));
const bidOptions = computed(() => Array.from({ length: props.view.cards + 1 }, (_, i) => i));
const winners = computed(() => (props.view.ranking ?? []).filter((r) => r.place === 1));

// ---------- presa completa: resta sul tavolo finché chi ha vinto non la raccoglie ----------

// Le carte restano dove sono, la carta vincente è illuminata e la scritta dice chi ha preso e con cosa.
// Solo dopo un attimo (perché tutti capiscano) a chi ha vinto compare "Raccogli carte".
const collectReady = ref(false);
let collectTimer = null;
watch(
   collectingPhase,
   (on) => {
      clearTimeout(collectTimer);
      collectReady.value = false;
      if (on) collectTimer = setTimeout(() => (collectReady.value = true), COLLECT_READY_MS);
   },
   { immediate: true },
);

// Quando la presa viene raccolta il server manda lastTrick nuovo: le carte volano verso chi le ha prese
const shown = ref(null);
const sweeping = ref(false);
let sweepTimer = null;

watch(
   () => props.view.lastTrick?.n,
   (n, before) => {
      if (!n || n === before) return;
      clearTimeout(sweepTimer);
      shown.value = props.view.lastTrick;
      sweeping.value = true;
      sound.sweep();
      sweepTimer = setTimeout(() => {
         shown.value = null;
         sweeping.value = false;
      }, COLLECT_MS);
   },
);

// ogni carta giocata si sente posare sul tavolo
watch(
   () => props.view.trick.length,
   (len, before) => {
      if (len > before) sound.place();
   },
);

/** "Anna ha preso con K♥": la scritta mostrata finché le carte sono sul tavolo. */
const took = computed(() => {
   let winner = null;
   let plays = null;
   if (collectingPhase.value) {
      winner = props.view.winning;
      plays = props.view.trick;
   } else if (shown.value) {
      winner = shown.value.winner;
      plays = shown.value.plays;
   }
   if (winner === null) return null;
   const card = plays.find((p) => p.seat === winner).card;
   return {
      name: nameOf(winner),
      text: `${card.value}${SUIT_SYMBOLS[card.suit]}`,
      red: card.suit === 'H' || card.suit === 'D',
   };
});

// ---------- dichiarazioni: numeri grandi accanto ai nomi, poi spariscono ----------

const holdBids = ref(false);
let bidsTimer = null;
watch(
   () => props.view.phase,
   (phase, before) => {
      clearTimeout(bidsTimer);
      holdBids.value = false;
      if (before === 'bidding' && phase === 'playing') {
         holdBids.value = true;
         bidsTimer = setTimeout(() => (holdBids.value = false), BIDS_HOLD_MS);
      }
   },
);
const showBids = computed(() => bidding.value || holdBids.value);

// una dichiarazione appena fatta si sente
watch(
   () => props.view.bids.filter((b) => b !== null).length,
   (n, before) => {
      if (n > before) sound.place();
   },
);

// ---------- il dealer mescola, poi dà le carte ----------

const shuffling = ref(false);
let shuffleTimer = null;
watch(
   () => dealingPhase.value && !shown.value,
   (on) => {
      clearTimeout(shuffleTimer);
      shuffling.value = on;
      if (on) {
         sound.shuffle(SHUFFLE_MS / 1000 - 0.3);
         shuffleTimer = setTimeout(() => (shuffling.value = false), SHUFFLE_MS);
      }
   },
   { immediate: true },
);

// Quando il dealer dà le carte (si passa da 'dealing' a 'bidding') parte l'animazione: una carta alla volta, a tutti.
const dealAnim = ref(null);
const dealing = ref(false); // le carte stanno volando: la tua mano non si vede ancora
const revealDelay = ref(0);
let dealTimer = null;
watch(
   () => props.view.phase,
   (phase, before) => {
      if (before !== 'dealing' || phase !== 'bidding') return;
      const n = props.view.playerCount;
      const rounds = props.view.cards;
      const stepMs = Math.max(45, Math.min(120, Math.floor(2800 / (n * rounds))));
      const total = n * rounds * stepMs + 520;
      dealAnim.value = { order: bidOrder(props.view.dealer, n), rounds, stepMs };
      revealDelay.value = total;
      dealing.value = true;
      clearTimeout(dealTimer);
      dealTimer = setTimeout(() => {
         dealing.value = false;
         dealAnim.value = null;
      }, total + 200);
   },
);

const soundOn = ref(!sound.muted);
function toggleSound() {
   soundOn.value = !soundOn.value;
   sound.setMuted(!soundOn.value);
}

// ---------- tempo rimasto ----------

const now = ref(Date.now());
const tick = setInterval(() => (now.value = Date.now()), 250);
onBeforeUnmount(() => {
   clearInterval(tick);
   clearTimeout(collectTimer);
   clearTimeout(sweepTimer);
   clearTimeout(bidsTimer);
   clearTimeout(shuffleTimer);
   clearTimeout(dealTimer);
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
// durante la presa mostrata, la distribuzione e la pausa non si tocca niente: così nessuno gioca "al buio"
const canAct = computed(
   () =>
      myTurn.value &&
      !shown.value &&
      !dealing.value &&
      !paused.value &&
      !finished.value &&
      !dealingPhase.value &&
      !collectingPhase.value,
);
const dealerName = computed(() => nameOf(props.view.dealer));

const turnText = computed(() => {
   if (finished.value) return 'Partita finita';
   if (paused.value) return 'In pausa';
   if (dealingPhase.value) return myTurn.value ? 'Dai le carte' : `Dà le carte ${dealerName.value}`;
   if (collectingPhase.value)
      return myTurn.value ? 'Raccogli le carte' : `${nameOf(props.view.turn)} raccoglie le carte`;
   if (myTurn.value) return 'Tocca a te!';
   return `Tocca a ${nameOf(props.view.turn)}`;
});

const stepText = computed(() => {
   if (finished.value) return '';
   if (dealingPhase.value) return 'si mescola';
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
         <div class="line2" :class="{ mine: myTurn && !finished && !paused && !took, took: !!took }" aria-live="polite">
            <span v-if="took" class="turn"
               >★ {{ took.name }} ha preso con
               <span class="tcard" :class="{ red: took.red }">{{ took.text }}</span></span
            >
            <span v-else class="turn">{{ turnText }}</span>
            <span class="side">
               <button type="button" class="link soundlink" @click="toggleSound">
                  {{ soundOn ? 'Suono' : 'Muto' }}
               </button>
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
      <PokerTable
         :view="view"
         :players="players"
         :shown="shown"
         :collecting="sweeping"
         :shuffling="shuffling"
         :show-bids="showBids"
         :deal-anim="dealAnim"
         :reveal-delay-ms="revealDelay"
         :time-fraction="paused ? null : timeFraction"
      >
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

      <!-- Presa completa: chi ha vinto la raccoglie -->
      <section v-if="collectingPhase && myTurn && collectReady && !paused" class="panel deal" aria-label="Raccolta">
         <button type="button" class="btn btn-primary btn-lg" @click="emit('collect')">Raccogli carte</button>
      </section>

      <!-- Il dealer dà le carte, dopo aver mescolato -->
      <section v-if="dealingPhase && myTurn && !shown && !paused" class="panel deal" aria-label="Distribuzione">
         <button type="button" class="btn btn-primary btn-lg" :disabled="shuffling" @click="emit('deal')">
            {{ shuffling ? 'Sto mescolando…' : 'Distribuisci le carte' }}
         </button>
      </section>

      <!-- Dichiarazione: un tocco e fatto -->
      <section v-if="bidding && canAct" class="panel" aria-label="Dichiarazione">
         <p class="bid-title">Quante prese farai?</p>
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
         class="hand-slot"
         :class="{ concealed: dealing }"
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

.soundlink {
   font-size: 0.85rem;
   font-weight: 500;
}

.line2.took {
   color: var(--c-accent);
   font-size: 1.1rem;
}

/* la riga del turno non va mai a capo: altrimenti la barra cambia altezza e il tavolo salta */
.turn {
   min-width: 0;
   white-space: nowrap;
   overflow: hidden;
   text-overflow: ellipsis;
}

.tcard {
   padding: 0 6px;
   border-radius: 6px;
   background: #fffdf9;
   color: #1b1d22;
}

.tcard.red {
   color: #cf3333;
}

.deal {
   display: flex;
   justify-content: center;
}

.hand-slot {
   transition: opacity 0.4s ease;
}

.hand-slot.concealed {
   opacity: 0;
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

.bid-title {
   margin: 0 0 10px;
   text-align: center;
   font-size: 1.05rem;
   font-weight: 600;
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
