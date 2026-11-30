<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { sound } from '@/lib/sound.js';
import PlayingCard from './PlayingCard.vue';

// L'estrazione del dealer, all'inizio della partita: ognuno ha pescato una carta (la scelta l'ha fatta il server,
// qui si vede soltanto) e chi ha la più alta dà le carte. Le carte si girano una a una, poi si evidenzia il dealer.
const props = defineProps({
   view: { type: Object, required: true }, // view.draw = { cards: [carta di ogni posto], dealer }
   players: { type: Array, required: true }, // [{ seat, name }]
});
const emit = defineEmits(['close']);

const FLIP_MS = 650; // una carta ogni tanto, perché si segua
const AUTO_CLOSE_MS = 3200; // dopo aver visto il dealer, si va avanti da soli

const draw = computed(() => props.view.draw);
const n = computed(() => draw.value.cards.length);
const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;
const iAmDealer = computed(() => draw.value.dealer === props.view.seat);

const revealed = ref(0); // quante carte sono già girate
const done = computed(() => revealed.value >= n.value);

let flipTimer = null;
let closeTimer = null;

function skip() {
   if (done.value) return;
   revealed.value = n.value;
   finish();
}

function finish() {
   clearInterval(flipTimer);
   sound.place();
   closeTimer = setTimeout(() => emit('close'), AUTO_CLOSE_MS);
}

const closeBtn = ref(null);
const onKey = (e) => e.key === 'Escape' && emit('close');

onMounted(() => {
   window.addEventListener('keydown', onKey);
   closeBtn.value?.focus();
   flipTimer = setInterval(() => {
      revealed.value += 1;
      sound.deal();
      if (revealed.value >= n.value) finish();
   }, FLIP_MS);
});
onBeforeUnmount(() => {
   window.removeEventListener('keydown', onKey);
   clearInterval(flipTimer);
   clearTimeout(closeTimer);
});
</script>

<template>
   <Teleport to="body">
      <div class="backdrop">
         <section class="panel-card" role="dialog" aria-modal="true" aria-labelledby="draw-title" aria-live="polite">
            <h2 id="draw-title">Chi dà le carte?</h2>
            <p class="muted sub">Ognuno pesca una carta dal mazzo: la più alta dà le carte.</p>

            <ul class="seats">
               <li
                  v-for="(card, seat) in draw.cards"
                  :key="seat"
                  class="seat"
                  :class="{
                     shown: seat < revealed,
                     win: done && seat === draw.dealer,
                     lose: done && seat !== draw.dealer,
                  }"
               >
                  <span class="flip" :class="{ flipped: seat < revealed }">
                     <span class="face back"><PlayingCard /></span>
                     <span class="face front"><PlayingCard :card="card" :glow="done && seat === draw.dealer" /></span>
                  </span>
                  <span class="name">{{ nameOf(seat) }}<span v-if="seat === view.seat" class="tag">tu</span></span>
                  <span v-if="done && seat === draw.dealer" class="dealer-tag">Dealer</span>
               </li>
            </ul>

            <p class="result" :class="{ on: done }">
               <template v-if="done">
                  {{ iAmDealer ? 'Dai le carte tu!' : `Dà le carte ${nameOf(draw.dealer)}` }}
               </template>
               <template v-else>&nbsp;</template>
            </p>

            <footer>
               <button v-if="!done" type="button" class="link" @click="skip">Salta</button>
               <button
                  ref="closeBtn"
                  type="button"
                  class="btn btn-primary btn-lg"
                  :disabled="!done"
                  @click="emit('close')"
               >
                  Continua
               </button>
            </footer>
         </section>
      </div>
   </Teleport>
</template>

<style scoped>
.backdrop {
   position: fixed;
   inset: 0;
   z-index: 2100;
   display: grid;
   grid-template-columns: minmax(0, 1fr);
   place-items: center;
   padding: 12px;
   background: rgba(8, 10, 14, 0.82);
}

.panel-card {
   --cw: clamp(46px, 11vw, 72px);
   width: min(760px, 100%);
   min-width: 0;
   max-height: calc(100dvh - 24px);
   overflow: auto;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 12px;
   padding: 20px 16px 16px;
   border-radius: 22px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   box-shadow: var(--c-shadow);
   text-align: center;
}

h2 {
   margin: 0;
   font-size: 1.5rem;
}

.sub {
   margin: -6px 0 0;
}

.seats {
   list-style: none;
   margin: 4px 0 0;
   padding: 0;
   display: flex;
   flex-wrap: wrap;
   justify-content: center;
   gap: 14px 12px;
}

.seat {
   width: calc(var(--cw) + 28px);
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 6px;
   transition:
      opacity 0.4s ease,
      transform 0.4s ease;
}

.seat.lose {
   opacity: 0.5;
}

.seat.win {
   transform: scale(1.08);
}

.flip {
   position: relative;
   display: block;
   width: var(--cw);
   height: calc(var(--cw) * 1.42);
   perspective: 600px;
   transform-style: preserve-3d;
   transition: transform 0.5s ease;
}

.flip.flipped {
   transform: rotateY(180deg);
}

.face {
   position: absolute;
   inset: 0;
   backface-visibility: hidden;
   -webkit-backface-visibility: hidden;
}

.face.front {
   transform: rotateY(180deg);
}

.name {
   max-width: 100%;
   overflow: hidden;
   text-overflow: ellipsis;
   white-space: nowrap;
   font-weight: 700;
   font-size: 0.95rem;
}

.tag {
   margin-left: 5px;
   padding: 1px 6px;
   border-radius: 999px;
   background: var(--c-surface-2);
   color: var(--c-muted);
   font-size: 0.65rem;
   font-weight: 600;
}

.dealer-tag {
   padding: 2px 10px;
   border-radius: 999px;
   background: var(--c-accent);
   color: var(--c-accent-ink);
   font-size: 0.72rem;
   font-weight: 800;
   letter-spacing: 0.05em;
   text-transform: uppercase;
}

.result {
   min-height: 2rem;
   margin: 0;
   font-size: 1.5rem;
   font-weight: 800;
   color: var(--c-accent);
   opacity: 0;
   transform: translateY(6px);
   transition:
      opacity 0.3s ease,
      transform 0.3s ease;
}

.result.on {
   opacity: 1;
   transform: none;
}

footer {
   display: flex;
   align-items: center;
   gap: 16px;
}

footer .btn {
   min-width: 180px;
   min-height: 52px;
}

/* telefono in orizzontale: poca altezza */
@media (max-height: 460px) {
   .panel-card {
      --cw: 42px;
      padding: 10px 14px;
      gap: 6px;
   }

   h2 {
      font-size: 1.15rem;
   }

   .sub {
      display: none;
   }

   .result {
      font-size: 1.15rem;
      min-height: 1.4rem;
   }
}

@media (prefers-reduced-motion: reduce) {
   .flip,
   .seat,
   .result {
      transition: none;
   }
}
</style>
