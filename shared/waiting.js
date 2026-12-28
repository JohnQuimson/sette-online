// Chi arriva a partita iniziata da un dispositivo che la stanza non riconosce (memoria persa, altro browser…) non entra:
// aspetta, e chi ha creato la stanza lo mette al posto giusto. Qui le regole, senza connessioni.

/** Il posto è di una persona che non c'è: scollegata, o espulsa (gioca un bot). Si dà senza chiedere conferma. */
export const isVacant = (player, online) => !player.addedBot && (player.bot === true || !online.has(player.token));

/**
 * Posti che `by` (chi fa sedere) può dare: quelli delle persone, non il suo né quelli dei bot aggiunti. Anche di chi
 * risulta collegato, perché a volte un dispositivo sparito resta "online" per un po': lì però serve la conferma.
 */
export const canGive = (player, by) => !player.addedBot && player.seat !== by;

/**
 * Il posto di chi fa entrare dalla lista d'attesa: chi ha creato la stanza (posto 0). Se è scollegato proprio lui,
 * il primo giocatore collegato, altrimenti nessuno potrebbe rimetterlo al suo posto. null se non c'è nessuno.
 */
export const gatekeeperSeat = (players, online) => players.find((p) => !p.bot && online.has(p.token))?.seat ?? null;
