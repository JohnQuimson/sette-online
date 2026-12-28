<script setup>
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { sound } from '@/lib/sound.js';
import { drawSteps } from '@shared/game.js';
import { tableLayout } from '@shared/table-layout.js';
import { phone, landscape } from '@/lib/screen.js';
import PlayingCard from './PlayingCard.vue';
import SuitIcon from './SuitIcon.vue';
import { seatColor, initialOf } from '@/lib/seats.js';

// Il tavolo visto dall'alto. Tu sei sempre in basso; gli altri seguono in senso antiorario, come si gioca.
// Ogni posizione è in percentuale: il tavolo si adatta da 375px a 1200px.
// Qui vivono anche le animazioni: mazzo che si mescola, carte date una a una, presa raccolta verso chi l'ha vinta.
const props = defineProps({
   view: { type: Object, required: true }, // vedi viewFor() in shared/game.js
   players: { type: Array, required: true }, // [{ seat, name, online }]
   shown: { type: Object, default: null }, // presa appena chiusa, tenuta sul tavolo qualche secondo
   collecting: { type: Boolean, default: false }, // la presa mostrata sta volando verso chi l'ha vinta
   shuffling: { type: Boolean, default: false }, // il dealer sta mescolando
   showBids: { type: Boolean, default: false }, // le dichiarazioni si vedono in grande accanto ai nomi
   dealAnim: { type: Object, default: null }, // { order: [posti], rounds, stepMs } — si danno le carte
   revealDelayMs: { type: Number, default: 0 }, // la briscola si scopre quando finisce di dare le carte
   timeFraction: { type: Number, default: null }, // 0..1 del tempo rimasto a chi deve muovere (null = nessun timer)
   drawShown: { type: Number, default: 0 }, // al tavolo: quante carte dell'estrazione del dealer sono già girate
   seatShuffleKey: { type: Number, default: 0 }, // cresce quando l'host rimescola i posti: i giocatori si risiedono
   bubbles: { type: Object, default: () => ({}) }, // nuvolette: { [posto]: { text, key } }
});

const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;
const isOnline = (seat) => props.players.find((p) => p.seat === seat)?.online ?? false;
const isBot = (seat) => props.players.find((p) => p.seat === seat)?.bot === true; // gioca il server
const isAddedBot = (seat) => props.players.find((p) => p.seat === seat)?.addedBot === true; // aggiunto dall'host

const n = computed(() => props.view.playerCount);

// Telefono: posti e misure si calcolano dallo spazio vero, così niente si copre (vedi shared/table-layout.js).
// Su PC e tablet restano le percentuali negli stili.
const wrapEl = ref(null);
const space = ref(null); // { w, h } in px
let spaceObserver = null;
onMounted(() => {
   spaceObserver = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (w && h) space.value = { w, h };
   });
   spaceObserver.observe(wrapEl.value);
});
onBeforeUnmount(() => spaceObserver?.disconnect());
const compact = computed(() =>
   phone.value && space.value ? tableLayout(space.value.w, space.value.h, n.value, landscape.value) : null,
);
const lanes = computed(() => compact.value?.mode === 'lanes'); // telefono in orizzontale: una colonna per giocatore
const compactStyle = computed(() => {
   const t = compact.value;
   if (!t) return {};
   return {
      '--cw': `${t.cw}px`,
      '--chip-h': `${t.chipH}px`,
      '--pile-w': `${t.pileW}px`,
      ...(t.center ? { '--center-x': `${t.center.x}px`, '--center-y': `${t.center.y}px` } : {}),
   };
});

// Posizione di ogni giocatore: io (k = 0) in basso, poi in senso antiorario (verso destra, in alto, a sinistra)
const seats = computed(() =>
   Array.from({ length: n.value }, (_, seat) => {
      // chi gioca sta in basso; chi guarda vede il tavolo dal posto 0
      const k = (seat - (props.view.pov ?? props.view.seat) + n.value) % n.value;
      const angle = Math.PI / 2 - (k * 2 * Math.PI) / n.value;
      return { seat, k, c: Math.cos(angle), s: Math.sin(angle) };
   }),
);
const seatOf = (seat) => seats.value[seat];
const seatStyle = (s) => {
   const style = { '--cos': s.c.toFixed(4), '--sin': s.s.toFixed(4) };
   const p = compact.value?.seats[s.k];
   if (!p) return style;
   return {
      ...style,
      '--chip-w': `${p.chip.w}px`,
      ...(p.chip.w < 90 ? { '--name-size': '0.75rem', '--stat-size': '0.7rem' } : {}), // riquadro stretto: scritte un filo più piccole
      '--chip-x': `${p.chip.x}px`,
      '--chip-y': `${p.chip.y}px`,
      '--card-x': `${p.card.x}px`,
      '--card-y': `${p.card.y}px`,
   };
};
// la pila delle prese sta dal lato del riquadro che guarda il centro del tavolo
const pileSide = (s) => (s.c > 0.3 ? 'left' : 'right');
// il numero dichiarato sta fuori dal riquadro dove c'è posto; ai lati del tavolo (poco spazio) verso il centro
const bidSide = (s) => {
   const a = Math.abs(s.c);
   if (a < 0.15) return 'right';
   if (a < 0.75) return s.c > 0 ? 'right' : 'left';
   return s.c > 0 ? 'left' : 'right';
};

