// Un colore per posto, uguale su tutti gli schermi: l'iniziale colorata di ogni giocatore (tavolo, classifica, sala d'attesa)
const SEAT_COLORS = ['#ff8a3d', '#7fb2ff', '#6fd3a8', '#c99cff', '#f2c14e', '#ff9eb5', '#5fd4e8'];

export const seatColor = (seat) => SEAT_COLORS[((seat % SEAT_COLORS.length) + SEAT_COLORS.length) % SEAT_COLORS.length];
export const initialOf = (name) => (String(name ?? '').trim()[0] ?? '?').toUpperCase();
