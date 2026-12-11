import { describe, it, expect } from 'vitest';
import { HANDS } from './cards.js';
import {
   startGame as startGameDrawn,
   drawDealer,
   setupGame,
   drawForSetup,
   beginGame,
   cardRank,
   drawSteps,
   changeableBidder,
   applyAction,
   viewFor,
   currentTurn,
   forbiddenBidFor,
   autoAction,
   ACTIONS,
} from './game.js';
import { createDeck } from './cards.js';

// Nei test il dealer della prima mano è il posto 0, se non si dice altro (senza `firstDealer` si estrae a sorte)
const startGame = (n, opts = {}) => startGameDrawn(n, { firstDealer: 0, ...opts });

// Generatore pseudo-casuale riproducibile per i test
function seeded(seed) {
   return () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
}

const deal = (state) => applyAction(state, state.dealer, { type: ACTIONS.DEAL }).state;
/** Partita avviata e carte già date dal dealer: si dichiara. */
const dealt = (n, random) => deal(startGame(n, { random }));
const bid = (state, seat, value) => applyAction(state, seat, { type: ACTIONS.BID, value });
const play = (state, seat, card) => applyAction(state, seat, { type: ACTIONS.PLAY, card });

/** Fa dichiarare tutti, nell'ordine giusto, con un valore a scelta. */
function everyoneBids(state, pick = () => 0) {
   let s = state.phase === 'dealing' ? deal(state) : state;
   while (s.phase === 'bidding') {
      const seat = currentTurn(s);
      let value = pick(seat);
      if (bid(s, seat, value).error) value = s.cards; // se il dealer non può, prova un altro numero
      if (bid(s, seat, value).error) value = 0;
      s = bid(s, seat, value).state;
   }
   return s;
}

/** Gioca fino a fine mano usando sempre la prima carta ammessa. Ritorna lo stato appena la mano si chiude. */
function playHand(state, random) {
   let s = state;
   const handIndex = s.handIndex;
   while ((s.phase === 'playing' || s.phase === 'collecting') && s.handIndex === handIndex) {
      const seat = currentTurn(s);
      const action =
         s.phase === 'collecting'
            ? { type: ACTIONS.COLLECT }
            : { type: ACTIONS.PLAY, card: viewFor(s, seat).playable[0] };
      s = applyAction(s, seat, action, { random }).state;
   }
   return s;
}

describe('avvio', () => {
   it.each([4, 5, 6, 7])('con %i giocatori prepara 7 carte a testa e la briscola, in attesa del dealer', (n) => {
      const s = startGame(n, { random: seeded(1) });
      expect(s.phase).toBe('dealing'); // il dealer deve ancora dare le carte
      expect(s.handIndex).toBe(0);
      expect(s.hands).toHaveLength(n);
      s.hands.forEach((h) => expect(h).toHaveLength(7));
      expect(s.trump).toEqual({ suit: expect.any(String), value: expect.any(String) });
      expect(s.totals).toEqual(Array(n).fill(0));
   });

   it('rifiuta numeri di giocatori fuori da 4–7', () => {
      expect(() => startGame(3)).toThrow();
      expect(() => startGame(8)).toThrow();
   });

   it('nessuna carta compare due volte tra mani e briscola', () => {
      const s = startGame(7, { random: seeded(2) });
      const ids = [...s.hands.flat(), s.trump].map((c) => c.value + c.suit);
      expect(new Set(ids).size).toBe(ids.length);
   });
});

