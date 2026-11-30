<script setup>
import { computed } from 'vue';
import { SUIT_SYMBOLS } from '@shared/cards.js';
import PlayingCard from './PlayingCard.vue';

// Il tavolo visto dall'alto. Tu sei sempre in basso; gli altri seguono in senso antiorario, come si gioca.
// Ogni posizione è in percentuale: il tavolo si adatta da 375px a 1200px.
const props = defineProps({
   view: { type: Object, required: true }, // vedi viewFor() in shared/game.js
   players: { type: Array, required: true }, // [{ seat, name, online }]
   shown: { type: Object, default: null }, // presa appena chiusa, tenuta sul tavolo qualche secondo
   timeFraction: { type: Number, default: null }, // 0..1 del tempo rimasto a chi deve muovere (null = nessun timer)
});

const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;
const isOnline = (seat) => props.players.find((p) => p.seat === seat)?.online ?? false;

const n = computed(() => props.view.playerCount);

// Posizione di ogni giocatore: io (k = 0) in basso, poi in senso antiorario (verso destra, in alto, a sinistra)
const seats = computed(() =>
   Array.from({ length: n.value }, (_, seat) => {
      const k = (seat - props.view.seat + n.value) % n.value;
      const angle = Math.PI / 2 - (k * 2 * Math.PI) / n.value;
      return { seat, cos: Math.cos(angle).toFixed(4), sin: Math.sin(angle).toFixed(4) };
   }),
);

const plays = computed(() => props.shown?.plays ?? props.view.trick);
const playOf = (seat) => plays.value.find((p) => p.seat === seat)?.card ?? null;

// Chi sta vincendo la presa (sul tavolo o appena chiusa)
const leader = computed(() => (props.shown ? props.shown.winner : props.view.winning));

// Chi ha preso l'ultima presa di questa mano: resta in rilievo finché non ne chiude un'altra
const lastWinner = computed(() => {
   if (props.shown) return props.shown.winner;
   const t = props.view.lastTrick;
   return t && t.handIndex === props.view.handIndex ? t.winner : null;
});

const takenText = (seat) =>
   props.view.bids[seat] === null ? '–' : `${props.view.taken[seat]}/${props.view.bids[seat]}`;

const seatStyle = (s) => ({ '--cos': s.cos, '--sin': s.sin });
const low = computed(() => props.timeFraction !== null && props.timeFraction < 0.25);
</script>

<template>
   <div class="table-wrap">
      <div class="stage">
         <div class="table" role="group" aria-label="Tavolo">
            <div class="felt"></div>

            <!-- Al centro: la briscola scoperta e, di fianco, il mazzo con le carte rimaste -->
            <div class="center">
               <div v-if="view.trump" class="pile">
                  <PlayingCard :card="view.trump" />
                  <span class="cap">briscola {{ SUIT_SYMBOLS[view.trump.suit] }}</span>
               </div>
               <div v-if="view.trump" class="pile">
                  <PlayingCard :count="view.deckCount" />
                  <span class="cap">mazzo</span>
               </div>
            </div>

            <!-- La carta giocata sta davanti a chi l'ha giocata -->
            <div v-for="s in seats" v-show="playOf(s.seat)" :key="'card' + s.seat" class="played" :style="seatStyle(s)">
               <PlayingCard v-if="playOf(s.seat)" :card="playOf(s.seat)" :glow="leader === s.seat" />
            </div>

            <!-- I giocatori intorno al tavolo -->
            <div
               v-for="s in seats"
               :key="'chip' + s.seat"
               class="chip"
               :class="{
                  turn: view.turn === s.seat && !shown,
                  me: s.seat === view.seat,
                  last: lastWinner === s.seat,
                  offline: !isOnline(s.seat),
               }"
               :style="seatStyle(s)"
            >
               <span v-if="s.seat === view.dealer && view.phase !== 'finished'" class="dealer" title="Dealer">D</span>
               <span class="nm"
                  ><span v-if="lastWinner === s.seat" class="star" title="Ha preso l'ultima presa">★ </span
                  >{{ nameOf(s.seat) }}</span
               >
               <span
                  class="st"
                  :title="`Prese fatte / dichiarate: ${takenText(s.seat)} · Punti: ${view.totals[s.seat]}`"
               >
                  <b>{{ takenText(s.seat) }}</b> · {{ view.totals[s.seat] }} pt
               </span>
               <i
                  v-if="view.turn === s.seat && !shown && timeFraction !== null"
                  class="bar"
                  :class="{ low }"
                  :style="{ transform: `scaleX(${timeFraction})` }"
               ></i>
            </div>

            <slot />
         </div>
      </div>
      <p class="legend muted">Sotto ogni nome: prese fatte / dichiarate · punti · ★ ha preso l'ultima presa</p>
   </div>