// La nuvoletta sta verso il centro del tavolo: sopra il riquadro per chi è in basso, sotto per gli altri;
// ai lati si allinea al bordo del riquadro che guarda il tavolo, così non esce dallo schermo
const sayClass = (s) => {
   if (lanes.value) {
      const { lane } = compact.value.seats[s.k];
      return ['down', lane < 2 ? 'to-right' : lane > n.value - 3 ? 'to-left' : 'mid'];
   }
   return [s.s > 0.3 ? 'up' : 'down', s.c > 0.6 ? 'to-left' : s.c < -0.6 ? 'to-right' : 'mid'];
};

// Prima della prima mano le carte dell'estrazione stanno scoperte davanti ai giocatori, una alla volta
const drawing = computed(() => props.view.phase === 'setup' && !!props.view.draw);
const steps = computed(() => drawSteps(props.view.draw));
const drawComplete = computed(() => drawing.value && props.drawShown >= steps.value.length);
// Nello spareggio chi non è più in gara ha la carta ingrigita
const drawOut = computed(() => {
   if (!drawing.value || !props.drawShown) return new Set();
   const round = steps.value[props.drawShown - 1].round;
   if (round === 0) return new Set();
   const inRound = new Set(steps.value.filter((p) => p.round === round).map((p) => p.seat));
   return new Set(steps.value.filter((p) => !inRound.has(p.seat)).map((p) => p.seat));
});
const dealerShown = computed(() => props.view.phase !== 'setup' || drawComplete.value);

const plays = computed(() => {
   if (drawing.value) {
      // davanti a ognuno l'ultima carta che ha pescato (nello spareggio la nuova copre la vecchia)
      const last = new Map();
      for (const p of steps.value.slice(0, props.drawShown)) last.set(p.seat, p);
      return [...last.values()].map((p) => ({ seat: p.seat, card: p.card, key: `${p.seat}-${p.round}` }));
   }
   return props.shown?.plays ?? props.view.trick;
});

// Chi sta vincendo la presa (sul tavolo o appena chiusa)
const leader = computed(() => {
   if (props.view.phase === 'setup') return drawComplete.value ? props.view.draw.dealer : null; // la carta più alta si illumina
   return props.shown ? props.shown.winner : props.view.winning;
});

// Chi ha preso l'ultima presa di questa mano: resta in rilievo finché non ne chiude un'altra
const lastWinner = computed(() => {
   if (props.shown) return props.shown.winner;
   if (props.view.phase === 'collecting') return props.view.winning; // presa completa, in attesa di essere raccolta
   const t = props.view.lastTrick;
   return t && t.handIndex === props.view.handIndex ? t.winner : null;
});

const takenText = (seat) =>
   props.view.bids[seat] === null ? '–' : `${props.view.taken[seat]}/${props.view.bids[seat]}`;

// Prese davanti a ogni giocatore: la presa appena vinta si aggiunge solo quando le carte sono arrivate
// la carta che ha già giocato: sul telefono sta dove si vede il numero dichiarato, quindi il numero lascia il posto
const hasPlayed = (seat) => plays.value.some((p) => p.seat === seat);
const pileCount = (seat) => Math.max(0, props.view.taken[seat] - (props.shown && props.shown.winner === seat ? 1 : 0));

const low = computed(() => props.timeFraction !== null && props.timeFraction < 0.25);
const dealerSeat = computed(() => seats.value[props.view.dealer]);
const dealingPhase = computed(() => props.view.phase === 'dealing');

// ---------- posti rimescolati: i riquadri partono dal centro e vanno ai nuovi posti, con un suono ----------

const regather = ref(false);
let regatherTimer = null;
watch(
   () => props.seatShuffleKey,
   async () => {
      clearTimeout(regatherTimer);
      regather.value = false;
      await nextTick();
      regather.value = true;
      sound.seatShuffle();
      regatherTimer = setTimeout(() => (regather.value = false), 1400);
   },
);

// ---------- riferimenti al DOM (per le animazioni) ----------

const tableEl = ref(null);
const seatEls = {};
const pileEls = {};
const playedEls = {};
const flyEls = {};

