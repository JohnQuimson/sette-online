<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { seatStats, cumulative, moneyWinners } from '@shared/stats.js';
import { formatMoney } from '@/lib/money.js';
import { seatColor, initialOf } from '@/lib/seats.js';

// Risultato di fine partita: podio, classifica con le statistiche e l'andamento dei punti mano
// per mano. Tutto si calcola dallo storico che il server ha già mandato (view.history).
const props = defineProps({
   view: { type: Object, required: true }, // vedi viewFor() in shared/game.js
   players: { type: Array, required: true }, // [{ seat, name }]
   isHost: { type: Boolean, default: false },
   stake: { type: Number, default: 0 }, // partita a soldi: quota a testa in euro (0 = non a soldi)
   paidPlaces: { type: Number, default: 1 }, // 1 = vince solo il primo, 2 = anche il secondo
});
const emit = defineEmits(['close', 'new-game']);

const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;
const n = computed(() => props.view.playerCount);
const me = computed(() => props.view.seat);

// ---------- risultato ----------

const rows = computed(() => props.view.ranking); // [{ seat, points, place }] dal primo
const winners = computed(() => rows.value.filter((r) => r.place === 1));
const iWon = computed(() => winners.value.some((w) => w.seat === me.value));
const stats = computed(() => seatStats(props.view.history, n.value));
const statOf = (seat) => stats.value[seat];
// partita a soldi: si dice solo quanto ci siamo giocati e chi vince, non quanto guadagna ognuno
const money = computed(() => moneyWinners(props.view.totals, props.paidPlaces));
const names = (seats) => seats.map(nameOf).join(' e ');
const moneyText = computed(() => {
   const { first, second } = money.value;
   if (first.length > 1) return `Se lo dividono ${names(first)}`;
   if (second.length) return `Vincono ${names(first)} (primo) e ${names(second)} (secondo)`;
   return `Vince ${names(first)}`;
});

const title = computed(() => {
   if (winners.value.length > 1) return iWon.value ? 'Vittoria condivisa: c’è anche la tua!' : 'Vittoria condivisa';
   return iWon.value ? 'Hai vinto!' : `Ha vinto ${nameOf(winners.value[0].seat)}`;
});
const subtitle = computed(() =>
   winners.value.length > 1
      ? winners.value.map((w) => nameOf(w.seat)).join(' e ') + ` a pari merito con ${winners.value[0].points} punti`
      : `${winners.value[0].points} punti dopo ${props.view.history.length} turni`,
);

// Podio: i primi tre, con il primo al centro. In caso di pari merito l'altezza segue la posizione.
const podium = computed(() => {
   const top = rows.value.slice(0, 3);
   return top.length === 3 ? [top[1], top[0], top[2]] : top;
});

// ---------- grafico: punti cumulati mano per mano ----------

// Un colore per posto, sempre lo stesso (il colore segue il giocatore, non la sua posizione in classifica).
// Tinte per sfondo scuro, verificate con il validatore dei colori (anche per il daltonismo).
const PALETTE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'];
const colorOf = (seat) => PALETTE[seat % PALETTE.length];

// Sui telefoni stretti il disegno è più stretto: altrimenti si rimpicciolisce e le scritte non si leggono
const narrowQuery = window.matchMedia('(max-width: 600px)');
const narrow = ref(narrowQuery.matches);
const onNarrow = (e) => (narrow.value = e.matches);
narrowQuery.addEventListener('change', onNarrow);

const W = computed(() => (narrow.value ? 360 : 640));
const H = computed(() => (narrow.value ? 280 : 300));
const margin = computed(() => ({ l: 34, r: n.value <= 4 ? (narrow.value ? 78 : 104) : 12, t: 14, b: 38 }));
const hands = computed(() => props.view.history.length);
const series = computed(() => cumulative(props.view.history, n.value));

const top = computed(() => {
   const max = Math.max(10, ...series.value.flat());
   const step = [10, 20, 25, 50, 100].find((s) => max / s <= 5) ?? 100;
   return step * Math.ceil(max / step);
});
const ticksY = computed(() => {
   const step = top.value / 4;
   return Array.from({ length: 5 }, (_, i) => Math.round(step * i));
});
const ticksX = computed(() => Array.from({ length: hands.value + 1 }, (_, k) => k).filter((k) => k % 2 === 0));