describe('dichiarazioni', () => {
   it('si parte dal giocatore dopo il dealer e il dealer è ultimo', () => {
      let s = dealt(4, seeded(3)); // dealer 0
      const order = [];
      while (s.phase === 'bidding') {
         const seat = currentTurn(s);
         order.push(seat);
         s = bid(s, seat, 1).state ?? bid(s, seat, 0).state;
      }
      expect(order).toEqual([1, 2, 3, 0]);
   });

   it('non accetta una dichiarazione fuori turno', () => {
      const s = dealt(4, seeded(3));
      expect(bid(s, 0, 1).error).toMatch(/turno/);
      expect(bid(s, 2, 1).error).toMatch(/turno/);
   });

   it('non accetta numeri non validi', () => {
      const s = dealt(4, seeded(3));
      for (const value of [-1, 8, 1.5, '2', null, undefined]) expect(bid(s, 1, value).error).toBeTruthy();
   });

   it('il dealer non può chiudere il totale a pareggiare le carte', () => {
      let s = dealt(4, seeded(3)); // 7 carte
      s = bid(s, 1, 2).state;
      s = bid(s, 2, 2).state;
      s = bid(s, 3, 1).state; // totale 5: il dealer non può dire 2
      expect(forbiddenBidFor(s, 0)).toBe(2);
      expect(bid(s, 0, 2).error).toMatch(/dealer/);
      expect(bid(s, 0, 3).state.phase).toBe('playing');
   });

   it('il numero vietato si vede solo al dealer e solo quando tocca a lui', () => {
      let s = dealt(4, seeded(3));
      expect(forbiddenBidFor(s, 0)).toBeNull();
      s = bid(s, 1, 2).state;
      s = bid(s, 2, 2).state;
      s = bid(s, 3, 1).state;
      expect(viewFor(s, 0).forbiddenBid).toBe(2);
      expect(viewFor(s, 1).forbiddenBid).toBeNull();
   });

   it('se il numero vietato è fuori intervallo il dealer può dire tutto', () => {
      let s = dealt(4, seeded(3));
      s = bid(s, 1, 7).state;
      s = bid(s, 2, 7).state;
      s = bid(s, 3, 7).state; // 21 > 7: nessun divieto
      expect(forbiddenBidFor(s, 0)).toBeNull();
      expect(bid(s, 0, 0).state.phase).toBe('playing');
   });

   it('non modifica lo stato di partenza', () => {
      const s = dealt(4, seeded(3));
      const copy = structuredClone(s);
      bid(s, 1, 2);
      expect(s).toEqual(copy);
   });
});

describe('prese', () => {
   const ready = (seed = 4) => everyoneBids(startGame(4, { random: seeded(seed) }));

   it('la prima presa la apre il giocatore dopo il dealer', () => {
      const s = ready();
      expect(s.phase).toBe('playing');
      expect(currentTurn(s)).toBe(1);
   });

   it('non si gioca fuori turno né una carta che non si ha', () => {
      const s = ready();
      expect(play(s, 2, s.hands[2][0]).error).toMatch(/turno/);
      const foreign = s.hands[2][0];
      expect(play(s, 1, foreign).error).toBeTruthy(); // la carta di un altro non è nella mia mano
   });

   it('bisogna rispondere al seme se lo si ha', () => {
      let s = ready(5);
      const lead = s.hands[1][0];
      s = play(s, 1, lead).state;
      const hand = s.hands[2];
      const hasSuit = hand.some((c) => c.suit === lead.suit);
      const offSuit = hand.find((c) => c.suit !== lead.suit);
      if (hasSuit && offSuit) expect(play(s, 2, offSuit).error).toMatch(/seme/);
      expect(viewFor(s, 2).playable.every((c) => !hasSuit || c.suit === lead.suit)).toBe(true);
   });

   it('le carte giocabili si vedono solo nel proprio turno', () => {
      const s = ready();
      expect(viewFor(s, 1).playable.length).toBeGreaterThan(0);
      expect(viewFor(s, 2).playable).toEqual([]);
   });

   it('a presa completa le carte restano sul tavolo e tocca a chi ha vinto raccoglierla', () => {
      let s = ready(6);
      for (let i = 0; i < 4; i++) {
         const seat = currentTurn(s);
         s = play(s, seat, viewFor(s, seat).playable[0]).state;
      }
      expect(s.phase).toBe('collecting');
      expect(s.trick).toHaveLength(4); // ancora sul tavolo
      expect(s.taken).toEqual([0, 0, 0, 0]); // non ancora assegnata
      const winner = currentTurn(s);
      expect(viewFor(s, 0).winning).toBe(winner);
      expect(viewFor(s, 0).trick).toHaveLength(4);

      // nessuno può giocare o raccogliere al posto suo
      for (const seat of [0, 1, 2, 3].filter((x) => x !== winner)) {
         expect(applyAction(s, seat, { type: 'collect' }).error).toMatch(/turno/);
      }
      expect(play(s, winner, s.hands[winner][0]).error).toBeTruthy();

      s = applyAction(s, winner, { type: 'collect' }).state;
      expect(s.phase).toBe('playing');
      expect(s.trick).toEqual([]);
      expect(s.taken.reduce((a, b) => a + b, 0)).toBe(1);
      expect(s.lastTrick.plays).toHaveLength(4);
      expect(s.taken[s.lastTrick.winner]).toBe(1);
      expect(currentTurn(s)).toBe(s.lastTrick.winner);
      s.hands.forEach((h) => expect(h).toHaveLength(6));
   });

   it('non si può dichiarare durante le prese e giocare durante le dichiarazioni', () => {
      const bidding = dealt(4, seeded(7));
      expect(play(bidding, 1, bidding.hands[1][0]).error).toMatch(/gioca/);
      const playing = everyoneBids(bidding);
      expect(bid(playing, currentTurn(playing), 1).error).toMatch(/dichiara/);
   });
});

