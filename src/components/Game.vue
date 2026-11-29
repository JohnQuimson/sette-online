<script setup>
import { computed } from 'vue';
import { SUIT_SYMBOLS } from '@shared/cards.js';
import PlayingCard from './PlayingCard.vue';

// La partita vista dal tuo posto. Non decide nulla: mostra la vista del server e inoltra i tocchi.
const props = defineProps({
   view: { type: Object, required: true }, // vedi viewFor() in shared/game.js
   players: { type: Array, required: true }, // [{ seat, name, online }]
});
const emit = defineEmits(['bid', 'play']);

const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;
const isOnline = (seat) => props.players.find((p) => p.seat === seat)?.online ?? false;

const myTurn = computed(() => props.view.turn === props.view.seat);
const bidding = computed(() => props.view.phase === 'bidding');
const finished = computed(() => props.view.phase === 'finished');
const seats = computed(() => Array.from({ length: props.view.playerCount }, (_, i) => i));
const bidOptions = computed(() => Array.from({ length: props.view.cards + 1 }, (_, i) => i));

const isPlayable = (card) => props.view.playable.some((c) => c.suit === card.suit && c.value === card.value);

const status = computed(() => {
   if (finished.value) return 'Partita finita';
   if (myTurn.value) return bidding.value ? 'Tocca a te: quante prese farai?' : 'Tocca a te: gioca una carta';
   return `Tocca a ${nameOf(props.view.turn)}`;
});

const tableRows = computed(() => props.view.history);
const winners = computed(() => (props.view.ranking ?? []).filter((r) => r.place === 1));
</script>

<template>
   <div class="game">
      <!-- Mano e briscola -->
      <section class="panel head">
         <div>
            <p class="muted small-label">
               Mano {{ Math.min(view.handIndex + 1, view.handsTotal) }} di {{ view.handsTotal }}
            </p>
            <p v-if="!finished" class="cards-count">
               {{ view.cards ?? '' }} {{ view.cards === 1 ? 'carta' : 'carte' }} a testa
            </p>
            <p v-if="!finished" class="muted small-label">Dealer: {{ nameOf(view.dealer) }}</p>
         </div>
         <div v-if="view.trump" class="trump">
            <PlayingCard :card="view.trump" small />
            <span class="muted small-label">briscola {{ SUIT_SYMBOLS[view.trump.suit] }}</span>
         </div>
      </section>

      <!-- Fine partita -->
      <section v-if="finished" class="panel final" aria-labelledby="final-title">
         <h2 id="final-title">
            {{ winners.length > 1 ? 'Vittoria condivisa' : 'Ha vinto ' + nameOf(winners[0].seat) }}
            <template v-if="winners.length > 1">: {{ winners.map((w) => nameOf(w.seat)).join(', ') }}</template>
         </h2>
         <ol class="ranking">
            <li v-for="r in view.ranking" :key="r.seat" :class="{ me: r.seat === view.seat }">
               <span class="place">{{ r.place }}°</span>
               <span class="who">{{ nameOf(r.seat) }}</span>
               <span class="pts">{{ r.points }}</span>
            </li>
         </ol>
      </section>

      <!-- Giocatori: dichiarazioni, prese e punti -->
      <section class="panel" aria-label="Giocatori">
         <ul class="players">
            <li
               v-for="seat in seats"
               :key="seat"
               class="player"
               :class="{ turn: view.turn === seat, me: seat === view.seat }"
            >
               <span class="dot" :class="{ on: isOnline(seat) }" :title="isOnline(seat) ? 'Online' : 'Offline'"></span>
               <span class="name">
                  {{ nameOf(seat) }}
                  <span v-if="seat === view.seat" class="tag">tu</span>
                  <span v-if="seat === view.dealer && !finished" class="tag">dealer</span>
               </span>
               <span class="stat" title="Dichiarate">
                  <span class="muted">dich.</span> {{ view.bids[seat] ?? '–' }}
               </span>
               <span class="stat" title="Prese fatte">
                  <span class="muted">prese</span> {{ view.bids[seat] === null ? '–' : view.taken[seat] }}
               </span>
               <span class="stat total" title="Punti">{{ view.totals[seat] }}</span>
            </li>
         </ul>
      </section>

      <template v-if="!finished">
         <p class="status" :class="{ mine: myTurn }" aria-live="polite">{{ status }}</p>

         <!-- Tavolo -->
         <section v-if="!bidding" class="panel table" aria-label="Tavolo">
            <div v-if="view.trick.length" class="trick">
               <figure v-for="p in view.trick" :key="p.seat" class="played">
                  <PlayingCard :card="p.card" />
                  <figcaption>{{ nameOf(p.seat) }}</figcaption>
               </figure>
            </div>
            <p v-else-if="view.lastTrick" class="muted last">
               Ultima presa: {{ nameOf(view.lastTrick.winner) }}
               <span class="last-cards">
                  <PlayingCard v-for="p in view.lastTrick.plays" :key="p.seat" :card="p.card" small />
               </span>
            </p>
            <p v-else class="muted last">Si apre la prima presa.</p>
         </section>

         <!-- Dichiarazione: un tocco e fatto -->
         <section v-if="bidding && myTurn" class="panel" aria-label="Dichiarazione">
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
      </template>

      <!-- La mia mano -->
      <section v-if="view.hand.length" class="hand" aria-label="Le tue carte">
         <PlayingCard
            v-for="c in view.hand"
            :key="c.value + c.suit"
            :card="c"
            :playable="isPlayable(c)"
            :dim="view.phase === 'playing' && myTurn && !isPlayable(c)"
            @play="emit('play', c)"
         />
      </section>

      <!-- Tabellone punti -->
      <details v-if="tableRows.length" class="board">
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
                  <tr v-for="h in tableRows" :key="h.handIndex">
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

