import { describe, it, expect } from 'vitest';
import { tableLayout, CARD_RATIO } from './table-layout.js';

// Spazi reali del tavolo: iPhone in verticale e in orizzontale, con e senza le barre di Safari, e telefoni più piccoli
const SPACES = [
   [377, 400],
   [377, 360],
   [377, 300],
   [359, 330],
   [344, 300],
   [343, 240],
   [343, 257],
   [328, 266],
   [304, 300],
   [514, 160],
   [500, 176],
   [439, 204],
   [506, 157],
   [506, 249],
   [455, 165],
   [620, 230],
   [700, 260],
];

const box = (x, y, w, h) => ({ l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 });
const hit = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;

describe('tableLayout', () => {
   for (const [w, h] of SPACES)
      for (const n of [4, 5, 6, 7])
         it(`${w}x${h}, ${n} giocatori: niente si copre e niente esce`, () => {
            const t = tableLayout(w, h, n);
            expect(t.seats).toHaveLength(n);
            const items = [];
            t.seats.forEach((s, i) => {
               items.push([`riquadro ${i}`, box(s.chip.x, s.chip.y, s.chip.w, t.chipH)]);
               items.push([`carta ${i}`, box(s.card.x, s.card.y, t.cw, t.cw * CARD_RATIO)]);
               expect(s.chip.w).toBeGreaterThanOrEqual(56);
            });
            items.push(['briscola e mazzo', box(t.center.x, t.center.y, 2 * t.pileW + 6, t.pileW * CARD_RATIO)]);
            items.push(['chat', { l: 0, r: 46, t: h - 46, b: h }]);
            const bad = [];
            items.forEach(([a, x], i) => {
               if (x.l < -0.5 || x.r > w + 0.5 || x.t < -0.5 || x.b > h + 0.5) bad.push(`${a} esce`);
               for (const [b, y] of items.slice(i + 1)) if (hit(x, y)) bad.push(`${a} copre ${b}`);
            });
            expect(bad).toEqual([]);
         });
});