describe('fine mano', () => {
   it('assegna 10 + dichiarate a chi è esatto, 1 a presa agli altri, e distribuisce la mano dopo', () => {
      const random = seeded(8);
      let s = everyoneBids(startGame(4, { random }), () => 0);
      const dealer0 = s.dealer;
      s = playHand(s, random);

      expect(s.phase).toBe('dealing'); // la mano dopo è pronta: il dealer deve darla
      expect(s.handIndex).toBe(1);
      expect(s.cards).toBe(HANDS[1]);
      expect(s.dealer).toBe((dealer0 + 1) % 4);
      s.hands.forEach((h) => expect(h).toHaveLength(6));
      expect(s.bids).toEqual([null, null, null, null]);
      expect(s.taken).toEqual([0, 0, 0, 0]);

      const { bids, taken, points } = s.lastHand;
      expect(taken.reduce((a, b) => a + b, 0)).toBe(7);
      points.forEach((p, i) => expect(p).toBe(bids[i] === taken[i] ? 10 + bids[i] : taken[i]));
      expect(s.totals).toEqual(points);
      expect(s.history).toHaveLength(1);
   });
});

describe('partita completa', () => {
   it.each([4, 5, 6, 7])('con %i giocatori si gioca fino alla 14ª mano e dà la classifica', (n) => {
      const random = seeded(100 + n);
      let s = startGame(n, { random });

      for (let hand = 0; hand < HANDS.length; hand++) {
         expect(s.handIndex).toBe(hand);
         expect(s.cards).toBe(HANDS[hand]);
         s = everyoneBids(s, (seat) => (seat + hand) % (s.cards + 1));
         s = playHand(s, random);
      }

      expect(s.phase).toBe('finished');
      expect(s.history).toHaveLength(14);
      expect(currentTurn(s)).toBeNull();
      for (const h of s.history) expect(h.taken.reduce((a, b) => a + b, 0)).toBe(HANDS[h.handIndex]);

      const totals = s.history.reduce((acc, h) => acc.map((t, i) => t + h.points[i]), Array(n).fill(0));
      expect(s.totals).toEqual(totals);

      const view = viewFor(s, 0);
      expect(view.ranking[0].points).toBe(Math.max(...totals));
      expect(view.ranking[0].place).toBe(1);
      expect(bid(s, 0, 0).error).toMatch(/finita/);
   });

   it('il dealer ruota di un posto a ogni mano', () => {
      const random = seeded(9);
      let s = startGame(5, { random });
      const dealers = [];
      for (let hand = 0; hand < 6; hand++) {
         dealers.push(s.dealer);
         s = playHand(everyoneBids(s), random);
      }
      expect(dealers).toEqual([0, 1, 2, 3, 4, 0]);
   });
});

