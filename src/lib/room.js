// Connessione a una stanza. PartySocket si riconnette da solo se la rete cade.
import PartySocket from 'partysocket';
import { getToken } from './identity.js';

// `spectator`: si entra a guardare senza giocare (se il dispositivo è già un giocatore della stanza, rientra al suo posto)
// `name` può essere una funzione: si rilegge a ogni (ri)connessione, così il nome cambiato in sala d'attesa resta
// `link`: funzione che dà il codice preso da un altro dispositivo (o null): vale solo finché il server non lo accetta
export function connectRoom(code, name, onMessage, { spectator = false, link = () => null } = {}) {
   const getName = typeof name === 'function' ? name : () => name;
   const socket = new PartySocket({
      host: location.host, // in sviluppo Vite inoltra /parties a wrangler (vite.config.js)
      party: 'room',
      room: code,
      query: () => {
         const linkCode = link();
         return {
            token: getToken(),
            name: getName(),
            ...(spectator ? { role: 'spectator' } : {}),
            ...(linkCode ? { link: linkCode } : {}),
         };
      },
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
