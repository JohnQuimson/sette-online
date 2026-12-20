import { describe, it, expect } from 'vitest';
import { cleanSay, MAX_SAY_LENGTH, tidyWords, MAX_WORDS } from './protocol.js';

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