describe('vista del giocatore', () => {
   it('mostra solo la propria mano, mai quelle degli altri né il resto del mazzo', () => {
      const s = everyoneBids(dealt(5, seeded(10)));
      const view = viewFor(s, 2);
      expect(view.hand).toEqual(s.hands[2]);
      expect(view.handSizes).toEqual([7, 7, 7, 7, 7]);

      const json = JSON.stringify(view);
      for (const seat of [0, 1, 3, 4]) {
         for (const card of s.hands[seat]) {
            // una carta di un altro può comparire solo se è pubblica (sul tavolo): qui il tavolo è vuoto
            expect(view.hand.some((c) => c.suit === card.suit && c.value === card.value)).toBe(false);
         }
      }
      expect(json).not.toContain('"hands"');
      expect(json).not.toContain('"rest"');
   });

   it('la presa sul tavolo è visibile a tutti', () => {
      let s = everyoneBids(dealt(4, seeded(11)));
      const card = viewFor(s, 1).playable[0];
      s = play(s, 1, card).state;
      for (const seat of [0, 1, 2, 3]) expect(viewFor(s, seat).trick).toEqual([{ seat: 1, card }]);
   });
});

describe('mossa automatica', () => {
   it('una partita giocata solo con autoAction è sempre valida e arriva in fondo', () => {
      for (const n of [4, 7]) {
         const random = seeded(50 + n);
         let s = startGame(n, { random });
         let guard = 0;
         while (s.phase !== 'finished' && guard++ < 2000) {
            const seat = currentTurn(s);
            const result = applyAction(s, seat, autoAction(s, seat), { random });
            expect(result.error).toBeUndefined();
            s = result.state;
         }
         expect(s.phase).toBe('finished');
         expect(s.history).toHaveLength(14);
      }
   });

   it('da dealer dichiara 1 se lo 0 è vietato', () => {
      let s = dealt(4, seeded(3)); // 7 carte
      s = bid(s, 1, 4).state;
      s = bid(s, 2, 2).state;
      s = bid(s, 3, 1).state; // totale 7: il dealer non può dire 0
      expect(forbiddenBidFor(s, 0)).toBe(0);
      expect(autoAction(s, 0)).toEqual({ type: 'bid', value: 1 });
   });
});

describe('dati per il tavolo', () => {
   it('mazzo rimasto, presa in corso e carta che sta vincendo', () => {
      let s = everyoneBids(dealt(4, seeded(12))); // mazzo da 32: 28 date + briscola
      expect(viewFor(s, 0).deckCount).toBe(32 - 28 - 1);
      expect(viewFor(s, 0).trickNo).toBe(1);
      expect(viewFor(s, 0).winning).toBeNull();

      const first = viewFor(s, 1).playable[0];
      s = play(s, 1, first).state;
      expect(viewFor(s, 3).winning).toBe(1); // l'unica carta sul tavolo vince
   });

   it('a presa chiusa lastTrick ha un numero progressivo e la mano a cui appartiene', () => {
      const random = seeded(13);
      let s = everyoneBids(startGame(4, { random }));
      for (let i = 0; i < 8; i++) {
         const seat = currentTurn(s);
         s = play(s, seat, viewFor(s, seat).playable[0]).state;
         if (s.phase === 'collecting') s = applyAction(s, currentTurn(s), { type: 'collect' }).state;
      }
      expect(s.lastTrick.n).toBe(2);
      expect(s.lastTrick.handIndex).toBe(0);
      expect(viewFor(s, 0).trickNo).toBe(3);
   });
});

describe('mescolare e dare le carte', () => {
   it('finché il dealer non dà le carte nessuno vede mani né briscola, e il turno è del dealer', () => {
      const s = startGame(5, { random: seeded(20) });
      expect(currentTurn(s)).toBe(s.dealer);
      for (let seat = 0; seat < 5; seat++) {
         const view = viewFor(s, seat);
         expect(view.phase).toBe('dealing');
         expect(view.hand).toEqual([]);
         expect(view.trump).toBeNull();
         expect(view.handSizes).toEqual([0, 0, 0, 0, 0]);
         expect(view.deckCount).toBe(36); // il mazzo da 36, ancora intero
      }
   });

   it('solo il dealer può dare le carte; poi si dichiara e le carte si vedono', () => {
      const s = startGame(4, { random: seeded(21) });
      for (const seat of [1, 2, 3]) expect(applyAction(s, seat, { type: 'deal' }).error).toMatch(/turno/);
      expect(bid(s, 1, 1).error).toBeTruthy(); // non si dichiara prima

      const dealtState = applyAction(s, s.dealer, { type: 'deal' }).state;
      expect(dealtState.phase).toBe('bidding');
      const view = viewFor(dealtState, 2);
      expect(view.hand).toHaveLength(7);
      expect(view.trump).not.toBeNull();
      expect(view.deckCount).toBe(32 - 28 - 1);
   });

   it('dare le carte due volte non è possibile', () => {
      const s = dealt(4, seeded(22));
      expect(applyAction(s, s.dealer, { type: 'deal' }).error).toBeTruthy();
   });

   it('autoAction dà le carte se il dealer lascia scadere il tempo', () => {
      const s = startGame(4, { random: seeded(23) });
      expect(autoAction(s, s.dealer)).toEqual({ type: 'deal' });
   });

   it('a ogni mano nuova si torna a mescolare e il dealer passa al giocatore dopo', () => {
      const random = seeded(24);
      let s = playHand(everyoneBids(startGame(4, { random })), random);
      expect(s.phase).toBe('dealing');
      expect(s.dealer).toBe(1);
      expect(currentTurn(s)).toBe(1);
      expect(viewFor(s, 0).hand).toEqual([]);
   });
});