</template>

<style scoped>
.table-wrap {
   width: 100%;
}

/* Le misure (carte, riquadri) si calcolano sulla larghezza del tavolo, non su quella della pagina */
.stage {
   container-type: inline-size;
   width: 100%;
}

.table {
   --chip-w: clamp(84px, 26cqw, 132px);
   --chip-h: 52px;
   --cw: clamp(34px, 10.5cqw, 66px); /* carte sul tavolo */
   position: relative;
   width: 100%;
   aspect-ratio: 10 / 11;
}

@media (min-width: 640px) {
   .stage {
      /* lascia sotto lo spazio per la mano: barra e intestazione (~150px) + carte (~180px) */
      max-width: max(520px, calc((100dvh - 400px) * 1.6));
      margin-inline: auto;
   }

   .table {
      aspect-ratio: 16 / 10;
      --chip-h: 58px;
      --cw: clamp(34px, 8cqw, 62px);
   }

   .table .center {
      --cw: clamp(30px, 6.5cqw, 52px);
   }
}

/* Il panno: un ovale verde scuro con il bordo "legno" */
.felt {
   position: absolute;
   inset: 9% 7%;
   border-radius: 50%;
   background: radial-gradient(ellipse at 50% 40%, #1f5a3b 0%, #164630 70%, #123a28 100%);
   border: 6px solid #4a3220;
   box-shadow:
      inset 0 0 28px rgba(0, 0, 0, 0.45),
      0 6px 20px rgba(0, 0, 0, 0.35);
}

.center {
   position: absolute;
   left: 50%;
   top: 50%;
   transform: translate(-50%, -50%);
   display: flex;
   gap: 10px;
   --cw: clamp(30px, 8.5cqw, 56px);
}

.pile {
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 4px;
}

.cap {
   font-size: 0.7rem;
   color: #cfe3d6;
   white-space: nowrap;
}

.played {
   position: absolute;
   left: calc(50% + var(--cos) * 19%);
   top: calc(50% + var(--sin) * 25%);
   transform: translate(-50%, -50%);
   z-index: 2;
}

.chip {
   position: absolute;
   left: clamp(calc(var(--chip-w) / 2), calc(50% + var(--cos) * 44%), calc(100% - var(--chip-w) / 2));
   top: clamp(calc(var(--chip-h) / 2), calc(50% + var(--sin) * 44%), calc(100% - var(--chip-h) / 2));
   transform: translate(-50%, -50%);
   width: var(--chip-w);
   min-height: var(--chip-h);
   padding: 6px 8px 8px;
   display: flex;
   flex-direction: column;
   align-items: center;
   justify-content: center;
   gap: 1px;
   border-radius: 14px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   box-shadow: var(--c-shadow);
   text-align: center;
   overflow: hidden;
   z-index: 3;
}

.chip.me {
   border-color: var(--c-accent-line);
}

.chip.offline {
   opacity: 0.6;
}

.chip.turn {
   border-color: var(--c-accent);
   background: var(--c-accent-bg);
   box-shadow:
      0 0 0 2px var(--c-accent),
      0 0 16px 2px var(--c-focus);
}

/* Ha preso l'ultima presa */
.chip.last {
   background: var(--c-accent);
   border-color: var(--c-accent);
   color: var(--c-accent-ink);
}

.nm {
   max-width: 100%;
   font-weight: 700;
   font-size: 0.95rem;
   overflow: hidden;
   text-overflow: ellipsis;
   white-space: nowrap;
}

.st {
   font-size: 0.78rem;
   color: var(--c-muted);
   white-space: nowrap;
   font-variant-numeric: tabular-nums;
}

.st b {
   color: var(--c-text);
   font-size: 0.9rem;
}

.chip.last .st,
.chip.last .st b {
   color: var(--c-accent-ink);
}

.star {
   font-size: 0.9em;
}

.dealer {
   position: absolute;
   top: 4px;
   left: 5px;
   width: 18px;
   height: 18px;
   border-radius: 50%;
   background: #fffdf9;
   color: #1b1d22;
   border: 1px solid #cbc4b8;
   font-size: 0.65rem;
   font-weight: 800;
   display: grid;
   place-items: center;
}

/* Tempo rimasto: una barra che si accorcia lungo il bordo inferiore */
.bar {
   position: absolute;
   left: 0;
   right: 0;
   bottom: 0;
   height: 5px;
   background: var(--c-accent);
   transform-origin: left center;
   transition: transform 0.3s linear;
}

.bar.low {
   background: var(--c-danger);
}

.legend {
   margin: 4px 0 0;
   text-align: center;
   font-size: 0.75rem;
}
</style>
