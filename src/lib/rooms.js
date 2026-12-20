// Creare una stanza: serve il PIN del creatore. Parla con /api/rooms (server/index.js) e riceve il codice della stanza.
// Il PIN viaggia solo verso il server; qui non si salva mai.

export class CreateError extends Error {
   constructor(code, message) {
      super(message);
      this.code = code;
   }
}

export function messageFor(data) {
   switch (data.error) {
      case 'wrong_pin':
         return data.attemptsLeft === 1
            ? 'PIN sbagliato. Hai ancora un tentativo prima del blocco.'
            : `PIN sbagliato. Hai ancora ${data.attemptsLeft} tentativi prima del blocco.`;
      case 'locked': {
         const min = Math.ceil((data.retryInSeconds ?? 60) / 60);
         return `Troppi tentativi sbagliati. Riprova tra ${min} ${min === 1 ? 'minuto' : 'minuti'}.`;
      }
      case 'not_configured':
         return 'Il PIN per creare le stanze non è ancora stato impostato sul server.';
      default:
         return 'Il PIN è di 4–6 cifre.';
   }
}

/** Crea una stanza con il PIN del creatore: restituisce il codice. */
export async function createRoom(pin) {
   let res;
   try {
      res = await fetch('/api/rooms', {
         method: 'POST',
         headers: { 'content-type': 'application/json' },
         body: JSON.stringify({ pin }),
      });
   } catch {
      throw new CreateError('network', 'Non riesco a collegarmi. Controlla la connessione e riprova.');
   }
   const data = await res.json().catch(() => ({}));
   if (!res.ok) throw new CreateError(data.error ?? 'bad_request', messageFor(data));
   return data.code;
}
