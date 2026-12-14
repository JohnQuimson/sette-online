<script setup>
import { computed } from 'vue';
import { SUIT_SYMBOLS } from '@shared/cards.js';
import { SUIT_PATHS } from '@/lib/suits.js';

// Solo aspetto: tocchi e trascinamenti li gestisce chi la usa. La larghezza arriva dalla variabile CSS --cw
// (così lo stesso componente va bene nella mano, sul tavolo e per la briscola).
// Carta minimale (proposta A del mockup): bianca, valore e seme piccolo nell'angolo in alto a sinistra, un solo seme
// grande in basso a destra. Niente semi disposti né segni sulle figure. Quando è piccola (sul tavolo del telefono)
// mostra solo valore e seme in grande al centro.
const props = defineProps({
   card: { type: Object, default: null }, // { suit, value }; senza carta si vede il dorso (il mazzo)
   glow: { type: Boolean, default: false }, // la carta che sta vincendo la presa
   dim: { type: Boolean, default: false }, // carta della mano che ora non si può giocare
   count: { type: Number, default: null }, // sul dorso: quante carte restano nel mazzo
});

const red = computed(() => props.card?.suit === 'H' || props.card?.suit === 'D');
const label = computed(() => (props.card ? `${props.card.value} ${SUIT_SYMBOLS[props.card.suit]}` : 'Mazzo'));
const suit = computed(() => (props.card ? SUIT_PATHS[props.card.suit] : ''));
</script>

<template>
   <span class="card" :class="{ red, glow, dim, back: !card }" role="img" :aria-label="label">
      <template v-if="card">
         <span class="idx" aria-hidden="true">
            <span class="v">{{ card.value }}</span>
            <svg viewBox="0 0 100 100"><path :d="suit" /></svg>
         </span>
         <svg class="big" viewBox="0 0 100 100" aria-hidden="true"><path :d="suit" /></svg>

         <!-- carta piccola: solo valore e seme, grandi -->
         <span class="mini" aria-hidden="true">
            <span class="v">{{ card.value }}</span>
            <svg viewBox="0 0 100 100"><path :d="suit" /></svg>
         </span>
      </template>

      <template v-else>
         <span class="field" aria-hidden="true"><span class="medal"></span></span>
         <span v-if="count !== null" class="count">{{ count }}</span>
      </template>
   </span>
</template>

<style scoped>
/* Le misure interne sono in cqw: 1cqw = 1% della larghezza della carta */
.card {
   --w: var(--cw, 64px);
   container-type: inline-size;
   position: relative;
   display: inline-block;
   width: var(--w);
   height: calc(var(--w) * 1.42);
   border-radius: calc(var(--w) * 0.075);
   background: #fff;
   color: #111214;
   box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.14),
      0 3px 10px rgba(0, 0, 0, 0.38);
   flex-shrink: 0;
   overflow: hidden;
   user-select: none;
   -webkit-user-select: none;
   transition:
      box-shadow 0.2s ease,
      transform 0.2s ease,
      opacity 0.2s ease;
}

.card.red {
   color: #c8102e;
}

svg {
   display: block;
   fill: currentColor;
}

/* ---------- indice in alto a sinistra e seme grande in basso a destra ---------- */

.idx {
   position: absolute;
   left: 9cqw;
   top: 8cqw;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 4cqw;
   line-height: 1;
}

.v {
   font-family: 'Manrope', system-ui, sans-serif;
   font-weight: 800;
   font-size: 30cqw;
   letter-spacing: -0.04em;
}

.idx svg {
   width: 20cqw;
   height: 20cqw;
}

.big {
   position: absolute;
   right: 10cqw;
   bottom: 10cqw;
   width: 46cqw;
   height: 46cqw;
}

.mini {
   display: none;
}

/* Carta piccola: i semi sarebbero puntini, quindi valore e seme in grande al centro */
@container (max-width: 54px) {
   .idx,
   .big {
      display: none;
   }

   .mini {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4cqw;
   }

   .mini .v {
      font-size: 46cqw;
   }

   .mini svg {
      width: 40cqw;
      height: 40cqw;
   }
}

/* ---------- stati ---------- */

.card.dim {
   opacity: 0.45;
   box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.2);
}

/* La carta che sta vincendo: un bordo arancione netto, niente alone */
.card.glow {
   box-shadow:
      0 0 0 3px var(--c-accent),
      0 8px 18px rgba(0, 0, 0, 0.45);
   transform: scale(1.08);
}

/* ---------- dorso: bordo bianco, campo rosso a rombi, rombo centrale a raggi ---------- */

.card.back {
   padding: calc(var(--w) * 0.06);
}

.field {
   position: relative;
   display: grid;
   place-items: center;
   width: 100%;
   height: 100%;
   border-radius: 2cqw;
   overflow: hidden;
   background:
      repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.3) 0 0.8px, transparent 0.8px 4px),
      repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.3) 0 0.8px, transparent 0.8px 4px),
      radial-gradient(ellipse at 50% 50%, #c81f38, #a8132a);
}

.field::before {
   content: '';
   position: absolute;
   inset: 6%;
   border: 1px solid rgba(255, 255, 255, 0.8);
   box-shadow:
      inset 0 0 0 2px #a8132a,
      inset 0 0 0 3px rgba(255, 255, 255, 0.45);
}

.medal {
   width: 40cqw;
   height: 40cqw;
   rotate: 45deg;
   background: repeating-conic-gradient(from 0deg, rgba(255, 255, 255, 0.75) 0 3deg, #a8132a 3deg 10deg);
   border: 1.5px solid #fff;
   box-shadow:
      0 0 0 3px #a8132a,
      0 0 0 4px rgba(255, 255, 255, 0.8);
}

.count {
   position: absolute;
   left: 50%;
   top: 50%;
   translate: -50% -50%;
   min-width: 1.8em;
   padding: 0.1em 0.45em;
   border-radius: 999px;
   background: rgba(11, 12, 15, 0.88);
   color: #fff;
   font-weight: 700;
   font-size: max(11px, 24cqw);
   line-height: 1.3;
   text-align: center;
   font-variant-numeric: tabular-nums;
}
</style>
