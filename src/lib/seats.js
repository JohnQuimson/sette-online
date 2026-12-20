// Un colore per posto, uguale su tutti gli schermi: l'iniziale colorata di ogni giocatore (tavolo, classifica, sala d'attesa)
const SEAT_COLORS = ['#f5c451', '#7fb7ff', '#f28b82', '#8dd3a7', '#c9a7ff', '#ffb86b', '#6fd3d3'];

export const seatColor = (seat) => SEAT_COLORS[((seat % SEAT_COLORS.length) + SEAT_COLORS.length) % SEAT_COLORS.length];
export const initialOf = (name) => (String(name ?? '').trim()[0] ?? '?').toUpperCase();