const center = (el) => {
   const r = el.getBoundingClientRect();
   return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

// ---------- presa raccolta: le carte volano verso la pila di chi l'ha vinta ----------

const fly = ref({}); // posto → spostamento in px
watch(
   () => props.collecting,
   async (on) => {
      if (!on || !props.shown) {
         fly.value = {};
         return;
      }
      await nextTick();
      const target = pileEls[props.shown.winner];
      if (!target) return;
      const to = center(target);
      const moves = {};
      for (const p of props.shown.plays) {
         const el = playedEls[p.seat];
         if (!el) continue;
         const from = center(el);
         moves[p.seat] = { x: to.x - from.x, y: to.y - from.y };
      }
      fly.value = moves;
   },
);
const flyStyle = (seat) => {
   const f = fly.value[seat];
   return f ? { translate: `${f.x}px ${f.y}px`, scale: 0.3, opacity: 0 } : {};
};

// ---------- carte date una a una dal dealer ----------

const flying = ref([]); // [{ id, seat }]
const timers = [];

watch(
   () => props.dealAnim,
   async (anim) => {
      if (!anim) return;
      const { order, rounds, stepMs } = anim;
      flying.value = Array.from({ length: rounds * order.length }, (_, i) => ({
         id: i,
         seat: order[i % order.length],
      }));
      await nextTick();

      const box = tableEl.value.getBoundingClientRect();
      const d = dealerSeat.value;
      const from = compact.value
         ? compact.value.seats[d.k].card
         : { x: box.width * (0.5 + d.c * 0.19), y: box.height * (0.5 + d.s * 0.25) };

      flying.value.forEach((f, i) => {
         const el = flyEls[f.id];
         const chip = seatEls[f.seat];
         if (!el || !chip) return;
         const c = center(chip);
         const to = { x: c.x - box.left, y: c.y - box.top };
         const spin = Math.round((Math.random() - 0.5) * 40);
         const pose = (p, rot, opacity, offset) => ({
            transform: `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) rotate(${rot}deg)`,
            opacity,
            offset,
         });
         el.animate([pose(from, 0, 1, 0), pose(to, spin, 1, 0.78), pose(to, spin, 0, 1)], {
            duration: 520,
            delay: i * stepMs,
            easing: 'ease-out',
            fill: 'both',
         });
         timers.push(setTimeout(() => sound.deal(0.36), i * stepMs + 40));
      });

      timers.push(
         setTimeout(
            () => {
               flying.value = [];
            },
            flying.value.length * stepMs + 700,
         ),
      );
   },
);

onBeforeUnmount(() => timers.forEach(clearTimeout));
</script>

<template>
   <div ref="wrapEl" class="table-wrap" :class="{ compact: !!compact, lanes, 'no-cap': compact?.caption === false }">
      <div class="stage">
         <div ref="tableEl" class="table" :style="compactStyle" role="group" aria-label="Tavolo">
            <div class="felt"></div>

            <!-- Al centro: la briscola scoperta e, di fianco, il mazzo con le carte rimaste -->
            <div v-if="view.trump" class="center">
               <div class="pile-card reveal" :style="{ '--delay': revealDelayMs + 'ms' }">
                  <PlayingCard :card="view.trump" />
                  <span class="cap">briscola <SuitIcon :suit="view.trump.suit" /></span>
               </div>
               <div class="pile-card">
                  <PlayingCard :count="view.deckCount" />
                  <span class="cap">mazzo</span>
               </div>
            </div>

            <!-- Si mescola: il mazzo intero davanti al dealer -->
            <div v-if="dealingPhase && !shown" class="deckfront" :class="{ shuffling }" :style="seatStyle(dealerSeat)">
               <span class="sheet s1"><PlayingCard /></span>
               <span class="sheet s2"><PlayingCard /></span>
               <span class="sheet s3"><PlayingCard :count="view.deckCount" /></span>
            </div>

            <!-- Le carte date, che volano dal mazzo ai giocatori (una alla volta) -->
            <div
               v-for="f in [...flying].reverse()"
               :key="'fly' + f.id"
               :ref="(el) => (flyEls[f.id] = el)"
               class="flycard"
            >
               <PlayingCard />
            </div>

            <!-- Telefono in orizzontale: il posto della carta di chi non ha ancora giocato -->
            <template v-if="lanes && ['playing', 'collecting'].includes(view.phase)">
               <span
                  v-for="s in seats.filter((x) => !hasPlayed(x.seat))"
                  :key="'slot' + s.seat"
                  class="spot"
                  :style="seatStyle(s)"
                  aria-hidden="true"
               ></span>
            </template>

            <!-- La carta giocata sta davanti a chi l'ha giocata -->
            <div
               v-for="p in plays"
               :key="'card' + (p.key ?? p.seat)"
               :ref="(el) => (playedEls[p.seat] = el)"
               class="played"
               :style="{ ...seatStyle(seatOf(p.seat)), ...flyStyle(p.seat) }"
            >
               <PlayingCard :card="p.card" :glow="leader === p.seat && !collecting" :dim="drawOut.has(p.seat)" />
            </div>

            <!-- Le prese fatte, accanto al riquadro di ognuno: in uno strato sotto le carte giocate, così una carta
                 appena giocata non finisce mai sotto la pila -->
            <div v-for="s in seats" :key="'pile' + s.seat" class="seat pile-seat" :style="seatStyle(s)">
               <div class="pile" :class="pileSide(s)" :ref="(el) => (pileEls[s.seat] = el)">
                  <template v-if="pileCount(s.seat) > 0 && !compact">
                     <span
                        v-for="i in Math.min(pileCount(s.seat), 4)"
                        :key="i"
                        class="pbk"
                        :style="{ left: (i - 1) * 3 + 'px', top: -(i - 1) * 3 + 'px' }"
                     >
                        <PlayingCard />
                     </span>
                     <b class="pcount" :title="`${pileCount(s.seat)} prese`">{{ pileCount(s.seat) }}</b>
                  </template>
               </div>
            </div>

            <!-- I giocatori intorno al tavolo -->
            <div
               v-for="s in seats"
               :key="'seat' + s.seat"
               :ref="(el) => (seatEls[s.seat] = el)"
               class="seat"
               :class="{ regather, 'roomy-chip': lanes && compact.seats[s.k].chip.w >= 100 }"
               :style="{ ...seatStyle(s), '--k': s.seat }"
            >
               <span
                  v-if="s.seat === view.dealer && view.phase !== 'finished' && dealerShown"
                  class="dealer"
                  title="Dealer"
                  >D</span
               >
               <div
                  class="chip"
                  :class="{
                     turn: view.turn === s.seat && !shown,
                     me: s.seat === view.seat,
                     last: lastWinner === s.seat,
                     offline: !isOnline(s.seat),
                  }"
               >
                  <span class="ava" :style="{ background: seatColor(s.seat) }" aria-hidden="true">{{
                     initialOf(nameOf(s.seat))
                  }}</span>
                  <span class="txt">
                     <span class="nm"
                        ><span v-if="lastWinner === s.seat" class="star" title="Ha preso l'ultima presa">★ </span
                        >{{ nameOf(s.seat) }}</span
                     >
                     <span v-if="!isOnline(s.seat)" class="st off">offline</span>
                     <span
                        v-else
                        class="st"
                        :title="
                           view.bids[s.seat] === null
                              ? `Deve ancora dichiarare · Punti: ${view.totals[s.seat]}`
                              : `Prese fatte / dichiarate: ${takenText(s.seat)} · Punti: ${view.totals[s.seat]}`
                        "
                     >
                        <template v-if="view.bids[s.seat] !== null"
                           ><span class="st-w">prese </span><b>{{ takenText(s.seat) }}</b
                           ><template v-if="!lanes"> · </template></template
                        ><template v-if="!lanes || view.bids[s.seat] === null">{{ view.totals[s.seat] }} pt</template>
                     </span>
                     <span
                        v-if="isBot(s.seat)"
                        class="bot-tag"
                        :title="isAddedBot(s.seat) ? 'Bot: gioca il computer' : 'Espulso: gioca il computer'"
                        >bot</span
                     >
                  </span>
                  <i
                     v-if="view.turn === s.seat && !shown && timeFraction !== null"
                     class="bar"
                     :class="{ low }"
                     :style="{ transform: `scaleX(${timeFraction})` }"
                  ></i>
               </div>

               <!-- Nuvoletta scritta da questo giocatore -->
               <p
                  v-if="bubbles[s.seat]"
                  :key="'say' + bubbles[s.seat].key"
                  class="say"
                  :class="sayClass(s)"
                  role="status"
               >
                  <span class="sr-only">{{ nameOf(s.seat) }}: </span>{{ bubbles[s.seat].text }}
               </p>

               <!-- Quanto ha dichiarato: grande a fianco del nome finché tutti hanno dichiarato -->
               <div
                  v-if="showBids && view.bids[s.seat] !== null && !(compact && hasPlayed(s.seat))"
                  :key="'bid' + s.seat + '-' + view.handIndex + '-' + view.bids[s.seat]"
                  class="bidflash"
                  :class="bidSide(s)"
               >
                  {{ view.bids[s.seat] }}
               </div>
            </div>

            <slot />
         </div>
      </div>
   </div>
