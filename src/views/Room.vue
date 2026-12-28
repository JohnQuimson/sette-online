<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import { sound } from '@/lib/sound.js';
import { useRoute, useRouter } from 'vue-router';
import { MIN_PLAYERS, MAX_PLAYERS } from '@shared/cards.js';
import { S, C, ERRORS, cleanName, isLinkCode } from '@shared/protocol.js';
import { formatMoney } from '@/lib/money.js';
import Game from '@/components/Game.vue';
import { cardSize, actionsSide } from '@/lib/prefs.js';
import MoneySettings from '@/components/MoneySettings.vue';
import { seatColor, initialOf } from '@/lib/seats.js';
import JoinForm from '@/components/JoinForm.vue';
import { connectRoom } from '@/lib/room.js';
import { getSavedName, saveName, getLastRoom, saveLastRoom, adoptIdentity } from '@/lib/identity.js';
import { rosterName } from '@shared/names.js';
import RenameDialog from '@/components/RenameDialog.vue';
import WaitingDialog from '@/components/WaitingDialog.vue';
import LinkDeviceDialog from '@/components/LinkDeviceDialog.vue';
import QuickWordsDialog from '@/components/QuickWordsDialog.vue';
import { isOwner } from '@/lib/quickWords.js';
import { refreshSite, roster } from '@/lib/site.js';

refreshSite(); // parole della chat, rubrica e aspetto li decide il creatore: si rileggono a ogni ingresso nella stanza
import HistoryList from '@/components/HistoryList.vue';

const props = defineProps({ code: { type: String, required: true } });

// Il link "per guardare" ha ?guarda=1: si entra senza giocare
const route = useRoute();
const router = useRouter();
const wantsSpectate = ref(route.query.guarda !== undefined);

// Continuare da un altro dispositivo: il link (o il modulo d'ingresso) porta un codice di 6 cifre
const pendingLink = ref(isLinkCode(route.query.codice) ? route.query.codice : null);
const linkError = ref('');
const linkOpen = ref(false); // finestra "Gioca da un altro dispositivo" (dà il codice)
const linkInfo = ref(null); // { code, expiresAt } appena arrivato dal server
const wordsOpen = ref(false); // finestra "Parole della chat"

const joined = ref(false);
const status = ref('idle'); // idle | connecting | open | closed
const mySeat = ref(null);
const spectator = ref(false); // sto solo guardando (nessun posto, nessuna carta)
const spectators = ref([]); // chi sta guardando: [{ id, name, cards }] (cards: vede le mani di tutti)
const waiting = ref(false); // partita già iniziata e dispositivo sconosciuto: aspetto che mi facciano sedere
const waiters = ref([]); // chi aspetta un posto: [{ id, name }]
const gatekeeper = ref(null); // il posto di chi li fa sedere (chi ha creato la stanza, se è collegato)
const waitingOpen = ref(false); // finestra "In attesa di un posto"
const waitingSeen = ref([]); // id per cui l'avviso è stato chiuso (resta la voce nell'ingranaggio)
const players = ref([]);
const game = ref(null); // la partita vista dal mio posto, quando è iniziata
const timer = ref({ seconds: 0, paused: false, remainingMs: null }); // timer per mossa e pausa, dal server
const timerAt = ref(Date.now()); // quando è arrivato `timer`: i secondi rimasti si calcolano da qui
const turnSeconds = ref(0); // impostazione scelta dall'host (vale anche in sala d'attesa)
const stake = ref(0); // partita a soldi: quota a testa in euro (0 = non a soldi)
const paidPlaces = ref(1); // 1 = vince solo il primo, 2 = vince anche il secondo
const confirmStart = ref(false); // l'host avvia ma non tutti sono pronti: si chiede conferma
const error = ref(null);
const notice = ref(null); // avviso in sala d'attesa, es. "Anna ha annullato la partita"
const copied = ref(false);
const toast = ref(''); // breve conferma, es. "Link copiato"
let toastTimer = null;
const kicked = ref(false); // l'host ti ha fatto uscire dalla stanza (puoi rientrare)
const notFound = ref(false); // la stanza non esiste (si crea solo con il PIN del creatore)
const confirmKick = ref(null); // posto del giocatore che l'host sta per espellere (sala d'attesa)
const myName = ref(''); // il nome toccato in "Chi sei?" ('' se non sono in elenco); poi quello che mi dà il server
const renameOpen = ref(null); // l'host dà i nomi: null chiuso, -1 prima si sceglie chi, altrimenti il posto

let socket = null;

const shareUrl = computed(() => `${location.origin}/r/${props.code}`);
const missing = computed(() => Math.max(0, MIN_PLAYERS - players.value.length));
const emptySeats = computed(() => Math.max(0, MAX_PLAYERS - players.value.length));
const isHost = computed(() => mySeat.value === 0);
const toSeat = computed(() => (mySeat.value !== null && gatekeeper.value === mySeat.value ? waiters.value : []));
const newWaiters = computed(() => toSeat.value.filter((w) => !waitingSeen.value.includes(w.id)));
const waitingText = computed(() =>
   newWaiters.value.length === 1
      ? `${newWaiters.value[0].name || 'Qualcuno'} aspetta di rientrare`
      : `${newWaiters.value.length} aspettano di rientrare`,
);
watch(
   () => newWaiters.value.length,
   (now, before) => now > before && sound.pop(),
);
watch(
   () => toSeat.value.length,
   (n) => !n && (waitingOpen.value = false),
);
const me = computed(() => players.value.find((p) => p.seat === mySeat.value) ?? null);
// chi non ha ancora toccato "Pronto" (l'host non conta: avviando ha già deciso)
const notReady = computed(() => players.value.filter((p) => !p.ready && !p.host));
const pot = computed(() => stake.value * players.value.length);
const readyCount = computed(() => players.value.filter((p) => p.ready || p.bot).length);
// in mezzo al tavolo della sala d'attesa: cosa manca per partire
const ringText = computed(() => {
   if (missing.value > 0) return missing.value === 1 ? 'Manca 1 giocatore' : `Mancano ${missing.value} giocatori`;
   const left = players.value.length - readyCount.value;
   if (left === 0) return 'Si parte';
   return left === 1 ? 'Manca 1 pronto' : `Mancano ${left} pronti`;
});
// posti intorno al tavolo (solo su schermo largo): x e y in percentuale, il posto 0 in alto
const RING = [
   [50, 7],
   [80, 22],
   [84, 63],
   [67, 93],
   [33, 93],
   [16, 63],
   [20, 22],
];
const slotStyle = (i) => ({ '--x': RING[i % 7][0] + '%', '--y': RING[i % 7][1] + '%', '--d': i * 60 + 'ms' });
// la riga sotto il nome: "Tu · crea la partita", "Bot", "Offline"…
function roleText(p) {
   const parts = [];
   if (p.seat === mySeat.value) parts.push('tu');
   if (p.host) parts.push('crea la partita');
   if (p.addedBot) parts.push('bot');
   if (!p.online && !p.bot) parts.push('offline');
   const text = parts.join(' · ') || 'online';
   return text[0].toUpperCase() + text.slice(1);
}

