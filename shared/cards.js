// Mazzo e struttura della partita (vedi REGOLE.md). Funzioni pure: usate da server, client e test.

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 7;

/** Carte a testa per ognuna delle 14 mani. */
export const HANDS = [7, 6, 5, 4, 3, 2, 1, 1, 2, 3, 4, 5, 6, 7];

export const SUITS = ['S', 'H', 'D', 'C']; // picche, cuori, quadri, fiori
export const SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };

/** Dal più basso al più alto: l'asso è la carta più alta. */
export const VALUES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

/**
 * Valori da togliere dal mazzo (a quaterne, dai più bassi) perché restino
 * almeno 7 carte a testa più 1 per la briscola.
 */
export function getCardsToRemove(playerCount, cardsPerPlayer = 7) {
   if (!playerCount) return [];
   const needed = playerCount * cardsPerPlayer + 1;
   const toRemove = 52 - needed;
   if (toRemove <= 0) return [];
   return VALUES.slice(0, Math.floor(toRemove / 4));
}

/** Mazzo ordinato per la partita, già senza le carte tolte. Una carta è { suit, value }. */
export function createDeck(playerCount) {
   const removed = new Set(getCardsToRemove(playerCount));
   return SUITS.flatMap((suit) => VALUES.filter((v) => !removed.has(v)).map((value) => ({ suit, value })));
}

/** Codice compatto di una carta, es. "10H", "AS". */
export const cardId = (card) => `${card.value}${card.suit}`;

const BLACK = ['S', 'C'];
const RED = ['H', 'D'];

/**
 * La mano ordinata per seme, dalla carta più bassa alla più alta, con i colori alternati: mai due semi neri (o due
 * rossi) vicini, se si può. Si parte dal colore che ha più semi in mano. Non cambia l'array ricevuto.
 */
export function sortHand(cards, { descending = false } = {}) {
   if (descending) return sortHand(cards).reverse(); // "alte prima": lo stesso ordine, letto al contrario
   const present = (suits) => suits.filter((suit) => cards.some((c) => c.suit === suit));
   const blacks = present(BLACK);
   const reds = present(RED);
   const [first, second] = blacks.length >= reds.length ? [blacks, reds] : [reds, blacks];
   const order = [];
   for (let i = 0; i < first.length; i++) order.push(first[i], ...(second[i] ? [second[i]] : []));
   return order.flatMap((suit) =>
      cards.filter((c) => c.suit === suit).sort((a, b) => VALUES.indexOf(a.value) - VALUES.indexOf(b.value)),
   );
}
