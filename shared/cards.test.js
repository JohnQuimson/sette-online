import { describe, it, expect } from 'vitest';
import { getCardsToRemove, createDeck, HANDS, MIN_PLAYERS, MAX_PLAYERS, cardId, sortHand } from './cards.js';

describe('mazzo', () => {
   it.each([
      [4, ['2', '3', '4', '5', '6'], 32],
      [5, ['2', '3', '4', '5'], 36],
      [6, ['2', '3'], 44],
      [7, [], 52],
   ])('con %i giocatori toglie %j e resta un mazzo da %i', (players, removed, size) => {
      expect(getCardsToRemove(players)).toEqual(removed);
      expect(createDeck(players)).toHaveLength(size);
   });

   it('basta sempre per 7 carte a testa più la briscola', () => {
      for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
         expect(createDeck(n).length).toBeGreaterThanOrEqual(n * 7 + 1);
      }
   });

   it('non contiene carte doppie', () => {
      const ids = createDeck(7).map(cardId);
      expect(new Set(ids).size).toBe(ids.length);
   });
});

describe('struttura della partita', () => {
   it('ha 14 mani da 7 a 1 e ritorno', () => {
      expect(HANDS).toEqual([7, 6, 5, 4, 3, 2, 1, 1, 2, 3, 4, 5, 6, 7]);
   });
});

describe('ordinare la mano', () => {
   const hand = (ids) => ids.map((id) => ({ value: id.slice(0, -1), suit: id.slice(-1) }));
   const ids = (cards) => cards.map(cardId);

   it('ordina per seme e dalla più bassa alla più alta, alternando i colori', () => {
      const sorted = sortHand(hand(['KS', '2H', 'AC', '10S', '9D', '3C', 'QH']));
      expect(ids(sorted)).toEqual(['10S', 'KS', '2H', 'QH', '3C', 'AC', '9D']);
   });

   it('con due semi di un colore e uno dell’altro mette quello solo in mezzo', () => {
      expect(ids(sortHand(hand(['5H', 'JD', '7S'])))).toEqual(['5H', '7S', 'JD']);
      expect(ids(sortHand(hand(['5C', 'JS', '7H'])))).toEqual(['JS', '7H', '5C']);
   });

   it('se ci sono solo semi neri restano per forza vicini', () => {
      expect(ids(sortHand(hand(['AC', '2S', 'KS'])))).toEqual(['2S', 'KS', 'AC']);
   });

   it('"alte prima" è lo stesso ordine al contrario', () => {
      const cards = hand(['KS', '2H', 'AC', '10S', '9D', '3C', 'QH']);
      expect(ids(sortHand(cards, { descending: true }))).toEqual(['9D', 'AC', '3C', 'QH', '2H', 'KS', '10S']);
   });

   it('non cambia la mano ricevuta', () => {
      const cards = hand(['KS', '2S']);
      sortHand(cards);
      expect(ids(cards)).toEqual(['KS', '2S']);
   });
});
