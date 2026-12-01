// Messaggi tra app e stanza (JSON via WebSocket). Tenere questo file come unica fonte dei nomi.
//
// Connessione: /parties/room/<CODICE>?token=<segreto del dispositivo>&name=<nome>[&role=spectator]
//   - con role=spectator si entra a guardare senza giocare (in qualsiasi momento): si vede solo ciò che è pubblico;
//   - il token identifica il giocatore: riaprendo il link con lo stesso token si torna al proprio posto;
//   - non viene mai inviato agli altri giocatori.

/** Messaggi dal server all'app */
export const S = {
   WELCOME: 'welcome', // { seat, spectator } — il tuo posto al tavolo (seat null se stai solo guardando)
   // players[].bot: gioca il computer; addedBot: è un bot aggiunto dall'host (altrimenti è un giocatore espulso)
   LOBBY: 'lobby', // { players: [{ seat, name, online, host, bot, addedBot }], spectators: [{ id, name, cards }], phase, turnSeconds }
   GAME: 'game', // { view, timer } — la partita vista dal tuo posto (viewFor in game.js) e lo stato del timer
   CANCELLED: 'cancelled', // { by } — l'host ha annullato la partita: si torna alla sala d'attesa
   ERROR: 'error', // { code, message }
};

/** Messaggi dall'app al server */
export const C = {
   START: 'start', // {} — solo l'host, in sala d'attesa con almeno 4 giocatori: porta tutti al tavolo (fase 'setup')
   DRAW: 'draw', // {} — solo l'host, al tavolo prima della prima mano: estrae (o ri-estrae) il dealer; da quel momento i posti sono bloccati
   SHUFFLE_SEATS: 'shuffle_seats', // {} — solo l'host, al tavolo e prima dell'estrazione: mescola i posti a sedere (l'host resta al suo)
   BEGIN: 'begin', // {} — solo l'host, dopo l'estrazione: comincia la prima mano (il dealer mescola)
   DEAL: 'deal', // {} — il dealer dà le carte (dopo averle mescolate)
   BID: 'bid', // { value } — dichiarazione
   PLAY: 'play', // { card: { suit, value } } — carta giocata
   COLLECT: 'collect', // {} — chi ha vinto la presa la raccoglie
   SETTINGS: 'settings', // { turnSeconds } — solo l'host: secondi per mossa (0 = nessun limite)
   PAUSE: 'pause', // { paused: boolean } — solo l'host, a partita iniziata
   CANCEL: 'cancel', // {} — solo l'host: chiude la partita (in corso o finita) e torna alla sala d'attesa
   KICK: 'kick', // { seat } o { spectator: id } — solo l'host: espelle un giocatore o uno spettatore (in sala d'attesa libera il posto; a partita
   //                          iniziata al suo posto gioca un bot)
   ADD_BOT: 'add_bot', // {} — solo l'host, in sala d'attesa: aggiunge un giocatore bot (si toglie con KICK)
   RENAME: 'rename', // { name } — in sala d'attesa, giocatori e spettatori: cambia il proprio nome (a partita iniziata no)
   SHOW_CARDS: 'show_cards', // { spectator: id, on: boolean } — solo l'host: uno spettatore vede (o smette di vedere) le mani di tutti
};

export const ERRORS = {
   ROOM_FULL: 'room_full',
   GAME_STARTED: 'game_started',
   BAD_REQUEST: 'bad_request',
   NOT_FOUND: 'not_found', // la stanza non esiste (si crea solo con il PIN del creatore)
   NOT_ALLOWED: 'not_allowed', // azione non permessa (fuori turno, carta non valida, …)
   KICKED: 'kicked', // l'host ti ha fatto uscire (puoi rientrare dal link)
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

/** Quanti spettatori al massimo in una stanza. */
export const MAX_SPECTATORS = 20;

export function cleanName(name) {
   return String(name ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, MAX_NAME_LENGTH);
}
