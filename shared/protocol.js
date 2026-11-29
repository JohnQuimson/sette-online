// Messaggi tra app e stanza (JSON via WebSocket). Tenere questo file come unica fonte dei nomi.
//
// Connessione: /parties/room/<CODICE>?token=<segreto del dispositivo>&name=<nome>
//   - il token identifica il giocatore: riaprendo il link con lo stesso token si torna al proprio posto;
//   - non viene mai inviato agli altri giocatori.

/** Messaggi dal server all'app */
export const S = {
   WELCOME: 'welcome', // { seat } — il tuo posto al tavolo
   LOBBY: 'lobby', // { players: [{ seat, name, online, host }], phase }
   GAME: 'game', // { view } — la partita vista dal tuo posto (vedi viewFor in game.js)
   ERROR: 'error', // { code, message }
};

/** Messaggi dall'app al server */
export const C = {
   START: 'start', // {} — solo l'host, in sala d'attesa con almeno 4 giocatori
   BID: 'bid', // { value } — dichiarazione
   PLAY: 'play', // { card: { suit, value } } — carta giocata
};

export const ERRORS = {
   ROOM_FULL: 'room_full',
   GAME_STARTED: 'game_started',
   BAD_REQUEST: 'bad_request',
   NOT_ALLOWED: 'not_allowed', // azione non permessa (fuori turno, carta non valida, …)
};

export const ROOM_CODE_LENGTH = 4;
// Niente lettere/cifre che si confondono (0/O, 1/I/L)
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const isValidRoomCode = (code) =>
   typeof code === 'string' &&
   code.length === ROOM_CODE_LENGTH &&
   [...code].every((ch) => ROOM_CODE_ALPHABET.includes(ch));

export const MAX_NAME_LENGTH = 20;

export function cleanName(name) {
   return String(name ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, MAX_NAME_LENGTH);
}
