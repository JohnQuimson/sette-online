// Il cervello del bot forte: simula la mano molte volte e sceglie la mossa che porta più spesso a chiudere ESATTAMENTE
// con le prese dichiarate (che è ciò che dà i punti: 10 + prese; altrimenti 1 punto a presa).
//
// Non bara: parte solo da `viewFor(state, posto)` (le sue carte, la briscola, le prese già uscite con chi ha giocato cosa,
// le dichiarazioni di tutti). Le carte degli altri le "ipotizza":
//   1. prende le carte che non ha visto (mazzo meno le sue, la briscola e quelle già uscite);
//   2. le distribuisce a caso agli altri giocatori, rispettando ciò che sa: chi non ha risposto al seme di una presa
//      non ha più quel seme; e preferendo le mani coerenti con le dichiarazioni già fatte (chi ha detto 0 ha carte basse);
//   3. per ogni mossa possibile fa giocare tutti fino a fine mano e conta i punti che farebbe;
//   4. gioca la mossa che in media rende di più. (Si chiama "Monte Carlo a informazione perfetta".)
// Nelle simulazioni tutti giocano con una strategia a regole semplice ma sensata (`pickCard`).
//
// Le carte qui sono numeri interi (seme * 13 + posto nel valore): le simulazioni sono molte e devono essere veloci.

import { VALUES, SUITS, createDeck } from './cards.js';
import { handScore } from './rules.js';

/** Quante mani ipotetiche provare. Più sono, più è preciso e più costa (una simulazione è circa 0,05 ms). */
export const MC = {
   worldsBid: 300, // per scegliere la dichiarazione
   worldsPlay: 220, // per scegliere la carta
   oversample: 2, // si generano il doppio delle mani e si tengono le più coerenti con le dichiarazioni degli altri
   bidSigma: 1.0, // quanto una dichiarazione altrui "pesa" nello scegliere le mani ipotetiche (in prese)
   oppBidNoise: 0.55, // quanto sbagliano gli avversari che devono ancora dichiarare, nelle simulazioni
   oracle: 3, // nelle simulazioni, con questo numero di carte o meno il bot prova ogni sua carta (0 = mai)
};

// ---------- carte come numeri ----------

const R = VALUES.length; // 13 valori
const SUIT_INDEX = Object.fromEntries(SUITS.map((s, i) => [s, i]));
const toInt = (card) => SUIT_INDEX[card.suit] * R + VALUES.indexOf(card.value);
const suitOf = (c) => Math.floor(c / R);
const rankOf = (c) => c % R;
const Q_RANK = VALUES.indexOf('Q');
const K_RANK = VALUES.indexOf('K');

const deckCache = new Map();
/** Le carte del mazzo per `n` giocatori, come numeri, e una tabella "c'è / non c'è". */
function deckInfo(n) {
   if (!deckCache.has(n)) {
      const cards = createDeck(n).map(toInt);
      const mask = new Uint8Array(SUITS.length * R);
      for (const c of cards) mask[c] = 1;
      deckCache.set(n, { cards, mask });
   }
   return deckCache.get(n);
}

// ---------- quante prese vale una mano (stima a occhio, serve a guidare le ipotesi sugli avversari) ----------

// Quanto vale una carta in prese, a occhio. Briscola: dall'asso (quasi sicura) in giù.
export const TRUMP_VALUE = { A: 0.95, K: 0.8, Q: 0.65, J: 0.52, 10: 0.42, 9: 0.35, 8: 0.3 };
export const SIDE_VALUE = { A: 0.7, K: 0.3, Q: 0.1 };

/** Prese che una persona si aspetta di fare con questa mano (carte come numeri). */
export function estimateTricks(hand, trumpSuit, playerCount) {
   const k = hand.length;
   // con più giocatori è più facile che qualcuno tagli con la briscola: le carte alte degli altri semi valgono meno
   const crowd = Math.max(0.55, 1 - 0.07 * (playerCount - 4));
   let trumps = 0;
   let total = 0;
   for (const c of hand) {
      const v = VALUES[rankOf(c)];
      if (suitOf(c) === trumpSuit) {
         trumps++;
         // con poche carte in mano le briscole in giro sono poche: anche una briscola bassa vale
         total += Math.min(0.97, (TRUMP_VALUE[v] ?? 0.24) + (k <= 2 ? 0.15 : 0));
      } else {
         total += (SIDE_VALUE[v] ?? 0.02) * crowd * (k === 1 ? 0.6 : 1);
      }
   }
   if (trumps >= 3) total += 0.25 * (trumps - 2); // tante briscole: si prende anche "di lunghezza"
   return total;
}

