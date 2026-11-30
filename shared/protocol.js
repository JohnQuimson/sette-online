// Messaggi tra app e stanza (JSON via WebSocket). Tenere questo file come unica fonte dei nomi.
//
// Connessione: /parties/room/<CODICE>?token=<segreto del dispositivo>&name=<nome>
//   - il token identifica il giocatore: riaprendo il link con lo stesso token si torna al proprio posto;
//   - non viene mai inviato agli altri giocatori.

/** Messaggi dal server all'app */
export const S = {
   WELCOME: 'welcome', // { seat } — il tuo posto al tavolo
   LOBBY: 'lobby', // { players: [{ seat, name, online, host, bot }], phase, turnSeconds }
   GAME: 'game', // { view, timer } — la partita vista dal tuo posto (viewFor in game.js) e lo stato del timer
   CANCELLED: 'cancelled', // { by } — l'host ha annullato la partita: si torna alla sala d'attesa
   ERROR: 'error', // { code, message }
};

/** Messaggi dall'app al server */
export const C = {
   START: 'start', // {} — solo l'host, in sala d'attesa con almeno 4 giocatori
   DEAL: 'deal', // {} — il dealer dà le carte (dopo averle mescolate)
   BID: 'bid', // { value } — dichiarazione
   PLAY: 'play', // { card: { suit, value } } — carta giocata
   COLLECT: 'collect', // {} — chi ha vinto la presa la raccoglie
   SETTINGS: 'settings', // { turnSeconds } — solo l'host: secondi per mossa (0 = nessun limite)
   PAUSE: 'pause', // { paused: boolean } — solo l'host, a partita iniziata
   CANCEL: 'cancel', // {} — solo l'host: chiude la partita (in corso o finita) e torna alla sala d'attesa
   KICK: 'kick', // { seat } — solo l'host: espelle un giocatore (in sala d'attesa libera il posto; a partita
   //                          iniziata al suo posto gioca un bot)
};

export const ERRORS = {
   ROOM_FULL: 'room_full',
   GAME_STARTED: 'game_started',
   BAD_REQUEST: 'bad_request',
   NOT_ALLOWED: 'not_allowed', // azione non permessa (fuori turno, carta non valida, …)
   KICKED: 'kicked', // l'host ti ha espulso: la stanza non ti accetta più
};

/** Secondi per mossa che l'host può scegliere (0 = nessun limite). */
export const TURN_SECONDS_OPTIONS = [0, 15, 20, 30, 45, 60, 90, 120];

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
