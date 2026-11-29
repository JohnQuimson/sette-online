// Chi sei su questo dispositivo: un token segreto (per rientrare al tuo posto) e l'ultimo nome usato.
// Niente account: basta il link della stanza.

const TOKEN_KEY = 'sette-token';
const NAME_KEY = 'sette-name';

function read(key) {
   try {
      return localStorage.getItem(key);
   } catch {
      return null;
   }
}

function write(key, value) {
   try {
      localStorage.setItem(key, value);
   } catch {
      // archiviazione non disponibile (es. navigazione privata): vale solo per questa sessione
   }
}

let sessionToken = null;

export function getToken() {
   let token = read(TOKEN_KEY) ?? sessionToken;
   if (!token) {
      // getRandomValues funziona anche in http (es. prova dall'iPad sulla rete di casa), randomUUID no
      token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      write(TOKEN_KEY, token);
   }
   sessionToken = token;
   return token;
}

export const getSavedName = () => read(NAME_KEY) ?? '';
export const saveName = (name) => write(NAME_KEY, name);