/** Numero casuale con distribuzione circa normale (media 0, deviazione ~0,58). */
const gauss = (random) => random() + random() + random() + random() - 2;

// ---------- cosa sa il bot ----------

function observe(view) {
   const n = view.playerCount;
   const me = view.seat;
   const deck = deckInfo(n);
   const trump = toInt(view.trump);
   const mine = view.hand.map(toInt);
   const current = view.trick.map((p) => ({ seat: p.seat, c: toInt(p.card) }));

   // le carte che non può avere nessun altro: le sue, la briscola scoperta, quelle uscite e quelle sul tavolo
   const gone = new Uint8Array(SUITS.length * R); // senza le sue: serve a riconoscere le carte "padrone"
   gone[trump] = 1;
   for (const card of view.played ?? []) gone[toInt(card)] = 1;
   for (const p of current) gone[p.c] = 1;
   const unseen = deck.cards.filter((c) => !gone[c] && !mine.includes(c));

   // chi non ha risposto al seme non ce l'ha più; e chi ha giocato cosa (per ricostruire le mani di partenza)
   const voids = Array.from({ length: n }, () => new Set());
   const playedBy = Array.from({ length: n }, () => []);
   const scan = (plays) => {
      if (!plays.length) return;
      const lead = suitOf(plays[0].c);
      for (const p of plays) {
         playedBy[p.seat].push(p.c);
         if (suitOf(p.c) !== lead) voids[p.seat].add(lead);
      }
   };
   for (const trick of view.tricks ?? []) scan(trick.map((p) => ({ seat: p.seat, c: toInt(p.card) })));
   scan(current);

   return {
      n,
      me,
      deck,
      trump,
      trumpSuit: suitOf(trump),
      mine,
      current,
      gone,
      unseen,
      voids,
      playedBy,
      sizes: view.handSizes,
      bids: view.bids,
      taken: view.taken,
      cards: view.cards,
      dealer: view.dealer,
      hasHistory: Array.isArray(view.tricks),
   };
}

// ---------- ipotizzare le mani degli altri ----------

function shuffled(list, random) {
   const out = list.slice();
   for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
   }
   return out;
}

/** Una distribuzione possibile delle carte non viste agli altri giocatori (rispettando i semi che non hanno più). */
function sampleHands(obs, random) {
   const { n, me, unseen, voids, sizes } = obs;
   const others = [];
   for (let j = 0; j < n; j++) if (j !== me) others.push(j);

   for (let attempt = 0; attempt < 25; attempt++) {
      let pool = shuffled(unseen, random);
      const hands = new Array(n);
      hands[me] = obs.mine;
      let ok = true;
      // prima chi ha più vincoli, così trova posto
      const order = others.slice().sort((a, b) => voids[b].size - voids[a].size);
      for (const j of order) {
         const take = [];
         const rest = [];
         for (const c of pool) {
            if (take.length < sizes[j] && !voids[j].has(suitOf(c))) take.push(c);
            else rest.push(c);
         }
         if (take.length < sizes[j]) {
            ok = false;
            break;
         }
         hands[j] = take;
         pool = rest;
      }
      if (ok) return hands;
   }

   // vincoli impossibili (non dovrebbe succedere): senza vincoli
   const pool = shuffled(unseen, random);
   const hands = new Array(n);
   hands[me] = obs.mine;
   let k = 0;
   for (const j of others) {
      hands[j] = pool.slice(k, k + sizes[j]);
      k += sizes[j];
   }
   return hands;
}

/** Quanto una distribuzione è coerente con le dichiarazioni già fatte dagli altri (1 = perfetta, ~0 = assurda). */
function worldWeight(obs, hands, sigma) {
   let w = 1;
   for (let j = 0; j < obs.n; j++) {
      const bid = obs.bids[j];
      if (j === obs.me || bid === null) continue;
      const start = obs.hasHistory ? hands[j].concat(obs.playedBy[j]) : hands[j]; // la mano di quando ha dichiarato
      const d = bid - estimateTricks(start, obs.trumpSuit, obs.n);
      w *= Math.exp(-(d * d) / (2 * sigma * sigma));
   }
   return w;
}