function handleMessage(msg) {
   if (msg.type === S.WELCOME) {
      mySeat.value = msg.seat;
      spectator.value = !!msg.spectator;
      waiting.value = false;
      saveLastRoom(props.code, spectator.value);
      error.value = null;
   } else if (msg.type === S.WAITING) {
      waiting.value = true;
      mySeat.value = null;
      spectator.value = false;
      game.value = null;
      error.value = null;
      saveLastRoom(props.code, false); // ricaricando si torna in attesa, senza ripassare da "Chi sei?"
   } else if (msg.type === S.LOBBY) {
      players.value = msg.players;
      waiters.value = msg.waiting ?? [];
      gatekeeper.value = msg.gatekeeper ?? null;
      // la partita è finita o annullata mentre aspettavo: ora si entra come tutti
      if (waiting.value && msg.phase === 'lobby') {
         waiting.value = false;
         socket?.reconnect();
      }
      // il nome lo decide il server (o l'host): se è un nome della rubrica, la prossima volta si entra con quello
      if (me.value && me.value.name !== myName.value) {
         myName.value = me.value.name;
         if (rosterName(myName.value, roster.value)) saveName(myName.value);
      }
      spectators.value = msg.spectators ?? [];
      turnSeconds.value = msg.turnSeconds ?? 0;
      const money = { stake: msg.stake ?? 0, paidPlaces: msg.paidPlaces ?? 1 };
      // a partita in corso l'host ha cambiato la partita a soldi: lo si dice a tutti
      if (game.value && !isHost.value && (money.stake !== stake.value || money.paidPlaces !== paidPlaces.value)) {
         flash(moneyText(money.stake, money.paidPlaces, msg.players.length));
      }
      stake.value = money.stake;
      paidPlaces.value = money.paidPlaces;
      // si è tornati in sala d'attesa (partita annullata, anche mentre eri scollegato): via il tavolo
      if (msg.phase === 'lobby') game.value = null;
   } else if (msg.type === S.GAME) {
      game.value = msg.view;
      timer.value = msg.timer;
      timerAt.value = Date.now();
      error.value = null;
      notice.value = null;
   } else if (msg.type === S.ADOPT) {
      // entrato con il codice: da ora questo dispositivo è quel giocatore (anche dopo una riconnessione)
      adoptIdentity({ token: msg.token, name: msg.name });
      myName.value = msg.name;
      pendingLink.value = null;
      linkError.value = '';
      if (route.query.codice !== undefined) router.replace({ query: { ...route.query, codice: undefined } });
   } else if (msg.type === S.LINK_CODE) {
      linkInfo.value = { code: msg.code, expiresAt: msg.expiresAt };
   } else if (msg.type === S.SAID) {
      if (waiting.value) return;
      showBubble(msg.seat, msg.text);
      if (msg.seat !== mySeat.value) sound.pop();
   } else if (msg.type === S.SEATS_SHUFFLED) {
      seatShuffleKey.value += 1; // il tavolo fa vedere e sentire il cambio
      flash(isHost.value ? 'Posti rimescolati' : `${msg.by} ha rimescolato i posti`);
   } else if (msg.type === S.CANCELLED) {
      game.value = null;
      timer.value = { seconds: turnSeconds.value, paused: false, remainingMs: null };
      notice.value = isHost.value ? 'Hai annullato la partita.' : `${msg.by} ha annullato la partita.`;
   } else if (msg.type === S.ERROR) {
      if (msg.code === ERRORS.KICKED) kicked.value = true;
      else if (msg.code === ERRORS.NOT_FOUND) notFound.value = true;
      else if (msg.code === ERRORS.BAD_LINK) {
         linkError.value = msg.message;
         pendingLink.value = null;
         joined.value = false; // si torna al modulo d'ingresso, con il campo del codice
      } else error.value = msg.message;
   }
}

function send(message) {
   socket?.send(JSON.stringify(message));
}

// L'host avvia sempre; se qualcuno non ha ancora detto "Pronto" prima si chiede conferma
function startGame() {
   if (notReady.value.length && !confirmStart.value) {
      confirmStart.value = true;
      return;
   }
   confirmStart.value = false;
   send({ type: C.START });
}
const setReady = (ready) => send({ type: C.READY, ready });

// Partita a soldi (solo l'host, in sala d'attesa o a partita in corso): quota 0 = non a soldi
const setStake = (value) => send({ type: C.SETTINGS, stake: value });
const setPaidPlaces = (value) => send({ type: C.SETTINGS, paidPlaces: value });
function moneyText(value, places, count) {
   if (!value) return 'Non si gioca più a soldi.';
   const who = places === 2 ? 'vincono primo e secondo' : 'vince solo il primo';
   return `Partita a soldi: in palio ${formatMoney(value * count)}, ${who}.`;
}
// al tavolo, prima della prima mano (solo l'host)
const drawDealer = () => send({ type: C.DRAW });
const shuffleSeats = () => send({ type: C.SHUFFLE_SEATS });
const beginHands = () => send({ type: C.BEGIN });
const setTurnSeconds = (seconds) => send({ type: C.SETTINGS, turnSeconds: seconds });
const setPause = (paused) => send({ type: C.PAUSE, paused });
const deal = () => send({ type: C.DEAL });
const collect = () => send({ type: C.COLLECT });
const cancelGame = () => send({ type: C.CANCEL });
const addBot = () => send({ type: C.ADD_BOT });
// `target`: il posto di un giocatore, oppure { seat } o { spectator: id }
const kickPlayer = (target) => {
   confirmKick.value = null;
   send({ type: C.KICK, ...(typeof target === 'number' ? { seat: target } : target) });
};
// l'host fa vedere (on) o nasconde le mani di tutti a uno spettatore
const showCards = ({ spectator, on }) => send({ type: C.SHOW_CARDS, spectator, on });
const bid = (value) => send({ type: C.BID, value });
const playCard = (card) => send({ type: C.PLAY, card: { suit: card.suit, value: card.value } });

// `opts.spectator`: entra a guardare (di base lo decide il link: ?guarda=1)
function join(chosen, opts = {}) {
   const name = cleanName(chosen); // '' se non si è in elenco: il server dà "Player N"
   if (name) saveName(name);
   joined.value = true;
   connect(name, opts.spectator ?? wantsSpectate.value);
}

