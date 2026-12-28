// Una stanza = una partita. È il "mazziere": tiene lo stato completo e decide cosa può vedere ciascuno.
// Sala d'attesa e partita: la logica di gioco sta in shared/game.js, qui si controlla chi può fare cosa
// e a ciascuno si manda solo la sua vista (mai le carte degli altri, mai i token).
import { Server } from 'partyserver';
import { MAINTENANCE } from '../shared/maintenance.js';
import { MIN_PLAYERS, MAX_PLAYERS } from '../shared/cards.js';
import {
   S,
   C,
   ERRORS,
   TURN_SECONDS_OPTIONS,
   MAX_SPECTATORS,
   MAX_WAITING,
   PING,
   PONG,
   PRESENCE_STALE_MS,
   cleanName,
   cleanStake,
   cleanSay,
   SAY_COOLDOWN_MS,
   isLinkCode,
   LINK_CODE_LENGTH,
   LINK_CODE_TTL_MS,
   isValidRoomCode,
} from '../shared/protocol.js';
import {
   setupGame,
   drawForSetup,
   beginGame,
   applyAction,
   viewFor,
   currentTurn,
   autoAction,
   ACTIONS,
} from '../shared/game.js';
import { assignName, rosterName, isTaken, SPECTATOR_LABEL } from '../shared/names.js';
import { isVacant, canGive, gatekeeperSeat } from '../shared/waiting.js';
import { botAction, botDelayMs } from '../shared/bot.js';
import { shuffle, ranking } from '../shared/rules.js';
import { seatStats } from '../shared/stats.js';

const STATE_KEY = 'state';
// TEMPO DISATTIVATO (20/12, restyling): niente tempo per mossa. Il codice del timer è rimasto tutto: per rimetterlo
// basta `true` qui (e rimettere TimerSelect in sala d'attesa, Room.vue). Bot e raccolta automatica non dipendono da questo.
const TURN_TIMER = false;

// Casualità vera per mescolare (Math.random va bene per gioco tra amici, ma qui costa niente)
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

// Dopo una presa il tavolo resta visibile qualche secondo: il tempo di chi apre la presa dopo parte da lì
const TRICK_GRACE_MS = 1000; // dopo aver raccolto: il tempo dell'animazione
const COLLECT_READY_MS = 1200; // quando in app compare "Raccogli carte" (vedi COLLECT_READY_MS in Game.vue)
const COLLECT_AUTO_MS = 5000; // dopo tanto che chi ha vinto non raccoglie, le carte si raccolgono da sole
const COLLECT_GRACE_MS = 2000; // a presa completa: gli altri leggono chi ha preso, poi tocca a chi raccoglie
const DEAL_GRACE_MS = 3000; // mescolata prima di poter dare le carte
const SUMMARY_GRACE_MS = 9000; // a fine mano il riepilogo dei punti: il dealer
const BOT_NAMES = [
   'Mimmo',
   'GiovannaL',
   'Mariuccia',
   'Margie',
   'Polpetta',
   'Rebex',
   'Susy',
   'Carmelita',
   'Gabriella',
   'Giuseppe',
   'Emanuele',
   'Carla',
   'LilS',
   'JJLO',
   'Kosovara',
];
const PRESENCE_CHECK_MS = 30 * 1000; // ogni quanto si guarda chi non risponde più
const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // una stanza rimasta vuota per 6 ore viene chiusa e cancellata

/** Lo stato di una stanza nuova (e di una stanza appena chiusa). */
const freshState = () => ({
   phase: 'lobby',
   // [{ token, name, seat, bot?, addedBot?, ready? }] — bot: gioca il server (espulso a partita iniziata, oppure
   // addedBot: un bot aggiunto dall'host per arrivare al numero di giocatori); ready: "Pronto" in sala d'attesa
   players: [],
   game: null, // vedi shared/game.js
   turnSeconds: 0, // secondi per mossa, 0 = nessun limite
   stake: 0, // partita a soldi: quota a testa in euro (0 = non a soldi)
   paidPlaces: 1, // partita a soldi: 1 = vince solo il primo, 2 = vince anche il secondo (vedi moneyWinners)
   paused: false,
   deadline: null, // quando scade il turno in corso (ms), null se non c'è timer o è in pausa
   pausedRemaining: null, // ms che restavano quando l'host ha messo in pausa
   recorded: false, // la partita in corso è già finita nello storico (si scrive una volta sola)
   cardViewers: [], // token degli spettatori che l'host ha autorizzato a vedere le mani di tutti
   emptySince: null, // da quando non c'è più nessuno collegato (ms): dopo ROOM_TTL_MS la stanza si chiude
});

export class Room extends Server {
   // La stanza può "dormire" tra un messaggio e l'altro senza chiudere le connessioni (gratis e senza costi di attesa)
   static options = { hibernate: true };

   /** Stato salvato: sopravvive a riavvii e ibernazione */
   state = freshState();

   async onStart() {
      // il merge tiene valide anche le stanze salvate prima che esistesse `game`
      this.state = { ...this.state, ...(await this.ctx.storage.get(STATE_KEY)) };
      this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
   }

   /**
    * Chiude le connessioni che non rispondono più: così un giocatore sparito risulta scollegato anche se il suo
    * dispositivo non ha potuto salutare. Chi non ha mai mandato PING (app vecchia) non si tocca.
    */
   async sweep() {
      const limit = Date.now() - PRESENCE_STALE_MS;
      let closed = false;
      for (const ws of this.ctx.getWebSockets()) {
         const last = this.ctx.getWebSocketAutoResponseTimestamp(ws);
         if (ws.readyState !== WebSocket.OPEN || !last || last.getTime() > limit) continue;
         ws.close(4001, 'stale'); // se è ancora vivo, l'app si ricollega da sola
         closed = true;
      }
      if (!closed) return;
      this.broadcastLobby();
      await this.noteEmpty();
   }

