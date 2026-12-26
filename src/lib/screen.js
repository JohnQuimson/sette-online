import { ref } from 'vue';

// Telefono, in verticale o in orizzontale: la stessa condizione usata negli stili di Game.vue e Hand.vue
export const PHONE_QUERY = '(max-width: 599px), (max-height: 540px)';

const media = window.matchMedia(PHONE_QUERY);
export const phone = ref(media.matches);
media.addEventListener('change', (e) => (phone.value = e.matches));