describe('raccogliere la presa', () => {
   it('non si raccoglie se la presa non è completa', () => {
      const s = everyoneBids(dealt(4, seeded(30)));
      expect(applyAction(s, currentTurn(s), { type: 'collect' }).error).toBeTruthy();
   });

   it("l'ultima presa della mano si chiude solo quando viene raccolta, poi si torna a mescolare", () => {
      const random = seeded(31);
      let s = everyoneBids(startGame(4, { random }));
      // si gioca e si raccoglie fino all'ultima presa, che resta da raccogliere
      while (s.hands.flat().length > 0) {
         const seat = currentTurn(s);
         s = applyAction(s, seat, { type: 'play', card: viewFor(s, seat).playable[0] }, { random }).state;
         if (s.phase === 'collecting' && s.hands.flat().length > 0) {
            s = applyAction(s, currentTurn(s), { type: 'collect' }, { random }).state;
         }
      }
      expect(s.phase).toBe('collecting');
      expect(s.hands.flat()).toHaveLength(0); // tutte le carte giocate
      expect(s.history).toHaveLength(0); // la mano non è ancora chiusa: i punti non sono assegnati
      expect(viewFor(s, 0).trick).toHaveLength(4);

      s = applyAction(s, currentTurn(s), { type: 'collect' }, { random }).state;
      expect(s.phase).toBe('dealing');
      expect(s.history).toHaveLength(1);
      expect(s.lastTrick.plays).toHaveLength(4);
   });

   it('autoAction raccoglie al posto di chi lascia scadere il tempo', () => {
      let s = everyoneBids(dealt(4, seeded(32)));
      for (let i = 0; i < 4; i++) {
         const seat = currentTurn(s);
         s = play(s, seat, viewFor(s, seat).playable[0]).state;
      }
      expect(autoAction(s, currentTurn(s))).toEqual({ type: 'collect' });
   });
});

