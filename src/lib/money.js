// Importi della partita a soldi, scritti all'italiana: "5 €", "2,50 €".
const whole = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 });

/** Euro (numero, anche con decimali) in testo: senza virgola se è una cifra tonda. */
export const formatMoney = (euro) => (Number.isInteger(euro) ? whole : cents).format(euro);
