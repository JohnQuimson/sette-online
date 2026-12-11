// Macchina a stati della partita (vedi REGOLE.md). Funzioni pure: nessuna rete, nessun salvataggio.
//
//   startGame(playerCount)            → stato iniziale (prima mano già distribuita, si dichiara)
//   applyAction(state, seat, action)  → { state } oppure { error }
//   viewFor(state, seat)              → ciò che quel giocatore può vedere (mai le carte degli altri)
//
// Lo stato completo resta sul server. Ai giocatori si manda solo viewFor().
//
// Fasi: 'dealing' (il dealer mescola e dà le carte) → 'bidding' (dichiarazioni) → 'playing' (prese) → di nuovo
// 'collecting' (tutti hanno giocato: la presa resta sul tavolo finché chi l'ha vinta non la raccoglie) → di nuovo
// 'playing', oppure 'dealing' con la mano dopo, oppure 'finished'. Le carte sono già mescolate e assegnate in 'dealing', ma nessuno
// le vede finché il dealer non esegue l'azione 'deal'.
// Dopo l'ultima presa di una mano i punti sono assegnati subito e la nuova mano è già distribuita:
// `lastHand` conserva il riepilogo della mano appena chiusa, `lastTrick` l'ultima presa.

import { HANDS, VALUES, createDeck, MIN_PLAYERS, MAX_PLAYERS } from './cards.js';
import {
   nextSeat,
   dealerOf,
   bidOrder,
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

export const ACTIONS = { DEAL: 'deal', BID: 'bid', PLAY: 'play', COLLECT: 'collect' };

const sum = (list) => list.reduce((a, b) => a + b, 0);
const sameCard = (a, b) => a.suit === b.suit && a.value === b.value;

// ---------- Creazione ----------

// Il dealer della prima mano si estrae: ognuno pesca una carta scoperta dal mazzo mescolato e dà le carte chi ha la
// più alta (conta solo il valore). Se la più alta è pari tra due o più giocatori, **solo loro** ripescano una carta
// ciascuno (spareggio) e vince la più alta; se sono di nuovo pari si ripete, finché ne resta uno. Le carte sono pubbliche.

/** Valore di una carta nell'estrazione: 2 il più basso, A il più alto. Il seme non conta. */
export const cardRank = (card) => VALUES.indexOf(card.value);

/**
 * Estrae il dealer: { cards, rounds, dealer }.
 * `cards`: la carta pescata da ogni posto (primo giro); `rounds`: gli spareggi, ognuno [{ seat, card }] solo per chi era
 * pari (vuoto se non serve); `dealer`: chi vince.
 */
export function drawDealer(playerCount, random = Math.random) {
   let deck = shuffle(createDeck(playerCount), random);
   let next = playerCount;
   const cards = deck.slice(0, playerCount);
   const rounds = [];
   let contenders = cards.map((card, seat) => ({ seat, card }));
   for (;;) {
      const top = Math.max(...contenders.map((p) => cardRank(p.card)));
      const tied = contenders.filter((p) => cardRank(p.card) === top);
      if (tied.length === 1) return { cards, rounds, dealer: tied[0].seat };
      if (next + tied.length > deck.length) {
         // il mazzo è finito (quasi impossibile): se ne mescola uno nuovo
         deck = shuffle(createDeck(playerCount), random);
         next = 0;
      }
      contenders = tied.map((p) => ({ seat: p.seat, card: deck[next++] }));
      rounds.push(contenders);
   }
}

/**
 * L'estrazione come sequenza di carte da girare, nell'ordine: prima una per posto, poi gli spareggi.
 * Ogni passo è { seat, card, round } (round 0 = primo giro). Serve all'app per mostrarla una carta alla volta.
 */
export function drawSteps(draw) {
   if (!draw) return [];
   return [
      ...draw.cards.map((card, seat) => ({ seat, card, round: 0 })),
      ...(draw.rounds ?? []).flatMap((round, i) => round.map((p) => ({ ...p, round: i + 1 }))),
   ];
}

/**
 * Nuova partita. Senza `firstDealer` il dealer della prima mano viene estratto (vedi drawDealer);
 * con `firstDealer` (di solito nei test) è quello indicato.
 */
export function startGame(playerCount, { firstDealer, random = Math.random } = {}) {
   if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
      throw new Error(`Servono da ${MIN_PLAYERS} a ${MAX_PLAYERS} giocatori`);
   }
   const draw = firstDealer === undefined ? drawDealer(playerCount, random) : null;
   return dealHand(
      {
         playerCount,
         firstDealer: draw ? draw.dealer : firstDealer,
         draw, // l'estrazione del dealer: { cards, rounds, dealer }, oppure null
         handIndex: 0,
         totals: Array(playerCount).fill(0),
         history: [], // un elemento per mano chiusa: { bids, taken, points }
         lastHand: null,
         lastTrick: null, // { n, handIndex, plays, winner } — n cresce a ogni presa chiusa, serve all'app per animarla
         trickCount: 0,
      },
      random,
   );
}

