import { describe, it, expect } from 'vitest';
import { getCardsToRemove, createDeck, HANDS, MIN_PLAYERS, MAX_PLAYERS, cardId } from './cards.js';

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
