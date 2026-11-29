// Una stanza = una partita. È il "mazziere": tiene lo stato completo e decide cosa può vedere ciascuno.
// Sala d'attesa e partita: la logica di gioco sta in shared/game.js, qui si controlla chi può fare cosa
// e a ciascuno si manda solo la sua vista (mai le carte degli altri, mai i token).
import { Server } from 'partyserver';
import { MIN_PLAYERS, MAX_PLAYERS } from '../shared/cards.js';
import { S, C, ERRORS, cleanName, isValidRoomCode } from '../shared/protocol.js';
import { startGame, applyAction, viewFor, ACTIONS } from '../shared/game.js';

const STATE_KEY = 'state';

// Casualità vera per mescolare (Math.random va bene per gioco tra amici, ma qui costa niente)
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export class Room extends Server {
   // La stanza può "dormire" tra un messaggio e l'altro senza chiudere le connessioni (gratis e senza costi di attesa)
   static options = { hibernate: true };

   /** Stato salvato: sopravvive a riavvii e ibernazione */
   state = { phase: 'lobby', players: [], game: null }; // players: [{ token, name, seat }]; game: vedi shared/game.js

   async onStart() {
      // il merge tiene valide anche le stanze salvate prima che esistesse `game`
      this.state = { ...this.state, ...(await this.ctx.storage.get(STATE_KEY)) };
   }

   async save() {
      await this.ctx.storage.put(STATE_KEY, this.state);
   }

   async onConnect(conn, ctx) {
      const url = new URL(ctx.request.url);
      const token = url.searchParams.get('token') ?? '';
      const name = cleanName(url.searchParams.get('name'));

      if (!isValidRoomCode(this.name) || !/^[\w-]{16,64}$/.test(token) || !name) {
         return this.reject(conn, ERRORS.BAD_REQUEST, 'Richiesta non valida.');
      }

      let player = this.state.players.find((p) => p.token === token);

      if (!player) {
         if (this.state.phase !== 'lobby') {
            return this.reject(conn, ERRORS.GAME_STARTED, 'La partita è già iniziata.');
         }
         if (this.state.players.length >= MAX_PLAYERS) {
            return this.reject(conn, ERRORS.ROOM_FULL, `La stanza è piena (massimo ${MAX_PLAYERS}).`);
         }
         player = { token, name, seat: this.state.players.length };
         this.state.players.push(player);
      } else if (this.state.phase === 'lobby') {
         player.name = name; // in sala d'attesa si può cambiare nome rientrando
      }

      await this.save();
      conn.setState({ token });
      this.send(conn, { type: S.WELCOME, seat: player.seat });
      this.broadcastLobby();
      this.sendGame(conn); // chi rientra a metà partita ritrova subito il tavolo
   }

   onClose(conn) {
      this.broadcastLobby(conn.id);
   }

   async onMessage(conn, raw) {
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
      if (msg.type === C.BID) return this.act(conn, player, { type: ACTIONS.BID, value: msg.value });
      if (msg.type === C.PLAY) return this.act(conn, player, { type: ACTIONS.PLAY, card: msg.card });
      return this.deny(conn, ERRORS.BAD_REQUEST, 'Messaggio non previsto.');
   }

   // ---------- azioni ----------

   async start(conn, player) {
      if (this.state.phase !== 'lobby') return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita è già iniziata.');
      if (player.seat !== 0) return this.deny(conn, ERRORS.NOT_ALLOWED, 'Solo chi ha creato la stanza può avviare.');
      if (this.state.players.length < MIN_PLAYERS) {
         return this.deny(conn, ERRORS.NOT_ALLOWED, `Servono almeno ${MIN_PLAYERS} giocatori.`);
      }

      this.state.game = startGame(this.state.players.length, { random });
      this.state.phase = 'playing';
      await this.save();
      this.broadcastLobby();
      this.broadcastGame();
   }

   async act(conn, player, action) {
      if (this.state.phase !== 'playing') return this.deny(conn, ERRORS.NOT_ALLOWED, 'La partita non è iniziata.');
      const result = applyAction(this.state.game, player.seat, action, { random });
      if (result.error) return this.deny(conn, ERRORS.NOT_ALLOWED, result.error);

      this.state.game = result.state;
      await this.save();
      this.broadcastGame();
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
      const player = this.state.players.find((p) => p.token === conn.state?.token);
      if (!this.state.game || !player) return;
      this.send(conn, { type: S.GAME, view: viewFor(this.state.game, player.seat) });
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
            players: this.state.players.map((p) => ({
               seat: p.seat,
               name: p.name,
               online: online.has(p.token),
               host: p.seat === 0,
            })),
         }),
         excludeId ? [excludeId] : [],
      );
   }
}
