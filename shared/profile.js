// Profili: un nome con un PIN, per ritrovare lo stesso giocatore (e lo stesso posto nelle stanze) da qualsiasi
// dispositivo. Senza profilo si gioca come ospite, con il solo token del dispositivo (vedi identity.js).
//
// Il server non salva mai il PIN, ma un'impronta con sale (vedi server/profile.js). Qui solo regole pure.

import { cleanName } from './protocol.js';

export const PIN_MIN = 4;
export const PIN_MAX = 6;

/** Il PIN è fatto solo di cifre, da 4 a 6. */
export const isValidPin = (pin) => typeof pin === 'string' && new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin);

/** Chiave del profilo: "Anna" e "anna " sono lo stesso nome. */
export function profileKey(name) {
   return cleanName(name).normalize('NFKC').toLocaleLowerCase('it');
}

/** Dopo troppi PIN sbagliati il profilo si blocca per un po': 5 errori → 1 minuto, poi sempre di più (max 1 ora). */
export const MAX_FAILS = 5;
export function lockSeconds(lockCount) {
   return Math.min(3600, 60 * 2 ** Math.max(0, lockCount));
}