function connect(name, watching) {
   status.value = 'connecting';
   spectator.value = watching;
   myName.value = name;
   socket = connectRoom(props.code, () => myName.value, handleMessage, {
      spectator: watching,
      link: () => pendingLink.value,
   });
   socket.addEventListener('open', () => (status.value = 'open'));
   socket.addEventListener('close', (event) => {
      status.value = 'closed';
      // stanza piena o partita iniziata: inutile riprovare
      if (event.code === 4000) socket.close();
   });
}

// Entra con il codice preso da un altro dispositivo: il server ci dà token e nome di quel giocatore
function useLink(code) {
   socket?.close();
   pendingLink.value = code;
   linkError.value = '';
   joined.value = true;
   game.value = null;
   connect(cleanName(getSavedName()), false);
}

// "Gioca da un altro dispositivo": il server dà un codice valido 10 minuti
function openLinkDevice() {
   linkInfo.value = null;
   linkOpen.value = true;
   send({ type: C.LINK_CODE });
}
const newLinkCode = () => {
   linkInfo.value = null;
   send({ type: C.LINK_CODE });
};

// L'host dà il nome a un giocatore (il server controlla e avvisa tutti)
function renamePlayer({ seat, name }) {
   renameOpen.value = null;
   send({ type: C.RENAME, seat, name });
}

// Chi può farlo dà a chi aspetta il posto di un giocatore (seat null: lo manda via; force: anche se risulta online)
const admit = ({ id, seat, force = false }) => send({ type: C.ADMIT, waiting: id, seat, force });

// Mentre si aspetta: si guarda soltanto, oppure si torna a "Chi sei?" (altro nome, codice da un altro dispositivo)
function watchInstead() {
   socket?.close();
   waiting.value = false;
   connect(cleanName(getSavedName()), true);
}
function backToWho() {
   socket?.close();
   waiting.value = false;
   joined.value = false;
}

// Fatto uscire dall'host: si può rientrare (di nuovo come giocatore, o a guardare se era così)
function rejoin() {
   kicked.value = false;
   waiting.value = false;
   game.value = null;
   connect(myName.value || cleanName(getSavedName()), spectator.value);
}

// Chi guardava può mettersi a giocare, finché si è in sala d'attesa e c'è posto
function becomePlayer() {
   socket?.close();
   game.value = null;
   wantsSpectate.value = false;
   connect(cleanName(getSavedName()), false);
}

// Il link per chi vuole solo guardare
const spectatorUrl = computed(() => `${location.origin}/r/${props.code}?guarda=1`);
const seatShuffleKey = ref(0); // cresce ogni volta che l'host rimescola i posti

// Nuvolette al tavolo: { [posto]: { text, key } }. Restano qualche secondo (di più se il testo è lungo), poi spariscono.
const bubbles = ref({});
const bubbleTimers = {};
let bubbleKey = 0;
function showBubble(seat, text) {
   bubbles.value = { ...bubbles.value, [seat]: { text, key: ++bubbleKey } };
   clearTimeout(bubbleTimers[seat]);
   bubbleTimers[seat] = setTimeout(
      () => {
         const { [seat]: _gone, ...rest } = bubbles.value;
         bubbles.value = rest;
      },
      Math.min(7000, 3200 + text.length * 60),
   );
}
const say = (text) => send({ type: C.SAY, text });

function flash(message) {
   toast.value = message;
   clearTimeout(toastTimer);
   toastTimer = setTimeout(() => (toast.value = ''), 2200);
}
async function copySpectatorLink() {
   try {
      await navigator.clipboard.writeText(spectatorUrl.value);
      flash('Link per guardare copiato');
   } catch {
      flash(spectatorUrl.value); // se non si può copiare, almeno lo si legge
   }
}

// Con un codice da un altro dispositivo si entra subito con quello. Si entra subito anche riaprendo la stanza in cui si
// era già, o se il nome salvato qui è nella rubrica. Tutti gli altri passano da "Chi sei?".
const lastRoom = getLastRoom();
if (pendingLink.value) useLink(pendingLink.value);
else if (lastRoom?.code === props.code) {
   join(getSavedName(), { spectator: wantsSpectate.value || lastRoom.spectator });
} else if (rosterName(getSavedName(), roster.value)) join(getSavedName());

// Invita amici: copia il link e basta (niente finestra di condivisione)
async function share() {
   try {
      await navigator.clipboard.writeText(shareUrl.value);
      copied.value = true;
      setTimeout(() => (copied.value = false), 2000);
   } catch {
      flash(shareUrl.value); // se non si può copiare, almeno lo si legge
   }
}

// Storico delle partite, aperto dentro la stanza (senza uscire: connessione e posto restano)
const historyOpen = ref(false);
const historyOnlyRoom = ref(false); // false: tutte le partite; true: solo quelle di questa stanza
const historyClose = ref(null);
async function openHistory() {
   historyOpen.value = true;
   await nextTick();
   historyClose.value?.focus();
}
function onHistoryKey(e) {
   if (e.key === 'Escape' && historyOpen.value) historyOpen.value = false;
}
window.addEventListener('keydown', onHistoryKey);

onBeforeUnmount(() => {
   window.removeEventListener('keydown', onHistoryKey);
   socket?.close();
   clearTimeout(toastTimer);
   Object.values(bubbleTimers).forEach(clearTimeout);
});
</script>

