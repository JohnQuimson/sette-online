// Chi si chiama come, dentro una stanza. I nomi si prendono solo dalla rubrica degli amici (la decide il creatore del
// sito in /admin): chi non è in elenco entra come "Player 1", "Player 2"… e il nome glielo dà chi ha creato la stanza.
import { cleanName } from './protocol.js';

export const PLAYER_LABEL = 'Player';
export const SPECTATOR_LABEL = 'Spettatore';

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** Il nome come è scritto in rubrica (maiuscole e spazi non contano), oppure null se non c'è. */
export function rosterName(name, roster) {
   const clean = cleanName(name);
   return clean ? (roster.find((r) => same(r, clean)) ?? null) : null;
}

/** Il nome è già di qualcun altro nella stanza? */
export const isTaken = (name, taken) => taken.some((t) => same(t, name));

/** Il nome con cui si entra: quello della rubrica se c'è ed è libero, altrimenti il primo "Player N" libero. */
export function assignName(requested, roster, taken, label = PLAYER_LABEL) {
   const known = rosterName(requested, roster);
   if (known && !isTaken(known, taken)) return known;
   let n = 1;
   while (isTaken(`${label} ${n}`, taken)) n += 1;
   return `${label} ${n}`;
}