// ---------- Il tavolo prima della prima mano ('setup') ----------

// Appena l'host avvia la partita tutti si siedono al tavolo (fase 'setup'): qui l'host può mescolare i posti a sedere
// e poi estrarre il dealer, che si può ripetere. L'estrazione blocca i posti. Con `beginGame` parte la prima mano.

/** La partita al tavolo, prima di qualsiasi mano: nessuna carta, nessun dealer, nessuna azione dei giocatori. */
export function setupGame(playerCount) {
   if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
      throw new Error(`Servono da ${MIN_PLAYERS} a ${MAX_PLAYERS} giocatori`);
   }
   return {
      phase: 'setup',
      playerCount,
      draw: null, // l'estrazione del dealer: { cards, rounds, dealer, key }; key cresce a ogni estrazione
      drawCount: 0,
      firstDealer: null,
      handIndex: 0,
      cards: HANDS[0],
      dealer: -1, // finché non si estrae nessuno è dealer
      trump: null,
      deckCount: 0,
      hands: Array.from({ length: playerCount }, () => []),
      bids: Array(playerCount).fill(null),
      taken: Array(playerCount).fill(0),
      trick: [],
      leader: 0,
      totals: Array(playerCount).fill(0),
      history: [],
      lastHand: null,
      lastTrick: null,
      trickCount: 0,
   };
}

/** L'host estrae (o ri-estrae) il dealer. Le carte pescate sono pubbliche. */
export function drawForSetup(state, random = Math.random) {
   if (state.phase !== 'setup') return { error: 'Il dealer si estrae prima della prima mano.' };
   const draw = { ...drawDealer(state.playerCount, random), key: state.drawCount + 1 };
   return { state: { ...state, draw, drawCount: draw.key, dealer: draw.dealer } };
}

/** Comincia la prima mano dal dealer estratto: lui mescola e dà le carte. */
export function beginGame(state, random = Math.random) {
   if (state.phase !== 'setup') return { error: 'La partita è già cominciata.' };
   if (!state.draw) return { error: 'Prima estrai il dealer.' };
   return { state: dealHand({ ...state, firstDealer: state.draw.dealer, draw: null }, random) };
}

/** Prepara la mano `state.handIndex`: mazzo mescolato e carte assegnate, in attesa che il dealer le dia. */
function dealHand(state, random) {
   const { playerCount, handIndex } = state;
   const cards = HANDS[handIndex];
   const dealer = dealerOf(state.firstDealer, handIndex, playerCount);
   const { hands, trump, rest } = deal(shuffle(createDeck(playerCount), random), playerCount, dealer, cards);
   return {
      ...state,
      phase: 'dealing',
      cards,
      dealer,
      trump,
      deckCount: rest.length, // carte rimaste coperte nel mazzo (solo il numero: le carte non servono più)
      hands,
      bids: Array(playerCount).fill(null),
      taken: Array(playerCount).fill(0),
      trick: [], // carte sul tavolo, nell'ordine di gioco: [{ seat, card }]
      played: [], // carte già uscite nelle prese chiuse di questa mano (pubbliche: le hanno viste tutti)
      tricksPlayed: [], // le prese chiuse di questa mano, chi ha giocato cosa: [[{ seat, card }, …], …] (pubblico)
      leader: nextSeat(dealer, playerCount), // chi apre la presa in corso
   };
}

// ---------- Turni ----------

/** Di chi è il turno adesso (null a partita finita). */
export function currentTurn(state) {
   if (state.phase === 'dealing') return state.dealer;
   if (state.phase === 'bidding') {
      const order = bidOrder(state.dealer, state.playerCount);
      return order.find((seat) => state.bids[seat] === null) ?? null;
   }
   if (state.phase === 'playing') return (state.leader + state.trick.length) % state.playerCount;
   // presa completa sul tavolo: tocca a chi l'ha vinta raccoglierla
   if (state.phase === 'collecting') return trickWinner(state.trick, state.trump.suit);
   return null;
}

/**
 * Chi può ancora cambiare la sua dichiarazione: l'ultimo che ha dichiarato, finché chi viene dopo di lui non ha
 * dichiarato a sua volta. (Il dealer dichiara per ultimo: la sua chiude le dichiarazioni, non si cambia.)
 */
export function changeableBidder(state) {
   if (state.phase !== 'bidding') return null;
   const order = bidOrder(state.dealer, state.playerCount);
   const next = order.findIndex((seat) => state.bids[seat] === null); // chi deve dichiarare adesso
   return next > 0 ? order[next - 1] : null;
}