<template>
   <main class="room" :class="{ wide: game, roomy: joined && !game && !kicked && !notFound && !waiting }">
      <header v-if="!game" class="page-head">
         <div>
            <router-link to="/" class="wordmark home-link" aria-label="Torna all'inizio">Sette</router-link>
            <p class="muted eyebrow">Stanza</p>
            <h1 class="code">{{ code }}</h1>
            <div v-if="joined" class="head-links">
               <button type="button" class="link history-link" @click="openHistory">
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                     <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2" />
                     <path
                        d="M12 7v5l3.2 2"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                     />
                  </svg>
                  Storico partite
               </button>
               <button v-if="isOwner" type="button" class="link history-link" @click="wordsOpen = true">
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                     <path
                        d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linejoin="round"
                     />
                  </svg>
                  Parole della chat
               </button>
               <button
                  v-if="!spectator && mySeat !== null"
                  type="button"
                  class="link history-link"
                  @click="openLinkDevice"
               >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                     <rect
                        x="3"
                        y="4"
                        width="11"
                        height="16"
                        rx="2"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                     />
                     <rect
                        x="15"
                        y="9"
                        width="6"
                        height="11"
                        rx="1.5"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                     />
                  </svg>
                  Altro dispositivo
               </button>
            </div>
         </div>
         <!-- Solo chi ha creato la stanza invita gli amici -->
         <div v-if="joined && isHost && !game" class="invites">
            <button type="button" class="btn invite-btn" @click="share">
               <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path
                     d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="2"
                     stroke-linecap="round"
                  />
               </svg>
               {{ copied ? 'Link copiato!' : 'Invita amici' }}
            </button>
            <button type="button" class="link small" @click="copySpectatorLink">Link per chi vuole guardare</button>
         </div>
      </header>

      <!-- "Chi sei?": si tocca il proprio nome (solo la prima volta su questo dispositivo) -->
      <JoinForm
         v-if="!joined"
         :room="code"
         :spectate-only="wantsSpectate"
         :initial-code="route.query.codice && isLinkCode(route.query.codice) ? route.query.codice : ''"
         :link-error="linkError"
         @link="useLink"
         @join="join"
         @play-instead="wantsSpectate = false"
      />

      <!-- Espulso dall'host -->
      <section v-else-if="kicked" class="panel kicked" role="alert">
         <h2>Sei stato rimosso dalla stanza</h2>
         <p class="muted">Chi ha creato la stanza ti ha fatto uscire. Se vuoi, puoi rientrare.</p>
         <button type="button" class="btn btn-primary btn-lg" @click="rejoin">Rientra</button>
         <router-link to="/" class="btn btn-lg">Torna all'inizio</router-link>
      </section>

      <!-- Stanza inesistente: si crea solo con il PIN del creatore -->
      <section v-else-if="notFound" class="panel kicked" role="alert">
         <h2>Questa stanza non esiste</h2>
         <p class="muted">Controlla il codice o chiedi il link a chi ha creato la stanza.</p>
         <router-link to="/" class="btn btn-lg">Torna all'inizio</router-link>
      </section>

      <template v-else>
         <p v-if="toast" class="alert toast ok" role="status">{{ toast }}</p>
         <p v-if="error" class="alert" :class="{ toast: game }" role="alert">{{ error }}</p>
         <p v-else-if="status !== 'open'" class="muted status" :class="{ toast: game }">
            {{ status === 'closed' ? 'Connessione persa, riprovo…' : 'Mi collego alla stanza…' }}
         </p>

         <!-- Partita già iniziata: si aspetta che chi ha creato la stanza dia il posto -->
         <section v-if="waiting" class="panel kicked" role="status">
            <h2>In attesa di un posto</h2>
            <p class="muted">
               La partita è già iniziata. Resta qui:
               {{ players[gatekeeper ?? 0]?.name ?? 'chi ha creato la stanza' }} ti fa sedere al tuo posto.
            </p>
            <button type="button" class="link" @click="backToWho">
               {{ myName ? `Non sei ${myName}?` : 'Scegli il tuo nome' }}
            </button>
            <button type="button" class="link" @click="watchInstead">Voglio solo guardare</button>
         </section>

         <Game
            v-else-if="game"
            :code="code"
            :view="game"
            :players="players"
            :timer="timer"
            :timer-at="timerAt"
            :is-host="isHost"
            :spectators="spectators"
            :stake="stake"
            :paid-places="paidPlaces"
            :seat-shuffle-key="seatShuffleKey"
            :bubbles="bubbles"
            @say="say"
            @deal="deal"
            @draw="drawDealer"
            @shuffle-seats="shuffleSeats"
            @begin="beginHands"
            @share-spectator="copySpectatorLink"
            @bid="bid"
            @play="playCard"
            @collect="collect"
            @pause="setPause"
            @settings="setTurnSeconds"
            @stake="setStake"
            @paid-places="setPaidPlaces"
            @cancel="cancelGame"
            @kick="kickPlayer"
            @reveal="showCards"
            @history="openHistory"
            :can-edit-words="isOwner"
            @words="wordsOpen = true"
            @link-device="openLinkDevice"
            @names="renameOpen = -1"
            :waiting="toSeat.length"
            @waiting="waitingOpen = true"
            @play-instead="becomePlayer"
         />

         <div v-else class="lobby">
            <section class="panel players-panel" aria-labelledby="players-title">
               <p v-if="notice" class="notice" role="status">{{ notice }}</p>

               <div class="panel-head">
                  <h2 id="players-title">Al tavolo</h2>
                  <span class="muted">{{ players.length }} su {{ MAX_PLAYERS }} · {{ readyCount }} pronti</span>
                  <button v-if="isHost && emptySeats > 0" type="button" class="link add-bot" @click="addBot">
                     Aggiungi un bot
                  </button>
               </div>

               <div class="ring">
                  <div class="ring-felt" aria-hidden="true">
                     <span class="ring-kicker">{{
                        missing === 0 && readyCount === players.length ? 'Si parte' : 'In attesa'
                     }}</span>
                     <span class="ring-text">{{ ringText }}</span>
                  </div>
                  <ol class="seats">
                     <li
                        v-for="(p, i) in players"
                        :key="p.seat"
                        class="seat"
                        :class="{
                           me: p.seat === mySeat,
                           ready: p.ready || p.bot,
                        }"
                        :style="slotStyle(i)"
                     >
                        <span class="ava" :style="{ background: seatColor(p.seat) }" aria-hidden="true"
                           >{{ initialOf(p.name) }}<span class="dot" :class="{ on: p.online }"></span
                        ></span>
                        <span class="who">
                           <span class="name-row">
                              <span class="seat-name">{{ p.name }}</span>
                           </span>
                           <span class="role">{{ roleText(p) }}</span>
                        </span>
                        <span v-if="p.ready && !p.bot" class="pill ready">Pronto</span>
                        <span v-else-if="!p.bot" class="pill wait">Non pronto</span>

                        <span v-if="isHost" class="acts">
                           <!-- I nomi li dà solo l'host (anche il proprio) -->
                           <button
                              v-if="isHost && !p.addedBot && confirmKick !== p.seat"
                              type="button"
                              class="link kick"
                              @click="renameOpen = p.seat"
                           >
                              Rinomina<span class="sr-only"> {{ p.name }}</span>
                           </button>
                           <!-- Un bot si toglie con un tocco (si può sempre rimettere) -->
                           <button
                              v-if="isHost && p.addedBot"
                              type="button"
                              class="link kick"
                              @click="kickPlayer(p.seat)"
                           >
                              Togli<span class="sr-only"> {{ p.name }}</span>
                           </button>
                           <!-- Solo l'host può espellere: prima si chiede conferma -->
                           <template v-else-if="isHost && !p.host">
                              <span v-if="confirmKick === p.seat" class="kick-confirm">
                                 <button type="button" class="link danger" @click="kickPlayer(p.seat)">
                                    Sì, espelli
                                 </button>
                                 <button type="button" class="link" @click="confirmKick = null">No</button>
                              </span>
                              <button v-else type="button" class="link kick" @click="confirmKick = p.seat">
                                 Espelli<span class="sr-only"> {{ p.name }}</span>
                              </button>
                           </template>
                        </span>
                     </li>
                     <li
                        v-for="n in emptySeats"
                        :key="'empty' + n"
                        class="seat empty"
                        :style="slotStyle(players.length + n - 1)"
                     >
                        <span class="ava free" aria-hidden="true">+</span>
                        <span class="who">
                           <span class="seat-name">Posto libero</span>
                           <span class="role">Invita qualcuno</span>
                        </span>
                     </li>
                  </ol>
               </div>

               <!-- Chi sta guardando -->
               <div v-if="spectators.length" class="watchers">
                  <p class="muted watchers-title">A guardare ({{ spectators.length }})</p>
                  <ul>
                     <li v-for="w in spectators" :key="w.id">
                        <span>{{ w.name }}</span>
                        <template v-if="isHost">
                           <span v-if="confirmKick === 's' + w.id" class="kick-confirm">
                              <button type="button" class="link danger" @click="kickPlayer({ spectator: w.id })">
                                 Sì, espelli
                              </button>
                              <button type="button" class="link" @click="confirmKick = null">No</button>
                           </span>
                           <button v-else type="button" class="link kick" @click="confirmKick = 's' + w.id">
                              Espelli<span class="sr-only"> {{ w.name }}</span>
                           </button>
                        </template>
                     </li>
                  </ul>
               </div>

               <template v-if="spectator">
                  <p class="hint muted">
                     Stai guardando: non vedrai le carte di nessuno. La partita inizia quando
                     {{ players[0]?.name }} la avvia.
                  </p>
                  <div class="spectator-links">
                     <button v-if="players.length < MAX_PLAYERS" type="button" class="link" @click="becomePlayer">
                        Voglio giocare
                     </button>
                  </div>
               </template>

               <!-- Pronto: un tocco per dirlo, un tocco per ritirarlo -->
               <div v-if="!spectator && me" class="start-area">
                  <div class="start-row">
                     <button
                        type="button"
                        class="btn btn-lg ready-btn"
                        :class="{ 'btn-primary': !me.ready, on: me.ready }"
                        :aria-pressed="me.ready"
                        @click="setReady(!me.ready)"
                     >
                        {{ me.ready ? 'Sei pronto' : 'Sono pronto' }}
                     </button>
                  </div>
                  <p class="hint muted">
                     <template v-if="missing > 0">
                        Servono almeno {{ MIN_PLAYERS }} giocatori.
                        <template v-if="isHost">Se non arriva nessuno, aggiungi dei bot.</template>
                     </template>
                     <template v-else>Si parte da sola quando siete tutti pronti</template>
                     <template v-if="isHost && missing === 0">
                        ·
                        <button type="button" class="link start-link" @click="startGame">Avvia lo stesso</button>
                     </template>
                  </p>
               </div>
            </section>

            <!-- Impostazioni: le decide l'host, gli altri le vedono prima di dire "Pronto" -->
            <section class="panel settings" aria-labelledby="settings-title">
               <h2 id="settings-title">Regole della stanza</h2>

               <div v-if="isHost" class="money-box">
                  <MoneySettings
                     :stake="stake"
                     :paid-places="paidPlaces"
                     :player-count="players.length"
                     @stake="setStake"
                     @paid-places="setPaidPlaces"
                  />
               </div>
               <p v-else-if="stake > 0" class="money-line">
                  Partita a soldi: <b>{{ formatMoney(stake) }}</b> a testa, in tutto {{ formatMoney(pot) }}.
                  {{ paidPlaces === 2 ? 'Vincono primo e secondo.' : 'Vince solo il primo.' }}
               </p>
               <p v-else class="muted">Non si gioca a soldi.</p>

               <!-- Preferenze personali: valgono solo su questo dispositivo -->
               <h2 class="mine-title">Il mio tavolo</h2>
               <div class="pref">
                  <span class="pref-label" id="pref-cards">Carte</span>
                  <div class="seg" role="radiogroup" aria-labelledby="pref-cards">
                     <button
                        type="button"
                        role="radio"
                        :aria-checked="cardSize === 'small'"
                        :class="{ on: cardSize === 'small' }"
                        @click="cardSize = 'small'"
                     >
                        Piccole
                     </button>
                     <button
                        type="button"
                        role="radio"
                        :aria-checked="cardSize === 'large'"
                        :class="{ on: cardSize === 'large' }"
                        @click="cardSize = 'large'"
                     >
                        Grandi
                     </button>
                  </div>
               </div>
               <div class="pref">
                  <span class="pref-label" id="pref-side">Azioni sul lato</span>
                  <div class="seg" role="radiogroup" aria-labelledby="pref-side">
                     <button
                        type="button"
                        role="radio"
                        :aria-checked="actionsSide === 'left'"
                        :class="{ on: actionsSide === 'left' }"
                        @click="actionsSide = 'left'"
                     >
                        Sinistro
                     </button>
                     <button
                        type="button"
                        role="radio"
                        :aria-checked="actionsSide === 'right'"
                        :class="{ on: actionsSide === 'right' }"
                        @click="actionsSide = 'right'"
                     >
                        Destro
                     </button>
                  </div>
               </div>
            </section>
         </div>
      </template>

      <!-- L'host avvia ma qualcuno non ha detto "Pronto" -->
      <div v-if="confirmStart" class="confirm-backdrop" @click.self="confirmStart = false">
         <div
            class="confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="start-title"
            aria-describedby="start-text"
         >
            <h2 id="start-title">Attenzione</h2>
            <p id="start-text" class="muted">
               Non tutti i giocatori hanno messo pronto: {{ notReady.map((p) => p.name).join(', ') }}.
            </p>
            <div class="confirm-actions">
               <button type="button" class="btn btn-primary btn-lg" @click="startGame">Gioca lo stesso</button>
               <button type="button" class="btn btn-lg" @click="confirmStart = false">Annulla</button>
            </div>
         </div>
      </div>

      <!-- Parole della chat rapida e passaggio a un altro dispositivo -->
      <QuickWordsDialog v-if="wordsOpen" @close="wordsOpen = false" />
      <LinkDeviceDialog
         v-if="linkOpen"
         :room-code="code"
         :info="linkInfo"
         @renew="newLinkCode"
         @close="linkOpen = false"
      />

      <!-- Qualcuno aspetta di rientrare: lo vede solo chi può farlo sedere -->
      <div v-if="game && newWaiters.length && !waitingOpen" class="wait-notice" role="status">
         <span class="wait-text">{{ waitingText }}</span>
         <button type="button" class="wait-go" @click="waitingOpen = true">Fai sedere</button>
         <button
            type="button"
            class="wait-x"
            aria-label="Chiudi l'avviso"
            @click="waitingSeen = toSeat.map((w) => w.id)"
         >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
               <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
            </svg>
         </button>
      </div>
      <WaitingDialog
         v-if="waitingOpen && toSeat.length"
         :waiting="toSeat"
         :players="players"
         :me="mySeat"
         @admit="admit"
         @close="waitingOpen = false"
      />

      <!-- L'host dà il nome ai giocatori -->
      <RenameDialog
         v-if="renameOpen !== null && isHost"
         :players="players"
         :seat="renameOpen"
         :taken="spectators.map((s) => s.name)"
         @rename="renamePlayer"
         @close="renameOpen = null"
      />

      <!-- Storico delle partite, dentro la stanza -->
      <Teleport to="body">
         <div v-if="historyOpen" class="history-backdrop" @click.self="historyOpen = false">
            <section class="history-sheet" role="dialog" aria-modal="true" aria-labelledby="history-title">
               <header class="history-head">
                  <h2 id="history-title">Storico partite</h2>
                  <button
                     ref="historyClose"
                     type="button"
                     class="history-x"
                     aria-label="Chiudi lo storico"
                     @click="historyOpen = false"
                  >
                     <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                        <path
                           d="M6 6l12 12M18 6L6 18"
                           stroke="currentColor"
                           stroke-width="2.4"
                           stroke-linecap="round"
                        />
                     </svg>
                  </button>
               </header>
               <div class="history-filter" role="radiogroup" aria-label="Quali partite">
                  <button
                     type="button"
                     role="radio"
                     :aria-checked="!historyOnlyRoom"
                     :class="{ on: !historyOnlyRoom }"
                     @click="historyOnlyRoom = false"
                  >
                     Tutte
                  </button>
                  <button
                     type="button"
                     role="radio"
                     :aria-checked="historyOnlyRoom"
                     :class="{ on: historyOnlyRoom }"
                     @click="historyOnlyRoom = true"
                  >
                     Stanza {{ code }}
                  </button>
               </div>
               <div class="history-scroll">
                  <HistoryList :room="historyOnlyRoom ? code : ''" />
               </div>
            </section>
         </div>
      </Teleport>

      <footer v-if="!game" class="signature" aria-label="Autore">© 2026 · John H. Quimson</footer>
   </main>
