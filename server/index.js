// Worker Cloudflare: instrada /parties/room/<CODICE> alla stanza (Durable Object) con quel codice.
// Tutto il resto (l'app) lo servono gli "assets" configurati in wrangler.jsonc.
import { routePartykitRequest } from 'partyserver';

export { Room } from './room.js';

export default {
   async fetch(request, env) {
      return (await routePartykitRequest(request, env)) ?? new Response('Not found', { status: 404 });
   },
};