describe('estrazione del dealer', () => {
   it('il dealer è chi pesca la carta più alta; le carte sono tutte diverse', () => {
      for (let seed = 1; seed <= 40; seed++) {
         const { cards, dealer } = drawDealer(5, seeded(seed));
         expect(cards).toHaveLength(5);
         expect(new Set(cards.map((c) => c.value + c.suit)).size).toBe(5);
         const rankOf = (c) => ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].indexOf(c.value);
         const best = Math.max(...cards.map(rankOf));
         expect(rankOf(cards[dealer])).toBe(best); // nessuna carta con valore più alto
      }
   });

   it('a parità della carta più alta ripescano solo i pari, finché uno vince; il seme non conta', () => {
      let withTie = 0;
      let doubleTie = 0;
      for (let seed = 1; seed <= 3000; seed++) {
         const draw = drawDealer(7, seeded(seed));
         let contenders = draw.cards.map((card, seat) => ({ seat, card }));
         for (const round of draw.rounds) {
            const top = Math.max(...contenders.map((p) => cardRank(p.card)));
            const tied = contenders.filter((p) => cardRank(p.card) === top).map((p) => p.seat);
            expect(tied.length).toBeGreaterThan(1); // si ripesca solo se c'è parità
            expect(round.map((p) => p.seat)).toEqual(tied); // e ripescano solo i pari
            contenders = round;
         }
         const top = Math.max(...contenders.map((p) => cardRank(p.card)));
         const winners = contenders.filter((p) => cardRank(p.card) === top);
         expect(winners).toHaveLength(1);
         expect(draw.dealer).toBe(winners[0].seat);
         if (draw.rounds.length) withTie++;
         if (draw.rounds.length > 1) doubleTie++;
         const steps = drawSteps(draw);
         expect(steps).toHaveLength(7 + draw.rounds.flat().length);
         expect(steps.slice(0, 7).every((s, i) => s.seat === i && s.round === 0)).toBe(true);
      }
      expect(withTie).toBeGreaterThan(0);
      expect(doubleTie).toBeGreaterThan(0);
   });

   it('nello spareggio le carte sono diverse da quelle già pescate', () => {
      for (let seed = 1; seed <= 2000; seed++) {
         const draw = drawDealer(5, seeded(seed));
         const all = drawSteps(draw).map((s) => s.card.value + s.card.suit);
         expect(new Set(all).size).toBe(all.length);
      }
   });

   it('estraendo a sorte, ogni posto può diventare dealer', () => {
      const seen = new Set();
      for (let seed = 1; seed <= 200 && seen.size < 6; seed++) seen.add(drawDealer(6, seeded(seed * 7)).dealer);
      expect(seen.size).toBe(6);
   });

   it('startGame senza firstDealer estrae il dealer e la prima mano parte da lui', () => {
      const s = startGameDrawn(5, { random: seeded(11) });
      expect(s.draw.cards).toHaveLength(5);
      expect(s.dealer).toBe(s.draw.dealer);
      expect(s.firstDealer).toBe(s.draw.dealer);
      expect(currentTurn(s)).toBe(s.dealer); // tocca a lui dare le carte
   });

   it("con firstDealer esplicito non c'è estrazione", () => {
      const s = startGame(4, { random: seeded(12) });
      expect(s.draw).toBeNull();
      expect(s.dealer).toBe(0);
   });

   it("l'estrazione è pubblica fino a che il dealer dà le carte, poi sparisce", () => {
      const s = startGameDrawn(4, { random: seeded(13) });
      for (let seat = 0; seat < 4; seat++) expect(viewFor(s, seat).draw).toEqual(s.draw);
      const after = applyAction(s, s.dealer, { type: 'deal' }).state;
      expect(viewFor(after, 0).draw).toBeNull();
   });

   it('le mani dopo la prima ruotano dal dealer estratto', () => {
      const random = seeded(14);
      let s = startGameDrawn(4, { random });
      const first = s.dealer;
      s = playHand(everyoneBids(s), random);
      expect(s.dealer).toBe((first + 1) % 4);
   });
});

