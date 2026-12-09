// Statistiche di una partita, calcolate dallo storico delle mani chiuse. Funzioni pure, usate dall'app per il
// riepilogo di mano e per la classifica finale.
//
// Lo storico ha un elemento per mano chiusa: { handIndex, bids: [..], taken: [..], points: [..] } (vedi game.js).

import { ranking } from './rules.js';

const emptyStats = (seat) => ({
   seat,
   hands: 0,
   exact: 0, // dichiarazioni centrate
   missed: 0,
   nearMiss: 0, // sbagliato di una sola presa
   taken: 0, // prese totali
   points: 0,
   best: null, // { points, handIndex }
   worst: null,
   streak: 0, // serie più lunga di dichiarazioni centrate di fila
});

/** Una riga di statistiche per ogni posto. */
export function seatStats(history, playerCount) {
   const stats = Array.from({ length: playerCount }, (_, seat) => emptyStats(seat));
   const run = Array(playerCount).fill(0);

   for (const h of history) {
      for (let seat = 0; seat < playerCount; seat++) {
         const s = stats[seat];
         const hit = h.bids[seat] === h.taken[seat];
         s.hands += 1;
         s.taken += h.taken[seat];
         s.points += h.points[seat];
         if (hit) {
            s.exact += 1;
            run[seat] += 1;
            s.streak = Math.max(s.streak, run[seat]);
         } else {
            s.missed += 1;
            run[seat] = 0;
            if (Math.abs(h.bids[seat] - h.taken[seat]) === 1) s.nearMiss += 1;
         }
         const entry = { points: h.points[seat], handIndex: h.handIndex };
         if (!s.best || entry.points > s.best.points) s.best = entry;
         if (!s.worst || entry.points < s.worst.points) s.worst = entry;
      }
   }
   return stats;
}

/** Punti cumulati dopo ogni mano: series[seat][k] = punti dopo k mani (k = 0 è la partenza, sempre 0). */
export function cumulative(history, playerCount) {
   return Array.from({ length: playerCount }, (_, seat) => {
      const out = [0];
      for (const h of history) out.push(out[out.length - 1] + h.points[seat]);
      return out;
   });
}

/** Posizione in classifica (con pari merito) prima e dopo una mano, e di quanti posti si è saliti (+) o scesi (−). */
export function placeChanges(totals, points) {
   const before = ranking(totals.map((t, seat) => t - points[seat]));
   const after = ranking(totals);
   const placeIn = (rows, seat) => rows.find((r) => r.seat === seat).place;
   return totals.map((_, seat) => {
      const b = placeIn(before, seat);
      const a = placeIn(after, seat);
      return { seat, before: b, after: a, delta: b - a };
   });
}

/** I posti che hanno il valore massimo (≥ `min`) di `pick(stats)`; vuoto se nessuno ci arriva. */
function leaders(stats, pick, min) {
   const top = Math.max(...stats.map(pick));
   return top >= min ? { value: top, seats: stats.filter((s) => pick(s) === top).map((s) => s.seat) } : null;
}

/** Riconoscimenti di fine partita. Solo quelli che qualcuno ha davvero meritato. */
export function awards(stats) {
   const out = [];

   const sharp = leaders(stats, (s) => s.exact, 1);
   if (sharp)
      out.push({ id: 'sharp', title: 'Cecchino', seats: sharp.seats, detail: `${sharp.value} dichiarazioni centrate` });

   const best = leaders(stats, (s) => s.best?.points ?? -Infinity, 1);
   if (best) {
      const hand = stats[best.seats[0]].best.handIndex;
      out.push({
         id: 'best',
         title: 'Mano migliore',
         seats: best.seats,
         detail: `${best.value} punti in una mano${best.seats.length === 1 ? ` (la ${hand + 1}ª)` : ''}`,
      });
   }

   const streak = leaders(stats, (s) => s.streak, 2);
   if (streak)
      out.push({ id: 'streak', title: 'Serie d’oro', seats: streak.seats, detail: `${streak.value} centrate di fila` });

   const near = leaders(stats, (s) => s.nearMiss, 2);
   if (near)
      out.push({
         id: 'near',
         title: 'Per un soffio',
         seats: near.seats,
         detail: `${near.value} volte sbagliato di una sola presa`,
      });

   return out;
}

/**
 * Partita a soldi: chi si prende il piatto. `paidPlaces` 1 = vince solo il primo, 2 = vince anche il secondo.
 * A pari merito per il primo posto i primi si dividono il piatto e non c'è un secondo; a pari merito per il secondo
 * posto i secondi si dividono la loro parte. Restituisce { first: [posti], second: [posti] }.
 */
export function moneyWinners(totals, paidPlaces = 1) {
   const places = ranking(totals);
   const at = (place) => places.filter((r) => r.place === place).map((r) => r.seat);
   const first = at(1);
   const second = paidPlaces === 2 && first.length === 1 ? at(2) : [];
   return { first, second };
}
