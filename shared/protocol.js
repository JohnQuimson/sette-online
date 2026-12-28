// Messaggi tra app e stanza (JSON via WebSocket). Tenere questo file come unica fonte dei nomi.
//
// Connessione: /parties/room/<CODICE>?token=<segreto del dispositivo>&name=<nome>[&role=spectator]
//   - con role=spectator si entra a guardare senza giocare (in qualsiasi momento): si vede solo ciò che è pubblico;
//   - name: conta solo se è nella rubrica degli amici ed è libero, altrimenti si entra come "Player N" (vedi names.js);
//     chi ha già un posto tiene il nome che aveva;
//   - il token identifica il giocatore: riaprendo il link con lo stesso token si torna al proprio posto;
//   - non viene mai inviato agli altri giocatori.

/** Messaggi dal server all'app */
export const S = {
   WELCOME: 'welcome', // { seat, spectator } — il tuo posto al tavolo (seat null se stai solo guardando)
   // players[].bot: gioca il computer; addedBot: è un bot aggiunto dall'host (altrimenti è un giocatore espulso)
   // players[].ready: ha toccato "Pronto" in sala d'attesa (i bot sono sempre pronti); stake: quota a testa in euro (0 = non a soldi); paidPlaces: 1 vince solo il primo, 2 anche il secondo
   LOBBY: 'lobby', // { players: [{ seat, name, online, vacant, host, bot, addedBot, ready }], spectators: [{ id, name, cards }], waiting: [{ id, name }], gatekeeper, phase, turnSeconds, stake, paidPlaces }
   // players[].vacant: il posto si può dare a chi aspetta (vedi waiting.js); gatekeeper: il posto di chi decide
   WAITING: 'waiting', // {} — partita già iniziata e dispositivo sconosciuto: si aspetta che ti facciano sedere
   GAME: 'game', // { view, timer } — la partita vista dal tuo posto (viewFor in game.js) e lo stato del timer
   CANCELLED: 'cancelled', // { by } — l'host ha annullato la partita: si torna alla sala d'attesa
   SEATS_SHUFFLED: 'seats_shuffled', // { by } — al tavolo l'host ha rimescolato i posti (arriva dopo i nuovi welcome/lobby/game)
   LINK_CODE: 'link_code', // { code, expiresAt } — il codice per continuare da un altro dispositivo (solo a chi l'ha chiesto)
   ADOPT: 'adopt', // { token, name } — entrato con un codice: da ora questo dispositivo usa il token del giocatore
   SAID: 'said', // { seat, text } — un giocatore al tavolo ha scritto una nuvoletta (non si salva: chi non c'era non la vede)
   ERROR: 'error', // { code, message }
};

/** Messaggi dall'app al server */
export const C = {
   START: 'start', // {} — solo l'host, in sala d'attesa con almeno 4 giocatori: porta tutti al tavolo (fase 'setup'), anche se non tutti sono pronti
   READY: 'ready', // { ready: boolean } — in sala d'attesa: sono pronto (o non più). Quando sono pronti tutti (almeno 4) la partita parte da sola
   DRAW: 'draw', // {} — solo l'host, al tavolo prima della prima mano: estrae (o ri-estrae) il dealer; da quel momento i posti sono bloccati
   SHUFFLE_SEATS: 'shuffle_seats', // {} — solo l'host, al tavolo e prima dell'estrazione: mescola i posti a sedere (l'host resta al suo)
   BEGIN: 'begin', // {} — solo l'host, dopo l'estrazione: comincia la prima mano (il dealer mescola)
   DEAL: 'deal', // {} — il dealer dà le carte (dopo averle mescolate)
   BID: 'bid', // { value } — dichiarazione
   PLAY: 'play', // { card: { suit, value } } — carta giocata
   COLLECT: 'collect', // {} — chi ha vinto la presa la raccoglie
   SETTINGS: 'settings', // { turnSeconds }, { stake } o { paidPlaces: 1 | 2 } — solo l'host: secondi per mossa (0 = nessun limite); quota a testa in euro
   //                          della partita a soldi (0 = non a soldi, solo in sala d'attesa: cambiarla toglie il "pronto" a tutti)
   PAUSE: 'pause', // { paused: boolean } — solo l'host, a partita iniziata
   CANCEL: 'cancel', // {} — solo l'host: chiude la partita (in corso o finita) e torna alla sala d'attesa
   KICK: 'kick', // { seat } o { spectator: id } — solo l'host: espelle un giocatore o uno spettatore (in sala d'attesa libera il posto; a partita
   //                          iniziata al suo posto gioca un bot)
   ADD_BOT: 'add_bot', // {} — solo l'host, in sala d'attesa: aggiunge un giocatore bot (si toglie con KICK)
   RENAME: 'rename', // { seat, name } — solo l'host: dà il nome a un giocatore (anche a se stesso), finché la partita non è finita
   LINK_CODE: 'link_code', // {} — un giocatore chiede un codice per continuare la partita da un altro dispositivo
   ADMIT: 'admit', // { waiting: id, seat, force? } — fa sedere chi aspetta al posto di un giocatore (seat null: lo manda via); force: anche se risulta collegato
   SAY: 'say', // { text } — un giocatore al tavolo scrive una nuvoletta accanto al suo nome (max MAX_SAY_LENGTH caratteri)
   SHOW_CARDS: 'show_cards', // { spectator: id, on: boolean } — solo l'host: uno spettatore vede (o smette di vedere) le mani di tutti
};