.head {
   display: flex;
   align-items: center;
   justify-content: space-between;
   gap: 12px;
}

.head p {
   margin: 0;
}

.small-label {
   font-size: 0.85rem;
}

.cards-count {
   font-size: 1.3rem;
   font-weight: 700;
}

.trump {
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 4px;
}

.players {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.player {
   display: grid;
   grid-template-columns: 10px 1fr auto auto auto;
   align-items: center;
   gap: 10px;
   min-height: 48px;
   padding: 0 12px;
   border-radius: 12px;
   background: var(--c-inset);
   font-size: 0.95rem;
}

.player.turn {
   box-shadow: inset 0 0 0 2px var(--c-accent);
   background: var(--c-accent-bg);
}

.name {
   font-weight: 600;
   font-size: 1.05rem;
   overflow: hidden;
   text-overflow: ellipsis;
   white-space: nowrap;
}

.stat {
   font-variant-numeric: tabular-nums;
   white-space: nowrap;
}

.stat.total {
   min-width: 2.2ch;
   text-align: right;
   font-weight: 700;
   font-size: 1.15rem;
}

.dot {
   width: 10px;
   height: 10px;
   border-radius: 50%;
   background: var(--c-line-strong);
}

.dot.on {
   background: var(--c-success);
}

.tag {
   margin-left: 4px;
   font-size: 0.7rem;
   font-weight: 600;
   padding: 2px 7px;
   border-radius: 999px;
   background: var(--c-surface-2);
   color: var(--c-muted);
}

.status {
   margin: 4px 0 0;
   text-align: center;
   font-size: 1.15rem;
   font-weight: 600;
   color: var(--c-muted);
}

.status.mine {
   color: var(--c-accent);
   font-size: 1.3rem;
}

.table {
   min-height: 150px;
   display: flex;
   align-items: center;
   justify-content: center;
}

.trick {
   display: flex;
   flex-wrap: wrap;
   justify-content: center;
   gap: 12px;
}

.played {
   margin: 0;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 6px;
}

.played figcaption {
   font-size: 0.85rem;
   color: var(--c-muted);
}

.last {
   margin: 0;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 8px;
}

.last-cards {
   display: flex;
   flex-wrap: wrap;
   justify-content: center;
   gap: 6px;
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

.hand {
   display: flex;
   flex-wrap: wrap;
   justify-content: center;
   gap: 8px;
   padding: 8px 0 4px;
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