</template>

<style scoped>
.room {
   flex: 1;
   width: 100%;
   max-width: 600px;
   margin: 0 auto;
   padding: 24px 16px;
   display: flex;
   flex-direction: column;
   gap: 16px;
}

/* ---------- Storico partite (finestra dentro la stanza) ---------- */

.head-links {
   display: flex;
   flex-wrap: wrap;
   gap: 4px 18px;
   margin-top: 6px;
}

.history-link {
   display: inline-flex;
   align-items: center;
   gap: 6px;
}

.history-backdrop {
   position: fixed;
   inset: 0;
   z-index: 2200;
   display: grid;
   grid-template-columns: minmax(0, 1fr);
   place-items: center;
   padding: 12px;
   background: rgba(6, 7, 10, 0.75);
}

.history-sheet {
   width: min(680px, 100%);
   max-height: calc(100dvh - 24px);
   display: flex;
   flex-direction: column;
   gap: 12px;
   padding: 18px 18px 0;
   border-radius: 24px;
   background: var(--c-bg);
   border: 1px solid var(--c-line-strong);
   box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
}

.history-head {
   display: flex;
   align-items: center;
   justify-content: space-between;
   gap: 12px;
}

.history-head h2 {
   font-size: 1.4rem;
   font-weight: 800;
}