   /** Se non c'è più nessuno collegato parte il conto alla rovescia per chiudere la stanza. */
   async noteEmpty(excludeId) {
      if ([...this.getConnections()].some((c) => c.id !== excludeId)) return;
      if (!this.state.players.length || this.state.emptySince !== null) return;
      this.state.emptySince = Date.now();
      await this.save();
      await this.schedule();
   }

   /**
    * Un solo allarme per stanza: scatta alla prima scadenza tra il turno in corso (timer e bot), la chiusura di una
    * stanza abbandonata e, se c'è qualcuno collegato, il prossimo controllo di chi non risponde più.
    */
   async schedule() {
      const { deadline, emptySince } = this.state;
      const someone = [...this.getConnections()].length > 0;
      const times = [
         deadline,
         emptySince === null ? null : emptySince + ROOM_TTL_MS,
         someone ? Date.now() + PRESENCE_CHECK_MS : null,
      ].filter((t) => t !== null);
      if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
      else await this.ctx.storage.deleteAlarm();
   }

   /** Qualcuno è tornato nella stanza: non è più abbandonata. */
   async markActive() {
      if (this.state.emptySince === null) return;
      this.state.emptySince = null;
      await this.save();
      await this.schedule();
   }

   /** Stanza abbandonata da troppo tempo: si cancella tutto. Il codice potrà essere riusato per una stanza nuova. */
   async expire() {
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      this.state = freshState();
   }

   async save() {
      await this.ctx.storage.put(STATE_KEY, this.state);
   }

   async onConnect(conn, ctx) {
      const url = new URL(ctx.request.url);
      const token = url.searchParams.get('token') ?? '';
      const name = cleanName(url.searchParams.get('name'));

      if (!isValidRoomCode(this.name) || !/^[\w-]{16,64}$/.test(token)) {
         return this.reject(conn, ERRORS.BAD_REQUEST, 'Richiesta non valida.');
      }
      // la rubrica si legge prima di guardare lo stato: mentre si aspetta la risposta può arrivare qualcun altro
      const roster = this.state.players.some((p) => p.token === token) ? [] : await this.getRoster();
      // una stanza nasce solo con il PIN del creatore: senza giocatori serve il codice riservato dal cancello
      if (
         !this.state.players.length &&
         !(await this.env.Gate.get(this.env.Gate.idFromName('gate')).consume(this.name))
      ) {
         return this.reject(conn, ERRORS.NOT_FOUND, 'Questa stanza non esiste. Chiedi il link a chi la crea.');
      }
      await this.markActive();
      await this.sweep();
      await this.schedule();

      let player = this.state.players.find((p) => p.token === token);

      // Entra con il codice preso da un altro dispositivo: da ora questo dispositivo è quel giocatore
      const linkCode = url.searchParams.get('link');
      if (linkCode !== null) {
         const redeemed = this.redeemLink(linkCode);
         if (!redeemed) {
            await this.save();
            return this.reject(
               conn,
               ERRORS.BAD_LINK,
               "Codice sbagliato o scaduto. Chiedine uno nuovo dall'altro dispositivo.",
            );
         }
         const adopted = redeemed.player;
         if (redeemed.wasBot && this.state.game && currentTurn(this.state.game) === adopted.seat) await this.arm();
         await this.save();
         conn.setState({ token: adopted.token });
         this.send(conn, { type: S.ADOPT, token: adopted.token, name: adopted.name });
         this.send(conn, { type: S.WELCOME, seat: adopted.seat, spectator: false });
         this.broadcastLobby();
         this.sendGame(conn);
         return;
      }

      // Si entra a guardare (senza giocare) in qualsiasi momento. Chi è già un giocatore, invece, rientra al suo posto.
      if (!player && url.searchParams.get('role') === 'spectator') {
         if (this.spectatorList().length >= MAX_SPECTATORS && !this.spectatorList().some((s) => s.token === token)) {
            return this.reject(conn, ERRORS.ROOM_FULL, `Ci sono già ${MAX_SPECTATORS} spettatori.`);
         }
         const others = this.spectatorList().filter((s) => s.token !== token);
         const taken = [...this.state.players, ...others].map((p) => p.name);
         conn.setState({ token, spectator: true, name: assignName(name, roster, taken, SPECTATOR_LABEL) });
         this.send(conn, { type: S.WELCOME, seat: null, spectator: true });
         this.broadcastLobby();
         this.sendGame(conn);
         return;
      }

      if (!player) {
         if (this.state.phase !== 'lobby') {
            return this.wait(conn, token, rosterName(name, roster) ?? '');
         }
         if (this.state.players.length >= MAX_PLAYERS) {
            return this.reject(conn, ERRORS.ROOM_FULL, `La stanza è piena (massimo ${MAX_PLAYERS}).`);
         }
         const watching = this.spectatorList().filter((s) => s.token !== token);
         const taken = [...this.state.players, ...watching].map((p) => p.name);
         player = { token, name: assignName(name, roster, taken), seat: this.state.players.length };
         this.state.players.push(player);
         this.state.cardViewers = this.state.cardViewers.filter((t) => t !== token); // ora gioca: niente vista sulle mani
      } else if (player.bot && !player.addedBot) {
         // espulso a partita iniziata: se riapre il link riprende il suo posto, che il bot teneva al caldo
         player.bot = false;
         if (this.state.game && currentTurn(this.state.game) === player.seat) await this.arm();
      }

      await this.save();
      conn.setState({ token });
      this.send(conn, { type: S.WELCOME, seat: player.seat, spectator: false });
      this.broadcastLobby();
      this.sendGame(conn); // chi rientra a metà partita ritrova subito il tavolo
   }