</template>

<style scoped>
/* Il tavolo occupa tutto lo spazio che gli lascia la pagina (larghezza e altezza) mantenendo le proporzioni */
.table-wrap {
   container: table-area / size;
   width: 100%;
   height: 100%;
   display: grid;
   place-items: center;
}

/* Le misure (carte, riquadri) si calcolano sulla larghezza del tavolo, non su quella della pagina */
.stage {
   --ar: 1.6; /* 16:10, tavolo largo: PC, tablet in orizzontale */
   container-type: inline-size;
   width: min(100cqw, 100cqh * var(--ar));
   aspect-ratio: var(--ar);
}

.table {
   --chip-w: clamp(90px, 18cqw, 204px);
   --chip-h: clamp(56px, 7cqw, 72px);
   --cw: clamp(34px, 7.5cqw, 92px); /* carte sul tavolo */
   --name-size: clamp(0.9rem, 1.7cqw, 1.2rem);
   --stat-size: clamp(0.78rem, 1.35cqw, 0.95rem);
   --play-x: 19%; /* dove cade la carta giocata, rispetto al centro: in orizzontale e in verticale */
   --play-y: 25%;
   position: relative;
   width: 100%;
   height: 100%;
}

.table .center {
   --cw: clamp(30px, 6cqw, 74px);
}

