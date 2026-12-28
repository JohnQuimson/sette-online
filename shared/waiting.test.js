import { describe, it, expect } from 'vitest';
import { isVacant, canGive, gatekeeperSeat } from './waiting.js';

const players = [
   { seat: 0, token: 'host' },
   { seat: 1, token: 'anna' },
   { seat: 2, token: 'espulso', bot: true },
   { seat: 3, token: 'bot-1', bot: true, addedBot: true },
];

describe('posti per chi aspetta', () => {
   it('libero solo se il giocatore è scollegato', () => {
      expect(isVacant(players[1], new Set(['host', 'anna']))).toBe(false);
      expect(isVacant(players[1], new Set(['host']))).toBe(true);
   });
   it('il posto di un espulso si può dare, quello di un bot aggiunto mai', () => {
      expect(isVacant(players[2], new Set())).toBe(true);
      expect(isVacant(players[3], new Set())).toBe(false);
   });
});

describe('posti che si possono dare', () => {
   it('quelli di tutte le persone tranne chi decide, mai i bot aggiunti', () => {
      expect(players.map((p) => canGive(p, 0))).toEqual([false, true, true, false]);
   });
});

describe('chi fa entrare', () => {
   it("è l'host finché è collegato", () => {
      expect(gatekeeperSeat(players, new Set(['host', 'anna']))).toBe(0);
   });
   it("se l'host è scollegato, il primo giocatore collegato (mai un bot)", () => {
      expect(gatekeeperSeat(players, new Set(['anna', 'espulso']))).toBe(1);
      expect(gatekeeperSeat(players, new Set(['bot-1']))).toBe(null);
   });
});