.history-x {
   display: grid;
   place-items: center;
   width: 44px;
   height: 44px;
   flex-shrink: 0;
   border-radius: 50%;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-text);
   cursor: pointer;
}

.history-x:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

/* Tutte | Stanza ABCD: un interruttore a due posizioni, un tocco cambia */
.history-filter {
   display: flex;
   gap: 4px;
   align-self: flex-start;
   padding: 4px;
   border-radius: 14px;
   background: var(--c-inset);
   border: 1px solid var(--c-line);
}

.history-filter button {
   min-height: 40px;
   padding: 0 16px;
   border: 0;
   border-radius: 10px;
   background: transparent;
   color: var(--c-muted);
   font: inherit;
   font-weight: 700;
   cursor: pointer;
}

.history-filter button.on {
   background: var(--c-surface-2);
   color: var(--c-text);
   box-shadow: inset 0 0 0 1px var(--c-accent-line);
}

.history-filter button:focus-visible {
   outline: none;
   box-shadow: 0 0 0 3px var(--c-focus);
}

.history-scroll {
   overflow-y: auto;
   min-height: 0;
   padding-bottom: 18px;
}

/* telefono in orizzontale: tutta l'altezza */
@media (max-height: 540px) {
   .history-backdrop {
      padding: 0;
   }

   .history-sheet {
      width: 100%;
      max-height: 100dvh;
      height: 100dvh;
      border-radius: 0;
      padding: 10px 14px 0;
      gap: 8px;
   }
}

/* Durante la partita il gioco occupa tutto lo schermo, senza scorrere la pagina */
.room.wide {
   flex: none;
   height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom));
   max-width: 1680px;
   padding: 4px 16px 8px;
   gap: 0;
}

/* telefono in orizzontale: ogni pixel serve al tavolo */
@media (orientation: landscape) and (max-height: 540px) {
   .room.wide {
      padding: 6px 8px;
   }
}

/* sala d'attesa: più larga, giocatori a sinistra e impostazioni a destra */
.room.roomy {
   max-width: 1160px;
   padding: 28px 20px;
   gap: 22px;
}

.lobby {
   display: grid;
   grid-template-columns: minmax(0, 1fr) minmax(300px, 360px);
   align-items: start;
   gap: 22px;
}

@media (max-width: 899px) {
   .lobby {
      grid-template-columns: minmax(0, 1fr);
   }
}

/* Telefono: "Pronto" e "Avvia la partita" restano in fondo allo schermo, senza scorrere i giocatori */
@media (max-width: 599px) {
   .start-area {
      position: sticky;
      bottom: 0;
      z-index: 5;
      margin-inline: -14px;
      padding: 12px 14px calc(12px + env(safe-area-inset-bottom));
      background: var(--c-panel);
      border-top: 1px solid var(--c-line-strong);
   }
}

.players-panel {
   display: flex;
   flex-direction: column;
   gap: 16px;
}

.spectator-links {
   display: flex;
   flex-wrap: wrap;
   gap: 8px 18px;
   align-items: center;
}

.invites {
   display: flex;
   flex-direction: column;
   align-items: flex-end;
   gap: 2px;
}

.invite-btn svg {
   color: var(--c-accent);
}

.home-link {
   display: inline-block;
   margin-bottom: 10px;
   font-size: 1.5rem;
   text-decoration: none;
}

.link.small {
   font-size: 0.8rem;
}

