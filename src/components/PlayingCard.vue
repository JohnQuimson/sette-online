<script setup>
import { computed } from 'vue';
import { SUIT_SYMBOLS } from '@shared/cards.js';
import { SUIT_PATHS } from '@/lib/suits.js';

// Solo aspetto: tocchi e trascinamenti li gestisce chi la usa. La larghezza arriva dalla variabile CSS --cw
// (così lo stesso componente va bene nella mano, sul tavolo e per la briscola).
// Carta minimale: fronte avorio, valore e seme piccolo nell'angolo in alto a sinistra, un solo seme grande in basso
// a destra. Quando è piccola (sul tavolo del telefono) mostra solo valore e seme in grande al centro.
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
/* Le misure interne sono in cqw: 1cqw = 1% della larghezza della carta.
   Colori e carattere vengono dal tema (--card-face, --card-back, --card-font…), che l'admin può cambiare. */
.card {
   --w: var(--cw, 64px);
   container-type: inline-size;
   position: relative;
   display: inline-block;
   width: var(--w);
   height: calc(var(--w) * 1.42);
   border-radius: calc(var(--w) * 0.11);
   background: var(--card-face);
   color: var(--card-black);
   box-shadow: 0 6px 14px rgba(0, 0, 0, 0.35);
   flex-shrink: 0;
   overflow: hidden;
   user-select: none;
   -webkit-user-select: none;
   transition:
      box-shadow 0.2s ease,
      transform 0.2s ease,
      opacity 0.2s ease,
      filter 0.2s ease;
}

.card.red {
   color: var(--card-red);
}

svg {
   display: block;
   fill: currentColor;
}

/* ---------- valore e seme in alto a sinistra, seme grande in basso a destra ---------- */

.idx {
   position: absolute;
   left: 10cqw;
   top: 9cqw;
   display: flex;
   flex-direction: column;
   align-items: flex-start;
   gap: 3cqw;
   line-height: 1;
}

.v {
   font-family: var(--font-card);
   font-weight: 700;
   font-size: 31cqw;
   letter-spacing: -0.03em;
}

.idx svg {
   width: 18cqw;
   height: 18cqw;
}

.big {
   position: absolute;
   right: 10cqw;
   bottom: 9cqw;
   width: 44cqw;
   height: 44cqw;
}

.mini {
   display: none;
}

/* Carta piccola: valore e seme in grande al centro */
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

/* non giocabile: più spenta e senza colore */
.card.dim {
   opacity: 0.5;
   filter: saturate(0.2);
   box-shadow: 0 4px 10px rgba(0, 0, 0, 0.3);
}

/* La carta che sta vincendo: un bordo netto del colore d'accento, staccato dalla carta */
.card.glow {
   outline: 3px solid var(--c-accent);
   outline-offset: 2px;
   overflow: visible;
}

/* ---------- dorso: bordo del colore del fronte, campo a righe del colore scelto ---------- */

.card.back {
   border: calc(var(--w) * 0.05) solid var(--card-face);
}

.field {
   display: block;
   width: 100%;
   height: 100%;
   border-radius: calc(var(--w) * 0.06);
   background-color: var(--card-back);
   background-image: var(--card-back-pattern);
}

.medal {
   display: none;
}

.count {
   position: absolute;
   left: 50%;
   top: 50%;
   translate: -50% -50%;
   min-width: 1.8em;
   padding: 0.1em 0.45em;
   border-radius: 999px;
   background: rgba(15, 14, 13, 0.9);
   color: #fff;
   font-family: var(--font-display);
   font-weight: 700;
   font-size: max(11px, 24cqw);
   line-height: 1.3;
   text-align: center;
   font-variant-numeric: tabular-nums;
}
</style>