   async onClose(conn) {
      this.broadcastLobby(conn.id);
      await this.noteEmpty(conn.id);
   }

   async onMessage(conn, raw) {
      // chi era già collegato quando è partita la manutenzione viene chiuso alla prima mossa
      if (MAINTENANCE) return conn.close(4003, 'maintenance');
      await this.sweep(); // durante il gioco l'allarme si sposta di continuo: si controlla anche qui
      const player = this.state.players.find((p) => p.token === conn.state?.token);
      let msg;
      try {
         msg = JSON.parse(raw);
      } catch {
         msg = null;
      }
      if (!player || !msg || typeof msg !== 'object')
         return this.deny(conn, ERRORS.BAD_REQUEST, 'Messaggio non valido.');

      if (msg.type === C.START) return this.start(conn, player);
      if (msg.type === C.READY) return this.setReady(conn, player, msg);
      if (msg.type === C.RENAME) return this.rename(conn, player, msg);
      if (msg.type === C.DRAW) return this.drawForDealer(conn, player);
      if (msg.type === C.SHUFFLE_SEATS) return this.shuffleSeats(conn, player);
      if (msg.type === C.BEGIN) return this.begin(conn, player);
      if (msg.type === C.DEAL) return this.act(conn, player, { type: ACTIONS.DEAL });
      if (msg.type === C.BID) return this.act(conn, player, { type: ACTIONS.BID, value: msg.value });
      if (msg.type === C.PLAY) return this.act(conn, player, { type: ACTIONS.PLAY, card: msg.card });
      if (msg.type === C.COLLECT) return this.act(conn, player, { type: ACTIONS.COLLECT });
      if (msg.type === C.SETTINGS) return this.setSettings(conn, player, msg);
      if (msg.type === C.PAUSE) return this.setPause(conn, player, msg);
      if (msg.type === C.CANCEL) return this.cancel(conn, player);
      if (msg.type === C.KICK) return this.kick(conn, player, msg);
      if (msg.type === C.SHOW_CARDS) return this.showCards(conn, player, msg);
      if (msg.type === C.ADD_BOT) return this.addBot(conn, player);
      if (msg.type === C.ADMIT) return this.admit(conn, player, msg);
      if (msg.type === C.SAY) return this.say(conn, player, msg);
      if (msg.type === C.LINK_CODE) return this.linkCode(conn, player);
      return this.deny(conn, ERRORS.BAD_REQUEST, 'Messaggio non previsto.');
   }

   // ---------- azioni ----------

   /** Partita iniziata e dispositivo mai visto: non si entra e non si vede niente, si aspetta un posto. */
   wait(conn, token, name) {
      if (this.waitingList().filter((w) => w.token !== token).length >= MAX_WAITING) {
         return this.reject(conn, ERRORS.ROOM_FULL, 'C’è già troppa gente in attesa.');
      }
      conn.setState({ token, waiting: true, name });
      this.send(conn, { type: S.WAITING });
      this.broadcastLobby();
   }

   /** Chi aspetta un posto (una voce per dispositivo, anche con più schede aperte). */
   waitingList(excludeId) {
      const seen = new Map();
      for (const c of this.getConnections()) {
         if (!c.state?.waiting || c.id === excludeId || seen.has(c.state.token)) continue;
         seen.set(c.state.token, { id: c.id, token: c.state.token, name: c.state.name });
      }
      return [...seen.values()];
   }

