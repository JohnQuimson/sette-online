// Chi sei su questo dispositivo: un token segreto (per rientrare al tuo posto) e l'ultimo nome usato.
// Niente account: basta il link della stanza.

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