/** Numero vietato al dealer, se tocca a lui dichiarare (altrimenti null). */
export function forbiddenBidFor(state, seat) {
   if (state.phase !== 'bidding' || seat !== state.dealer || currentTurn(state) !== seat) return null;
   return forbiddenDealerBid(state.cards, sum(state.bids.filter((b) => b !== null)));
}

// ---------- Azioni ----------

/**
 * Applica un'azione di un giocatore. Non modifica `state`.
 * @param {{type:'bid', value:number}|{type:'play', card:{suit:string,value:string}}} action
 * @returns {{ state: object } | { error: string }}
 */
export function applyAction(state, seat, action, { random = Math.random } = {}) {
   if (state.phase === 'finished') return { error: 'La partita è finita.' };
   if (!action || typeof action !== 'object') return { error: 'Azione non valida.' };
   // chi ha appena dichiarato può cambiare idea finché il giocatore dopo di lui non dichiara
   if (action.type === ACTIONS.BID && seat === changeableBidder(state)) return changeBid(state, seat, action.value);
   if (currentTurn(state) !== seat) return { error: 'Non è il tuo turno.' };

   if (action.type === ACTIONS.DEAL) return { state: { ...state, phase: 'bidding' } };
   if (action.type === ACTIONS.BID) return bid(state, seat, action.value);
   if (action.type === ACTIONS.PLAY) return play(state, seat, action.card, random);
   if (action.type === ACTIONS.COLLECT) return collect(state, random);
   return { error: 'Azione non valida.' };
}

function bid(state, seat, value) {
   if (state.phase !== 'bidding') return { error: 'Ora non si dichiara.' };
   const isDealer = seat === state.dealer;
   const othersTotal = sum(state.bids.filter((b) => b !== null));
   if (!isValidBid(value, state.cards, { isDealer, othersTotal })) {
      return {
         error:
            isDealer && Number.isInteger(value) && value >= 0 && value <= state.cards
               ? `Da dealer non puoi dichiarare ${value}.`
               : 'Dichiarazione non valida.',
      };
   }

   const bids = [...state.bids];
   bids[seat] = value;
   const everyoneBid = bids.every((b) => b !== null);
   return { state: { ...state, bids, phase: everyoneBid ? 'playing' : 'bidding' } };
}

function changeBid(state, seat, value) {
   if (!isValidBid(value, state.cards)) return { error: 'Dichiarazione non valida.' };
   if (value === state.bids[seat]) return { error: `Hai già dichiarato ${value}.` };
   const bids = [...state.bids];
   bids[seat] = value;
   return { state: { ...state, bids } };
}

function play(state, seat, card, random) {
   if (state.phase !== 'playing') return { error: 'Ora non si gioca.' };
   if (!card || typeof card.suit !== 'string' || typeof card.value !== 'string') return { error: 'Carta non valida.' };

   const hand = state.hands[seat];
   const owned = hand.find((c) => sameCard(c, card));
   if (!owned) return { error: 'Non hai questa carta.' };
   const leadSuit = state.trick[0]?.card.suit;
   if (!canPlay(hand, owned, leadSuit)) return { error: 'Devi rispondere al seme.' };

   const hands = state.hands.map((h, s) => (s === seat ? h.filter((c) => c !== owned) : h));
   const trick = [...state.trick, { seat, card: owned }];
   const next = { ...state, hands, trick };

   if (trick.length < state.playerCount) return { state: next };
   // l'ultima carta è sul tavolo: la presa resta lì finché chi ha vinto non la raccoglie
   return { state: { ...next, phase: 'collecting' } };
}

function collect(state, random) {
   if (state.phase !== 'collecting') return { error: 'Non c’è niente da raccogliere.' };
   return { state: closeTrick(state, random) };
}

/** Chi ha vinto raccoglie: assegna la presa e, se le carte sono finite, chiude la mano. */
function closeTrick(state, random) {
   const winner = trickWinner(state.trick, state.trump.suit);
   const taken = state.taken.map((n, seat) => (seat === winner ? n + 1 : n));
   const closed = {
      ...state,
      phase: 'playing',
      taken,
      leader: winner,
      trick: [],
      played: [...(state.played ?? []), ...state.trick.map((p) => p.card)],
      tricksPlayed: [...(state.tricksPlayed ?? []), state.trick],
      trickCount: state.trickCount + 1,
      lastTrick: { n: state.trickCount + 1, handIndex: state.handIndex, plays: state.trick, winner },
   };
   return state.hands[0].length > 0 ? closed : closeHand(closed, random);
}