/** `count` distribuzioni possibili, scelte tra molte in base alla coerenza con le dichiarazioni degli altri. */
function sampleWorlds(obs, random, count, config) {
   const informative = obs.bids.some((b, j) => j !== obs.me && b !== null);
   if (!informative || !config.oversample || config.oversample < 2) {
      return Array.from({ length: count }, () => sampleHands(obs, random));
   }
   const total = count * config.oversample;
   const worlds = new Array(total);
   const weights = new Array(total);
   let sum = 0;
   for (let i = 0; i < total; i++) {
      worlds[i] = sampleHands(obs, random);
      weights[i] = worldWeight(obs, worlds[i], config.bidSigma);
      sum += weights[i];
   }
   if (sum < 1e-12) return worlds.slice(0, count);
   // ricampionamento sistematico: le mani più coerenti vengono tenute più volte
   const out = [];
   const step = sum / count;
   let target = random() * step;
   let acc = 0;
   let i = 0;
   for (let k = 0; k < count; k++, target += step) {
      while (acc + weights[i] < target && i < total - 1) acc += weights[i++];
      out.push(worlds[i]);
   }
   return out;
}

// ---------- come giocano tutti nelle simulazioni ----------

/** `a` batte `best` nella presa in corso? (stesso seme e più alta, oppure briscola contro non-briscola) */
const beats = (a, best, trumpSuit) => {
   const sa = suitOf(a);
   const sb = suitOf(best);
   if (sa === sb) return rankOf(a) > rankOf(best);
   return sa === trumpSuit;
};

function currentBest(trick, trumpSuit) {
   let best = trick[0];
   for (let k = 1; k < trick.length; k++) if (beats(trick[k].c, best.c, trumpSuit)) best = trick[k];
   return best;
}

/**
 * La carta che gioca il posto `s`: punta a fare esattamente le prese dichiarate. Una strategia a regole:
 * esce basso se non ne vuole più, prende con la carta più piccola che basta, non spreca le briscole,
 * si libera delle carte alte che prenderebbero se non gli servono.
 */
function pickCard(sim, s, trick) {
   const { hands, bids, taken, gone, deck, trumpSuit, n } = sim;
   const hand = hands[s];
   const lead = trick.length ? suitOf(trick[0].c) : -1;
   let playable = hand;
   if (lead >= 0) {
      const follow = hand.filter((c) => suitOf(c) === lead);
      if (follow.length) playable = follow;
   }
   if (playable.length === 1) return playable[0];

   const need = bids[s] - taken[s];
   const left = hand.length;
   const isTrump = (c) => suitOf(c) === trumpSuit;
   const str = (c) => (isTrump(c) ? 100 : 0) + rankOf(c);
   const lowest = (cards) => cards.reduce((a, b) => (str(b) < str(a) ? b : a));
   const highest = (cards) => cards.reduce((a, b) => (str(b) > str(a) ? b : a));
   // carta "padrona": tutte le più alte del suo seme sono già uscite (o sono sue)
   const master = (c) => {
      const base = suitOf(c) * R;
      for (let r = rankOf(c) + 1; r < R; r++) {
         const x = base + r;
         if (deck.mask[x] && !gone[x] && !hand.includes(x)) return false;
      }
      return true;
   };
   // la carta da buttare: prima quelle che non servono (né briscola né padrone), poi le altre
   const lowestDiscard = (cards) => {
      const plain = cards.filter((c) => !isTrump(c) && !master(c));
      if (plain.length) return lowest(plain);
      const notMaster = cards.filter((c) => !master(c));
      if (notMaster.length) return lowest(notMaster);
      const noTrump = cards.filter((c) => !isTrump(c));
      return lowest(noTrump.length ? noTrump : cards);
   };

   // ---- apre la presa ----
   if (!trick.length) {
      if (need <= 0) return lowestDiscard(playable); // non ne vuole più: esce basso
      if (need >= left) return highest(playable); // le deve prendere tutte: esce con la più forte
      const sideMasters = playable.filter((c) => !isTrump(c) && master(c));
      if (sideMasters.length) return highest(sideMasters); // una padrona si gioca presto, prima che qualcuno la tagli
      const trumpMasters = playable.filter((c) => isTrump(c) && master(c));
      if (trumpMasters.length) return highest(trumpMasters);
      const bigTrumps = playable.filter((c) => isTrump(c) && rankOf(c) >= Q_RANK);
      if (bigTrumps.length >= need) return highest(bigTrumps);
      return lowestDiscard(playable); // aspetta: esce con una carta bassa
   }

   // ---- risponde ----
   const best = currentBest(trick, trumpSuit).c;
   const winners = playable.filter((c) => beats(c, best, trumpSuit));
   const losers = playable.filter((c) => !beats(c, best, trumpSuit));
   const after = n - trick.length - 1; // quanti giocano ancora dopo di lui

   if (need > 0) {
      if (!winners.length) return lowestDiscard(playable); // non può prendere: butta la più bassa
      if (after === 0) return lowest(winners); // è l'ultimo: basta la più bassa che prende
      const suitMasters = winners.filter((c) => !isTrump(c) && master(c));
      if (suitMasters.length) return lowest(suitMasters);
      const sure = winners.filter((c) => isTrump(c) && master(c));
      if (sure.length) return lowest(sure);
      const leadIsTrump = lead === trumpSuit;
      const safe = winners.filter((c) => master(c) || (isTrump(c) && !leadIsTrump) || rankOf(c) >= K_RANK);
      return safe.length ? lowest(safe) : highest(winners);
   }

   // non vuole prendere
   if (losers.length) return highest(losers); // si libera della carta più alta che non prende
   return after === 0 ? highest(winners) : lowest(winners); // prende comunque: tanto vale scaricare
}

