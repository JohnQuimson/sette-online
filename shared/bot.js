// Il giocatore "bot": decide la mossa come una persona al tavolo. Funzione pura, usata dal server.
//
//   botAction(view, random, { level }) → { type, ... } come le azioni dei giocatori (vedi ACTIONS in game.js)
//     level 'strong' (di base): simula la mano molte volte e sceglie la mossa che indovina più spesso (vedi bot-mc.js)
//     level 'easy': il vecchio bot "da persona", a regole e con errori apposta (BOT_STYLE)
//   botDelayMs(view, random) → quanto "pensa" prima di muovere
//
// Non bara, per costruzione: riceve solo `viewFor(state, posto)`, cioè le sue carte e ciò che è sul tavolo.
// Le carte degli altri e il mazzo non le ha. Le carte uscite nelle prese precedenti (pubbliche, le ha viste tutto il
// tavolo: `view.played`) se le ricorda "più o meno", come noi: le briscole e le carte alte quasi sempre, le basse no.
// Così riconosce la carta "padrona" (es. è uscito l'asso di briscola: il suo K è la briscola più alta in gioco).
// Sbaglia come le persone: a volte valuta male la mano, a volte gioca una carta che non è la migliore.

import { VALUES, getCardsToRemove } from './cards.js';
import { trickWinner } from './rules.js';
import { ACTIONS } from './game.js';
import { TRUMP_VALUE, SIDE_VALUE, chooseBidMC, choosePlayMC } from './bot-mc.js';

/** Quanto sbaglia (un solo livello, per ora). */
export const BOT_STYLE = {
   bidNoise: 0.45, // incertezza nella stima delle prese (deviazione, in prese)
   bidSlip: 0.1, // ogni tanto dichiara una presa in più o in meno "a sensazione"
   playSlip: 0.08, // ogni tanto gioca una carta a caso tra quelle ammesse
   // probabilità di ricordarsi che una carta è già uscita (le briscole e le carte alte si notano di più)
   recall: { trump: 0.92, high: 0.85, mid: 0.65, low: 0.45 },
};

const rank = (card) => VALUES.indexOf(card.value); // 0 = 2 … 12 = asso

/** Numero casuale con distribuzione circa normale (media 0, deviazione 1). */
function gauss(random) {
   return random() + random() + random() + random() - 2; // somma di 4 uniformi: deviazione ~0,58
}

// ---------- dichiarazione ----------

/** Prese che una persona si aspetta di fare con questa mano (stima, senza sapere le carte degli altri). */
export function expectedTricks(hand, trumpSuit, playerCount) {
   const k = hand.length;
   const trumps = hand.filter((c) => c.suit === trumpSuit);
   // con più giocatori è più facile che qualcuno tagli con la briscola: le carte alte degli altri semi valgono meno
   const crowd = Math.max(0.55, 1 - 0.07 * (playerCount - 4));
   let total = 0;
   for (const c of hand) {
      if (c.suit === trumpSuit) {
         // con poche carte in mano le briscole in giro sono poche: anche una briscola bassa vale
         total += Math.min(0.97, (TRUMP_VALUE[c.value] ?? 0.24) + (k <= 2 ? 0.15 : 0));
      } else {
         total += (SIDE_VALUE[c.value] ?? 0.02) * crowd * (k === 1 ? 0.6 : 1);
      }
   }
   if (trumps.length >= 3) total += 0.25 * (trumps.length - 2); // tante briscole: si prende anche "di lunghezza"
   return total;
}

function chooseBid(view, random) {
   const raw = expectedTricks(view.hand, view.trump.suit, view.playerCount) + gauss(random) * BOT_STYLE.bidNoise * 1.7;
   let bid = Math.round(raw);
   if (random() < BOT_STYLE.bidSlip) bid += random() < 0.5 ? -1 : 1;
   bid = Math.max(0, Math.min(view.cards, bid));
   // da dealer il numero vietato non si può dire: si va sul vicino più sensato
   if (bid === view.forbiddenBid) {
      const down = bid - 1;
      const up = bid + 1;
      if (down < 0) bid = up;
      else if (up > view.cards) bid = down;
      else bid = raw < bid ? down : up;
   }
   return bid;
}

// ---------- memoria: quali carte sono già uscite ----------

/** Numero tra 0 e 1 fisso per una stringa: lo stesso ricordo per tutta la mano, diverso tra mani e tra bot. */
function stableChance(text) {
   let h = 2166136261;
   for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
   return (h >>> 0) / 4294967296;
}

/** Il bot si ricorda che questa carta (uscita in una presa precedente) è già stata giocata? */
function remembers(view, card) {
   const r = rank(card);
   const { recall } = BOT_STYLE;
   const p =
      card.suit === view.trump.suit
         ? recall.trump
         : r >= VALUES.indexOf('Q')
           ? recall.high
           : r >= VALUES.indexOf('9')
             ? recall.mid
             : recall.low;
   const key = `${view.handIndex}|${view.seat}|${view.trump.value}${view.trump.suit}|${card.value}${card.suit}`;
   return stableChance(key) < p;
}

/**
 * Le carte che il bot sa che non sono in mano a nessuno degli altri: le sue, la briscola scoperta (non va a nessuno),
 * quelle sul tavolo adesso e quelle uscite prima che si ricorda.
 */
function knownCards(view) {
   const known = new Set();
   const id = (c) => c.value + c.suit;
   for (const c of view.hand) known.add(id(c));
   known.add(id(view.trump));
   for (const p of view.trick) known.add(id(p.card));
   for (const c of view.played ?? []) if (remembers(view, c)) known.add(id(c));
   return known;
}