export const ERRORS = {
   ROOM_FULL: 'room_full',
   BAD_REQUEST: 'bad_request',
   NOT_FOUND: 'not_found', // la stanza non esiste (si crea solo con il PIN del creatore)
   NOT_ALLOWED: 'not_allowed', // azione non permessa (fuori turno, carta non valida, …)
   KICKED: 'kicked', // l'host ti ha fatto uscire (puoi rientrare dal link)
   BAD_LINK: 'bad_link', // codice per un altro dispositivo sbagliato o scaduto
};

/** Secondi per mossa che l'host può scegliere (0 = nessun limite). */
export const TURN_SECONDS_OPTIONS = [0, 15, 20, 30, 45, 60, 90, 120];

/** Quota massima a testa di una partita a soldi (euro). */
export const MAX_STAKE = 1000;

/** La quota come la scrive l'host: un numero da 0 a MAX_STAKE, arrotondato ai centesimi; null se non valida. */
export function cleanStake(value) {
   const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
   if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > MAX_STAKE) return null;
   return Math.round(n * 100) / 100;
}

export const ROOM_CODE_LENGTH = 4;
// Niente lettere/cifre che si confondono (0/O, 1/I/L)
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const isValidRoomCode = (code) =>
   typeof code === 'string' &&
   code.length === ROOM_CODE_LENGTH &&
   [...code].every((ch) => ROOM_CODE_ALPHABET.includes(ch));

export const MAX_NAME_LENGTH = 20;

/** Codice per continuare da un altro dispositivo: 6 cifre, valido 10 minuti, si usa una volta sola. */
export const LINK_CODE_LENGTH = 6;
export const LINK_CODE_TTL_MS = 10 * 60 * 1000;
export const isLinkCode = (code) => typeof code === 'string' && new RegExp(`^\\d{${LINK_CODE_LENGTH}}$`).test(code);

/** Nuvolette al tavolo: lunghezza massima e attesa minima tra due messaggi dello stesso giocatore. */
export const MAX_SAY_LENGTH = 60;
export const SAY_COOLDOWN_MS = 1200;

/** Il testo di una nuvoletta: una riga sola, spazi compattati, al massimo MAX_SAY_LENGTH caratteri; '' se vuoto. */
export function cleanSay(text) {
   return [
      ...String(text ?? '')
         .replace(/\s+/g, ' ')
         .trim(),
   ]
      .slice(0, MAX_SAY_LENGTH)
      .join('');
}

// Parole della chat rapida: uguali per tutti, le decide solo il creatore del sito (con il suo PIN, /api/words)
export const DEFAULT_WORDS = ['Coño!', 'Hijo de puta!', 'Putangina', 'Godo', 'Frozen', 'Lasciala', 'Prendi'];
export const MAX_WORDS = 16;

/** Parole pulite (come le nuvolette), senza doppioni, al massimo MAX_WORDS; null se non è una lista. */
export function tidyWords(list) {
   if (!Array.isArray(list)) return null;
   const out = [];
   for (const w of list) {
      if (typeof w !== 'string') continue;
      const clean = cleanSay(w);
      if (clean && !out.includes(clean)) out.push(clean);
   }
   return out.slice(0, MAX_WORDS);
}

/** Quanti spettatori al massimo in una stanza. */
export const MAX_SPECTATORS = 20;

/** Quanti in attesa di un posto, al massimo, a partita iniziata. */
export const MAX_WAITING = 10;

// Presenza: l'app manda PING ogni tanto e il server risponde PONG senza nemmeno svegliarsi. Chi ha smesso di mandarlo
// (rete caduta di colpo, telefono spento) dopo PRESENCE_STALE_MS è scollegato. Più di un minuto perché i browser
// rallentano a un giro al minuto le schede in secondo piano.
export const PING = 'ping';
export const PONG = 'pong';
export const PING_EVERY_MS = 15 * 1000;
export const PRESENCE_STALE_MS = 75 * 1000;

export function cleanName(name) {
   return String(name ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, MAX_NAME_LENGTH);
}

// ---------- Rubrica degli amici e aspetto del sito: li decide solo il creatore (pagina /admin, con il suo PIN) ----------

export const MAX_ROSTER = 40;

/** Nomi della rubrica puliti (come i nomi dei giocatori), senza doppioni (maiuscole comprese); null se non è una lista. */
export function tidyRoster(list) {
   if (!Array.isArray(list)) return null;
   const out = [];
   const seen = new Set();
   for (const n of list) {
      if (typeof n !== 'string') continue;
      const clean = cleanName(n);
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
         seen.add(key);
         out.push(clean);
      }
   }
   return out.slice(0, MAX_ROSTER);
}

// Aspetto di base: panno bordeaux, bordo scuro, dorso rosso a righe, accento giallo (il canvas "Notte")
export const DEFAULT_LOOK = {
   felt: '#5e1b26',
   rail: '#1e1512',
   back: '#b8323c',
   pattern: 'righe', // righe | quadri | tinta
   face: '#fbf7ef',
   numbers: 'moderni', // moderni | classici
   accent: '#f5c451',
};
const LOOK_COLORS = ['felt', 'rail', 'back', 'face', 'accent'];
const LOOK_CHOICES = { pattern: ['righe', 'quadri', 'tinta'], numbers: ['moderni', 'classici'] };

/** L'aspetto pulito: ogni valore non valido torna quello di base. */
export function cleanLook(look) {
   const out = { ...DEFAULT_LOOK };
   if (!look || typeof look !== 'object') return out;
   for (const k of LOOK_COLORS) {
      const v = look[k];
      if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) out[k] = v.toLowerCase();
   }
   for (const [k, allowed] of Object.entries(LOOK_CHOICES)) if (allowed.includes(look[k])) out[k] = look[k];
   return out;
}
