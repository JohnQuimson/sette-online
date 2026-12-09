<script setup>
import { ref, computed, onMounted } from 'vue';
import { moneyWinners } from '@shared/stats.js';
import { formatMoney } from '@/lib/money.js';

// Lo storico delle partite finite: quando, chi c'era, punti, quante mani hanno centrato e la classifica.
// Si legge da /api/history (le ultime 100). Le partite annullate non ci sono.

const games = ref([]);
const status = ref('loading'); // loading | ready | error

async function load() {
   status.value = 'loading';
   try {
      const res = await fetch('/api/history');
      if (!res.ok) throw new Error('http');
      games.value = (await res.json()).games ?? [];
      status.value = 'ready';
   } catch {
      status.value = 'error';
   }
}
onMounted(load);

const when = (ms) => new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));

const winners = (game) => game.players.filter((p) => p.place === 1).map((p) => p.name);
const winnerText = (game) => {
   const names = winners(game);
   return names.length > 1 ? `Hanno vinto ${names.join(' e ')}` : `Ha vinto ${names[0]}`;
};

// Partita a soldi: quanto ci si è giocati e chi l'ha vinto (mai quanto prende ognuno)
const moneyText = (game) => {
   const totals = [];
   for (const p of game.players) totals[p.seat] = p.points;
   const { first, second } = moneyWinners(totals, game.paidPlaces ?? 1);
   const name = (seat) => game.players.find((p) => p.seat === seat)?.name ?? '?';
   const pot = formatMoney(game.stake * game.players.length);
   let who;
   if (first.length > 1) who = `Se lo dividono ${first.map(name).join(' e ')}`;
   else if (second.length) who = `Vincono ${name(first[0])} (primo) e ${second.map(name).join(' e ')} (secondo)`;
   else who = `Vince ${name(first[0])}`;
   return { pot, who, each: formatMoney(game.stake) };
};

const count = computed(() => games.value.length);
</script>

<template>
   <main class="history">
      <header class="head">
         <router-link to="/" class="back link">← Torna all'inizio</router-link>
         <h1>Storico delle partite</h1>
         <p v-if="status === 'ready' && count" class="lead">
            {{ count === 1 ? '1 partita finita' : `Le ultime ${count} partite finite` }}, dalla più recente.
         </p>
      </header>

      <p v-if="status === 'loading'" class="muted" role="status">Carico lo storico…</p>

      <div v-else-if="status === 'error'" class="box" role="alert">
         <p>Non riesco a leggere lo storico. Controlla la connessione.</p>
         <button type="button" class="btn" @click="load">Riprova</button>
      </div>

      <div v-else-if="!count" class="box">
         <p>Ancora nessuna partita finita. Quando ne finite una, comparirà qui.</p>
      </div>

      <ul v-else class="games">
         <li v-for="game in games" :key="game.id" class="game">
            <header class="game-head">
               <time :datetime="new Date(game.endedAt).toISOString()">{{ when(game.endedAt) }}</time>
               <span class="muted">{{ game.players.length }} giocatori · stanza {{ game.room }}</span>
            </header>
            <p class="winner">🏆 {{ winnerText(game) }}</p>
            <p v-if="game.stake" class="money">
               <span class="money-tag">A soldi</span>
               Ci siamo giocati <b>{{ moneyText(game).pot }}</b> ({{ moneyText(game).each }} a testa).
               {{ moneyText(game).who }}.
            </p>

            <table class="rank">
               <caption class="sr-only">
                  Classifica della partita del
                  {{
                     when(game.endedAt)
                  }}
               </caption>
               <thead>
                  <tr>
                     <th scope="col">Pos.</th>
                     <th scope="col">Giocatore</th>
                     <th scope="col" class="num">Punti</th>
                     <th scope="col" class="num" title="Mani in cui ha preso esattamente quanto dichiarato">
                        Mani centrate
                     </th>
                  </tr>
               </thead>
               <tbody>
                  <tr v-for="p in game.players" :key="p.seat" :class="{ first: p.place === 1 }">
                     <td class="place">{{ p.place }}°</td>
                     <td class="who">{{ p.name }}<span v-if="p.bot" class="bot"> bot</span></td>
                     <td class="num pts">{{ p.points }}</td>
                     <td class="num">
                        {{ p.exact }}<small>/{{ p.hands }}</small>
                     </td>
                  </tr>
               </tbody>
            </table>
         </li>
      </ul>
   </main>
</template>

<style scoped>
.history {
   flex: 1;
   width: 100%;
   max-width: 680px;
   margin: 0 auto;
   padding: 20px 16px 48px;
   display: flex;
   flex-direction: column;
   gap: 16px;
}

.head {
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.back {
   align-self: flex-start;
   font-size: 0.95rem;
}

h1 {
   margin: 4px 0 0;
   font-size: clamp(1.8rem, 6vw, 2.4rem);
   font-weight: 800;
   letter-spacing: -0.015em;
}

.lead {
   margin: 0;
   color: var(--c-muted);
}

.box {
   padding: 18px;
   border-radius: 20px;
   background: var(--c-panel);
   border: 1px solid var(--c-line);
}

.box p {
   margin: 0 0 10px;
}

.games {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 14px;
}

.game {
   padding: 18px;
   border-radius: 24px;
   background: linear-gradient(180deg, var(--c-surface-2), var(--c-surface) 120px);
   border: 1px solid var(--c-line);
   box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
}

.game-head {
   display: flex;
   flex-wrap: wrap;
   justify-content: space-between;
   gap: 4px 12px;
   align-items: baseline;
}

.game-head time {
   font-weight: 700;
}

.game-head .muted {
   font-size: 0.85rem;
}

.winner {
   margin: 8px 0 10px;
   color: var(--c-accent);
   font-weight: 700;
}

.money {
   margin: -4px 0 10px;
   font-size: 0.92rem;
   color: var(--c-muted);
}

.money b {
   color: var(--c-text);
}

.money-tag {
   margin-right: 4px;
   padding: 1px 8px;
   border-radius: 999px;
   background: var(--c-accent-bg);
   border: 1px solid var(--c-accent-line);
   color: var(--c-accent-soft);
   font-size: 0.75rem;
   font-weight: 700;
}

.rank {
   width: 100%;
   border-collapse: collapse;
   font-variant-numeric: tabular-nums;
}

.rank th,
.rank td {
   padding: 8px 6px;
   text-align: left;
   border-bottom: 1px solid var(--c-line);
}

.rank thead th {
   font-size: 0.78rem;
   font-weight: 600;
   color: var(--c-muted);
}

.rank tbody tr:last-child td {
   border-bottom: none;
}

.rank .num {
   text-align: right;
   white-space: nowrap;
}

.rank .place {
   width: 3.2em;
   color: var(--c-muted);
}

.rank .who {
   font-weight: 600;
   word-break: break-word;
}

.rank .pts {
   font-weight: 800;
   font-size: 1.1rem;
}

.rank small {
   color: var(--c-muted);
}

.rank .first .place,
.rank .first .pts {
   color: var(--c-accent);
}

.bot {
   padding: 1px 7px;
   border-radius: 999px;
   background: var(--c-surface-2);
   color: var(--c-muted);
   font-size: 0.72rem;
   font-weight: 600;
}
</style>