describe('cambiare la dichiarazione', () => {
   // dealer 0: dichiarano nell'ordine 1, 2, 3, 0
   const afterTwoBids = () => {
      let s = dealt(4, seeded(40));
      s = bid(s, 1, 2).state;
      s = bid(s, 2, 1).state;
      return s;
   };

   it("solo l'ultimo che ha dichiarato può cambiare, finché il prossimo non dichiara", () => {
      const s = afterTwoBids(); // ha dichiarato 1 e 2; ora tocca a 3
      expect(changeableBidder(s)).toBe(2);
      expect(viewFor(s, 2).canChangeBid).toBe(true);
      expect(viewFor(s, 1).canChangeBid).toBe(false); // il posto 1 ha già il giocatore dopo di sé che ha dichiarato
      expect(viewFor(s, 3).canChangeBid).toBe(false);

      const changed = bid(s, 2, 3);
      expect(changed.state.bids[2]).toBe(3);
      expect(currentTurn(changed.state)).toBe(3); // il turno non cambia
   });

   it('chi ha già un giocatore dopo di sé che ha dichiarato non può più cambiare', () => {
      const s = afterTwoBids();
      expect(bid(s, 1, 0).error).toMatch(/turno/);
   });

   it('appena dichiara il giocatore dopo, il precedente non può più cambiare', () => {
      let s = afterTwoBids();
      s = bid(s, 3, 1).state; // ora ha dichiarato anche il 3
      expect(changeableBidder(s)).toBe(3);
      expect(bid(s, 2, 0).error).toMatch(/turno/);
   });

   it('nessuno può cambiare prima che qualcuno abbia dichiarato, né a dichiarazioni finite', () => {
      let s = dealt(4, seeded(41));
      expect(changeableBidder(s)).toBeNull();
      s = bid(s, 1, 1).state;
      s = bid(s, 2, 1).state;
      s = bid(s, 3, 1).state;
      s = bid(s, 0, 3).state; // il dealer chiude le dichiarazioni
      expect(s.phase).toBe('playing');
      expect(changeableBidder(s)).toBeNull();
      expect(viewFor(s, 0).canChangeBid).toBe(false);
   });

   it('il dealer non può cambiare: la sua dichiarazione chiude le dichiarazioni', () => {
      let s = dealt(4, seeded(42));
      s = bid(s, 1, 1).state;
      s = bid(s, 2, 1).state;
      s = bid(s, 3, 1).state;
      expect(changeableBidder(s)).toBe(3); // tocca al dealer: può cambiare il 3, non lui
      expect(viewFor(s, 0).canChangeBid).toBe(false);
   });

   it('rifiuta valori non validi e la stessa dichiarazione', () => {
      const s = afterTwoBids();
      expect(bid(s, 2, 99).error).toMatch(/non valida/);
      expect(bid(s, 2, -1).error).toMatch(/non valida/);
      expect(bid(s, 2, 1).error).toMatch(/già/); // era 1
   });

   it('cambiare cambia il numero vietato al dealer', () => {
      let s = dealt(4, seeded(43)); // 7 carte
      s = bid(s, 1, 2).state;
      s = bid(s, 2, 2).state;
      s = bid(s, 3, 1).state; // totale 5: al dealer è vietato il 2
      expect(forbiddenBidFor(s, 0)).toBe(2);
      s = bid(s, 3, 3).state; // il 3 cambia idea: totale 7, ora è vietato lo 0
      expect(forbiddenBidFor(s, 0)).toBe(0);
   });
});

describe('vista dello spettatore', () => {
   it('vede solo ciò che è pubblico: nessuna mano, nessuna azione', () => {
      let s = everyoneBids(dealt(4, seeded(60)));
      s = play(s, currentTurn(s), viewFor(s, currentTurn(s)).playable[0]).state;
      const v = viewFor(s, -1);
      expect(v.spectator).toBe(true);
      expect(v.seat).toBe(-1);
      expect(v.pov).toBe(0);
      expect(v.hand).toEqual([]);
      expect(v.playable).toEqual([]);
      expect(v.forbiddenBid).toBeNull();
      expect(v.canChangeBid).toBe(false);
      // pubblico: dichiarazioni, presa sul tavolo, briscola, turno
      expect(v.bids).toEqual(s.bids);
      expect(v.trick).toHaveLength(1);
      expect(v.trump).toEqual(s.trump);
      expect(v.turn).toBe(currentTurn(s));
   });

   it('non rivela le mani di nessuno, nemmeno a mano distribuita', () => {
      const s = everyoneBids(dealt(5, seeded(61)));
      const json = JSON.stringify(viewFor(s, -1));
      for (const hand of s.hands) {
         for (const c of hand) expect(json).not.toContain(`"suit":"${c.suit}","value":"${c.value}"`);
      }
   });

   it('i giocatori hanno posto e pov coincidenti, e non sono spettatori', () => {
      const s = everyoneBids(dealt(4, seeded(62)));
      const v = viewFor(s, 2);
      expect(v.spectator).toBe(false);
      expect(v.pov).toBe(2);
      expect(v.seat).toBe(2);
   });

   it('senza permesso `hands` non esiste nella vista, nemmeno per chi gioca', () => {
      const s = everyoneBids(dealt(4, seeded(64)));
      expect(viewFor(s, -1).hands).toBeUndefined();
      expect(viewFor(s, -1, { reveal: false }).hands).toBeUndefined();
      expect(viewFor(s, 1).hands).toBeUndefined();
      expect(viewFor(s, 1, { reveal: true }).hands).toBeUndefined(); // il permesso vale solo per chi guarda
   });

   it('con il permesso dell’host lo spettatore vede le mani di tutti, ma non durante la mescolata', () => {
      const s = everyoneBids(dealt(4, seeded(65)));
      const v = viewFor(s, -1, { reveal: true });
      expect(v.hands).toEqual(s.hands);
      expect(v.hand).toEqual([]); // non è la sua mano: lo spettatore non gioca
      const shuffling = startGame(4, { random: seeded(66) });
      expect(viewFor(shuffling, -1, { reveal: true }).hands).toBeUndefined();
   });

   it('durante la mescolata nemmeno lo spettatore vede carte o briscola', () => {
      const s = startGame(4, { random: seeded(63) });
      const v = viewFor(s, -1);
      expect(v.trump).toBeNull();
      expect(v.hand).toEqual([]);
      expect(v.handSizes).toEqual([0, 0, 0, 0]);
   });
});

