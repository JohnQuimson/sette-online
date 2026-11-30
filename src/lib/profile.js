// Profili con PIN: crea un profilo o accedi a quello che hai. Parla con /api/profile/* (server/index.js).
// Il PIN viaggia solo verso il server, che ne tiene un'impronta; qui non si salva mai.

export class ProfileError extends Error {
   constructor(code, message) {
      super(message);
      this.code = code;
   }
}

function messageFor(data) {
   switch (data.error) {
      case 'name_taken':
         return 'Questo nome è già preso. Se è il tuo, accedi con il tuo PIN; altrimenti scegline un altro.';
      case 'not_found':
         return 'Non c’è nessun profilo con questo nome. Puoi crearlo qui sotto.';
      case 'wrong_pin':
         return data.attemptsLeft === 1
            ? 'PIN sbagliato. Hai ancora un tentativo prima del blocco.'
            : `PIN sbagliato. Hai ancora ${data.attemptsLeft} tentativi prima del blocco.`;
      case 'locked': {
         const min = Math.ceil((data.retryInSeconds ?? 60) / 60);
         return `Troppi tentativi sbagliati. Riprova tra ${min} ${min === 1 ? 'minuto' : 'minuti'}.`;
      }
      default:
         return 'Nome o PIN non validi. Il PIN è di 4–6 cifre.';
   }
}

async function call(path, name, pin) {
   let res;
   try {
      res = await fetch(path, {
         method: 'POST',
         headers: { 'content-type': 'application/json' },
         body: JSON.stringify({ name, pin }),
      });
   } catch {
      throw new ProfileError('network', 'Non riesco a collegarmi. Controlla la connessione e riprova.');
   }
   const data = await res.json().catch(() => ({}));
   if (!res.ok) throw new ProfileError(data.error ?? 'bad_request', messageFor(data));
   return data; // { ok, name, token }
}

export const registerProfile = (name, pin) => call('/api/profile/register', name, pin);
export const loginProfile = (name, pin) => call('/api/profile/login', name, pin);
