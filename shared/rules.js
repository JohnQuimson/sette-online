// Regole di Sette come funzioni pure (vedi REGOLE.md). Niente stato, niente rete: facili da testare.
//
// Convenzione sui posti: i giocatori sono seduti in senso antiorario nell'ordine dei posti 0, 1, 2, …
// quindi "il giocatore dopo" è sempre il posto successivo (modulo il numero di giocatori).

import { HANDS, VALUES } from './cards.js';

// ---------- Posti e turni ----------

/** Posto successivo in senso antiorario. */
export const nextSeat = (seat, playerCount) => (seat + 1) % playerCount;

/** Dealer della mano `handIndex` (0..13): ruota di un posto a ogni mano. */
export const dealerOf = (firstDealer, handIndex, playerCount) => (firstDealer + handIndex) % playerCount;

/** Ordine di dichiarazione e di uscita alla prima presa: dal giocatore dopo il dealer, il dealer per ultimo. */
export function orderFrom(firstSeat, playerCount) {
   return Array.from({ length: playerCount }, (_, i) => (firstSeat + i) % playerCount);
}

export const bidOrder = (dealer, playerCount) => orderFrom(nextSeat(dealer, playerCount), playerCount);

/** Carte a testa nella mano `handIndex`. */
export const cardsInHand = (handIndex) => HANDS[handIndex];

// ---------- Mescolare e distribuire ----------

/** Mescola (Fisher–Yates) senza modificare l'originale. `random` è iniettabile per i test. */
export function shuffle(deck, random = Math.random) {
   const out = [...deck];
   for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
   }
   return out;
}

/**
 * Distribuisce `cards` carte a testa partendo dal giocatore dopo il dealer, una alla volta,
 * poi scopre la carta successiva come briscola. Il resto del mazzo resta coperto.
 * @returns {{ hands: object[][], trump: object, rest: object[] }} hands[seat] = carte di quel posto
 */
export function deal(shuffledDeck, playerCount, dealer, cards) {
   const needed = playerCount * cards + 1;
   if (shuffledDeck.length < needed) throw new Error(`Mazzo troppo piccolo: servono ${needed} carte`);

   const hands = Array.from({ length: playerCount }, () => []);
   const order = bidOrder(dealer, playerCount);
   let i = 0;
   for (let round = 0; round < cards; round++) {
      for (const seat of order) hands[seat].push(shuffledDeck[i++]);
   }
   return { hands, trump: shuffledDeck[i], rest: shuffledDeck.slice(i + 1) };
}

// ---------- Dichiarazioni ----------

/**
 * Numero che il dealer non può dichiarare: quello che porterebbe il totale a pareggiare le carte.
 * null se quel numero è fuori dall'intervallo valido (allora il dealer può dire qualsiasi cosa).
 */
export function forbiddenDealerBid(cards, othersTotal) {
   const value = cards - othersTotal;
   return value >= 0 && value <= cards ? value : null;
}

/** La dichiarazione è valida? `othersTotal` serve solo per il dealer. */
export function isValidBid(bid, cards, { isDealer = false, othersTotal = 0 } = {}) {
   if (!Number.isInteger(bid) || bid < 0 || bid > cards) return false;
   return !(isDealer && bid === forbiddenDealerBid(cards, othersTotal));
}

// ---------- Prese ----------

const rank = (card) => VALUES.indexOf(card.value);

/** Carte che si possono giocare: se si ha il seme di uscita bisogna rispondere, altrimenti qualsiasi. */
export function playableCards(hand, leadSuit) {
   if (!leadSuit) return hand;
   const sameSuit = hand.filter((c) => c.suit === leadSuit);
   return sameSuit.length ? sameSuit : hand;
}

export const canPlay = (hand, card, leadSuit) =>
   playableCards(hand, leadSuit).some((c) => c.suit === card.suit && c.value === card.value);

/**
 * Chi vince la presa. `plays` è nell'ordine di gioco: [{ seat, card }, …].
 * Vince la briscola più alta; se non ce ne sono, la carta più alta del seme di uscita.
 */
export function trickWinner(plays, trumpSuit) {
   if (!plays.length) throw new Error('Presa vuota');
   const leadSuit = plays[0].card.suit;
   const trumps = plays.filter((p) => p.card.suit === trumpSuit);
   const contenders = trumps.length ? trumps : plays.filter((p) => p.card.suit === leadSuit);
   return contenders.reduce((best, p) => (rank(p.card) > rank(best.card) ? p : best)).seat;
}

// ---------- Punteggio ----------

/** Punti di una mano: 10 + dichiarate se esatto, altrimenti 1 per presa fatta. */
export const handScore = (bid, taken) => (bid === taken ? 10 + bid : taken);

/** Classifica finale: posizioni a pari merito condivise. [{ seat, points, place }] dal primo. */
export function ranking(points) {
   const sorted = points.map((p, seat) => ({ seat, points: p })).sort((a, b) => b.points - a.points);
   return sorted.map((row) => ({ ...row, place: 1 + sorted.filter((o) => o.points > row.points).length }));
}
