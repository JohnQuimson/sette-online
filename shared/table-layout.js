// Disposizione del tavolo sul telefono. Su uno schermo piccolo le posizioni in percentuale non bastano: riquadri, carte
// giocate, briscola e mazzo finirebbero uno sopra l'altro. Qui si parte dallo spazio vero (in px) e si calcolano misure
// e posti in modo che non si tocchino mai, da 4 a 7 giocatori (lo controlla table-layout.test.js).
//
// Due disposizioni:
// - 'stack' (verticale): la carta di chi sta in alto è sotto il suo riquadro, la mia sopra il mio;
// - 'row' (orizzontale, spazio basso): le carte stanno di fianco ai riquadri.
// In entrambe la carta di chi sta ai lati è di fianco al riquadro, verso il centro.

export const CARD_RATIO = 1.42;
const EDGE = 9; // il dischetto del dealer sporge dal riquadro
const GAP = 8; // tra riquadro e carta (il bordo della carta che vince sporge di 5px)
const CHAT = 50; // il fumetto della chat, in basso a sinistra
const CAPTION = 16; // la scritta "briscola" sotto la carta

const clamp = (min, v, max) => Math.max(min, Math.min(v, max));

/**
 * @param {number} w larghezza dello spazio in px
 * @param {number} h altezza dello spazio in px
 * @param {number} n giocatori (4-7)
 * @returns posti in ordine: 0 = io (in basso), poi in senso antiorario (destra, alto, sinistra).
 *   `x`, `y` sono sempre il centro dell'elemento.
 */
export function tableLayout(w, h, n) {
   const top = n % 2 === 0 ? 1 : 2; // quanti giocatori in alto
   const side = (n - 1 - top) / 2; // quanti per lato
   return h >= w * 0.55 ? stack(w, h, top, side) : row(w, h, top, side);
}

function stack(w, h, top, side) {
   const chipH = h < 270 ? 40 : 44;
   const caption = h < 270 ? 0 : CAPTION; // se manca l'altezza la scritta "briscola" non c'è
   const byHeight = (h - 2 * chipH - EDGE - 4 * GAP - caption - 2) / 2.85 / CARD_RATIO;
   const byWidth = (w - 2 * w * 0.25 - 5 * GAP - 2) / 3.7;
   const cw = clamp(24, Math.min(byHeight, byWidth), 60);
   const ch = cw * CARD_RATIO;
   const pileW = cw * 0.85;
   // al centro, tra le due file ai lati: briscola e mazzo, e le due carte di chi sta in alto se sono in due
   const middle = Math.max(2 * pileW + 6, top === 2 ? 2 * cw + 2 * GAP : 0);
   const chipW = Math.min(132, (w - 2 * cw - middle - 4 * GAP - 2) / 2);
   const wideW = Math.min(150, top === 2 ? (w - 2 * EDGE - GAP) / 2 : w * 0.42); // sopra e sotto c'è più posto

   const seats = [];
   seats[0] = {
      chip: { x: w / 2, y: h - chipH / 2 - 1, w: Math.min(150, w * 0.42) },
      card: { x: w / 2, y: h - chipH - 1 - GAP - ch / 2 },
   };

   const topY = EDGE + chipH / 2;
   const topCardY = EDGE + chipH + GAP + ch / 2;
   const tops =
      top === 1
         ? [{ chip: w / 2, card: w / 2 }]
         : [1, -1].map((d) => ({ chip: w / 2 + d * (wideW / 2 + GAP), card: w / 2 + d * (cw / 2 + GAP) }));

   // i lati: sotto il riquadro in alto e sopra il fumetto della chat
   const half = Math.max(ch, chipH + 6) / 2;
   const from = EDGE + chipH + GAP + half;
   const to = h - CHAT - half;
   const ys = side === 1 ? [(from + to) / 2] : spread(from, to, 2 * half + GAP);

   const right = ys.map((y) => sideSeat(w, y, chipW, cw, 1)).reverse(); // dal basso verso l'alto
   const left = ys.map((y) => sideSeat(w, y, chipW, cw, -1));
   const topSeats = tops.map((t) => ({ chip: { x: t.chip, y: topY, w: wideW }, card: { x: t.card, y: topCardY } }));

   const free = [topCardY + ch / 2, h - chipH - 1 - GAP - ch];
   return {
      mode: 'stack',
      caption: caption > 0,
      chipH,
      cw,
      pileW,
      center: { x: w / 2, y: (free[0] + free[1] - caption) / 2 },
      seats: [seats[0], ...right, ...topSeats, ...left],
   };
}

function row(width, h, top, side) {
   const w = width - EDGE; // a destra resta il posto per il dischetto del dealer
   const chipH = 38;
   const groups = top + 2; // riquadro + carta, affiancati in alto (le due file ai lati e chi sta sopra)
   const byHeight = (h - EDGE - 2 - 2 * GAP) / 3 / CARD_RATIO;
   const byWidth = (w - 2 - (groups - 1) * GAP * 1.5) / groups - GAP - 74; // il nome ha bisogno di almeno 74px
   const cw = clamp(28, Math.min(byHeight, byWidth), 44);
   const ch = cw * CARD_RATIO;
   const pileW = cw;
   // non più larghi di 104px: tra una carta e il riquadro del vicino deve restare spazio, o non si capisce di chi è
   const chipW = Math.min(104, (w - 2 - (groups - 1) * GAP * 1.5) / groups - GAP - cw);
   const groupW = chipW + GAP + cw;
   const rowH = Math.max(chipH, ch);

   // riquadro e carta affiancati, centrati in x
   const pair = (x, y, dir = 1) => ({
      chip: { x: x - (dir * (GAP + cw)) / 2, y, w: chipW },
      card: { x: x + (dir * (chipW + GAP)) / 2, y },
   });
   const topY = EDGE + rowH / 2;
   const mine = pair(w / 2, h - rowH / 2 - 2);
   const topSeats =
      top === 1
         ? [pair(w / 2, topY)]
         : [pair(w / 2 + groupW / 2 + GAP * 0.75, topY, -1), pair(w / 2 - groupW / 2 - GAP * 0.75, topY)];

   const from = topY;
   const to = h - CHAT - rowH / 2;
   const ys = side === 1 ? [(EDGE + h - CHAT) / 2] : spread(from, to, rowH + GAP);
   const right = ys.map((y) => sideSeat(w, y, chipW, cw, 1)).reverse();
   const left = ys.map((y) => sideSeat(w, y, chipW, cw, -1));

   return {
      mode: 'row',
      caption: w - 2 * (chipW + GAP + cw) - 2 * pileW > 190, // "briscola" e "mazzo" ai lati, solo se ci stanno
      chipH,
      cw,
      pileW,
      center: { x: w / 2, y: (topY + mine.chip.y) / 2 },
      seats: [mine, ...right, ...topSeats, ...left],
   };
}

/** Due file tra `from` e `to`, vicine al centro quando c'è posto, mai più strette di `min`. */
function spread(from, to, min) {
   const mid = (from + to) / 2;
   const d = Math.max(min, Math.min((to - from) * 0.8, min * 1.7)) / 2;
   return [mid - d, mid + d];
}

function sideSeat(w, y, chipW, cw, dir) {
   const x = dir > 0 ? w - 1 : 1;
   return {
      chip: { x: x - (dir * chipW) / 2, y, w: chipW },
      card: { x: x - dir * (chipW + GAP + cw / 2), y },
   };
}
