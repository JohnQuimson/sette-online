// Worker Cloudflare: instrada /parties/room/<CODICE> alla stanza (Durable Object) con quel codice,
// /api/profile/* ai profili con PIN. Tutto il resto (l'app) lo servono gli "assets" configurati in wrangler.jsonc.
import { routePartykitRequest } from 'partyserver';
import { cleanName } from '../shared/protocol.js';
import { isValidPin, profileKey } from '../shared/profile.js';

export { Room } from './room.js';
export { Profile } from './profile.js';

const json = (body, status = 200) =>
   new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
   });

const STATUS = { bad_request: 400, wrong_pin: 401, not_found: 404, name_taken: 409, locked: 429 };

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

export default {
   async fetch(request, env) {
      const { pathname } = new URL(request.url);
      if (pathname === '/api/profile/register') return profileApi(request, env, 'register');
      if (pathname === '/api/profile/login') return profileApi(request, env, 'login');
      return (await routePartykitRequest(request, env)) ?? new Response('Not found', { status: 404 });
   },
};
