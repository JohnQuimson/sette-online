import { describe, it, expect } from 'vitest';
import { seatStats, cumulative, placeChanges, awards, moneyWinners } from './stats.js';
import { isValidPin, profileKey, lockSeconds } from './profile.js';

// 3 mani, 4 giocatori. Ogni mano: dichiarate, prese fatte, punti (10 + dichiarate se esatto, altrimenti le prese).
const history = [
   { handIndex: 0, bids: [2, 1, 0, 3], taken: [2, 2, 0, 3], points: [12, 2, 10, 13] },
   { handIndex: 1, bids: [1, 1, 2, 0], taken: [1, 0, 3, 1], points: [11, 0, 3, 1] },
   { handIndex: 2, bids: [0, 2, 1, 1], taken: [0, 2, 1, 1], points: [10, 12, 11, 11] },
];

describe('statistiche di partita', () => {
   const stats = seatStats(history, 4);

   it('conta dichiarazioni centrate, errori e sbagli di una sola presa', () => {
      expect(stats.map((s) => s.exact)).toEqual([3, 1, 2, 2]);
      expect(stats.map((s) => s.missed)).toEqual([0, 2, 1, 1]);
      // posto 1: mano 0 (1 vs 2) e mano 1 (1 vs 0) sbagliate di una presa
      expect(stats[1].nearMiss).toBe(2);
      expect(stats[2].nearMiss).toBe(1);
   });

   it('somma prese e punti e trova la mano migliore e peggiore', () => {
      expect(stats[0].taken).toBe(3);
      expect(stats[0].points).toBe(33);
      expect(stats[3].best).toEqual({ points: 13, handIndex: 0 });
      expect(stats[1].worst).toEqual({ points: 0, handIndex: 1 });
   });

   it('misura la serie più lunga di centrate di fila', () => {
      expect(stats[0].streak).toBe(3);
      expect(stats[1].streak).toBe(1);
      expect(stats[2].streak).toBe(1); // centra la 0, sbaglia la 1, centra la 2
      expect(stats[3].streak).toBe(1); // centra la 0, sbaglia la 1, centra la 2
   });

   it('i punti cumulati partono da zero e sommano mano per mano', () => {
      const series = cumulative(history, 4);
      expect(series[0]).toEqual([0, 12, 23, 33]);
      expect(series[1]).toEqual([0, 2, 2, 14]);
      expect(series.every((s) => s.length === history.length + 1)).toBe(true);
   });

   it('con nessuna mano giocata non si rompe nulla', () => {
      expect(seatStats([], 4).every((s) => s.hands === 0 && s.best === null)).toBe(true);
      expect(cumulative([], 4)).toEqual([[0], [0], [0], [0]]);
   });
});

describe('cambi di posizione', () => {
   it('dice chi è salito e chi è sceso dopo una mano', () => {
      // prima: [10, 5, 8]  dopo la mano (+0, +9, +0): [10, 14, 8]
      const changes = placeChanges([10, 14, 8], [0, 9, 0]);
      expect(changes[1]).toEqual({ seat: 1, before: 3, after: 1, delta: 2 });
      expect(changes[0].delta).toBe(-1); // era primo, ora secondo
      expect(changes[2].delta).toBe(-1); // era secondo, ora terzo
   });

   it('i pari merito dividono la posizione', () => {
      const changes = placeChanges([10, 10, 5], [10, 10, 5]);
      expect(changes[0].after).toBe(1);
      expect(changes[1].after).toBe(1);
      expect(changes[2].after).toBe(3);
   });
});

describe('riconoscimenti', () => {
   const list = awards(seatStats(history, 4));
   const byId = Object.fromEntries(list.map((a) => [a.id, a]));

   it('Cecchino va a chi ha centrato di più', () => {
      expect(byId.sharp.seats).toEqual([0]);
      expect(byId.sharp.detail).toMatch(/3/);
   });

   it('Mano migliore premia il punteggio più alto in una mano', () => {
      expect(byId.best.seats).toEqual([3]);
      expect(byId.best.detail).toMatch(/13/);
   });

   it("Serie d'oro e Per un soffio compaiono solo se qualcuno ci arriva", () => {
      expect(byId.streak.seats).toEqual([0]);
      expect(byId.near.seats).toEqual([1]);
      // nessuno ha serie ≥ 2 in una partita senza centrate consecutive
      const none = awards(seatStats([{ handIndex: 0, bids: [1, 1], taken: [0, 2], points: [0, 2] }], 2));
      expect(none.find((a) => a.id === 'streak')).toBeUndefined();
      expect(none.find((a) => a.id === 'sharp')).toBeUndefined();
   });

   it('a pari merito premia tutti', () => {
      const tied = awards(
         seatStats(
            [
               { handIndex: 0, bids: [1, 1], taken: [1, 1], points: [11, 11] },
               { handIndex: 1, bids: [0, 0], taken: [1, 1], points: [1, 1] },
            ],
            2,
         ),
      );
      expect(tied.find((a) => a.id === 'sharp').seats).toEqual([0, 1]);
   });
});

describe('profili', () => {
   it('il PIN è di 4–6 cifre', () => {
      for (const ok of ['1234', '000000', '98765']) expect(isValidPin(ok)).toBe(true);
      for (const bad of ['123', '1234567', '12a4', '', ' 1234', 1234, null]) expect(isValidPin(bad)).toBe(false);
   });

   it('il nome si confronta senza badare a maiuscole e spazi', () => {
      expect(profileKey('  Anna  ')).toBe('anna');
      expect(profileKey('ANNA')).toBe(profileKey('anna'));
      expect(profileKey('Anna  Maria')).toBe('anna maria');
   });

   it('il blocco dopo troppi errori cresce ma ha un tetto', () => {
      expect(lockSeconds(0)).toBe(60);
      expect(lockSeconds(1)).toBe(120);
      expect(lockSeconds(2)).toBe(240);
      expect(lockSeconds(20)).toBe(3600);
   });
});

describe('partita a soldi', () => {
   it('vince solo il primo: a pari merito i primi si dividono il piatto', () => {
      expect(moneyWinners([80, 120, 95, 60], 1)).toEqual({ first: [1], second: [] });
      expect(moneyWinners([100, 100, 90, 80], 1)).toEqual({ first: [0, 1], second: [] });
   });

   it('vince anche il secondo', () => {
      expect(moneyWinners([80, 120, 95, 60], 2)).toEqual({ first: [1], second: [2] });
      // secondi a pari merito: si dividono la parte del secondo
      expect(moneyWinners([90, 120, 90, 60], 2)).toEqual({ first: [1], second: [0, 2] });
   });

   it('se primo e secondo hanno gli stessi punti si dividono il piatto loro due', () => {
      expect(moneyWinners([100, 100, 90, 80], 2)).toEqual({ first: [0, 1], second: [] });
   });
});
