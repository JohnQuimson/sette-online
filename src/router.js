import { createRouter, createWebHistory } from 'vue-router';
import { isValidRoomCode } from '@shared/protocol.js';
import Home from './views/Home.vue';
import Room from './views/Room.vue';
import Tutorial from './views/Tutorial.vue';
import History from './views/History.vue';
import Admin from './views/Admin.vue';

const routes = [
   { path: '/', component: Home },
   { path: '/tutorial', component: Tutorial },
   { path: '/storico', component: History },
   { path: '/admin', component: Admin },
   {
      // Link da condividere: /r/K7XQ
      path: '/r/:code',
      component: Room,
      props: (route) => ({ code: String(route.params.code).toUpperCase() }),
      beforeEnter: (to) => (isValidRoomCode(String(to.params.code).toUpperCase()) ? true : '/'),
   },
   { path: '/:pathMatch(.*)*', redirect: '/' },
];

export default createRouter({ history: createWebHistory(), routes });
