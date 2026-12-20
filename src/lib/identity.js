// Chi sei su questo dispositivo: un token segreto (per rientrare al tuo posto) e l'ultimo nome usato.
// Da ospite basta il link della stanza. Con un profilo (nome + PIN, vedi profile.js) il token è quello del profilo:
// accedendo da un altro dispositivo si rientra allo stesso posto.

// Per provare da solo con più schede: apri il sito con ?g=1, ?g=2, … e ogni scheda diventa un giocatore diverso
// (token e nome separati). Il numero resta per quella scheda anche cambiando pagina o ricaricando.
function testSlot() {
   try {
      const fromUrl = new URLSearchParams(location.search).get('g');
      if (/^\d{1,2}$/.test(fromUrl ?? '')) sessionStorage.setItem('sette-slot', fromUrl);
      return sessionStorage.getItem('sette-slot');
   } catch {
      return null;
   }
}

const slot = testSlot();
const TOKEN_KEY = slot ? `sette-token-g${slot}` : 'sette-token';
const NAME_KEY = slot ? `sette-name-g${slot}` : 'sette-name';
const PROFILE_KEY = slot ? `sette-profile-g${slot}` : 'sette-profile';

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

function remove(key) {
   try {
      localStorage.removeItem(key);
   } catch {
      // niente da togliere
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

/** Su questo dispositivo si è entrati con un profilo (non da ospite)? */
export const isProfile = () => read(PROFILE_KEY) === '1';

/** Accesso con profilo: da ora il token è quello del profilo. */
export function setIdentity({ token, name }) {
   write(TOKEN_KEY, token);
   write(NAME_KEY, name);
   write(PROFILE_KEY, '1');
   sessionToken = token;
}

/** Entrato con il codice di un altro dispositivo: da ora qui si è quel giocatore (da ospite, senza profilo). */
export function adoptIdentity({ token, name }) {
   write(TOKEN_KEY, token);
   write(NAME_KEY, name);
   remove(PROFILE_KEY);
   sessionToken = token;
}

/** Esce dal profilo: il dispositivo torna senza identità (da ospite se ne crea una nuova). */
export function logout() {
   remove(TOKEN_KEY);
   remove(NAME_KEY);
   remove(PROFILE_KEY);
   sessionToken = null;
}
