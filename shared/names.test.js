import { describe, it, expect } from 'vitest';
import { assignName, rosterName, isTaken, SPECTATOR_LABEL } from './names.js';

const ROSTER = ['Jery', 'Ste', 'John'];

describe('nomi nella stanza', () => {
   it('un nome della rubrica si tiene, scritto come in rubrica', () => {
      expect(assignName(' jery ', ROSTER, [])).toBe('Jery');
      expect(rosterName('STE', ROSTER)).toBe('Ste');
   });

   it('un nome fuori dalla rubrica (o vuoto) diventa Player N, con il primo numero libero', () => {
      expect(assignName('xXx', ROSTER, [])).toBe('Player 1');
      expect(assignName('', ROSTER, ['John', 'Player 1'])).toBe('Player 2');
      expect(assignName('', ROSTER, ['Player 2'])).toBe('Player 1');
      expect(assignName(undefined, [], [])).toBe('Player 1');
   });

   it('due persone non hanno mai lo stesso nome', () => {
      expect(assignName('John', ROSTER, ['john'])).toBe('Player 1');
      expect(isTaken('Ste', ['STE'])).toBe(true);
   });

   it('chi guarda ha un numero a parte', () => {
      expect(assignName('', ROSTER, ['Player 1'], SPECTATOR_LABEL)).toBe('Spettatore 1');
   });
});
