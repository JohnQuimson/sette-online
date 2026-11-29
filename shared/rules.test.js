import { describe, it, expect } from 'vitest';
import { createDeck, cardId, HANDS } from './cards.js';
import {
   nextSeat,
   dealerOf,
   bidOrder,
   cardsInHand,
   shuffle,
   deal,
   forbiddenDealerBid,
   isValidBid,
   playableCards,
   canPlay,
   trickWinner,
   handScore,
   ranking,
} from './rules.js';

// "7H" → { value: '7', suit: 'H' }
const c = (id) => ({ value: id.slice(0, -1), suit: id.slice(-1) });
const play = (...ids) => ids.map((id, seat) => ({ seat, card: c(id) }));

// Generatore pseudo-casuale riproducibile per i test
function seeded(seed) {
   return () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
}

describe('posti, dealer e turni', () => {
   it("il giocatore dopo è il posto successivo, e dopo l'ultimo torna il primo", () => {
      expect(nextSeat(2, 5)).toBe(3);
      expect(nextSeat(4, 5)).toBe(0);
   });

   it('il dealer ruota di un posto a ogni mano', () => {
      expect([0, 1, 2, 3, 4, 5].map((h) => dealerOf(2, h, 4))).toEqual([2, 3, 0, 1, 2, 3]);
   });

   it('dichiara per primo chi è dopo il dealer, il dealer per ultimo', () => {
      expect(bidOrder(1, 4)).toEqual([2, 3, 0, 1]);
      expect(bidOrder(3, 4)).toEqual([0, 1, 2, 3]);
   });

   it('le carte a testa seguono la sequenza delle 14 mani', () => {
      expect(HANDS.map((_, i) => cardsInHand(i))).toEqual([7, 6, 5, 4, 3, 2, 1, 1, 2, 3, 4, 5, 6, 7]);
   });
});

describe('mescolare e distribuire', () => {
   it('mescolare non perde né duplica carte e non modifica il mazzo originale', () => {
      const deck = createDeck(5);
      const before = deck.map(cardId);
      const shuffled = shuffle(deck, seeded(42));
      expect(deck.map(cardId)).toEqual(before);
      expect([...shuffled.map(cardId)].sort()).toEqual([...before].sort());
      expect(shuffled.map(cardId)).not.toEqual(before);
   });

   it.each([4, 5, 6, 7])('con %i giocatori e 7 carte: mani giuste, briscola scoperta, nessun doppione', (n) => {
      const deck = shuffle(createDeck(n), seeded(n));
      const { hands, trump, rest } = deal(deck, n, 0, 7);
      expect(hands).toHaveLength(n);
      hands.forEach((h) => expect(h).toHaveLength(7));
      const all = [...hands.flat(), trump, ...rest].map(cardId);
      expect(new Set(all).size).toBe(deck.length);
      expect(all).toHaveLength(deck.length);
   });

   it('la briscola è la carta subito dopo quelle date', () => {
      const deck = createDeck(4); // non mescolato: ordine noto
      const { trump } = deal(deck, 4, 0, 1);
      expect(trump).toEqual(deck[4]);
   });

   it('si dà a partire dal giocatore dopo il dealer, una carta alla volta', () => {
      const deck = createDeck(4);
      const { hands } = deal(deck, 4, 3, 2); // dealer 3 → si parte dal posto 0
      expect(hands[0]).toEqual([deck[0], deck[4]]);
      expect(hands[3]).toEqual([deck[3], deck[7]]);
   });

   it('rifiuta un mazzo troppo piccolo', () => {
      expect(() => deal(createDeck(4).slice(0, 10), 4, 0, 7)).toThrow();
   });
});

