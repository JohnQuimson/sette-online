// Il cancello delle stanze: solo chi conosce il PIN del creatore (segreto CREATE_PIN del Worker) può far nascere una
// stanza. Chi lo indovina riceve un codice che vale per un quarto d'ora; la stanza, alla prima connessione, lo "consuma".
// Una stanza senza giocatori che non ha un codice valido non esiste: chi apre un codice inventato non la crea.
//
// Il PIN è corto: la vera difesa è il blocco dopo troppi errori (stesse regole dei profili).
//
// Qui stanno anche le parole della chat rapida, la rubrica degli amici e l'aspetto del sito (colori di tavolo e carte):
// li legge chiunque, li cambia solo chi ha il PIN.
import { DurableObject } from 'cloudflare:workers';
import { MAX_FAILS, lockSeconds } from '../shared/profile.js';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../shared/protocol.js';

const PENDING_MS = 15 * 60 * 1000; // quanto tempo ha chi ha il codice per entrare nella stanza appena creata
const KEY = 'g';

const toHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const digest = async (text) => toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));

// Confronto a tempo costante tra due impronte
function sameHash(a, b) {
   if (a.length !== b.length) return false;
   let diff = 0;
   for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
   return diff === 0;
}

function randomCode() {
   const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
   return [...bytes].map((b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join('');
}

export class Gate extends DurableObject {
   async load() {
      return (await this.ctx.storage.get(KEY)) ?? { fails: 0, locks: 0, lockedUntil: 0, pending: {} };
   }

   /** Controlla il PIN del creatore con il blocco dopo troppi errori. null se è giusto, altrimenti l'errore (già salvato). */
   async checkPin(g, pin, expected) {
      if (typeof expected !== 'string' || !expected) return { error: 'not_configured' };
      const now = Date.now();
      if (g.lockedUntil > now) return { error: 'locked', retryInSeconds: Math.ceil((g.lockedUntil - now) / 1000) };
      if (!sameHash(await digest(pin), await digest(expected))) {
         g.fails += 1;
         let result = { error: 'wrong_pin', attemptsLeft: MAX_FAILS - g.fails };
         if (g.fails >= MAX_FAILS) {
            const seconds = lockSeconds(g.locks);
            g.lockedUntil = now + seconds * 1000;
            g.locks += 1;
            g.fails = 0;
            result = { error: 'locked', retryInSeconds: seconds };
         }
         await this.ctx.storage.put(KEY, g);
         return result;
      }
      g.fails = 0;
      g.locks = 0;
      return null;
   }

   /** Verifica il PIN del creatore (`expected`, dal segreto del Worker) e, se è giusto, riserva un codice stanza. */
   async create(pin, expected) {
      return this.ctx.blockConcurrencyWhile(async () => {
         const g = await this.load();
         const denied = await this.checkPin(g, pin, expected);
         if (denied) return denied;
         const now = Date.now();
         for (const [code, until] of Object.entries(g.pending)) if (until <= now) delete g.pending[code];
         let code = randomCode();
         while (g.pending[code]) code = randomCode();
         g.pending[code] = now + PENDING_MS;
         await this.ctx.storage.put(KEY, g);
         return { ok: true, code };
      });
   }

   /** Le parole della chat (null se il creatore non le ha mai cambiate: valgono quelle di base). */
   async getWords() {
      return (await this.load()).words ?? null;
   }

   /** Il creatore cambia le parole della chat per tutti. `words` è già pulita (tidyWords). */
   async setWords(pin, expected, words) {
      return this.ctx.blockConcurrencyWhile(async () => {
         const g = await this.load();
         const denied = await this.checkPin(g, pin, expected);
         if (denied) return denied;
         g.words = words;
         await this.ctx.storage.put(KEY, g);
         return { ok: true, words };
      });
   }

   /** Rubrica degli amici e aspetto del sito (null se il creatore non li ha mai salvati). */
   async getSite() {
      const g = await this.load();
      return { words: g.words ?? null, roster: g.roster ?? null, look: g.look ?? null };
   }

   /** Il creatore salva la rubrica (`key` = 'roster') o l'aspetto (`key` = 'look'); `value` è già pulito. */
   async setSite(pin, expected, key, value) {
      if (key !== 'roster' && key !== 'look') return { error: 'bad_request' };
      return this.ctx.blockConcurrencyWhile(async () => {
         const g = await this.load();
         const denied = await this.checkPin(g, pin, expected);
         if (denied) return denied;
         g[key] = value;
         await this.ctx.storage.put(KEY, g);
         return { ok: true, [key]: value };
      });
   }

   /** Solo il controllo del PIN (per entrare nella pagina /admin), con lo stesso blocco dopo troppi errori. */
   async checkOnly(pin, expected) {
      return this.ctx.blockConcurrencyWhile(async () => {
         const g = await this.load();
         const denied = await this.checkPin(g, pin, expected);
         if (denied) return denied;
         await this.ctx.storage.put(KEY, g);
         return { ok: true };
      });
   }

   /** La stanza `code` chiede se può nascere: sì, una volta sola, se il codice è stato riservato da poco. */
   async consume(code) {
      return this.ctx.blockConcurrencyWhile(async () => {
         const g = await this.load();
         const until = g.pending[code];
         if (!until) return false;
         delete g.pending[code];
         await this.ctx.storage.put(KEY, g);
         return until > Date.now();
      });
   }
}
