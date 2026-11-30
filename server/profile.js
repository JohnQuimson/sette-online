// Un profilo = un Durable Object con il nome del giocatore: tiene l'impronta del PIN (mai il PIN) e il token
// segreto del giocatore. Accedendo con nome e PIN da un altro dispositivo si riceve lo stesso token, quindi
// nelle stanze si rientra allo stesso posto (le stanze non sanno nulla dei profili: vedono solo il token).
import { DurableObject } from 'cloudflare:workers';
import { MAX_FAILS, lockSeconds } from '../shared/profile.js';

// Il PIN è corto: la vera difesa è il blocco dopo troppi errori. Poche iterazioni tengono basso il tempo di calcolo
// (il piano gratuito di Cloudflare ha un limite stretto di CPU per richiesta).
const ITERATIONS = 10_000;

const toHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomHex = (n) => toHex(crypto.getRandomValues(new Uint8Array(n)));

async function hashPin(pin, saltHex) {
   const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
   const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
   const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
      key,
      256,
   );
   return toHex(bits);
}

// Confronto a tempo costante: non rivela da dove differiscono due impronte
function sameHash(a, b) {
   if (a.length !== b.length) return false;
   let diff = 0;
   for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
   return diff === 0;
}

export class Profile extends DurableObject {
   /** Crea il profilo. Chi arriva prima si prende il nome. */
   async register(name, pin) {
      return this.ctx.blockConcurrencyWhile(async () => {
         if (await this.ctx.storage.get('p')) return { error: 'name_taken' };
         const salt = randomHex(16);
         const record = {
            name,
            salt,
            hash: await hashPin(pin, salt),
            token: randomHex(16),
            fails: 0, // errori di PIN di fila
            locks: 0, // quante volte il profilo si è bloccato (il blocco si allunga)
            lockedUntil: 0,
            createdAt: Date.now(),
         };
         await this.ctx.storage.put('p', record);
         return { ok: true, name: record.name, token: record.token };
      });
   }

   /** Verifica il PIN. Dopo troppi errori il profilo si blocca per un po'. */
   async login(pin) {
      return this.ctx.blockConcurrencyWhile(async () => {
         const p = await this.ctx.storage.get('p');
         if (!p) return { error: 'not_found' };

         const now = Date.now();
         if (p.lockedUntil > now) return { error: 'locked', retryInSeconds: Math.ceil((p.lockedUntil - now) / 1000) };

         if (!sameHash(await hashPin(pin, p.salt), p.hash)) {
            p.fails += 1;
            let result = { error: 'wrong_pin', attemptsLeft: MAX_FAILS - p.fails };
            if (p.fails >= MAX_FAILS) {
               const seconds = lockSeconds(p.locks);
               p.lockedUntil = now + seconds * 1000;
               p.locks += 1;
               p.fails = 0;
               result = { error: 'locked', retryInSeconds: seconds };
            }
            await this.ctx.storage.put('p', p);
            return result;
         }

         if (p.fails || p.locks) {
            p.fails = 0;
            p.locks = 0;
            await this.ctx.storage.put('p', p);
         }
         return { ok: true, name: p.name, token: p.token };
      });
   }
}
