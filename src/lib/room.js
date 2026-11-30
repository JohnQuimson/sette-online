// Connessione a una stanza. PartySocket si riconnette da solo se la rete cade.
import PartySocket from 'partysocket';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@shared/protocol.js';
import { getToken } from './identity.js';

// `spectator`: si entra a guardare senza giocare (se il dispositivo è già un giocatore della stanza, rientra al suo posto)
export function connectRoom(code, name, onMessage, { spectator = false } = {}) {
   const socket = new PartySocket({
      host: location.host, // in sviluppo Vite inoltra /parties a wrangler (vite.config.js)
      party: 'room',
      room: code,
      query: { token: getToken(), name, ...(spectator ? { role: 'spectator' } : {}) },
   });

   socket.addEventListener('message', (event) => {
      try {
         onMessage(JSON.parse(event.data));
      } catch {
         // messaggio non JSON: ignorato
      }
   });

   return socket;
}

export function randomRoomCode() {
   const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
   return [...bytes].map((b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join('');
}