describe('dichiarazioni', () => {
   it('il dealer non può far tornare il totale', () => {
      expect(forbiddenDealerBid(5, 3)).toBe(2);
      expect(isValidBid(2, 5, { isDealer: true, othersTotal: 3 })).toBe(false);
      expect(isValidBid(1, 5, { isDealer: true, othersTotal: 3 })).toBe(true);
   });

   it('se gli altri hanno già superato le carte, il dealer può dire qualsiasi cosa', () => {
      expect(forbiddenDealerBid(3, 5)).toBeNull();
      for (let b = 0; b <= 3; b++) expect(isValidBid(b, 3, { isDealer: true, othersTotal: 5 })).toBe(true);
   });

   it('nella mano da 1 vale la stessa regola', () => {
      expect(forbiddenDealerBid(1, 0)).toBe(1);
      expect(forbiddenDealerBid(1, 1)).toBe(0);
   });

   it('gli altri giocatori possono dire qualsiasi numero da 0 alle carte', () => {
      expect(isValidBid(0, 4)).toBe(true);
      expect(isValidBid(4, 4)).toBe(true);
      expect(isValidBid(5, 4)).toBe(false);
      expect(isValidBid(-1, 4)).toBe(false);
      expect(isValidBid(1.5, 4)).toBe(false);
   });
});

describe('carte giocabili', () => {
   const hand = ['2C', 'KC', '5H', 'AS'].map(c);

   it('chi apre può giocare qualsiasi carta', () => {
      expect(playableCards(hand, null)).toHaveLength(4);
   });

   it('se ha il seme di uscita deve rispondere', () => {
      expect(playableCards(hand, 'C').map(cardId)).toEqual(['2C', 'KC']);
      expect(canPlay(hand, c('AS'), 'C')).toBe(false);
      expect(canPlay(hand, c('KC'), 'C')).toBe(true);
   });

   it('se non ha il seme può giocare qualsiasi carta, briscola compresa (nessun obbligo di briscola)', () => {
      expect(playableCards(hand, 'D')).toHaveLength(4);
      expect(canPlay(hand, c('5H'), 'D')).toBe(true);
   });

   it('non si può giocare una carta che non si ha', () => {
      expect(canPlay(hand, c('3C'), 'C')).toBe(false);
   });
});

describe('chi vince la presa', () => {
   it('esempio del regolamento: briscola picche, esce il 2 di fiori, chi non ha fiori butta il 2 di picche e prende', () => {
      expect(trickWinner(play('2C', 'KC', '2S', 'AC'), 'S')).toBe(2);
   });

   it('senza briscole vince la carta più alta del seme di uscita', () => {
      expect(trickWinner(play('9C', 'KC', 'AH', '10C'), 'S')).toBe(1);
   });

   it('le carte di altri semi non contano, anche se più alte', () => {
      expect(trickWinner(play('3D', 'AH', 'KC'), 'S')).toBe(0);
   });

   it('tra più briscole vince la più alta', () => {
      expect(trickWinner(play('AC', '5S', 'QS', '2S'), 'S')).toBe(2);
   });

   it('se esce briscola vince la briscola più alta', () => {
      expect(trickWinner(play('3S', 'AS', 'KH'), 'S')).toBe(1);
   });

   it("l'asso è la carta più alta e il 10 batte il 9", () => {
      expect(trickWinner(play('KH', 'AH'), 'S')).toBe(1);
      expect(trickWinner(play('9H', '10H'), 'S')).toBe(1);
   });

   it("funziona con i posti reali, non con l'ordine nell'array", () => {
      const plays = [
         { seat: 3, card: c('5H') },
         { seat: 0, card: c('JH') },
         { seat: 1, card: c('2H') },
      ];
      expect(trickWinner(plays, 'C')).toBe(0);
   });
});

describe('punteggio e classifica', () => {
   it('chi indovina prende 10 + le prese dichiarate', () => {
      expect(handScore(3, 3)).toBe(13);
      expect(handScore(0, 0)).toBe(10);
   });

   it('chi sbaglia prende solo le prese fatte', () => {
      expect(handScore(2, 4)).toBe(4);
      expect(handScore(3, 0)).toBe(0);
   });

   it('in caso di parità si resta pari', () => {
      expect(ranking([40, 55, 55, 30])).toEqual([
         { seat: 1, points: 55, place: 1 },
         { seat: 2, points: 55, place: 1 },
         { seat: 0, points: 40, place: 3 },
         { seat: 3, points: 30, place: 4 },
      ]);
   });
});