/** Gioca la carta `c` per il posto `s`: aggiorna mani, carte uscite e presa (se completa, la assegna). */
function playCardInSim(st, s, c) {
   const hand = st.hands[s];
   const idx = hand.indexOf(c);
   hand[idx] = hand[hand.length - 1];
   hand.pop();
   st.gone[c] = 1;
   st.trick.push({ seat: s, c });
   if (st.trick.length === st.n) {
      const winner = currentBest(st.trick, st.trumpSuit).seat;
      st.taken[winner]++;
      st.leader = winner;
      st.trick = [];
   }
}

const cloneSim = (st) => ({
   ...st,
   hands: st.hands.map((h) => h.slice()),
   taken: st.taken.slice(),
   gone: st.gone.slice(),
   trick: st.trick.slice(),
});

/** Le carte che il posto può giocare adesso (deve rispondere al seme, se ce l'ha). */
function playableInSim(st, s) {
   const hand = st.hands[s];
   if (!st.trick.length) return hand;
   const lead = suitOf(st.trick[0].c);
   const follow = hand.filter((c) => suitOf(c) === lead);
   return follow.length ? follow : hand;
}

/**
 * Fa giocare tutti fino a fine mano. Gli altri seguono sempre `pickCard`. Il nostro posto fa lo stesso, ma quando gli
 * restano poche carte (`oracle`) prova ogni carta ammessa e tiene la migliore: come farebbe pensandoci bene.
 */
function runOut(st, me, oracle) {
   for (;;) {
      const s = (st.leader + st.trick.length) % st.n;
      if (!st.hands[s].length) return st.taken; // mano finita
      let c = null;
      if (oracle > 0 && s === me && st.hands[me].length <= oracle) {
         const options = playableInSim(st, me);
         if (options.length > 1) {
            let bestScore = -1;
            const preferred = pickCard(st, s, st.trick); // a parità si segue la regola
            for (const option of [preferred, ...options.filter((o) => o !== preferred)]) {
               const branch = cloneSim(st);
               playCardInSim(branch, me, option);
               const taken = runOut(branch, me, 0);
               const score = handScore(st.bids[me], taken[me]);
               if (score > bestScore + 1e-9) {
                  bestScore = score;
                  c = option;
               }
            }
         }
      }
      if (c === null) c = pickCard(st, s, st.trick);
      playCardInSim(st, s, c);
   }
}

/**
 * Fa giocare tutti fino a fine mano e restituisce le prese fatte da ognuno.
 * `forced`: la carta che il nostro posto gioca per prima (solo se tocca a lui).
 */
function simulate(obs, hands0, bids, taken0, trick0, leader0, gone0, forced, oracle) {
   const { n, me, trumpSuit, deck } = obs;
   const st = {
      hands: hands0.map((h) => h.slice()),
      bids,
      taken: taken0.slice(),
      gone: gone0.slice(),
      deck,
      trumpSuit,
      n,
      trick: trick0.slice(),
      leader: leader0,
   };
   if (forced !== undefined) playCardInSim(st, me, forced);
   return runOut(st, me, oracle);
}

// ---------- le scelte ----------

/** Le dichiarazioni degli altri in una mano ipotetica: quelle fatte, e per chi deve ancora dichiarare una stima. */
function hypotheticalBids(obs, hands, random, config) {
   const { n, me } = obs;
   const bids = obs.bids.slice();
   const raw = new Array(n).fill(null);
   for (let j = 0; j < n; j++) {
      if (j === me || bids[j] !== null) continue;
      raw[j] = estimateTricks(hands[j], obs.trumpSuit, n) + gauss(random) * config.oppBidNoise * 1.7;
      bids[j] = Math.max(0, Math.min(obs.cards, Math.round(raw[j])));
   }
   return { bids, raw };
}