.watchers {
   margin-top: 2px;
}

.watchers-title {
   margin: 0 0 4px;
   font-size: 0.85rem;
}

.watchers ul {
   list-style: none;
   margin: 0;
   padding: 0;
}

.watchers li {
   display: flex;
   align-items: center;
   gap: 10px;
   min-height: 40px;
   padding: 0 14px;
   border-radius: 12px;
   background: var(--c-inset);
   font-weight: 600;
}

.watchers li + li {
   margin-top: 4px;
}

.alert.toast.ok {
   background: var(--c-success-bg);
   border-color: var(--c-success-line);
   color: var(--c-success);
}

.kick {
   margin-left: auto;
   font-size: 0.85rem;
}

/* sul posto, solo per l'host: Rinomina, Espelli / Togli */
.acts {
   display: flex;
   gap: 14px;
   margin-left: auto;
}

.acts .kick,
.acts .kick-confirm {
   margin-left: 0;
}

.kick-confirm {
   margin-left: auto;
   display: flex;
   gap: 14px;
   font-size: 0.9rem;
}

.kicked {
   display: flex;
   flex-direction: column;
   gap: 12px;
   align-items: flex-start;
}

.kicked h2,
.kicked p {
   margin: 0;
}

/* Durante la partita gli avvisi galleggiano in alto, senza spostare il tavolo */
.toast {
   position: fixed;
   top: calc(64px + env(safe-area-inset-top));
   left: 50%;
   transform: translateX(-50%);
   z-index: 1800;
   max-width: calc(100% - 32px);
   padding: 10px 16px;
   border-radius: 14px;
   background: var(--c-surface-2);
   box-shadow: var(--c-shadow);
}

.alert.toast {
   background: var(--c-danger-bg-soft);
}

/* "Sara aspetta di rientrare": come gli avvisi, galleggia in alto */
.wait-notice {
   position: fixed;
   top: calc(64px + env(safe-area-inset-top));
   left: 50%;
   transform: translateX(-50%);
   z-index: 1850;
   display: flex;
   align-items: center;
   gap: 4px;
   width: max-content;
   max-width: calc(100% - 16px);
   padding: 4px 4px 4px 16px;
   border: 1px solid var(--c-accent);
   border-radius: 14px;
   background: var(--c-surface-2);
   font-size: 0.92rem;
   font-weight: 600;
}

.wait-text {
   min-width: 0;
   margin-right: 8px;
}

.wait-go,
.wait-x {
   flex-shrink: 0;
   min-height: 44px;
   border: 0;
   border-radius: 10px;
   font: inherit;
   cursor: pointer;
}

.wait-go {
   padding: 0 16px;
   background: var(--c-accent);
   color: var(--c-accent-ink);
   font-weight: 700;
}

.wait-go:hover {
   background: var(--c-accent-hover);
}

.wait-x {
   display: grid;
   place-items: center;
   width: 44px;
   background: none;
   color: var(--c-muted);
}

.wait-go:focus-visible,
.wait-x:focus-visible {
   outline: 2px solid var(--c-text);
   outline-offset: 1px;
}

.settings {
   display: flex;
   flex-direction: column;
   gap: 18px;
}

.settings h2 {
   font-size: 1.3rem;
}

.settings p {
   margin: 0;
}

/* la partita a soldi in un riquadro a parte */
.money-box {
   padding: 16px;
   border-radius: 20px;
   background: #17120e;
   border: 1px solid #4a3020;
}

.money-line {
   padding: 10px 14px;
   border-radius: 14px;
   background: var(--c-accent-bg);
   border: 1px solid var(--c-accent-line);
   color: var(--c-accent-soft);
}

.money-line b {
   color: var(--c-text);
}

.start-area {
   margin-top: 6px;
   padding-top: 18px;
   border-top: 1px solid var(--c-line);
   display: flex;
   flex-direction: column;
   gap: 10px;
}

.start-area .hint {
   margin: 0;
   font-size: 0.9rem;
}

.start-row {
   display: flex;
   gap: 12px;
}

.start-row .btn {
   flex: 1;
}

.start-row .start-btn {
   flex: 2;
}

.ready-btn.on {
   background: var(--c-success-bg);
   border-color: var(--c-success-line);
   color: var(--c-success);
}

.confirm-backdrop {
   position: fixed;
   inset: 0;
   z-index: 2100;
   display: grid;
   place-items: center;
   padding: 16px;
   background: rgba(5, 6, 8, 0.72);
}

.confirm {
   width: min(100%, 440px);
   padding: 24px;
   border-radius: 24px;
   background: var(--c-surface);
   border: 1px solid var(--c-accent-line);
   box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.05),
      0 30px 80px rgba(0, 0, 0, 0.6);
}

.confirm h2 {
   margin: 0;
   font-size: 1.35rem;
}

.confirm p {
   margin: 10px 0 20px;
}

.confirm-actions {
   display: flex;
   flex-direction: column;
   gap: 10px;
}

.page-head {
   display: flex;
   align-items: flex-end;
   justify-content: space-between;
   gap: 12px;
}

.code {
   font-family: var(--font-display);
   font-weight: 800;
   font-size: clamp(2.6rem, 8vw, 4.2rem);
   line-height: 1;
   letter-spacing: 0.12em;
}

.eyebrow {
   margin: 0 0 6px;
   font-size: 0.78rem;
   font-weight: 700;
   letter-spacing: 0.14em;
   text-transform: uppercase;
}

.alert {
   margin: 0;
   padding: 12px 16px;
   border-radius: 14px;
   background: var(--c-danger-bg-soft);
   border: 1px solid var(--c-danger-line);
   color: var(--c-danger);
   font-weight: 600;
}

.status {
   margin: 0;
}

.notice {
   margin: 0 0 14px;
   padding: 12px 16px;
   border-radius: 14px;
   background: var(--c-accent-bg);
   border: 1px solid var(--c-accent-line);
   color: var(--c-accent-soft);
   font-weight: 600;
}

.panel-head {
   display: flex;
   align-items: baseline;
   justify-content: space-between;
   gap: 12px;
}

.panel-head h2 {
   font-size: 1.3rem;
}

.seats {
   list-style: none;
   margin: 0;
   padding: 0;
   display: grid;
   grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
   gap: 10px;
}

.seat {
   display: flex;
   align-items: center;
   flex-wrap: wrap;
   gap: 12px;
   min-height: 68px;
   padding: 10px 14px;
   border-radius: 18px;
   background: var(--c-surface);
   border: 1px solid var(--c-line);
}

.seat.me {
   background: var(--c-accent-bg);
   border-color: var(--c-accent-line);
}

.seat.empty {
   background: transparent;
   border: 1.5px dashed var(--c-line-strong);
   color: var(--c-faint);
}