   /**
    * Fa sedere chi aspetta al posto di un giocatore (o lo manda via, con `seat: null`). Il posto passa al dispositivo
    * nuovo: nome, carte e punti restano; se il dispositivo di prima c'è ancora o ricompare, finisce lui in attesa.
    * Se il giocatore risulta collegato serve `force`: chi decide ha confermato che è una connessione rimasta appesa.
    */
   async admit(conn, player, msg) {
      const online = this.onlineTokens();
      if (player.seat !== gatekeeperSeat(this.state.players, online)) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'Lo decide chi ha creato la stanza.');
      }
      const waiter = this.waitingList().find((w) => w.id === msg.waiting);
      if (!waiter) return this.deny(conn, ERRORS.BAD_REQUEST, 'Non è più in attesa.');
      const devices = [...this.getConnections()].filter((c) => c.state?.token === waiter.token);
      if (msg.seat === null) {
         for (const c of devices) this.reject(c, ERRORS.KICKED, 'Sei stato rimosso dalla stanza.');
         return this.broadcastLobby();
      }

      const target = this.state.players.find((p) => p.seat === msg.seat);
      if (this.state.phase !== 'playing' || !target) {
         return this.deny(conn, ERRORS.BAD_REQUEST, 'Giocatore non trovato.');
      }
      if (!canGive(target, player.seat)) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, `Il posto di ${target.name} non si può dare.`);
      }
      // tra il tocco e adesso può essere tornato: senza conferma non lo si butta fuori
      if (!isVacant(target, online) && msg.force !== true) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, `${target.name} è tornato online.`);
      }
      const before = [...this.getConnections()].filter((c) => c.state?.token === target.token);
      const wasBot = target.bot === true;
      this.state.links = Object.fromEntries(
         Object.entries(this.state.links ?? {}).filter(([, l]) => l.token !== target.token),
      );
      target.token = waiter.token;
      target.bot = false;
      this.state.cardViewers = this.state.cardViewers.filter((t) => t !== waiter.token); // ora gioca
      if (wasBot && currentTurn(this.state.game) === target.seat) await this.arm();
      await this.save();
      // se dietro c'era davvero qualcuno, la sua app si ricollega da sola e va in attesa; una connessione morta sparisce
      for (const c of before) c.close(4001, 'replaced');
      for (const c of devices) {
         c.setState({ token: waiter.token });
         this.send(c, { type: S.WELCOME, seat: target.seat, spectator: false });
         this.sendGame(c);
      }
      this.broadcastLobby();
   }

   /** Codice per continuare da un altro dispositivo: vale 10 minuti e una volta sola. Lo vede solo chi l'ha chiesto. */
   async linkCode(conn, player) {
      if (player.bot) return this.deny(conn, ERRORS.NOT_ALLOWED, 'Non adesso.');
      const now = Date.now();
      const links = Object.fromEntries(
         Object.entries(this.state.links ?? {}).filter(([, l]) => l.expiresAt > now && l.token !== player.token),
      );
      let code;
      do {
         code = String(Math.floor(random() * 10 ** LINK_CODE_LENGTH)).padStart(LINK_CODE_LENGTH, '0');
      } while (links[code]);
      const expiresAt = now + LINK_CODE_TTL_MS;
      links[code] = { token: player.token, expiresAt };
      this.state.links = links;
      await this.save();
      this.send(conn, { type: S.LINK_CODE, code, expiresAt });
   }

   /** Il giocatore del codice (e lo consuma), oppure null. Troppi tentativi sbagliati annullano tutti i codici. */
   redeemLink(code) {
      const now = Date.now();
      const link = isLinkCode(code) ? this.state.links?.[code] : null;
      const player = link && link.expiresAt > now ? this.state.players.find((p) => p.token === link.token) : null;
      if (!player || (player.bot && player.addedBot)) {
         this.state.linkFails = (this.state.linkFails ?? 0) + 1;
         if (this.state.linkFails >= 8) {
            this.state.links = {};
            this.state.linkFails = 0;
         }
         return null;
      }
      delete this.state.links[code];
      this.state.linkFails = 0;
      const wasBot = !!player.bot;
      player.bot = false; // se era stato espulso, riprende il posto dal bot
      return { player, wasBot };
   }

   /** Nuvoletta al tavolo: arriva a tutti (spettatori compresi) e non si salva. */
   say(conn, player, msg) {
      if (this.state.phase !== 'playing' || !this.state.game) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'Le nuvolette si scrivono al tavolo.');
      }
      const text = cleanSay(msg.text);
      if (!text) return this.deny(conn, ERRORS.BAD_REQUEST, 'Scrivi qualcosa.');
      const now = Date.now();
      if (now - (conn.state?.saidAt ?? 0) < SAY_COOLDOWN_MS) return; // troppo veloce: si ignora in silenzio
      conn.setState({ ...conn.state, saidAt: now });
      this.broadcast(JSON.stringify({ type: S.SAID, seat: player.seat, text }));
   }

   /** L'host porta tutti al tavolo: prima i posti e il dealer, poi la prima mano. */
   async start(conn, player) {
      if (this.state.phase !== 'lobby') return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita è già iniziata.');
      if (player.seat !== 0) return this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può avviare.');
      if (this.state.players.length < MIN_PLAYERS) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, `Servono almeno ${MIN_PLAYERS} giocatori.`);
      }
      await this.goToTable();
   }

   /** Tutti al tavolo (fase 'setup'): l'ha deciso l'host, oppure sono tutti pronti. */
   async goToTable() {
      this.state.game = setupGame(this.state.players.length);
      for (const p of this.state.players) p.ready = false; // alla prossima sala d'attesa si ricomincia da capo
      this.state.recorded = false;
      this.state.phase = 'playing';
      await this.save();
      this.broadcastLobby();
      this.broadcastGame();
   }

   /** "Pronto" in sala d'attesa. Quando sono pronti tutti (e sono almeno 4) si va al tavolo da soli. */
   async setReady(conn, player, msg) {
      if (this.state.phase !== 'lobby') return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita è già iniziata.');
      player.ready = msg.ready === true;
      const all = this.state.players.every((p) => p.bot || p.ready);
      if (player.ready && all && this.state.players.length >= MIN_PLAYERS) return await this.goToTable();
      await this.save();
      this.broadcastLobby();
   }

   /** La rubrica degli amici (la decide il creatore del sito in /admin). Se non si riesce a leggerla è vuota. */
   async getRoster() {
      try {
         return (await this.env.Gate.get(this.env.Gate.idFromName('gate')).getSite()).roster ?? [];
      } catch (error) {
         console.error('rubrica non letta', error);
         return [];
      }
   }

   /** Chi è già nella stanza (solo i nomi): il modulo d'ingresso li mostra come occupati. */
   onRequest(request) {
      if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
      const names = [...this.state.players, ...this.spectatorList()].map((p) => p.name);
      // a partita iniziata si può toccare anche un nome già dentro: è qualcuno che torna, e va in attesa di un posto
      const started = this.state.phase !== 'lobby';
      const online = this.onlineTokens();
      const away = started ? this.state.players.filter((p) => isVacant(p, online)).map((p) => p.name) : [];
      return Response.json({ names, away, started }, { headers: { 'cache-control': 'no-store' } });
   }

   /** L'host dà il nome a un giocatore (nessuno cambia il proprio). A partita finita no: è già nello storico. */
   async rename(conn, player, msg) {
      if (player.seat !== 0) return this.deny(conn, ERRORS.NOT_ALLOWED, 'I nomi li decide chi ha creato la stanza.');
      const wanted = cleanName(msg.name);
      if (!wanted) return this.deny(conn, ERRORS.BAD_REQUEST, 'Scrivi un nome.');
      const target = this.state.players.find((p) => p.seat === msg.seat && !p.addedBot);
      const name = rosterName(wanted, await this.getRoster()) ?? wanted;
      if (this.state.game?.phase === 'finished') {
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita è finita: i nomi sono già nello storico.');
      }
      // mentre si leggeva la rubrica può essere uscito
      if (!target || !this.state.players.includes(target))
         return this.deny(conn, ERRORS.BAD_REQUEST, 'Giocatore non trovato.');
      const others = [...this.state.players.filter((p) => p !== target), ...this.spectatorList()].map((p) => p.name);
      if (isTaken(name, others)) return this.deny(conn, ERRORS.NOT_ALLOWED, `${name} è già nella stanza.`);
      target.name = name;
      await this.save();
      this.broadcastLobby();
   }

   /** Al tavolo prima della prima mano, e solo l'host: altrimenti si avvisa chi ha provato. */
   canSetup(conn, player) {
      if (player.seat !== 0) {
         this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può farlo.');
         return false;
      }
      if (this.state.phase === 'lobby') {
         this.deny(conn, ERRORS.NOT_ALLOWED, 'Prima avvia la partita.');
         return false;
      }
      if (this.state.game?.phase !== 'setup') {
         this.deny(conn, ERRORS.NOT_ALLOWED, 'La prima mano è già cominciata.');
         return false;
      }
      return true;
   }

   /** Estrae (o ri-estrae) il dealer: ognuno pesca una carta scoperta, vince la più alta. Da ora i posti sono bloccati. */
   async drawForDealer(conn, player) {
      if (!this.canSetup(conn, player)) return;
      this.state.game = drawForSetup(this.state.game, random).state;
      await this.save();
      this.broadcastGame();
   }

   /** Cambia i posti a sedere a caso (prima dell'estrazione). L'host resta al suo posto: gli altri si risiedono. */
   async shuffleSeats(conn, player) {
      if (!this.canSetup(conn, player)) return;
      if (this.state.game.draw)
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'Dopo l’estrazione i posti non si cambiano.');

      const [host, ...others] = this.state.players;
      let next = others;
      // il nuovo ordine deve essere davvero diverso dal precedente
      for (let i = 0; i < 12 && next.every((p, k) => p === others[k]); i++) next = shuffle(others, random);
      this.state.players = [host, ...next];
      this.renumber();
      await this.save();
      this.welcomeAll(); // i posti sono cambiati
      this.broadcastLobby();
      this.broadcastGame();
      // lo si dice a tutti, così l'app fa sentire e vedere che i posti sono cambiati
      this.broadcast(JSON.stringify({ type: S.SEATS_SHUFFLED, by: player.name }));
   }

   /** Comincia la prima mano dal dealer estratto: lui mescola e dà le carte. */
   async begin(conn, player) {
      if (!this.canSetup(conn, player)) return;
      const result = beginGame(this.state.game, random);
      if (result.error) return this.deny(conn, ERRORS.NOT_ALLOWED, result.error);
      this.state.game = result.state;
      await this.arm(DEAL_GRACE_MS); // il dealer estratto mescola
      await this.save();
      this.broadcastGame();
   }

   async act(conn, player, action) {
      if (this.state.phase !== 'playing') return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita non è iniziata.');
      if (this.state.paused) return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita è in pausa.');
      const result = applyAction(this.state.game, player.seat, action, { random });
      if (result.error) return this.deny(conn, ERRORS.NOT_ALLOWED, result.error);
      await this.commit(result.state);
   }

   /** L'host chiude la partita: stessi giocatori e stesse impostazioni, si torna alla sala d'attesa. */
   async cancel(conn, player) {
      if (player.seat !== 0) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può annullare la partita.');
      }
      if (this.state.phase !== 'playing') return this.deny(conn, ERRORS.NOT_ALLOWED, 'Non c’è una partita in corso.');

      this.state.phase = 'lobby';
      this.state.game = null;
      for (const p of this.state.players) p.ready = false;
      // chi era stato espulso a partita iniziata (e giocava il bot) non torna in sala d'attesa; i bot aggiunti sì
      this.state.players = this.state.players.filter((p) => !p.bot || p.addedBot);
      this.renumber();
      this.state.paused = false;
      this.state.pausedRemaining = null;
      this.state.deadline = null;
      await this.schedule();
      await this.save();
      this.welcomeAll(); // i posti possono essere cambiati
      this.broadcast(JSON.stringify({ type: S.CANCELLED, by: player.name }));
      this.broadcastLobby();
   }

   /**
    * L'host espelle un giocatore. In sala d'attesa il posto si libera; a partita iniziata il posto resta
    * (la partita non può continuare con meno giocatori) e gioca un bot. L'espulso viene solo fatto uscire: se riapre il
    * link rientra (in sala d'attesa come ultimo arrivato, a partita iniziata riprende il suo posto dal bot).
    */
   async kick(conn, player, msg) {
      if (player.seat !== 0) return this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può espellere.');
      if (typeof msg.spectator === 'string') return this.kickSpectator(conn, msg.spectator);
      const target = Number.isInteger(msg.seat) ? this.state.players.find((p) => p.seat === msg.seat) : null;
      if (!target) return this.deny(conn, ERRORS.BAD_REQUEST, 'Giocatore non trovato.');
      if (target.seat === 0) return this.deny(conn, ERRORS.NOT_ALLOWED, 'Non puoi espellere te stesso.');

      const atTable = this.state.phase === 'playing' && this.state.game.phase === 'setup'; // ancora nessuna mano
      const inGame = this.state.phase === 'playing' && !atTable; // a mano iniziata il posto resta e gioca un bot
      if (target.addedBot && inGame) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, `${target.name} è un bot: gioca fino alla fine della partita.`);
      }
      if (target.bot && !target.addedBot) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, `${target.name} è già stato espulso.`);
      }

      let backToLobby = false;
      if (inGame) {
         target.bot = true;
      } else {
         this.state.players = this.state.players.filter((p) => p !== target);
         this.renumber();
         if (atTable) {
            // il tavolo è cambiato: posti ed estrazione ricominciano, se si è ancora abbastanza
            if (this.state.players.length >= MIN_PLAYERS) this.state.game = setupGame(this.state.players.length);
            else {
               this.state.phase = 'lobby';
               this.state.game = null;
               backToLobby = true;
            }
         }
      }

      // l'espulso viene scollegato (nessun divieto: può rientrare dal link)
      for (const c of this.getConnections()) {
         if (c.state?.token !== target.token) continue;
         this.send(c, { type: S.ERROR, code: ERRORS.KICKED, message: 'Sei stato rimosso dalla stanza.' });
         c.close(4000, ERRORS.KICKED);
      }

      // se toccava a lui, ora muove il bot (senza toccare il tempo degli altri)
      if (inGame && currentTurn(this.state.game) === target.seat) await this.arm();
      await this.save();
      this.welcomeAll();
      if (backToLobby) this.broadcast(JSON.stringify({ type: S.CANCELLED, by: player.name }));
      this.broadcastLobby();
      this.broadcastGame();
   }

   /** L'host aggiunge un bot in sala d'attesa: occupa un posto come un giocatore qualsiasi. */
   async addBot(conn, player) {
      const roster = await this.getRoster(); // un bot non prende il nome di un amico
      if (player.seat !== 0) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può aggiungere bot.');
      }
      if (this.state.phase !== 'lobby') {
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'I bot si aggiungono in sala d’attesa, prima di iniziare.');
      }
      if (this.state.players.length >= MAX_PLAYERS) {
         return this.deny(conn, ERRORS.ROOM_FULL, `La stanza è piena (massimo ${MAX_PLAYERS}).`);
      }
      const used = new Set([...this.state.players.map((p) => p.name), ...roster].map((n) => n.toLowerCase()));
      const free = BOT_NAMES.filter((n) => !used.has(n.toLowerCase()));
      const name = free.length ? free[Math.floor(random() * free.length)] : `Bot ${this.state.players.length + 1}`;
      const token = `bot-${crypto.randomUUID()}`; // nessun dispositivo lo usa: serve solo a distinguerlo
      this.state.players.push({ token, name, seat: this.state.players.length, bot: true, addedBot: true });
      await this.save();
      this.broadcastLobby();
   }

   /** Salva il nuovo stato di gioco, riarma il timer e avvisa tutti. */
   async commit(game) {
      const prev = this.state.game;
      const trickClosed = game.lastTrick?.n !== prev.lastTrick?.n;
      // chi ha solo cambiato la sua dichiarazione non ricarica il tempo di chi deve dichiarare
      const countBids = (g) => g.bids.filter((b) => b !== null).length;
      const bidChanged = prev.phase === 'bidding' && game.phase === 'bidding' && countBids(prev) === countBids(game);
      this.state.game = game;
      if (game.phase === 'finished' && !this.state.recorded) {
         this.state.recorded = true;
         await this.recordGame(game);
      }
      if (bidChanged) {
         await this.save();
         this.broadcastGame();
         return;
      }
      // dopo una presa il tavolo resta in vista; prima di dare le carte il dealer mescola: niente fretta
      const grace =
         (trickClosed ? TRICK_GRACE_MS : 0) +
         (game.phase === 'collecting' ? COLLECT_GRACE_MS : 0) +
         (game.phase === 'dealing' ? (trickClosed && game.lastHand ? SUMMARY_GRACE_MS : DEAL_GRACE_MS) : 0);
      await this.arm(grace);
      await this.save();
      this.broadcastGame();
   }

   /** Scrive la partita finita nello storico: chi c'era, punti, mani centrate, classifica. Un errore qui non ferma il gioco. */
   async recordGame(game) {
      try {
         const stats = seatStats(game.history, game.playerCount);
         const places = ranking(game.totals);
         const players = this.state.players
            .map((p) => ({
               name: p.name,
               bot: p.bot === true,
               seat: p.seat,
               place: places.find((r) => r.seat === p.seat)?.place ?? null,
               points: game.totals[p.seat],
               exact: stats[p.seat].exact, // mani in cui ha preso esattamente quanto dichiarato
               hands: stats[p.seat].hands,
               taken: stats[p.seat].taken,
            }))
            .sort((a, b) => a.place - b.place || a.seat - b.seat);
         const endedAt = Date.now();
         await this.env.History.get(this.env.History.idFromName('history')).add({
            id: `${this.name}-${endedAt}`,
            room: this.name,
            endedAt,
            stake: this.state.stake ?? 0,
            paidPlaces: this.state.paidPlaces ?? 1,
            players,
         });
      } catch (error) {
         console.error('storico: partita non salvata', error);
      }
   }

   // ---------- impostazioni, pausa e timer ----------

   async setSettings(conn, player, msg) {
      if (player.seat !== 0) return this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può cambiarlo.');
      if (msg.stake !== undefined) return this.setStake(conn, msg.stake);
      if (msg.paidPlaces !== undefined) return this.setPaidPlaces(conn, msg.paidPlaces);
      if (!TURN_TIMER && msg.turnSeconds)
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'Il tempo per mossa per ora non c’è.');
      if (!TURN_SECONDS_OPTIONS.includes(msg.turnSeconds)) {
         return this.deny(conn, ERRORS.BAD_REQUEST, 'Tempo non valido.');
      }
      this.state.turnSeconds = msg.turnSeconds;
      if (this.state.paused) {
         // in pausa: il nuovo tempo vale per quando si riprende, da capo
         this.state.pausedRemaining = msg.turnSeconds ? msg.turnSeconds * 1000 : null;
      } else {
         await this.arm();
      }
      await this.save();
      this.broadcastLobby();
      this.broadcastGame();
   }

   /** La partita a soldi si può cambiare in sala d'attesa e a partita in corso, non quando è finita (è già nello storico). */
   moneyLocked() {
      return this.state.phase === 'playing' && this.state.game?.phase === 'finished';
   }

   /** Partita a soldi: la quota a testa. Se cambia, chi era pronto deve confermare di nuovo. */
   async setStake(conn, value) {
      if (this.moneyLocked())
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita è finita: la quota non cambia più.');
      const stake = cleanStake(value);
      if (stake === null) return this.deny(conn, ERRORS.BAD_REQUEST, 'Quota non valida.');
      if (stake === this.state.stake) return;
      this.state.stake = stake;
      for (const p of this.state.players) p.ready = false;
      await this.save();
      this.broadcastLobby();
   }

   /** Partita a soldi: vince solo il primo (1) o anche il secondo (2). Come la quota: azzera i "pronto". */
   async setPaidPlaces(conn, value) {
      if (this.moneyLocked()) return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita è finita: non si cambia più.');
      if (value !== 1 && value !== 2) return this.deny(conn, ERRORS.BAD_REQUEST, 'Scelta non valida.');
      if (value === (this.state.paidPlaces ?? 1)) return;
      this.state.paidPlaces = value;
      for (const p of this.state.players) p.ready = false;
      await this.save();
      this.broadcastLobby();
   }

   async setPause(conn, player, msg) {
      if (player.seat !== 0) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può fermare il gioco.');
      }
      if (this.state.phase !== 'playing' || ['finished', 'setup'].includes(this.state.game.phase)) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, 'Non c’è una mano in corso.');
      }
      const paused = msg.paused === true;
      if (paused === this.state.paused) return;
      // PAUSA DISATTIVATA (20/12): non si mette più in pausa; "Riprendi" funziona ancora per una stanza rimasta in pausa.
      // Per rimetterla: togliere questa riga e il commento intorno al pulsante in Game.vue.
      if (paused) return this.deny(conn, ERRORS.NOT_ALLOWED, 'La pausa per ora non c’è.');

      if (paused) {
         const left = this.state.deadline === null ? null : Math.max(0, this.state.deadline - Date.now());
         this.state.paused = true;
         this.state.pausedRemaining = left;
         this.state.deadline = null;
         await this.schedule();
      } else {
         const left = this.state.pausedRemaining;
         this.state.paused = false;
         this.state.pausedRemaining = null;
         await this.arm(0, left);
      }
      await this.save();
      this.broadcastGame();
   }

   /**
    * (Ri)avvia il timer del turno in corso. `extraMs` allunga il primo turno dopo una presa;
    * `remainingMs` riprende da dove si era fermato dopo una pausa.
    */
   async arm(extraMs = 0, remainingMs = null) {
      const s = this.state;
      const live = s.phase === 'playing' && s.game && !['finished', 'setup'].includes(s.game.phase) && !s.paused;
      if (!live) {
         s.deadline = null;
      } else if (this.isBotTurn()) {
         // tocca a un bot: "pensa" un attimo come una persona e poi muove da solo, anche senza timer
         const view = viewFor(s.game, currentTurn(s.game));
         s.deadline = Date.now() + extraMs + Math.round(botDelayMs(view, random));
      } else if (s.game.phase === 'collecting') {
         // presa completa: se chi ha vinto non la raccoglie, si raccoglie da sola (anche senza timer per mossa)
         s.deadline = Date.now() + (remainingMs ?? COLLECT_READY_MS + COLLECT_AUTO_MS);
      } else if (!TURN_TIMER || !s.turnSeconds) {
         s.deadline = null;
      } else {
         s.deadline = Date.now() + (remainingMs ?? s.turnSeconds * 1000 + extraMs);
      }
      await this.schedule();
   }

   /** L'host fa uscire uno spettatore. Se riapre il link può rientrare a guardare. */
   async kickSpectator(conn, id) {
      const target = [...this.getConnections()].find((c) => c.id === id && c.state?.spectator);
      if (!target) return this.deny(conn, ERRORS.BAD_REQUEST, 'Spettatore non trovato.');
      const token = target.state.token;
      this.state.cardViewers = this.state.cardViewers.filter((t) => t !== token);
      for (const c of this.getConnections()) {
         if (c.state?.token !== token) continue;
         this.send(c, { type: S.ERROR, code: ERRORS.KICKED, message: 'Sei stato rimosso dalla stanza.' });
         c.close(4000, ERRORS.KICKED);
      }
      await this.save();
      this.broadcastLobby();
   }

   /**
    * L'host fa vedere (o toglie) le mani di tutti a uno spettatore. Di base nessuno spettatore le vede: il permesso è
    * per persona, vale solo finché la stanza esiste e lo vedono tutti i giocatori (in `lobby.spectators[].cards`).
    */
   async showCards(conn, player, msg) {
      if (player.seat !== 0) return this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può farlo.');
      const target = [...this.getConnections()].find((c) => c.id === msg.spectator && c.state?.spectator);
      if (typeof msg.spectator !== 'string' || !target) {
         return this.deny(conn, ERRORS.BAD_REQUEST, 'Spettatore non trovato.');
      }
      const token = target.state.token;
      const others = this.state.cardViewers.filter((t) => t !== token);
      this.state.cardViewers = msg.on === true ? [...others, token] : others;
      await this.save();
      this.broadcastLobby();
      this.broadcastGame();
   }

   /** Chi sta guardando (una voce per dispositivo, anche con più schede aperte). */
   spectatorList(excludeId) {
      const seen = new Map();
      for (const c of this.getConnections()) {
         if (!c.state?.spectator || c.id === excludeId || seen.has(c.state.token)) continue;
         seen.set(c.state.token, { id: c.id, token: c.state.token, name: c.state.name });
      }
      return [...seen.values()];
   }

   /** Il turno in corso è di un giocatore espulso? */
   isBotTurn() {
      const s = this.state;
      if (!s.game) return false;
      const seat = currentTurn(s.game);
      return seat !== null && s.players[seat]?.bot === true;
   }

   /** Tempo scaduto: il server gioca al posto di chi non ha mosso. */
   async onAlarm() {
      const s = this.state;
      await this.sweep();

      // stanza abbandonata da troppo tempo (e ancora vuota): si chiude
      if (s.emptySince !== null && Date.now() >= s.emptySince + ROOM_TTL_MS && ![...this.getConnections()].length) {
         return await this.expire();
      }

      if (s.phase !== 'playing' || s.paused || s.deadline === null) return await this.schedule();
      if (Date.now() < s.deadline - 50) return await this.schedule(); // allarme in anticipo

      const seat = currentTurn(s.game);
      if (seat === null) return;
      // il bot decide da ciò che vede dal suo posto (mai le carte degli altri); chi ha lasciato scadere il tempo,
      // invece, riceve la mossa automatica più semplice
      const action = s.players[seat]?.bot ? botAction(viewFor(s.game, seat), random) : autoAction(s.game, seat);
      let result = applyAction(s.game, seat, action, { random });
      if (result.error) result = applyAction(s.game, seat, autoAction(s.game, seat), { random }); // per sicurezza
      if (result.error) return;
      await this.commit(result.state);
   }

   // ---------- helper ----------

   send(conn, message) {
      conn.send(JSON.stringify(message));
   }

   /** Azione non permessa: si avvisa solo chi l'ha provata, la connessione resta aperta. */
   deny(conn, code, message) {
      this.send(conn, { type: S.ERROR, code, message });
   }

   reject(conn, code, message) {
      this.send(conn, { type: S.ERROR, code, message });
      conn.close(4000, code);
   }

   /** I posti sono l'ordine di arrivo: dopo un'espulsione in sala d'attesa si rinumerano. */
   renumber() {
      this.state.players.forEach((p, i) => (p.seat = i));
   }

   /** Dice a ognuno qual è il suo posto (dopo che i posti sono cambiati). */
   welcomeAll() {
      for (const c of this.getConnections()) {
         const p = this.state.players.find((x) => x.token === c.state?.token);
         if (p) this.send(c, { type: S.WELCOME, seat: p.seat });
      }
   }

   /** Token dei giocatori con almeno una connessione aperta (escludendo quella che si sta chiudendo) */
   onlineTokens(excludeId) {
      const tokens = new Set();
      for (const c of this.getConnections()) {
         if (c.id !== excludeId && c.state?.token) tokens.add(c.state.token);
      }
      return tokens;
   }

   /** La partita vista dal posto di chi è connesso su `conn`. */
   sendGame(conn) {
      if (!this.state.game) return;
      const player = this.state.players.find((p) => p.token === conn.state?.token);
      // chi guarda riceve la vista senza posto: solo ciò che è pubblico
      const seat = player ? player.seat : conn.state?.spectator ? -1 : null;
      if (seat === null) return;
      // le mani di tutti le vede solo lo spettatore che l'host ha autorizzato
      const reveal = seat === -1 && this.state.cardViewers.includes(conn.state.token);
      this.send(conn, { type: S.GAME, view: viewFor(this.state.game, seat, { reveal }), timer: this.timerInfo() });
   }

   /** Stato del timer per l'app: i millisecondi restanti (non un orario), così gli orologi non devono coincidere. */
   timerInfo() {
      const s = this.state;
      // il bot non ha un conto alla rovescia da mostrare
      const collecting = s.game?.phase === 'collecting'; // la raccolta automatica non mostra il tempo
      const remainingMs =
         this.isBotTurn() || collecting
            ? null
            : s.paused
              ? s.pausedRemaining
              : s.deadline === null
                ? null
                : Math.max(0, s.deadline - Date.now());
      return { seconds: TURN_TIMER ? s.turnSeconds : 0, paused: s.paused, remainingMs };
   }

   /** A ognuno la sua vista: le carte degli altri non partono mai dal server. */
   broadcastGame() {
      for (const conn of this.getConnections()) this.sendGame(conn);
   }

   /** Vista pubblica della sala: mai i token */
   broadcastLobby(excludeId) {
      const online = this.onlineTokens(excludeId);
      this.broadcast(
         JSON.stringify({
            type: S.LOBBY,
            phase: this.state.phase,
            turnSeconds: TURN_TIMER ? this.state.turnSeconds : 0,
            stake: this.state.stake ?? 0,
            paidPlaces: this.state.paidPlaces ?? 1,
            spectators: this.spectatorList(excludeId).map(({ id, name, token }) => ({
               id,
               name,
               cards: this.state.cardViewers.includes(token),
            })),
            waiting: this.waitingList(excludeId).map(({ id, name }) => ({ id, name })),
            gatekeeper: gatekeeperSeat(this.state.players, online),
            players: this.state.players.map((p) => ({
               seat: p.seat,
               name: p.name,
               vacant: isVacant(p, online),
               online: p.bot ? true : online.has(p.token),
               host: p.seat === 0,
               bot: p.bot === true,
               addedBot: p.addedBot === true,
               ready: p.bot === true || p.ready === true,
            })),
         }),
         excludeId ? [excludeId] : [],
      );
   }
}