const x = (k) => margin.value.l + ((W.value - margin.value.l - margin.value.r) * k) / Math.max(1, hands.value);
const y = (v) => H.value - margin.value.b - ((H.value - margin.value.t - margin.value.b) * v) / top.value;

const paths = computed(() =>
   series.value.map((pts, seat) => ({
      seat,
      d: pts.map((v, k) => `${k === 0 ? 'M' : 'L'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(' '),
      last: pts[pts.length - 1],
   })),
);

// Nomi accanto alla fine delle linee, solo con pochi giocatori; si scostano se si toccano
const endLabels = computed(() => {
   if (n.value > 4) return [];
   const items = paths.value.map((p) => ({ seat: p.seat, y: y(p.last) })).sort((a, b) => a.y - b.y);
   for (let i = 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + 15);
   return items;
});

// Sopra il grafico: scorrendo (o toccando) si vedono i punti di tutti dopo quella mano
const hover = ref(null);
const chartEl = ref(null);
function onMove(event) {
   const svg = chartEl.value;
   if (!svg || !hands.value) return;
   const box = svg.getBoundingClientRect();
   const px = ((event.clientX - box.left) / box.width) * W.value;
   const plot = W.value - margin.value.l - margin.value.r;
   hover.value = Math.max(0, Math.min(hands.value, Math.round(((px - margin.value.l) / plot) * hands.value)));
}
const tooltip = computed(() => {
   if (hover.value === null) return null;
   const k = hover.value;
   return {
      k,
      left: (x(k) / W.value) * 100,
      flip: k > hands.value / 2,
      rows: series.value.map((pts, seat) => ({ seat, v: pts[k] })).sort((a, b) => b.v - a.v),
   };
});

// ---------- tastiera ----------

const newBtn = ref(null);
const onKey = (e) => e.key === 'Escape' && emit('close');
onMounted(() => {
   window.addEventListener('keydown', onKey);
   newBtn.value?.focus();
});
onBeforeUnmount(() => {
   window.removeEventListener('keydown', onKey);
   narrowQuery.removeEventListener('change', onNarrow);
});

const handText = (best) => (best ? `${best.points > 0 ? '+' : ''}${best.points} (turno ${best.handIndex + 1})` : '–');
</script>

<template>
   <Teleport to="body">
      <div class="final" role="dialog" aria-modal="true" aria-labelledby="final-title">
         <div class="inner">
            <header class="head">
               <h2 id="final-title" :class="{ won: iWon }">{{ title }}</h2>
               <p class="muted">{{ subtitle }}</p>
               <p v-if="stake" class="money-result">
                  Ci siamo giocati <b>{{ formatMoney(stake * n) }}</b>. {{ moneyText }}.
               </p>
            </header>

            <!-- Podio -->
            <ol class="podium" aria-label="Podio">
               <li v-for="r in podium" :key="r.seat" :class="['step', 'p' + r.place, { me: r.seat === me }]">
                  <span class="pava" :style="{ background: seatColor(r.seat) }" aria-hidden="true">{{
                     initialOf(nameOf(r.seat))
                  }}</span>
                  <span class="pname">{{ nameOf(r.seat) }}</span>
                  <span class="ppts">{{ r.points }}</span>
                  <span class="block"
                     ><span class="pplace">{{ r.place }}°</span></span
                  >
               </li>
            </ol>

            <!-- Classifica con le statistiche -->
            <section class="block-section" aria-labelledby="rank-title">
               <h3 id="rank-title">Classifica</h3>
               <div class="scroll">
                  <table class="rank">
                     <thead>
                        <tr>
                           <th scope="col" class="l">#</th>
                           <th scope="col" class="l">Giocatore</th>
                           <th scope="col">Punti</th>
                           <th scope="col" title="Dichiarazioni centrate">Centrate</th>
                           <th scope="col">Prese</th>
                           <th scope="col" class="extra">Turno migliore</th>
                           <th scope="col" class="extra">Turno peggiore</th>
                        </tr>
                     </thead>
                     <tbody>
                        <tr v-for="r in rows" :key="r.seat" :class="{ me: r.seat === me }">
                           <td class="l place">{{ r.place }}°</td>
                           <th scope="row" class="l who">
                              <span class="swatch" :style="{ background: colorOf(r.seat) }" aria-hidden="true"></span>
                              {{ nameOf(r.seat) }}
                           </th>
                           <td class="pts">{{ r.points }}</td>
                           <td>{{ statOf(r.seat).exact }}/{{ statOf(r.seat).hands }}</td>
                           <td>{{ statOf(r.seat).taken }}</td>
                           <td class="extra">{{ handText(statOf(r.seat).best) }}</td>
                           <td class="extra">{{ handText(statOf(r.seat).worst) }}</td>
                        </tr>
                     </tbody>
                  </table>
               </div>
            </section>

            <!-- Andamento dei punti -->
            <section class="block-section" aria-labelledby="chart-title">
               <h3 id="chart-title">Andamento dei punti</h3>
               <p class="muted hint">
                  Punti totali dopo ogni turno. Passa il dito o il mouse sul grafico per i dettagli.
               </p>

               <div class="chart" @pointerleave="hover = null">
                  <svg
                     ref="chartEl"
                     :viewBox="`0 0 ${W} ${H}`"
                     role="img"
                     aria-labelledby="chart-title chart-desc"
                     @pointermove="onMove"
                     @pointerdown="onMove"
                  >
                     <desc id="chart-desc">
                        Linee dei punti totali di ogni giocatore dopo ciascuna mano. I numeri sono nella classifica qui
                        sopra e nel tabellone.
                     </desc>

                     <!-- griglia e assi: discreti -->
                     <g class="grid">
                        <template v-for="v in ticksY" :key="'y' + v">
                           <line :x1="margin.l" :x2="W - margin.r" :y1="y(v)" :y2="y(v)" />
                           <text :x="margin.l - 8" :y="y(v) + 4" text-anchor="end">{{ v }}</text>
                        </template>
                        <text v-for="k in ticksX" :key="'x' + k" :x="x(k)" :y="H - margin.b + 18" text-anchor="middle">
                           {{ k }}
                        </text>
                     </g>
                     <text class="axis-title" :x="(margin.l + W - margin.r) / 2" :y="H - 6" text-anchor="middle">
                        Turno
                     </text>

                     <!-- linee: la tua più spessa -->
                     <g fill="none" stroke-linejoin="round" stroke-linecap="round">
                        <path
                           v-for="p in paths"
                           :key="p.seat"
                           :d="p.d"
                           :stroke="colorOf(p.seat)"
                           :stroke-width="p.seat === me ? 3.5 : 2"
                           :opacity="p.seat === me ? 1 : 0.92"
                        />
                     </g>

                     <!-- punto finale di ogni linea, con un bordo del colore dello sfondo -->
                     <circle
                        v-for="p in paths"
                        :key="'end' + p.seat"
                        :cx="x(hands)"
                        :cy="y(p.last)"
                        r="5"
                        :fill="colorOf(p.seat)"
                        class="end"
                     />

                     <!-- nomi accanto alla fine delle linee (pochi giocatori) -->
                     <g class="names">
                        <text v-for="l in endLabels" :key="'n' + l.seat" :x="x(hands) + 10" :y="l.y + 4">
                           {{ nameOf(l.seat) }}
                        </text>
                     </g>

                     <!-- mirino -->
                     <g v-if="tooltip" class="cross">
                        <line :x1="x(tooltip.k)" :x2="x(tooltip.k)" :y1="margin.t" :y2="H - margin.b" />
                        <circle
                           v-for="r in tooltip.rows"
                           :key="'h' + r.seat"
                           :cx="x(tooltip.k)"
                           :cy="y(r.v)"
                           r="5"
                           :fill="colorOf(r.seat)"
                           class="end"
                        />
                     </g>
                  </svg>

                  <div
                     v-if="tooltip"
                     class="tip"
                     :class="{ flip: tooltip.flip }"
                     :style="{ left: tooltip.left + '%' }"
                     aria-hidden="true"
                  >
                     <p class="tip-title">{{ tooltip.k === 0 ? 'Partenza' : `Dopo il turno ${tooltip.k}` }}</p>
                     <p v-for="r in tooltip.rows" :key="r.seat" class="tip-row">
                        <span class="swatch" :style="{ background: colorOf(r.seat) }"></span>
                        <span class="tip-name" :class="{ me: r.seat === me }">{{ nameOf(r.seat) }}</span>
                        <b>{{ r.v }}</b>
                     </p>
                  </div>
               </div>

               <ul class="legend" aria-label="Legenda">
                  <li v-for="r in rows" :key="r.seat" :class="{ me: r.seat === me }">
                     <span class="swatch line" :style="{ background: colorOf(r.seat) }" aria-hidden="true"></span>
                     {{ nameOf(r.seat) }}
                  </li>
               </ul>
            </section>

            <footer class="actions">
               <button
                  v-if="isHost"
                  ref="newBtn"
                  type="button"
                  class="btn btn-primary btn-lg"
                  @click="emit('new-game')"
               >
                  Nuova partita
               </button>
               <p v-else class="muted wait">Aspettiamo che {{ nameOf(0) }} avvii una nuova partita.</p>
               <button type="button" class="link" @click="emit('close')">Torna al tavolo</button>
               <router-link to="/" class="link">Torna all'inizio</router-link>
            </footer>
         </div>
      </div>
   </Teleport>
</template>

<style scoped>
.final {
   position: fixed;
   inset: 0;
   z-index: 2000;
   overflow-y: auto;
   background: radial-gradient(900px 420px at 50% -120px, rgba(255, 138, 61, 0.16), transparent 70%), var(--c-bg);
   padding: calc(16px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom));
   animation: fade 0.3s ease-out;
}

.inner {
   width: min(920px, 100%);
   margin: 0 auto;
   display: flex;
   flex-direction: column;
   gap: 22px;
}

.head {
   text-align: center;
}

.head h2 {
   margin: 0;
   font-family: var(--font-display);
   font-weight: 800;
   font-size: clamp(2rem, 5.5vw, 3rem);
   letter-spacing: 0.005em;
}

.head h2.won {
   color: var(--c-accent);
}

.head p {
   margin: 4px 0 0;
}

/* ---------- Podio ---------- */

.podium {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   justify-content: center;
   align-items: flex-end;
   gap: 10px;
}

.step {
   flex: 1;
   max-width: 220px;
   min-width: 0;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 2px;
   text-align: center;
}

.pava {
   display: grid;
   place-items: center;
   width: 44px;
   height: 44px;
   margin-bottom: 4px;
   border-radius: 50%;
   color: #121316;
   font-size: 1.15rem;
   font-weight: 800;
   box-shadow: 0 6px 16px rgba(0, 0, 0, 0.4);
}

.p1 .pava {
   width: 56px;
   height: 56px;
   font-size: 1.4rem;
   box-shadow:
      0 0 0 3px var(--c-bg),
      0 0 0 5px var(--c-accent),
      0 8px 24px rgba(255, 138, 61, 0.35);
}

.pname {
   max-width: 100%;
   overflow: hidden;
   text-overflow: ellipsis;
   white-space: nowrap;
   font-weight: 700;
   font-size: 1.1rem;
}

.step.me .pava {
   display: grid;
   place-items: center;
   width: 44px;
   height: 44px;
   margin-bottom: 4px;
   border-radius: 50%;
   color: #121316;
   font-size: 1.15rem;
   font-weight: 800;
   box-shadow: 0 6px 16px rgba(0, 0, 0, 0.4);
}

.p1 .pava {
   width: 56px;
   height: 56px;
   font-size: 1.4rem;
   box-shadow:
      0 0 0 3px var(--c-bg),
      0 0 0 5px var(--c-accent),
      0 8px 24px rgba(255, 138, 61, 0.35);
}

.pname {
   color: var(--c-accent);
}

.ppts {
   font-size: 1.6rem;
   font-weight: 800;
   font-variant-numeric: tabular-nums;
}

.block {
   width: 100%;
   display: grid;
   place-items: start center;
   padding-top: 10px;
   border-radius: 16px 16px 0 0;
   background: linear-gradient(180deg, var(--c-surface-2), var(--c-surface));
   border: 1px solid var(--c-line-strong);
   border-bottom: 0;
   box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.p1 .block {
   height: 130px;
   background: linear-gradient(180deg, rgba(255, 138, 61, 0.28), rgba(255, 138, 61, 0.06));
   border-color: var(--c-accent-line);
}

.p2 .block {
   height: 96px;
}

.p3 .block {
   height: 70px;
}

.pplace {
   font-size: 1.8rem;
   font-weight: 800;
   color: var(--c-muted);
}

.p1 .pplace {
   color: var(--c-accent);
}

/* ---------- Sezioni ---------- */

.block-section {
   padding: 18px 18px 16px;
   border-radius: 24px;
   background: var(--c-surface);
   border: 1px solid var(--c-line);
}

.block-section h3 {
   margin: 0 0 10px;
   font-size: 0.78rem;
   font-weight: 700;
   letter-spacing: 0.12em;
   text-transform: uppercase;
   color: var(--c-muted);
}

.hint {
   margin: -4px 0 8px;
   font-size: 0.85rem;
}

.scroll {
   overflow-x: auto;
}

.rank {
   width: 100%;
   border-collapse: collapse;
   font-variant-numeric: tabular-nums;
}

.rank th,
.rank td {
   padding: 9px 10px;
   text-align: center;
   white-space: nowrap;
   border-bottom: 1px solid var(--c-line);
}

.rank thead th {
   font-size: 0.75rem;
   font-weight: 600;
   color: var(--c-muted);
   text-transform: uppercase;
   letter-spacing: 0.04em;
}

.rank .l {
   text-align: left;
}

.rank .place {
   font-weight: 700;
   color: var(--c-accent);
}

.rank .who {
   font-weight: 700;
}

.rank .pts {
   font-weight: 800;
   font-size: 1.1rem;
}

.rank tr.me {
   background: var(--c-accent-bg);
}

.rank tbody tr:last-child th,
.rank tbody tr:last-child td {
   border-bottom: 0;
}

.swatch {
   display: inline-block;
   width: 10px;
   height: 10px;
   margin-right: 6px;
   border-radius: 50%;
   vertical-align: baseline;
}

.swatch.line {
   width: 18px;
   height: 4px;
   border-radius: 2px;
   vertical-align: middle;
}

/* ---------- Grafico ---------- */

.chart {
   position: relative;
   border-radius: 16px;
   background: var(--c-inset);
   border: 1px solid var(--c-line);
   padding: 8px 6px 4px;
}

svg {
   display: block;
   width: 100%;
   height: auto;
   touch-action: pan-y;
}

.grid line {
   stroke: var(--c-line);
   stroke-width: 1;
}

.grid text,
.axis-title {
   fill: var(--c-muted);
   font-size: 11px;
   font-variant-numeric: tabular-nums;
}

.names text {
   fill: var(--c-text);
   font-size: 12px;
   font-weight: 600;
}

.end {
   stroke: var(--c-inset);
   stroke-width: 2px;
}

.cross line {
   stroke: var(--c-faint);
   stroke-width: 1;
   stroke-dasharray: 3 3;
}

.tip {
   position: absolute;
   top: 12px;
   transform: translateX(14px);
   min-width: 150px;
   padding: 8px 10px;
   border-radius: 12px;
   background: var(--c-surface-2);
   border: 1px solid var(--c-line-strong);
   box-shadow: var(--c-shadow);
   pointer-events: none;
   font-size: 0.85rem;
}

.tip.flip {
   transform: translateX(calc(-100% - 14px));
}

.tip p {
   margin: 0;
}

.tip-title {
   margin-bottom: 4px;
   color: var(--c-muted);
   font-size: 0.75rem;
}

.tip-row {
   display: flex;
   align-items: center;
   gap: 4px;
}

.tip-name {
   flex: 1;
}

.tip-name.me {
   font-weight: 700;
}

.tip b {
   font-variant-numeric: tabular-nums;
}

.legend {
   list-style: none;
   margin: 10px 0 0;
   padding: 0;
   display: flex;
   flex-wrap: wrap;
   gap: 6px 16px;
   font-size: 0.9rem;
}

.legend .me {
   font-weight: 700;
}

/* ---------- Azioni ---------- */

.money-result {
   margin: 10px 0 0;
   font-size: 1.1rem;
   font-weight: 600;
   color: var(--c-accent-soft);
}

.money-result b {
   color: var(--c-text);
}

.actions {
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 6px;
   padding-top: 4px;
}

.actions .btn {
   min-width: 260px;
}

.wait {
   margin: 0;
}

@keyframes fade {
   from {
      opacity: 0;
   }
}

/* telefono in verticale: la tabella tiene solo l'essenziale */
@media (max-width: 600px) {
   .block-section {
      padding: 14px 10px 12px;
      border-radius: 18px;
   }

   .rank .extra {
      display: none;
   }

   .rank th,
   .rank td {
      padding: 9px 6px;
   }
}

/* telefono in orizzontale */
@media (max-height: 460px) {
   .inner {
      gap: 14px;
   }

   .block {
      transform-origin: bottom;
   }

   .p1 .block {
      height: 80px;
   }

   .p2 .block {
      height: 58px;
   }

   .p3 .block {
      height: 42px;
   }
}

@media (prefers-reduced-motion: reduce) {
   .final {
      animation: none;
   }
}
</style>