/* Spazio largo e basso (telefono in orizzontale): tavolo più allungato e riquadri più bassi,
   così le carte giocate non finiscono sotto i nomi */
@container table-area (aspect-ratio > 1.9) {
   .stage {
      --ar: 1.95;
   }

   .table {
      --chip-w: clamp(88px, 16cqw, 150px);
      --chip-h: 44px;
      --cw: clamp(32px, 6.4cqw, 62px);
      --name-size: 0.88rem;
      --stat-size: 0.74rem;
      --play-x: 25%; /* c'è spazio in orizzontale: le carte stanno lontane da briscola e mazzo */
      --play-y: 21%;
   }

   .table .center {
      --cw: clamp(28px, 5.4cqw, 52px);
   }

   .table .chip {
      padding: 3px 6px 5px;
      border-radius: 11px;
   }
}

/* Ancora più largo (telefoni lunghi in orizzontale): si allunga ancora, i giocatori si distribuiscono meglio */
@container table-area (aspect-ratio > 2.3) {
   .stage {
      --ar: 2.3;
   }

   .table {
      --play-x: 26%;
   }
}

/* Spazio stretto e alto (telefono in verticale): tavolo quasi quadrato */
@container table-area (aspect-ratio < 1.15) {
   .stage {
      --ar: 0.8; /* tavolo da poker in piedi */
   }

   .table {
      --chip-w: clamp(84px, 26cqw, 132px);
      --chip-h: 52px;
      --cw: clamp(34px, 10.5cqw, 66px);
      --name-size: 0.95rem;
      --stat-size: 0.78rem;
      --play-x: 20%; /* tra il centro (briscola e mazzo) e i riquadri ai lati, senza finire sotto a nessuno dei due */
      --play-y: 29%;
   }

   .table .center {
      --cw: clamp(28px, 7.5cqw, 50px);
   }
}

/* Il tavolo da poker: forma a stadio (lati dritti e due semicerchi), bordo imbottito scuro con un filo di legno,
   panno verde e la riga chiara interna dove si posano le carte */
.felt {
   --rail-w: clamp(9px, 2cqw, 16px);
   position: absolute;
   inset: 9% 6%;
   border-radius: 9999px;
   /* panno dentro, bordo fuori: colori piatti, scelti dall'admin (--felt, --rail) */
   border: var(--rail-w) solid var(--rail);
   background: var(--felt);
   box-shadow:
      0 0 0 1px rgba(255, 255, 255, 0.08),
      0 30px 60px rgba(0, 0, 0, 0.55);
}