/* l'iniziale nel cerchio del colore del posto, con il pallino online */
.ava {
   position: relative;
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: 44px;
   height: 44px;
   border-radius: 50%;
   color: #14110d;
   font-size: 1.1rem;
   font-weight: 800;
}

.ava.free {
   background: transparent;
   border: 1.5px dashed var(--c-line-strong);
   color: var(--c-faint);
   font-weight: 500;
}

.dot {
   position: absolute;
   right: -2px;
   bottom: -2px;
   width: 13px;
   height: 13px;
   border-radius: 50%;
   background: var(--c-faint);
   border: 3px solid var(--c-surface);
}

.seat.me .dot {
   border-color: var(--c-accent-bg);
}

.dot.on {
   background: var(--c-success);
}

.who {
   flex: 1 1 9em; /* se il nome non ci sta, "Pronto" e i link vanno sotto invece di spezzare il nome */
   min-width: 0;
   display: flex;
   flex-direction: column;
   gap: 2px;
}

.name-row {
   display: flex;
   align-items: baseline;
   flex-wrap: wrap;
   gap: 2px 10px;
}

.seat-name {
   min-width: 0;
   font-size: 1.05rem;
   font-weight: 700;
   overflow-wrap: break-word; /* va a capo tra le parole, spezza solo una parola che da sola non ci sta */
}

.seat.empty .seat-name {
   font-weight: 500;
   font-size: 0.95rem;
}

.role {
   font-size: 0.8rem;
   color: var(--c-muted);
}

.pill {
   flex-shrink: 0;
   padding: 4px 11px;
   border-radius: 999px;
   font-size: 0.78rem;
   font-weight: 700;
}

.pill.ready {
   background: var(--c-success-bg);
   color: var(--c-success);
}

.pill.wait {
   background: var(--c-surface-2);
   color: var(--c-muted);
   font-weight: 600;
}

/* ===================== Restyling "Notte": sala d'attesa ===================== */

.panel-head .add-bot {
   margin-left: auto;
   font-size: 0.9rem;
}

.seat.ready {
   border: 2px solid var(--c-success-line);
}

.ring-felt {
   display: none;
}

/* Pannello largo abbastanza: i giocatori seduti intorno al tavolo (altrimenti restano in elenco) */
.players-panel {
   container: lobby / inline-size;
}

@container lobby (min-width: 600px) {
   .ring {
      position: relative;
      height: clamp(460px, 56vh, 580px);
      margin: 8px 0 18px;
   }

   .ring-felt {
      position: absolute;
      inset: 17% 15%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      border-radius: 9999px;
      background: var(--felt);
      border: 14px solid var(--rail);
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08);
      text-align: center;
   }

   .ring-kicker {
      font-size: 0.72rem;
      font-weight: 800;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: rgba(255, 255, 255, 0.6);
   }

   .ring-text {
      font-family: var(--font-display);
      font-size: 1.5rem;
      font-weight: 800;
      color: #fff;
   }

   .ring .seats {
      position: absolute;
      inset: 0;
      display: block;
   }

   .ring .seat {
      position: absolute;
      left: var(--x);
      top: var(--y);
      width: 200px;
      min-height: 0;
      display: grid;
      grid-template-columns: 38px minmax(0, 1fr) auto;
      align-items: center;
      gap: 2px 10px;
      padding: 10px 12px;
      border-radius: 14px;
      background: var(--c-panel);
      translate: -50% -50%;
      animation: sit 0.4s cubic-bezier(0.2, 0.8, 0.2, 1) both;
      animation-delay: var(--d);
   }

   .ring .seat.empty {
      background: var(--c-bg);
   }

   .ring .seat .ava {
      width: 38px;
      height: 38px;
      border-radius: 30%;
      font-size: 1rem;
   }

   /* "Pronto" / "Non pronto" sul bordo in alto, i link (Togli, Espelli) sotto il nome */
   .ring .seat .pill {
      position: absolute;
      top: -10px;
      right: 10px;
      padding: 2px 9px;
      font-size: 0.7rem;
      border: 1px solid var(--c-line-strong);
   }

   .ring .seat .pill.ready {
      border-color: var(--c-success-line);
      background: var(--c-panel);
   }

   .ring .seat .pill.wait {
      background: var(--c-panel);
   }

   .ring .seat .ava {
      grid-row: 1 / 3;
      align-self: start;
   }

   .ring .seat .who {
      display: contents;
   }

   .ring .seat .name-row {
      grid-column: 2 / -1;
      grid-row: 1;
      flex-wrap: nowrap;
      min-width: 0;
   }

   .ring .seat .role {
      grid-column: 2;
      grid-row: 2;
      min-width: 0;
   }

   .ring .seat .acts {
      grid-column: 2 / -1;
      grid-row: 3;
      margin-left: 0;
   }

   .ring .seat .kick,
   .ring .seat .kick-confirm {
      font-size: 0.8rem;
   }

   .ring .seat .role {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
   }

   .ring .seat .seat-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
   }
}

@keyframes sit {
   from {
      transform: translateY(-10px) scale(0.92);
      opacity: 0;
   }
}

@media (prefers-reduced-motion: reduce) {
   .ring .seat {
      animation: none;
   }
}

.ava {
   border-radius: 30%;
   font-family: var(--font-display);
}

.start-link {
   font-size: inherit;
}

.ready-btn {
   width: 100%;
}

/* "Il mio tavolo" */
.mine-title {
   margin-top: 10px;
   padding-top: 16px;
   border-top: 1px solid var(--c-line);
}

.pref {
   display: flex;
   align-items: center;
   justify-content: space-between;
   gap: 12px;
}

.pref-label {
   font-weight: 600;
}

.seg {
   display: inline-flex;
   padding: 3px;
   border-radius: 12px;
   background: var(--c-bg);
   border: 1px solid var(--c-line-strong);
}

.seg button {
   min-height: 38px;
   padding: 0 14px;
   border: 0;
   border-radius: 9px;
   background: transparent;
   color: var(--c-muted);
   font: inherit;
   font-weight: 700;
   cursor: pointer;
}

.seg button.on {
   background: var(--c-accent);
   color: var(--c-accent-ink);
}

.seg button:focus-visible {
   outline: 2px solid var(--c-focus);
   outline-offset: 2px;
}

.panel-head {
   flex-wrap: wrap;
}

.panel-head h2 {
   white-space: nowrap;
}

/* Telefono: il codice sopra, link e "Invita amici" sotto, in riga */
@media (max-width: 599px) {
   .page-head {
      flex-direction: column;
      align-items: stretch;
   }

   .head-links {
      flex-direction: row;
      flex-wrap: wrap;
      gap: 6px 16px;
   }

   .invites {
      flex-direction: row;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px 16px;
   }
}
</style>