describe('il tavolo prima della prima mano', () => {
   it('si parte da un tavolo vuoto: niente carte, niente dealer, nessuna azione', () => {
      const s = setupGame(5);
      expect(s.phase).toBe('setup');
      const v = viewFor(s, 2);
      expect(v.phase).toBe('setup');
      expect(v.dealer).toBe(-1);
      expect(v.draw).toBeNull();
      expect(v.hand).toEqual([]);
      expect(v.trump).toBeNull();
      expect(v.handSizes).toEqual([0, 0, 0, 0, 0]);
      expect(currentTurn(s)).toBeNull();
      expect(applyAction(s, 0, { type: ACTIONS.DEAL }).error).toBeDefined();
      expect(() => setupGame(3)).toThrow();
      expect(() => setupGame(8)).toThrow();
   });

   it("l'estrazione dà a ognuno una carta diversa e il dealer è chi ha la più alta", () => {
      const { state } = drawForSetup(setupGame(6), seeded(70));
      expect(state.draw.cards).toHaveLength(6);
      const keys = state.draw.cards.map((c) => c.suit + c.value);
      expect(new Set(keys).size).toBe(6);
      const best = Math.max(...state.draw.cards.map(cardRank));
      expect(cardRank(state.draw.cards[state.draw.dealer])).toBe(best);
      expect(state.dealer).toBe(state.draw.dealer);
      expect(viewFor(state, 0).draw).toEqual(state.draw); // pubblica: la vedono tutti
      expect(viewFor(state, -1).draw).toEqual(state.draw); // anche chi guarda
   });

   it('si può estrarre di nuovo: key cresce e il dealer può cambiare', () => {
      let s = setupGame(4);
      const dealers = new Set();
      const random = seeded(71);
      for (let i = 1; i <= 12; i++) {
         s = drawForSetup(s, random).state;
         expect(s.draw.key).toBe(i);
         dealers.add(s.draw.dealer);
      }
      expect(dealers.size).toBeGreaterThan(1);
   });

   it("senza estrazione non si comincia; con l'estrazione la prima mano parte dal dealer estratto", () => {
      const s = setupGame(4);
      expect(beginGame(s, seeded(72)).error).toMatch(/estrai/);
      const drawn = drawForSetup(s, seeded(73)).state;
      const { state } = beginGame(drawn, seeded(74));
      expect(state.phase).toBe('dealing');
      expect(state.dealer).toBe(drawn.draw.dealer);
      expect(state.handIndex).toBe(0);
      expect(state.hands.every((h) => h.length === 7)).toBe(true);
      expect(currentTurn(state)).toBe(drawn.draw.dealer); // tocca al dealer mescolare e dare
      expect(viewFor(state, 0).draw).toBeNull(); // l'estrazione finisce con l'inizio della mano
   });

   it('estrarre o cominciare a mano iniziata è rifiutato', () => {
      const started = beginGame(drawForSetup(setupGame(4), seeded(75)).state, seeded(76)).state;
      expect(drawForSetup(started, seeded(77)).error).toBeDefined();
      expect(beginGame(started, seeded(78)).error).toBeDefined();
   });

   it("al tavolo non si vede nessuna mano nemmeno con il permesso dell'host", () => {
      const v = viewFor(setupGame(4), -1, { reveal: true });
      expect(v.hands).toEqual([[], [], [], []]);
   });
});