/** Carta "padrona": tutte le carte più alte del suo seme sono già note (sue, uscite o la briscola scoperta). */
function isMaster(card, known, playerCount) {
   const inDeck = VALUES.slice(getCardsToRemove(playerCount).length); // il mazzo parte dalla carta più bassa ammessa
   return inDeck.filter((v) => rank({ value: v }) > rank(card)).every((v) => known.has(v + card.suit));
}

// ---------- gioco della carta ----------

function choosePlay(view, random) {
   const { playable, trick, seat } = view;
   if (playable.length === 1) return playable[0];
   if (random() < BOT_STYLE.playSlip) return playable[Math.floor(random() * playable.length)];

   const trumpSuit = view.trump.suit;
   const isTrump = (c) => c.suit === trumpSuit;
   const strength = (c) => (isTrump(c) ? 100 : 0) + rank(c);
   const lowest = (cards) => [...cards].sort((a, b) => strength(a) - strength(b))[0];
   const highest = (cards) => [...cards].sort((a, b) => strength(b) - strength(a))[0];
   // quello che si ricorda delle carte uscite: le sue carte "padrone" sono prese (quasi) sicure
   const known = knownCards(view);
   const master = (c) => isMaster(c, known, view.playerCount);
   // le carte da buttare: prima quelle che non servono (né briscola né padrone), poi le altre
   const lowestDiscard = (cards) => {
      const plain = cards.filter((c) => !isTrump(c) && !master(c));
      const notMaster = cards.filter((c) => !master(c));
      const noTrump = cards.filter((c) => !isTrump(c));
      return lowest(plain.length ? plain : notMaster.length ? notMaster : noTrump.length ? noTrump : cards);
   };

   const need = view.bids[seat] - view.taken[seat]; // prese che mancano alla dichiarazione
   const left = view.hand.length; // prese ancora da giocare (questa compresa)

   // ---- apre la presa ----
   if (!trick.length) {
      if (need <= 0) return lowestDiscard(playable); // non ne vuole più: esce basso
      if (need >= left) return highest(playable); // le deve prendere tutte: esce con la più forte
      // una carta padrona di un altro seme si gioca presto, prima che qualcuno resti senza quel seme e tagli
      const sideMasters = playable.filter((c) => !isTrump(c) && master(c));
      if (sideMasters.length) return highest(sideMasters);
      // la briscola padrona è una presa sicura: la gioca se gliene servono (es. uscito l'asso, il K è padrone)
      const trumpMasters = playable.filter((c) => isTrump(c) && master(c));
      if (trumpMasters.length) return highest(trumpMasters);
      const bigTrumps = playable.filter((c) => isTrump(c) && rank(c) >= VALUES.indexOf('Q'));
      if (bigTrumps.length >= need) return highest(bigTrumps);
      return lowestDiscard(playable); // aspetta: esce con una carta bassa
   }

   // ---- risponde ----
   const winsNow = (c) => trickWinner([...trick, { seat, card: c }], trumpSuit) === seat;
   const winners = playable.filter(winsNow);
   const losers = playable.filter((c) => !winsNow(c));
   const after = view.playerCount - trick.length - 1; // quanti giocano ancora dopo di lui
   const leadIsTrump = trick[0].card.suit === trumpSuit;

   if (need > 0) {
      if (!winners.length) return lowestDiscard(playable); // non può prendere: butta la più bassa
      if (after === 0) return lowest(winners); // è l'ultimo: basta la più bassa che prende
      // con altri ancora da giocare: prima la padrona del seme di uscita (non spreca briscole), poi la briscola
      // padrona, che non la batte nessuno
      const suitMasters = winners.filter((c) => !isTrump(c) && master(c));
      if (suitMasters.length) return lowest(suitMasters);
      const sure = winners.filter((c) => isTrump(c) && master(c));
      if (sure.length) return lowest(sure);
      // altrimenti una carta che "tiene": la padrona del seme, un taglio, o una carta alta
      const safe = winners.filter((c) => master(c) || (isTrump(c) && !leadIsTrump) || rank(c) >= VALUES.indexOf('K'));
      return safe.length ? lowest(safe) : highest(winners);
   }

   // non vuole prendere
   if (losers.length) return highest(losers); // si libera della carta più alta che non prende
   return after === 0 ? highest(winners) : lowest(winners); // prende comunque: tanto vale scaricare, o sperare che qualcuno superi
}

// ---------- azione ----------

/** La mossa del bot, partendo solo da ciò che vede dal suo posto. */
export function botAction(view, random = Math.random, { level = 'strong' } = {}) {
   if (view.phase === 'dealing') return { type: ACTIONS.DEAL };
   if (view.phase === 'collecting') return { type: ACTIONS.COLLECT };
   const strong = level === 'strong';
   if (view.phase === 'bidding') {
      return { type: ACTIONS.BID, value: strong ? chooseBidMC(view, random) : chooseBid(view, random) };
   }
   if (view.phase === 'playing') {
      return { type: ACTIONS.PLAY, card: strong ? choosePlayMC(view, random) : choosePlay(view, random) };
   }
   return null;
}

/** Quanto "pensa" prima di muovere: tempi da persona, un po' di più quando la scelta è difficile. */
export function botDelayMs(view, random = Math.random) {
   if (view.phase === 'dealing') return 900 + random() * 800;
   if (view.phase === 'collecting') return 900 + random() * 700;
   if (view.phase === 'bidding') return 1500 + random() * 2000;
   const choices = view.playable?.length ?? 1;
   return choices <= 1 ? 900 + random() * 500 : 1300 + random() * 1700;
}
