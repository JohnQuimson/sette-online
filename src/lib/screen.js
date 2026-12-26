import { ref } from 'vue';

// Telefono, in verticale o in orizzontale: la stessa condizione usata negli stili di Game.vue e Hand.vue
export const PHONE_QUERY = '(max-width: 599px), (max-height: 540px)';

const media = window.matchMedia(PHONE_QUERY);
export const phone = ref(media.matches);
media.addEventListener('change', (e) => (phone.value = e.matches));

// In orizzontale il tavolo è a colonne (una per giocatore) e la briscola sta nella colonna delle azioni
const sideways = window.matchMedia('(orientation: landscape)');
export const landscape = ref(sideways.matches);
sideways.addEventListener('change', (e) => (landscape.value = e.matches));

// Telefono in orizzontale con la colonna a destra: la stessa condizione usata negli stili di Game.vue e Hand.vue
const landMedia = window.matchMedia('(orientation: landscape) and (max-height: 540px) and (min-width: 600px)');
export const phoneLand = ref(landMedia.matches);
landMedia.addEventListener('change', (e) => (phoneLand.value = e.matches));