function closeHand(state, random) {
   const points = state.bids.map((b, seat) => handScore(b, state.taken[seat]));
   const summary = { handIndex: state.handIndex, bids: state.bids, taken: state.taken, points };
   const closed = {
      ...state,
      totals: state.totals.map((t, seat) => t + points[seat]),
      history: [...state.history, summary],
      lastHand: summary,
   };

   if (state.handIndex + 1 >= HANDS.length) {
      return { ...closed, phase: 'finished', hands: closed.hands.map(() => []), trump: null, deckCount: 0 };
   }
   return dealHand({ ...closed, handIndex: state.handIndex + 1 }, random);
}

// ---------- Mossa automatica (timer scaduto) ----------

/**
 * Cosa fa il server al posto di chi lascia scadere il tempo: dichiara 0 (o 1 se 0 è vietato) oppure
 * gioca la carta ammessa più bassa, preferendo non sprecare la briscola.
 */
export function autoAction(state, seat) {
   if (state.phase === 'dealing') return { type: ACTIONS.DEAL };
   if (state.phase === 'collecting') return { type: ACTIONS.COLLECT };
   if (state.phase === 'bidding') {
      return { type: ACTIONS.BID, value: forbiddenBidFor(state, seat) === 0 ? 1 : 0 };
   }
   const playable = playableCards(state.hands[seat], state.trick[0]?.card.suit);
   const cost = (c) => (c.suit === state.trump.suit ? 100 : 0) + VALUES.indexOf(c.value);
   return { type: ACTIONS.PLAY, card: [...playable].sort((a, b) => cost(a) - cost(b))[0] };
}

// ---------- Cosa vede ciascun giocatore ----------

/**
 * Vista per il posto `seat`: tutto ciò che è pubblico al tavolo più le sue carte. Con `seat = -1` è la vista di chi
 * guarda senza giocare: solo ciò che è pubblico.
 * Mai le mani degli altri e mai il resto del mazzo.
 * Eccezione: uno spettatore autorizzato dall'host (`options.reveal`, solo con `seat = -1`) riceve in `hands` le mani
 * di tutti. Per tutti gli altri `hands` non c'è.
 */
export function viewFor(state, seat, options = {}) {
   const turn = currentTurn(state);
   const myTurn = turn === seat;
   // Finché il dealer non ha dato le carte nessuno le vede, nemmeno la briscola
   const dealing = state.phase === 'dealing';
   const hand = dealing ? [] : (state.hands[seat] ?? []);
   const leadSuit = state.trick[0]?.card.suit;

   return {
      phase: state.phase,
      playerCount: state.playerCount,
      handIndex: state.handIndex,
      handsTotal: HANDS.length,
      cards: state.cards,
      dealer: state.dealer,
      trump: dealing ? null : state.trump,
      // mazzo intero mentre si mescola, poi solo le carte rimaste dopo aver dato e scoperto la briscola
      // l'estrazione del dealer: si vede al tavolo finché la prima mano non comincia
      draw: state.draw && (state.phase === 'setup' || (state.handIndex === 0 && dealing)) ? state.draw : null,
      // puoi ancora cambiare la tua dichiarazione (il giocatore dopo di te non ha ancora dichiarato)
      canChangeBid: changeableBidder(state) === seat,
      deckCount: dealing ? (state.deckCount ?? 0) + state.playerCount * state.cards + 1 : (state.deckCount ?? 0),
      turn,
      seat, // il tuo posto; -1 se stai solo guardando (vedi viewFor(state, -1))
      spectator: seat < 0, // stai guardando senza giocare: nessuna mano, nessuna azione
      pov: seat < 0 ? 0 : seat, // il posto che sta in basso al tavolo (chi guarda vede dal posto 0)
      hand,
      playable: state.phase === 'playing' && myTurn ? playableCards(hand, leadSuit) : [],
      forbiddenBid: forbiddenBidFor(state, seat),
      bids: state.bids,
      taken: state.taken,
      handSizes: state.hands.map((h) => (dealing ? 0 : h.length)),
      // solo per chi guarda con il permesso dell'host; per tutti gli altri la chiave non esiste proprio
      ...(seat < 0 && options.reveal === true && !dealing ? { hands: state.hands } : {}),
      trick: state.trick,
      // carte già uscite nelle prese chiuse di questa mano: le ha viste tutto il tavolo (serve ai bot per "ricordare")
      played: state.played ?? [],
      // le stesse prese, con chi ha giocato cosa: dice anche chi ha "tagliato" un seme, cioè non ce l'ha più
      tricks: state.tricksPlayed ?? [],
      trickNo: state.phase === 'finished' ? null : state.taken.reduce((a, b) => a + b, 0) + 1, // presa in corso (1-based)
      winning: state.trick.length ? trickWinner(state.trick, state.trump.suit) : null, // chi sta vincendo ora
      lastTrick: state.lastTrick,
      lastHand: state.lastHand,
      totals: state.totals,
      history: state.history,
      ranking: state.phase === 'finished' ? ranking(state.totals) : null,
   };
}
