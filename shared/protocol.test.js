import { describe, it, expect } from 'vitest';
import {
   cleanSay,
   MAX_SAY_LENGTH,
   tidyWords,
   MAX_WORDS,
   tidyRoster,
   cleanLook,
   DEFAULT_LOOK,
   MAX_ROSTER,
} from './protocol.js';

describe('tidyWords (parole della chat)', () => {
   it('pulisce, toglie vuoti e doppioni e tiene al massimo MAX_WORDS', () => {
      expect(tidyWords(['  Ciao  ', 'Ciao', '', 3, 'Vai   vai'])).toEqual(['Ciao', 'Vai vai']);
      expect(tidyWords(Array.from({ length: 30 }, (_, i) => `p${i}`))).toHaveLength(MAX_WORDS);
   });

   it('rifiuta ciò che non è una lista', () => {
      expect(tidyWords('ciao')).toBeNull();
      expect(tidyWords(null)).toBeNull();
   });
});

describe('cleanSay (nuvolette)', () => {
   it('compatta gli spazi e toglie gli a capo', () => {
      expect(cleanSay('  ciao \n\n  scarso\t ')).toBe('ciao scarso');
   });

   it('taglia a MAX_SAY_LENGTH caratteri, senza spezzare le emoji', () => {
      expect([...cleanSay('a'.repeat(200))].length).toBe(MAX_SAY_LENGTH);
      const emoji = cleanSay('😀'.repeat(100));
      expect([...emoji].length).toBe(MAX_SAY_LENGTH);
      expect(emoji).not.toContain('\uFFFD');
   });

   it('vuoto o non testo diventa stringa vuota', () => {
      expect(cleanSay('   ')).toBe('');
      expect(cleanSay(null)).toBe('');
      expect(cleanSay(undefined)).toBe('');
   });
});

describe('rubrica e aspetto', () => {
   it('pulisce la rubrica: spazi, doppioni senza badare alle maiuscole, massimo', () => {
      expect(tidyRoster(['  Sara ', 'sara', 'Luca  Bianchi', '', 3, 'Marco'])).toEqual([
         'Sara',
         'Luca Bianchi',
         'Marco',
      ]);
      expect(tidyRoster('Sara')).toBeNull();
      expect(tidyRoster(Array.from({ length: 60 }, (_, i) => 'N' + i))).toHaveLength(MAX_ROSTER);
   });

   it("tiene solo colori e scelte validi dell'aspetto", () => {
      expect(cleanLook(null)).toEqual(DEFAULT_LOOK);
      const look = cleanLook({ felt: '#0A3B2C', rail: 'red', pattern: 'quadri', numbers: 'gotici', extra: 1 });
      expect(look.felt).toBe('#0a3b2c');
      expect(look.rail).toBe(DEFAULT_LOOK.rail);
      expect(look.pattern).toBe('quadri');
      expect(look.numbers).toBe('moderni');
      expect(look.extra).toBeUndefined();
   });
});
