import { describe, it, expect } from 'vitest';
import { startGame, applyAction, viewFor, currentTurn, autoAction } from './game.js';
import { botAction, botDelayMs, expectedTricks, BOT_STYLE } from './bot.js';

// Casualità ripetibile: le stesse partite a ogni esecuzione
function seeded(seed) {
   let a = seed >>> 0;
   return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
   };
}

/** Gioca una partita intera. `isBot(seat)` dice chi gioca con il bot; gli altri usano la mossa automatica del timer. */
function playGame(playerCount, seed, isBot = () => true) {
   const random = seeded(seed);
   let state = startGame(playerCount, { firstDealer: seed % playerCount, random });
   let moves = 0;
   while (state.phase !== 'finished') {
      const seat = currentTurn(state);
      const action = isBot(seat) ? botAction(viewFor(state, seat), random) : autoAction(state, seat);
      const result = applyAction(state, seat, action, { random });
      if (result.error) throw new Error(`Mossa non valida (${state.phase}, posto ${seat}): ${result.error}`);
      state = result.state;
      if (++moves > 5000) throw new Error('La partita non finisce');
   }
   return state;
}

describe('bot', () => {
   it('gioca partite intere senza mai fare mosse non valide, da 4 a 7 giocatori', () => {
      for (let n = 4; n <= 7; n++) {
         for (let seed = 1; seed <= 25; seed++) {
            const end = playGame(n, seed * 31 + n);
            expect(end.phase).toBe('finished');
            expect(end.history).toHaveLength(14);
         }
      }
   });

   it('decide solo da ciò che vede: le carte degli altri non cambiano la sua mossa', () => {
      const random = seeded(7);
      let state = startGame(5, { firstDealer: 0, random });
      state = applyAction(state, 0, { type: 'deal' }).state; // il dealer dà le carte: si dichiara
      const seat = currentTurn(state);
      // stessa mano e stesso tavolo, ma le mani degli altri scambiate tra loro
      const others = state.hands.map((_, s) => s).filter((s) => s !== seat);
      const swapped = [...state.hands];
      swapped[others[0]] = state.hands[others[1]];
      swapped[others[1]] = state.hands[others[0]];
      const a = botAction(viewFor(state, seat), seeded(3));
      const b = botAction(viewFor({ ...state, hands: swapped }, seat), seeded(3));
      expect(a).toEqual(b);
      // e la vista che riceve non contiene le mani degli altri
      expect(viewFor(state, seat).hands).toBeUndefined();
   });

   it('stima più prese con le briscole alte che con le carte basse', () => {
      const strong = [
         { suit: 'S', value: 'A' },
         { suit: 'S', value: 'K' },
         { suit: 'H', value: 'A' },
      ];
      const weak = [
         { suit: 'H', value: '7' },
         { suit: 'D', value: '8' },
         { suit: 'C', value: '9' },
      ];
      expect(expectedTricks(strong, 'S', 4)).toBeGreaterThan(2);
      expect(expectedTricks(weak, 'S', 4)).toBeLessThan(0.5);
   });

   it('gioca come una persona discreta: indovina spesso, ma non sempre', () => {
      let exact = 0;
      let total = 0;
      for (let seed = 1; seed <= 60; seed++) {
         const end = playGame(4 + (seed % 4), seed * 97);
         for (const h of end.history) {
            h.bids.forEach((b, s) => {
               total++;
               if (b === h.taken[s]) exact++;
            });
         }
      }
      const rate = exact / total;
      expect(rate).toBeGreaterThan(0.35); // non dichiara a caso
      expect(rate).toBeLessThan(0.9); // e non è infallibile
   });

   it('fa più punti di chi lascia sempre scadere il tempo', () => {
      let botPoints = 0;
      let autoPoints = 0;
      for (let seed = 1; seed <= 60; seed++) {
         const n = 4 + (seed % 4);
         // metà bot (posti pari), metà mossa automatica (posti dispari)
         const end = playGame(n, seed * 13, (seat) => seat % 2 === 0);
         end.totals.forEach((t, s) => {
            if (s % 2 === 0) botPoints += t / Math.ceil(n / 2);
            else autoPoints += t / Math.floor(n / 2);
         });
      }
      expect(botPoints).toBeGreaterThan(autoPoints);
   });

   it('pensa per un tempo da persona prima di muovere', () => {
      const random = seeded(5);
      for (const phase of ['dealing', 'bidding', 'playing', 'collecting']) {
         const ms = botDelayMs({ phase, playable: [{}, {}] }, random);
         expect(ms).toBeGreaterThanOrEqual(800);
         expect(ms).toBeLessThanOrEqual(3600);
      }
   });
});

