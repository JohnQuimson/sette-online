import { describe, it, expect } from 'vitest';
import { cleanSay, MAX_SAY_LENGTH } from './protocol.js';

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
