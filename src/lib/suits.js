// Disegni delle carte (le stesse forme del mockup approvato): semi, segni delle figure, posizione dei semi sulle
// carte numerate. Tutto in un riquadro 100×100, da usare dentro <svg viewBox="0 0 100 100">.

export const SUIT_PATHS = {
   H: 'M50 92C22 68 4 50 4 31C4 15 15 6 28 6c10 0 18 6 22 15c4-9 12-15 22-15c13 0 24 9 24 25c0 19-18 37-46 61z',
   D: 'M50 3Q68 30 88 50Q68 70 50 97Q32 70 12 50Q32 30 50 3z',
   S: 'M50 4C62 24 96 40 96 63c0 13-10 22-22 22c-9 0-16-4-20-11c1 10 5 17 13 22H33c8-5 12-12 13-22c-4 7-11 11-20 11C14 85 4 76 4 63C4 40 38 24 50 4z',
   C: 'M50 6a21 21 0 0 1 17 33a21 21 0 1 1-12 34c1 9 5 16 13 21H32c8-5 12-12 13-21a21 21 0 1 1-12-34A21 21 0 0 1 50 6z',
};

const ball = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

// Il segno di ogni figura, al centro della carta: corona (re), diadema (regina), berretto con la piuma (fante)
export const COURT_PATHS = {
   K:
      'M16 76L9 34L31 52L50 20L69 52L91 34L84 76Z M15 81H85V91H15Z' +
      ball(9, 32, 6) +
      ball(50, 17, 7) +
      ball(91, 32, 6),
   Q:
      'M12 80L14 58Q24 66 31 50Q41 64 50 38Q59 64 69 50Q76 66 86 58L88 80Z M12 84H88V92H12Z' +
      ball(14, 55, 4.5) +
      ball(31, 46, 5) +
      ball(50, 32, 6.5) +
      ball(69, 46, 5) +
      ball(86, 55, 4.5),
   J: 'M12 72Q14 44 50 42Q86 44 88 72Z M10 72H90V82H10Z M54 44Q68 12 95 5Q86 28 64 46Z',
};

// Dove stanno i semi sulle carte dal 2 al 10, in % della carta (x, y), come sulle carte vere.
// Quelli nella metà bassa si disegnano capovolti.
const L = 33;
const C = 50;
const R = 67;
const corners = [
   [L, 19],
   [R, 19],
   [L, 81],
   [R, 81],
];
export const PIPS = {
   2: [
      [C, 19],
      [C, 81],
   ],
   3: [
      [C, 19],
      [C, 50],
      [C, 81],
   ],
   4: corners,
   5: [...corners, [C, 50]],
   6: [...corners, [L, 50], [R, 50]],
   7: [...corners, [L, 50], [R, 50], [C, 34.5]],
   8: [...corners, [L, 50], [R, 50], [C, 34.5], [C, 65.5]],
   9: [...corners, [L, 39.7], [R, 39.7], [L, 60.3], [R, 60.3], [C, 50]],
   10: [...corners, [L, 39.7], [R, 39.7], [L, 60.3], [R, 60.3], [C, 29.5], [C, 70.5]],
};