/* la riga chiara interna, come sui tavoli veri */
.felt::after {
   content: '';
   position: absolute;
   inset: 13% 9%;
   border-radius: inherit;
   border: 1.5px solid rgba(255, 255, 255, 0.11);
   pointer-events: none;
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

.pile-card {
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 4px;
}

/* La briscola si scopre con un piccolo "pop" quando finisce di dare le carte */
.reveal {
   animation: pop 0.5s ease-out var(--delay, 0ms) both;
}

@keyframes pop {
   from {
      opacity: 0;
      transform: scale(0.3) rotate(-25deg);
   }
   60% {
      transform: scale(1.12) rotate(4deg);
   }
   to {
      opacity: 1;
      transform: none;
   }
}

.cap {
   font-size: 0.68rem;
   font-weight: 600;
   letter-spacing: 0.08em;
   text-transform: uppercase;
   color: rgba(255, 255, 255, 0.62);
   white-space: nowrap;
}

/* Il mazzo davanti al dealer, mentre mescola */
.deckfront {
   position: absolute;
   left: calc(50% + var(--cos) * var(--play-x));
   top: calc(50% + var(--sin) * var(--play-y));
   width: var(--cw);
   height: calc(var(--cw) * 1.42);
   transform: translate(-50%, -50%);
   z-index: 2;
}

.sheet {
   position: absolute;
   inset: 0;
}

.deckfront.shuffling .s1 {
   animation: riffle-left 0.42s ease-in-out infinite alternate;
}

.deckfront.shuffling .s2 {
   animation: riffle-right 0.42s ease-in-out infinite alternate-reverse;
}

.deckfront.shuffling .s3 {
   animation: bounce 0.42s ease-in-out infinite;
}

@keyframes riffle-left {
   from {
      transform: translateX(0) rotate(0deg);
   }
   to {
      transform: translateX(calc(var(--cw) * -0.45)) rotate(-9deg);
   }
}

@keyframes riffle-right {
   from {
      transform: translateX(0) rotate(0deg);
   }
   to {
      transform: translateX(calc(var(--cw) * 0.45)) rotate(9deg);
   }
}

@keyframes bounce {
   50% {
      transform: translateY(-4px);
   }
}

/* Carte che volano durante la distribuzione: posizione e movimento li decide l'animazione (JS) */
.flycard {
   position: absolute;
   left: 0;
   top: 0;
   z-index: 4;
   pointer-events: none;
   --cw: clamp(22px, 5cqw, 40px);
}

.played {
   position: absolute;
   left: calc(50% + var(--cos) * var(--play-x));
   top: calc(50% + var(--sin) * var(--play-y));
   transform: translate(-50%, -50%);
   z-index: 2;
   animation: drop 0.22s ease-out;
   transition:
      translate 0.65s cubic-bezier(0.45, 0.05, 0.55, 0.95),
      scale 0.65s ease-in,
      opacity 0.5s ease-in 0.15s;
}

@keyframes drop {
   from {
      opacity: 0;
      scale: 1.45;
   }
   to {
      opacity: 1;
      scale: 1;
   }
}

.seat {
   position: absolute;
   left: clamp(calc(var(--chip-w) / 2), calc(50% + var(--cos) * 44%), calc(100% - var(--chip-w) / 2));
   top: clamp(calc(var(--chip-h) / 2), calc(50% + var(--sin) * 44%), calc(100% - var(--chip-h) / 2));
   transform: translate(-50%, -50%);
   width: var(--chip-w);
   z-index: 3;
}

/* Posti rimescolati: ogni riquadro arriva dal centro del tavolo al suo nuovo posto, uno dopo l'altro */
.seat.regather {
   animation: regather 0.7s cubic-bezier(0.2, 0.8, 0.25, 1) both;
   animation-delay: calc(var(--k) * 70ms);
}

@keyframes regather {
   from {
      translate: calc(var(--cos) * -44cqw) calc(var(--sin) * -44cqw / var(--ar));
      scale: 0.6;
      opacity: 0;
   }
}

/* lo strato delle pile: stesso punto del riquadro, ma sotto le carte giocate (z-index 2) */
.seat.pile-seat {
   z-index: 1;
   height: 0;
   pointer-events: none;
}

.chip {
   position: relative;
   width: 100%;
   min-height: var(--chip-h);
   padding: 6px 10px 8px 7px;
   display: flex;
   align-items: center;
   gap: 9px;
   border-radius: 14px;
   background: var(--c-panel);
   border: 1px solid var(--c-line-strong);
   box-shadow: 0 8px 22px rgba(0, 0, 0, 0.4);
   overflow: hidden;
}

/* l'iniziale nel cerchio colorato: il colore è del posto, uguale per tutti */
.ava {
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: clamp(28px, 4cqw, 40px);
   aspect-ratio: 1;
   border-radius: 30%;
   color: #14110d;
   font-family: var(--font-display);
   font-weight: 800;
   font-size: clamp(0.9rem, 1.7cqw, 1.15rem);
}

.txt {
   display: flex;
   flex-direction: column;
   min-width: 0;
   gap: 1px;
}

/* tavolo piccolo o medio (tablet): niente cerchio, così il nome ha tutto il posto; nome e numeri centrati */
/* tavolo piccolo: "prese" non ci sta, restano i numeri (0/1 · 12 pt) */
@container (max-width: 640px) {
   .st-w {
      display: none;
   }
}

@container (max-width: 900px) {
   .ava {
      display: none;
   }

   .chip {
      justify-content: center;
      padding: 5px 8px 7px;
      text-align: center;
   }

   .txt {
      align-items: center;
   }

   .bot-tag {
      align-self: center;
   }
}

.chip.me {
   border-color: var(--c-line-strong);
}

.chip.offline .nm,
.chip.offline .ava {
   opacity: 0.5;
}

.chip .st.off {
   color: var(--c-danger);
   font-weight: 700;
}

.chip.turn {
   border-color: var(--c-accent);
   box-shadow: 0 0 0 1px var(--c-accent);
}

/* Ha preso l'ultima presa: la stella accanto al nome basta */
.chip.last {
   border-color: var(--c-accent-line);
}

.nm {
   max-width: 100%;
   font-weight: 700;
   font-size: var(--name-size);
   letter-spacing: -0.01em;
   overflow: hidden;
   text-overflow: ellipsis;
   white-space: nowrap;
}

.st {
   font-size: var(--stat-size);
   color: var(--c-muted);
   white-space: nowrap;
   font-variant-numeric: tabular-nums;
}

.st b {
   color: var(--c-text);
   font-size: 0.9rem;
}

.star {
   font-size: 0.9em;
   color: var(--c-accent);
}

/* "bot": una riga sua sotto i numeri, così non copre mai nome e punti */
.bot-tag {
   align-self: flex-start;
   margin-top: 2px;
   padding: 0 6px;
   border-radius: 999px;
   background: var(--c-surface-2);
   color: var(--c-muted);
   font-size: 0.6rem;
   font-weight: 700;
   line-height: 1.5;
   letter-spacing: 0.04em;
   text-transform: uppercase;
}

/* il dischetto del dealer: avorio, sull'angolo in alto a destra del riquadro (fuori, così non copre il nome) */
.dealer {
   position: absolute;
   top: -9px;
   right: -9px;
   width: 22px;
   height: 22px;
   border-radius: 50%;
   background: var(--card-face);
   color: #14110d;
   border: 2px solid var(--c-panel);
   box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
   font-size: 0.66rem;
   font-weight: 800;
   display: grid;
   place-items: center;
   z-index: 2;
}

/* Nuvoletta: bianca con la punta verso il riquadro di chi l'ha scritta */
.say {
   position: absolute;
   z-index: 6;
   width: max-content;
   max-width: min(230px, 46cqw);
   margin: 0;
   padding: 7px 12px;
   border-radius: 14px;
   background: #fbfaf6;
   color: #15171c;
   font-size: clamp(0.8rem, 1.5cqw, 0.95rem);
   font-weight: 700;
   line-height: 1.25;
   overflow-wrap: anywhere;
   box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45);
   pointer-events: none;
   animation: say-pop 0.25s cubic-bezier(0.3, 1.4, 0.5, 1);
}

