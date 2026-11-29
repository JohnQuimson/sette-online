// Una stanza = una partita. È il "mazziere": tiene lo stato completo e decide cosa può vedere ciascuno.
// Per ora gestisce solo la sala d'attesa; dichiarazioni e prese arrivano nelle fasi successive.
import { Server } from 'partyserver';
import { MAX_PLAYERS } from '../shared/cards.js';
import { S, ERRORS, cleanName, isValidRoomCode } from '../shared/protocol.js';

const STATE_KEY = 'state';

export class Room extends Server {
   // La stanza può "dormire" tra un messaggio e l'altro senza chiudere le connessioni (gratis e senza costi di attesa)
   static options = { hibernate: true };

   /** Stato salvato: sopravvive a riavvii e ibernazione */
   state = { phase: 'lobby', players: [] }; // players: [{ token, name, seat }]

   async onStart() {
      this.state = (await this.ctx.storage.get(STATE_KEY)) ?? this.state;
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
   }

   onClose(conn) {
      this.broadcastLobby(conn.id);
   }

   onMessage(conn) {
      // Nessun messaggio dall'app ancora previsto (arriveranno con dichiarazioni e carte)
      this.send(conn, { type: S.ERROR, code: ERRORS.BAD_REQUEST, message: 'Messaggio non previsto.' });
   }

   // ---------- helper ----------

   send(conn, message) {
      conn.send(JSON.stringify(message));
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
