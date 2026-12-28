// Connessione a una stanza. PartySocket si riconnette da solo se la rete cade.
import PartySocket from 'partysocket';
import { PING, PONG, PING_EVERY_MS } from '@shared/protocol.js';
import { getToken } from './identity.js';

const PONG_WAIT_MS = 8000; // nessuna risposta entro tanto: la connessione è morta anche se il browser non lo sa

// `spectator`: si entra a guardare senza giocare (se il dispositivo è già un giocatore della stanza, rientra al suo posto)
// `name` può essere una funzione: si rilegge a ogni (ri)connessione. È il nome toccato in "Chi sei?" ('' se non si è in elenco)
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

   keepAlive(socket);
   socket.addEventListener('message', (event) => {
      if (event.data === PONG) return;
      try {
         onMessage(JSON.parse(event.data));
      } catch {
         // messaggio non JSON: ignorato
      }
   });

   return socket;
}

/**
 * Dice al server "ci sono" e si accorge da solo di una connessione morta (rete cambiata, telefono risvegliato):
 * senza, il browser può restare minuti convinto di essere collegato. Smette quando il socket viene chiuso.
 */
function keepAlive(socket) {
   let heardAt = Date.now();
   let waitTimer = null;
   socket.addEventListener('message', () => (heardAt = Date.now()));

   function ping() {
      if (!socket.shouldReconnect) return stop();
      if (socket.readyState !== WebSocket.OPEN) return; // si sta già ricollegando
      const sentAt = Date.now();
      socket.send(PING);
      clearTimeout(waitTimer);
      waitTimer = setTimeout(() => {
         if (socket.shouldReconnect && heardAt < sentAt) socket.reconnect();
      }, PONG_WAIT_MS);
   }
   const onWake = () => document.visibilityState === 'visible' && ping();
   const timer = setInterval(ping, PING_EVERY_MS);
   socket.addEventListener('open', ping);
   document.addEventListener('visibilitychange', onWake);
   window.addEventListener('online', onWake);

   function stop() {
      clearInterval(timer);
      clearTimeout(waitTimer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
   }
}
