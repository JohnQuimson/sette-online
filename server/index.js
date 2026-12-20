// Worker Cloudflare: instrada /parties/room/<CODICE> alla stanza (Durable Object) con quel codice,
// /api/profile/* ai profili con PIN, /api/rooms alla creazione delle stanze (PIN del creatore). Tutto il resto (l'app) lo servono gli "assets" configurati in wrangler.jsonc.
import { routePartykitRequest } from 'partyserver';
import { cleanName, tidyWords, DEFAULT_WORDS } from '../shared/protocol.js';
import { isValidPin, profileKey } from '../shared/profile.js';
import { MAINTENANCE } from '../shared/maintenance.js';

export { Room } from './room.js';
export { Profile } from './profile.js';
export { Gate } from './gate.js';
export { History } from './history.js';

const json = (body, status = 200) =>
   new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
   });

const STATUS = { bad_request: 400, wrong_pin: 401, not_found: 404, name_taken: 409, locked: 429, not_configured: 503 };

/** POST /api/profile/register e /api/profile/login, con { name, pin } */
async function profileApi(request, env, action) {
   if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
   if (Number(request.headers.get('content-length') ?? 0) > 1024) return json({ error: 'bad_request' }, 400);

   let body = null;
   try {
      body = await request.json();
   } catch {
      // corpo non valido: sotto
   }
   const name = cleanName(body?.name);
   if (!name || !isValidPin(body?.pin)) return json({ error: 'bad_request' }, 400);

   const stub = env.Profile.get(env.Profile.idFromName(profileKey(name)));
   const result = action === 'register' ? await stub.register(name, body.pin) : await stub.login(body.pin);
   return json(result, result.error ? (STATUS[result.error] ?? 400) : 200);
}

/** POST /api/rooms con { pin }: chi conosce il PIN del creatore riceve il codice di una stanza nuova. */
async function createRoomApi(request, env) {
   if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
   if (Number(request.headers.get('content-length') ?? 0) > 256) return json({ error: 'bad_request' }, 400);

   let body = null;
   try {
      body = await request.json();
   } catch {
      // corpo non valido: sotto
   }
   if (!isValidPin(body?.pin)) return json({ error: 'bad_request' }, 400);

   const gate = env.Gate.get(env.Gate.idFromName('gate'));
   const result = await gate.create(body.pin, env.CREATE_PIN);
   return json(result, result.error ? (STATUS[result.error] ?? 400) : 200);
}

/** GET /api/words: le parole della chat per tutti. POST /api/words { pin, words }: le cambia il creatore. */
async function wordsApi(request, env) {
   const gate = env.Gate.get(env.Gate.idFromName('gate'));
   if (request.method === 'GET') return json({ words: (await gate.getWords()) ?? DEFAULT_WORDS });
   if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
   if (Number(request.headers.get('content-length') ?? 0) > 4096) return json({ error: 'bad_request' }, 400);
   let body = null;
   try {
      body = await request.json();
   } catch {
      // corpo non valido: sotto
   }
   const words = tidyWords(body?.words);
   if (!isValidPin(body?.pin) || !words) return json({ error: 'bad_request' }, 400);
   const result = await gate.setWords(body.pin, env.CREATE_PIN, words);
   return json(result, result.error ? (STATUS[result.error] ?? 400) : 200);
}

/** GET /api/history: le ultime partite finite, dalla più recente. */
async function historyApi(request, env) {
   if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
   const games = await env.History.get(env.History.idFromName('history')).list(100);
   return json({ games });
}

export default {
   async fetch(request, env) {
      const { pathname } = new URL(request.url);
      // in manutenzione non passa niente: né stanze né API (l'app resta visibile e mostra l'avviso)
      if (MAINTENANCE && (pathname.startsWith('/parties/') || pathname.startsWith('/api/'))) {
         return json({ error: 'maintenance' }, 503);
      }
      if (pathname === '/api/profile/register') return profileApi(request, env, 'register');
      if (pathname === '/api/profile/login') return profileApi(request, env, 'login');
      if (pathname === '/api/rooms') return createRoomApi(request, env);
      if (pathname === '/api/history') return historyApi(request, env);
      if (pathname === '/api/words') return wordsApi(request, env);
      return (await routePartykitRequest(request, env)) ?? new Response('Not found', { status: 404 });
   },
};