describe('bot: memoria delle carte uscite', () => {
   const card = (code) => ({ value: code.slice(0, -1), suit: code.slice(-1) });
   const cards = (list) => list.split(' ').map(card);

   /** Una situazione di gioco al tavolo da 4: il bot (posto 0) deve giocare. */
   function view({ hand, played = '', trick = [], bid = 1, taken = 0, trump = '7S' }) {
      const h = cards(hand);
      return {
         phase: 'playing',
         playerCount: 4,
         handIndex: 3,
         cards: 4,
         seat: 0,
         hand: h,
         playable: h, // per semplicità: tutte ammesse
         trump: card(trump),
         trick: trick.map(([seat, c]) => ({ seat, card: card(c) })),
         played: played ? cards(played) : [],
         bids: [bid, 1, 1, 1],
         taken: [taken, 0, 0, 0],
      };
   }

   /** Esegue `fn` con memoria perfetta (o nessuna memoria) e senza carte giocate a caso. */
   function withRecall(p, fn) {
      const saved = { recall: BOT_STYLE.recall, playSlip: BOT_STYLE.playSlip };
      BOT_STYLE.recall = { trump: p, high: p, mid: p, low: p };
      BOT_STYLE.playSlip = 0;
      try {
         return fn();
      } finally {
         Object.assign(BOT_STYLE, saved);
      }
   }
   const play = (v) => botAction(v, () => 0.5).card;

   it('se sono usciti asso, K e Q di briscola, sa che il suo J è la briscola più alta e lo gioca', () => {
      const v = view({ hand: 'JS 8C 9D', played: 'AS KS QS 10H 8H 9H' });
      expect(withRecall(1, () => play(v))).toEqual(card('JS'));
      // senza ricordarsi delle carte uscite, il J sembra una briscola qualsiasi: aspetta con una carta bassa
      expect(withRecall(0, () => play(v))).toEqual(card('8C'));
   });

   it('uscito l’asso di cuori, il suo K di cuori è padrone: lo gioca per prendere', () => {
      const v = view({ hand: 'KH 8C 9S', played: 'AH 7H 8H 10D', trump: '7S' });
      expect(withRecall(1, () => play(v))).toEqual(card('KH'));
   });

   it('la briscola scoperta non va a nessuno: con l’asso di briscola scoperto, il K è padrone', () => {
      const v = view({ hand: 'KS 8C 9D', trump: 'AS' });
      expect(withRecall(0, () => play(v))).toEqual(card('KS'));
   });

   it('rispondendo, per prendere usa la padrona del seme invece di sprecare una briscola', () => {
      const v = view({ hand: 'KH QS 8C', played: 'AH 9H 10H 7C', trick: [[3, 'JH']], trump: '7S' });
      expect(withRecall(1, () => play(v))).toEqual(card('KH'));
   });

   it('non dimentica e ricorda a caso: nella stessa mano il ricordo di una carta resta lo stesso', () => {
      const v = view({ hand: 'JS 8C 9D', played: 'AS KS QS 10H 8H 9H' });
      const first = play(v);
      for (let i = 0; i < 20; i++) expect(play(v)).toEqual(first);
   });
});

describe('carte uscite nella vista', () => {
   it('si accumulano presa dopo presa e ripartono da zero a ogni mano', () => {
      const random = seeded(11);
      let state = startGame(4, { firstDealer: 0, random });
      let sawFull = false;
      while (state.handIndex === 0) {
         const seat = currentTurn(state);
         const before = state;
         state = applyAction(state, seat, botAction(viewFor(state, seat), random), { random }).state;
         if (before.phase === 'collecting' && state.handIndex === 0) {
            // presa raccolta: le sue 4 carte sono tra quelle uscite, per tutti
            expect(viewFor(state, 2).played).toHaveLength(4 * state.taken.reduce((a, b) => a + b, 0));
            sawFull = true;
         }
      }
      expect(sawFull).toBe(true);
      expect(viewFor(state, 1).played).toEqual([]); // mano nuova
   });
});