.say::after {
   content: '';
   position: absolute;
   width: 12px;
   height: 12px;
   background: inherit;
   rotate: 45deg;
}

.say.up {
   bottom: calc(100% + 12px);
}

.say.down {
   top: calc(100% + 12px);
}

.say.up::after {
   bottom: -5px;
}

.say.down::after {
   top: -5px;
}

.say.mid {
   left: 50%;
   translate: -50% 0;
}

.say.mid::after {
   left: calc(50% - 6px);
}

.say.to-left {
   right: 0;
}

.say.to-left::after {
   right: 22px;
}

.say.to-right {
   left: 0;
}

.say.to-right::after {
   left: 22px;
}

@keyframes say-pop {
   from {
      transform: scale(0.6);
      opacity: 0;
   }
}

/* La dichiarazione appena fatta, in grande */
.bidflash {
   position: absolute;
   top: 50%;
   width: clamp(38px, 11cqw, 52px);
   aspect-ratio: 1;
   margin-top: calc(clamp(38px, 11cqw, 52px) / -2);
   display: grid;
   place-items: center;
   border-radius: 50%;
   background: var(--c-accent);
   color: var(--c-accent-ink);
   font-size: clamp(1.4rem, 5cqw, 2rem);
   font-weight: 800;
   line-height: 1;
   box-shadow:
      0 0 0 3px var(--c-bg),
      0 4px 14px rgba(0, 0, 0, 0.45);
   animation: bid-pop 0.35s cubic-bezier(0.3, 1.5, 0.5, 1);
   z-index: 5;
}

.bidflash.right {
   left: calc(100% + 8px);
}

.bidflash.left {
   right: calc(100% + 8px);
}

@keyframes bid-pop {
   from {
      transform: scale(0.2);
      opacity: 0;
   }
   to {
      transform: scale(1);
      opacity: 1;
   }
}

/* Le prese fatte: un mazzetto di carte coperte accanto al riquadro, con il numero */
.pile {
   position: absolute;
   top: 50%;
   width: 22px;
   height: 31px;
   margin-top: -16px;
}

.pile.right {
   left: calc(100% + 10px);
}

.pile.left {
   right: calc(100% + 10px);
}

.pbk {
   position: absolute;
   --cw: 22px;
}