/** Il dealer (se deve ancora dichiarare dopo di noi) non può dire il numero che pareggia le carte. */
function fixDealerBid(obs, bids, raw) {
   const { dealer, me, cards, n } = obs;
   if (dealer === me || raw[dealer] === null) return;
   let others = 0;
   for (let j = 0; j < n; j++) if (j !== dealer) others += bids[j];
   const forbidden = cards - others;
   if (forbidden < 0 || forbidden > cards || bids[dealer] !== forbidden) return;
   if (forbidden === 0) bids[dealer] = 1;
   else if (forbidden === cards) bids[dealer] = cards - 1;
   else bids[dealer] = raw[dealer] < forbidden ? forbidden - 1 : forbidden + 1;
}

/** La dichiarazione che, simulando la mano molte volte, rende più punti (cioè indovina più spesso). */
export function chooseBidMC(view, random = Math.random, config = MC) {
   const obs = observe(view);
   const { n, me, cards } = obs;
   const est = estimateTricks(obs.mine, obs.trumpSuit, n);

   const allowed = [];
   for (let b = 0; b <= cards; b++) if (b !== view.forbiddenBid) allowed.push(b);
   // si provano i numeri vicini alla stima (e lo 0, che è un numero furbo con mani brutte)
   let cands = allowed.filter((b) => Math.abs(b - est) <= 2.6 || (b === 0 && est < 3.5));
   if (!cands.length) cands = allowed;
   if (cands.length === 1) return cands[0];

   const worlds = sampleWorlds(obs, random, config.worldsBid, config);
   const gone = new Uint8Array(obs.gone.length);
   gone[obs.trump] = 1;
   const leader = (obs.dealer + 1) % n; // dopo il dealer si apre la prima presa
   const zeros = new Array(n).fill(0);
   const totals = new Array(cands.length).fill(0);

   for (const hands of worlds) {
      const { bids: base, raw } = hypotheticalBids(obs, hands, random, config);
      for (let i = 0; i < cands.length; i++) {
         const bids = base.slice();
         bids[me] = cands[i];
         fixDealerBid(obs, bids, raw);
         const taken = simulate(obs, hands, bids, zeros, [], leader, gone, undefined, config.oracle);
         totals[i] += handScore(cands[i], taken[me]);
      }
   }

   let bestI = 0;
   for (let i = 1; i < cands.length; i++) {
      // a parità di punti si preferisce il numero più vicino alla stima
      if (
         totals[i] > totals[bestI] + 1e-9 ||
         (Math.abs(totals[i] - totals[bestI]) <= 1e-9 && Math.abs(cands[i] - est) < Math.abs(cands[bestI] - est))
      ) {
         bestI = i;
      }
   }
   return cands[bestI];
}

/** La carta (tra quelle ammesse) che, simulando il resto della mano molte volte, rende più punti. */
export function choosePlayMC(view, random = Math.random, config = MC) {
   const playable = view.playable;
   if (playable.length === 1) return playable[0];

   const obs = observe(view);
   const { me } = obs;
   // in ordine di forza crescente: a parità si tiene la carta più alta per dopo
   const order = playable
      .map((card) => ({ card, c: toInt(card) }))
      .sort(
         (a, b) =>
            (suitOf(a.c) === obs.trumpSuit ? 100 : 0) +
            rankOf(a.c) -
            ((suitOf(b.c) === obs.trumpSuit ? 100 : 0) + rankOf(b.c)),
      );

   const worlds = sampleWorlds(obs, random, config.worldsPlay, config);
   const leader = obs.current.length ? obs.current[0].seat : me;
   const totals = new Array(order.length).fill(0);

   for (const hands of worlds) {
      for (let i = 0; i < order.length; i++) {
         const taken = simulate(
            obs,
            hands,
            obs.bids,
            obs.taken,
            obs.current,
            leader,
            obs.gone,
            order[i].c,
            config.oracle,
         );
         totals[i] += handScore(obs.bids[me], taken[me]);
      }
   }

   let bestI = 0;
   for (let i = 1; i < order.length; i++) if (totals[i] > totals[bestI] + 1e-9) bestI = i;
   return order[bestI].card;
}

/** Solo per i test. */
export const _test = { observe, sampleHands };