/* il numero delle prese sta sopra la pila, in un tondo scuro (come sul mazzo) */
.pcount {
   position: absolute;
   left: 50%;
   top: 50%;
   transform: translate(-50%, -50%);
   min-width: 16px;
   padding: 0 4px;
   border-radius: 999px;
   background: var(--c-bg);
   color: var(--c-text);
   font-size: 0.7rem;
   line-height: 16px;
   text-align: center;
   font-variant-numeric: tabular-nums;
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

/* ---------- Telefono: posizioni e misure in px, calcolate da shared/table-layout.js ---------- */

.compact .stage {
   width: 100cqw;
   height: 100cqh;
   aspect-ratio: auto;
}

.compact .table {
   --name-size: 0.84rem;
   --stat-size: 0.74rem;
}

.compact .felt {
   --rail-w: 8px;
   inset: 24px 34px 18px;
   border-radius: 120px;
   box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08);
}

.compact .felt::after {
   inset: 12px;
}

.compact .seat {
   left: var(--chip-x);
   top: var(--chip-y);
}

.compact .played,
.compact .deckfront {
   left: var(--card-x);
   top: var(--card-y);
}

.compact .chip {
   height: var(--chip-h);
   min-height: 0;
   padding: 2px 4px;
   border-radius: 11px;
   box-shadow: none;
}

.compact .txt {
   width: 100%;
   gap: 0;
}

.compact .nm,
.compact .st {
   line-height: 1.25;
}

/* la stella di chi ha preso per ultimo sta sull'angolo, come il dischetto del dealer: non ruba posto al nome */
.compact .chip {
   overflow: visible;
}

.compact .star {
   position: absolute;
   top: -8px;
   left: 2px; /* dentro il riquadro: i riquadri a sinistra toccano il bordo dello schermo */
   width: 20px;
   height: 20px;
   overflow: hidden;
   border-radius: 50%;
   border: 2px solid var(--c-panel);
   background: var(--c-accent);
   color: var(--c-accent-ink);
   font-size: 0.7rem;
   line-height: 16px;
   text-align: center;
}

.compact .st b {
   font-size: 0.84rem;
}

.compact .bot-tag {
   display: none;
}

.compact .dealer {
   top: -8px;
   right: -8px;
   width: 20px;
   height: 20px;
}

.compact .table .center {
   --cw: var(--pile-w);
   left: var(--center-x);
   top: var(--center-y);
   gap: 6px;
}

.compact .pile-card {
   position: relative;
}

/* basta la scritta della briscola, sotto le due carte; in orizzontale ai loro lati */
.compact .cap {
   position: absolute;
   top: calc(100% + 4px);
   left: calc(100% + 3px);
   transform: translateX(-50%);
   font-size: 0.62rem;
   letter-spacing: 0.04em;
}

.compact .pile-card + .pile-card .cap {
   display: none;
}

.compact.no-cap .cap {
   display: none;
}

/* le prese sono già scritte nel riquadro (1/3): niente mazzetti, le carte raccolte volano verso il riquadro */
.compact .pile {
   left: 50%;
   right: auto;
   margin-left: -11px;
}

/* il numero dichiarato sta dove poi andrà la carta giocata */
.compact .bidflash {
   left: calc(50% + var(--card-x) - var(--chip-x));
   right: auto;
   top: calc(50% + var(--card-y) - var(--chip-y));
   width: 36px;
   margin: -18px 0 0 -18px;
   font-size: 1.3rem;
   box-shadow: none;
}

/* ---------- Telefono in orizzontale: una colonna per giocatore, riquadro sopra e carta sotto ---------- */

.lanes .felt {
   --rail-w: 6px;
   inset: 0;
   border-radius: 16px;
}

.lanes .felt::after {
   display: none;
}

.lanes .dealer {
   right: -4px;
}

.spot {
   position: absolute;
   left: var(--card-x);
   top: var(--card-y);
   width: var(--cw);
   height: calc(var(--cw) * 1.42);
   transform: translate(-50%, -50%);
   border-radius: calc(var(--cw) * 0.11);
   border: 1.5px dashed rgba(255, 255, 255, 0.2);
}

/* la briscola è nella colonna a destra; qui resta solo nascosta, così girando il telefono non si scopre da capo */
.lanes .center {
   visibility: hidden;
}

/* colonna abbastanza larga: torna l'iniziale colorata accanto al nome */
.lanes .roomy-chip .chip {
   justify-content: flex-start;
   gap: 5px;
   padding: 2px 5px;
   text-align: left;
}

.lanes .roomy-chip .txt {
   align-items: flex-start;
}

.lanes .roomy-chip .ava {
   display: grid;
   width: 20px;
   font-size: 0.7rem;
}

@media (prefers-reduced-motion: reduce) {
   .played,
   .seat.regather,
   .bidflash,
   .reveal,
   .deckfront.shuffling .sheet {
      animation: none;
      transition: none;
   }
}
</style>
