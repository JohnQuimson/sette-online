<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import { HANDS, VALUES, getCardsToRemove } from '@shared/cards.js';
import { bidOrder, ranking } from '@shared/rules.js';
import { drawSteps } from '@shared/game.js';
import { sound } from '@/lib/sound.js';
import { updateReady, updating, applyUpdate } from '@/lib/update.js';
import PokerTable from './PokerTable.vue';
import Hand from './Hand.vue';
import { cardSize, actionsSide } from '@/lib/prefs.js';
import TimerSelect from './TimerSelect.vue';
import HandSummary from './HandSummary.vue';
import FinalResults from './FinalResults.vue';
import KickDialog from './KickDialog.vue';
import SpectatorHands from './SpectatorHands.vue';
import MoneySettings from './MoneySettings.vue';
import SuitIcon from './SuitIcon.vue';
import SayBox from './SayBox.vue';
import PlayingCard from './PlayingCard.vue';
import { phone, landscape, phoneLand } from '@/lib/screen.js';
import { formatMoney } from '@/lib/money.js';
import { seatColor, initialOf } from '@/lib/seats.js';

// La partita vista dal tuo posto. Non decide nulla: mostra la vista del server e inoltra i tocchi.
// Tre disposizioni (vedi gli stili in fondo):
// - PC e tablet: barra in alto, tavolo al centro, colonna a destra con tabellone e azioni, mano in basso.
// - Telefono in orizzontale: niente barra. A sinistra il tavolo a colonne (una per giocatore) e sotto la mano in riga;
//   a destra una colonna con turno e icone, briscola, dichiarate, l'azione del momento, chat e i due "Ordina".
//   "Classifica" si apre dentro quella colonna.
// - In verticale: tutto in colonna, con la striscia delle azioni tra tavolo e mano.
const props = defineProps({
   code: { type: String, required: true }, // codice della stanza
   view: { type: Object, required: true }, // vedi viewFor() in shared/game.js
   players: { type: Array, required: true }, // [{ seat, name, online }]
   timer: { type: Object, required: true }, // { seconds, paused, remainingMs } dal server
   timerAt: { type: Number, required: true }, // quando è arrivato `timer` (Date.now() locale)
   isHost: { type: Boolean, default: false },
   spectators: { type: Array, default: () => [] }, // chi sta guardando: [{ id, name, cards }]
   stake: { type: Number, default: 0 }, // partita a soldi: quota a testa in euro (0 = non a soldi)
   paidPlaces: { type: Number, default: 1 }, // partita a soldi: 1 = vince solo il primo, 2 = anche il secondo
   canEditWords: { type: Boolean, default: false }, // solo il creatore cambia le parole della chat
   seatShuffleKey: { type: Number, default: 0 }, // cresce quando l'host rimescola i posti
   waiting: { type: Number, default: 0 }, // quanti aspettano un posto (solo per chi può farli sedere)
   bubbles: { type: Object, default: () => ({}) }, // nuvolette al tavolo: { [posto]: { text, key } }
});
const emit = defineEmits([
   'history',
   'say',
   'words',
   'link-device',
   'deal',
   'bid',
   'play',
   'collect',
   'pause',
   'settings',
   'cancel',
   'kick',
   'reveal',
   'share-spectator',
   'draw',
   'shuffle-seats',
   'begin',
   'stake',
   'paid-places',
   'names',
   'waiting',
   'play-instead',
]);

// Tempi delle animazioni (ms)
const COLLECT_READY_MS = 1200; // a presa completa, il tempo per capire chi ha preso prima del pulsante "Raccogli"
const COLLECT_MS = 700; // le carte raccolte volano verso chi le ha prese
const BIDS_HOLD_MS = 1600; // i numeri dichiarati restano grandi ancora un attimo dopo l'ultima dichiarazione
const SHUFFLE_MS = 2500; // il dealer mescola prima di poter dare le carte

const nameOf = (seat) => props.players.find((p) => p.seat === seat)?.name ?? `Posto ${seat + 1}`;

const bidding = computed(() => props.view.phase === 'bidding');
const playingPhase = computed(() => props.view.phase === 'playing');
const dealingPhase = computed(() => props.view.phase === 'dealing');
const collectingPhase = computed(() => props.view.phase === 'collecting');
const finished = computed(() => props.view.phase === 'finished');
const setupPhase = computed(() => props.view.phase === 'setup'); // al tavolo, prima della prima mano
const spectating = computed(() => props.view.spectator === true); // sto guardando senza giocare
const paused = computed(() => props.timer.paused);
const seats = computed(() => Array.from({ length: props.view.playerCount }, (_, i) => i));
const bidOptions = computed(() => Array.from({ length: props.view.cards + 1 }, (_, i) => i));
const winners = computed(() => (props.view.ranking ?? []).filter((r) => r.place === 1));

// ---------- presa completa: resta sul tavolo finché chi ha vinto non la raccoglie ----------

// Le carte restano dove sono, la carta vincente è illuminata e la scritta dice chi ha preso e con cosa.
// Solo dopo un attimo (perché tutti capiscano) a chi ha vinto compare "Raccogli carte".
const collectReady = ref(false);
let collectTimer = null;
watch(
   collectingPhase,
   (on) => {
      clearTimeout(collectTimer);
      collectReady.value = false;
      if (on) collectTimer = setTimeout(() => (collectReady.value = true), COLLECT_READY_MS);
   },
   { immediate: true },
);

// Quando la presa viene raccolta il server manda lastTrick nuovo: le carte volano verso chi le ha prese
const shown = ref(null);
const sweeping = ref(false);
let sweepTimer = null;

watch(
   () => props.view.lastTrick?.n,
   (n, before) => {
      if (!n || n === before) return;
      clearTimeout(sweepTimer);
      const trick = props.view.lastTrick;
      // questa presa ha chiuso la mano? (il server manda subito anche il riepilogo)
      const closedHand = props.view.lastHand?.handIndex === trick.handIndex;
      shown.value = trick;
      sweeping.value = true;
      sound.sweep();
      sweepTimer = setTimeout(() => {
         shown.value = null;
         sweeping.value = false;
         // dopo l'ultima mano niente riepilogo: si va subito ai risultati finali
         if (closedHand && !finished.value) summaryOpen.value = true;
      }, COLLECT_MS);
   },
);

// ---------- riepilogo di fine mano e risultato finale ----------

const summaryOpen = ref(false);
const finalOpen = ref(true); // la classifica finale si vede a tutto schermo, poi si può tornare al tavolo
// quando il dealer dà le carte il riepilogo non serve più
watch(
   () => props.view.phase,
   (phase) => {
      if (phase === 'bidding') summaryOpen.value = false;
   },
);

// ---------- espellere un giocatore (solo l'host) ----------

const kickOpen = ref(false);
const menuOpen = ref(false); // il menu dell'ingranaggio
const infoOpen = ref(false); // su telefono: la finestra con i dati non rilevanti (icona ⓘ)
const moneyOpen = ref(false); // l'host cambia la partita a soldi a partita in corso
// gli spettatori che l'host ha autorizzato a vedere le mani di tutti: lo sa ogni giocatore
const viewers = computed(() => props.spectators.filter((w) => w.cards));
const viewersText = computed(() =>
   viewers.value.length === 1
      ? `${viewers.value[0].name} vede le carte`
      : `${viewers.value.length} spettatori vedono le carte`,
);
const kickable = computed(() => props.players.filter((p) => !p.host && !p.bot && p.seat !== props.view.seat));
// `target`: { seat } di un giocatore oppure { spectator: id } di chi guarda
function doKick(target) {
   kickOpen.value = false;
   emit('kick', target);
}

// ogni carta giocata si sente posare sul tavolo
watch(
   () => props.view.trick.length,
   (len, before) => {
      if (len > before) sound.place();
   },
);

/** "Anna ha preso con K♥": la scritta mostrata finché le carte sono sul tavolo. */
const took = computed(() => {
   let winner = null;
   let plays = null;
   if (collectingPhase.value) {
      winner = props.view.winning;
      plays = props.view.trick;
   } else if (shown.value) {
      winner = shown.value.winner;
      plays = shown.value.plays;
   }
   if (winner === null) return null;
   const card = plays.find((p) => p.seat === winner).card;
   return {
      name: nameOf(winner),
      value: card.value,
      suit: card.suit,
      red: card.suit === 'H' || card.suit === 'D',
   };
});

// ---------- dichiarazioni: numeri grandi accanto ai nomi, poi spariscono ----------

const holdBids = ref(false);
let bidsTimer = null;
watch(
   () => props.view.phase,
   (phase, before) => {
      clearTimeout(bidsTimer);
      holdBids.value = false;
      if (before === 'bidding' && phase === 'playing') {
         holdBids.value = true;
         bidsTimer = setTimeout(() => (holdBids.value = false), BIDS_HOLD_MS);
      }
   },
);
const showBids = computed(() => bidding.value || holdBids.value);

// una dichiarazione appena fatta si sente
watch(
   () => props.view.bids.filter((b) => b !== null).length,
   (n, before) => {
      if (n > before) sound.place();
   },
);

// ---------- al tavolo: l'estrazione del dealer, carte girate una a una davanti ai giocatori ----------

const DRAW_STEP_MS = 650;
const DRAW_TIE_PAUSE_MS = 1400; // prima di uno spareggio: il tempo di vedere chi è pari
const steps = computed(() => drawSteps(props.view.draw)); // le carte da girare, primo giro e poi spareggi
const drawShown = ref(steps.value.length); // chi arriva dopo trova già le carte girate
let drawKey = props.view.draw?.key ?? null;
let drawTimer = null;
function nextDrawStep() {
   drawShown.value += 1;
   sound.place();
   const all = steps.value;
   if (drawShown.value >= all.length) {
      if (props.view.draw.dealer === props.view.seat) sound.yourTurn(); // tocca a te dare le carte
      return;
   }
   const newRound = all[drawShown.value].round !== all[drawShown.value - 1].round;
   drawTimer = setTimeout(nextDrawStep, newRound ? DRAW_TIE_PAUSE_MS : DRAW_STEP_MS);
}
watch(
   () => props.view.draw?.key ?? null,
   (key) => {
      clearTimeout(drawTimer);
      if (key === null) {
         drawShown.value = 0;
         drawKey = null;
         return;
      }
      if (key === drawKey) return;
      drawKey = key;
      drawShown.value = 0;
      drawTimer = setTimeout(nextDrawStep, DRAW_STEP_MS);
   },
);
const drawDone = computed(() => !!props.view.draw && drawShown.value >= steps.value.length);
const drawBusy = computed(() => !!props.view.draw && !drawDone.value); // le carte si stanno ancora girando
// Spareggio in corso (o appena mostrato): i nomi di chi ripesca
const drawTieNames = computed(() => {
   if (!props.view.draw || drawDone.value) return '';
   const all = steps.value;
   const shown = all.slice(0, drawShown.value);
   const round = shown.length ? shown[shown.length - 1].round : 0;
   // finito un giro con una parità, si annuncia già lo spareggio che arriva
   const nextRound = all[drawShown.value]?.round ?? round;
   const r = Math.max(round, nextRound);
   if (r === 0) return '';
   const names = all.filter((p) => p.round === r).map((p) => nameOf(p.seat));
   return names.slice(0, -1).join(', ') + ' e ' + names[names.length - 1];
});

// ---------- il dealer mescola, poi dà le carte ----------

const shuffling = ref(false);
let shuffleTimer = null;
watch(
   () => dealingPhase.value && !shown.value && !summaryOpen.value,
   (on) => {
      clearTimeout(shuffleTimer);
      shuffling.value = on;
      if (on) {
         sound.shuffle(SHUFFLE_MS / 1000 - 0.3);
         shuffleTimer = setTimeout(() => (shuffling.value = false), SHUFFLE_MS);
      }
   },
   { immediate: true },
);

// Quando il dealer dà le carte (si passa da 'dealing' a 'bidding') parte l'animazione: una carta alla volta, a tutti.
const dealAnim = ref(null);
const dealing = ref(false); // le carte stanno volando: la tua mano non si vede ancora
const revealDelay = ref(0);
let dealTimer = null;
watch(
   () => props.view.phase,
   (phase, before) => {
      if (before !== 'dealing' || phase !== 'bidding') return;
      const n = props.view.playerCount;
      const rounds = props.view.cards;
      const stepMs = Math.max(45, Math.min(120, Math.floor(2800 / (n * rounds))));
      const total = n * rounds * stepMs + 520;
      dealAnim.value = { order: bidOrder(props.view.dealer, n), rounds, stepMs };
      revealDelay.value = total;
      dealing.value = true;
      clearTimeout(dealTimer);
      dealTimer = setTimeout(() => {
         dealing.value = false;
         dealAnim.value = null;
      }, total + 200);
   },
);

// una voce del menu fa la sua cosa e chiude il menu
function pick(action) {
   menuOpen.value = false;
   action();
}

const soundOn = ref(!sound.muted);
function toggleSound() {
   soundOn.value = !soundOn.value;
   sound.setMuted(!soundOn.value);
}

// ---------- schermo intero ----------

// Il browser del telefono ruba spazio con le sue barre: dove si può (Android, PC) si gioca a schermo intero.
// Su iPhone non si può da Safari: lì aiuta aggiungere il sito alla schermata Home.
// solo su telefoni e tablet: su PC c'è già il tasto F11 del browser
const canFullscreen = !!document.fullscreenEnabled && window.matchMedia('(pointer: coarse)').matches;
const isFullscreen = ref(!!document.fullscreenElement);
const onFullscreenChange = () => (isFullscreen.value = !!document.fullscreenElement);
document.addEventListener('fullscreenchange', onFullscreenChange);

async function toggleFullscreen() {
   try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
         await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
         // a schermo intero si può anche bloccare l'orizzontale (Android); se non si può, pazienza
         await screen.orientation?.lock?.('landscape').catch(() => {});
      }
   } catch {
      // il browser ha detto di no: si resta come prima
   }
}

// ---------- tempo rimasto ----------

const now = ref(Date.now());
const tick = setInterval(() => (now.value = Date.now()), 250);

const msLeft = computed(() => {
   const r = props.timer.remainingMs;
   if (r === null || r === undefined) return null;
   return paused.value ? r : Math.max(0, r - (now.value - props.timerAt));
});
const secondsLeft = computed(() => (msLeft.value === null ? null : Math.ceil(msLeft.value / 1000)));
const timeFraction = computed(() =>
   msLeft.value === null || !props.timer.seconds ? null : Math.min(1, msLeft.value / (props.timer.seconds * 1000)),
);

// ---------- cosa si può fare ----------

const myTurn = computed(() => props.view.turn === props.view.seat);
// durante la presa mostrata, la distribuzione e la pausa non si tocca niente: così nessuno gioca "al buio"
const canAct = computed(
   () =>
      myTurn.value &&
      !shown.value &&
      !dealing.value &&
      !paused.value &&
      !finished.value &&
      !dealingPhase.value &&
      !collectingPhase.value,
);
const dealerName = computed(() => nameOf(props.view.dealer));

// Tocca a te (dichiarare, giocare, raccogliere o dare le carte): un bordo arancione intorno alla pagina
const myTurnBorder = computed(
   () => myTurn.value && !finished.value && !paused.value && !shown.value && !dealing.value && !summaryOpen.value,
);

const turnText = computed(() => {
   if (finished.value) return 'Partita finita';
   if (paused.value) return 'In pausa';
   if (setupPhase.value) {
      if (!props.view.draw) return props.isHost ? 'Posti e dealer' : `${nameOf(0)} prepara il tavolo`;
      if (drawDone.value) return `Il dealer è ${dealerName.value}`;
      return drawTieNames.value ? `Spareggio tra ${drawTieNames.value}` : 'Si estrae il dealer…';
   }
   if (dealingPhase.value) return myTurn.value ? 'Dai le carte' : `Dà le carte ${dealerName.value}`;
   if (collectingPhase.value)
      return myTurn.value ? 'Raccogli le carte' : `${nameOf(props.view.turn)} raccoglie le carte`;
   if (dealing.value) return 'Si danno le carte…'; // finché volano le carte nessuno può muovere
   if (myTurn.value) return 'Tocca a te!';
   return `Tocca a ${nameOf(props.view.turn)}`;
});

// Quante prese sono state dichiarate finora (in una mano ce ne sono `cards`: una per ogni carta a testa)
const declaredTotal = computed(() => props.view.bids.reduce((sum, b) => sum + (b ?? 0), 0));

const clock = computed(() => {
   const s = secondsLeft.value;
   return s === null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
});

// La carta più bassa del mazzo: dipende da quanti giocatori ci sono (si tolgono le carte basse a quaterne)
const lowestCard = computed(() => VALUES[getCardsToRemove(props.view.playerCount).length]);

// ---------- ultimi secondi: aura rossa, numero grande e ticchettio ----------

// Solo per chi deve muovere, e solo quando può davvero farlo (non durante animazioni o pausa)
const HURRY_SECONDS = 5;
const hurry = computed(
   () =>
      secondsLeft.value !== null &&
      secondsLeft.value <= HURRY_SECONDS &&
      myTurn.value &&
      !paused.value &&
      !finished.value &&
      !shown.value &&
      !dealing.value,
);
watch(
   () => (hurry.value ? secondsLeft.value : null),
   (s) => {
      if (s !== null && s > 0) sound.tick(s <= 2);
   },
);

// ---------- annullare la partita (solo l'host) ----------

const confirmCancel = ref(false);
const keepPlayingBtn = ref(null);

async function askCancel() {
   confirmCancel.value = true;
   await nextTick();
   keepPlayingBtn.value?.focus(); // di base si sceglie l'opzione che non fa danni
}

function doCancel() {
   confirmCancel.value = false;
   emit('cancel');
}

// La tua situazione in questa mano, sempre visibile nella colonna laterale
const myBid = computed(() => props.view.bids[props.view.seat]);
const myTaken = computed(() => props.view.taken[props.view.seat]);

// ---------- "Tocca a te": il campanello ----------

// Una volta per ogni turno (dichiarazione o carta da giocare), nel momento in cui puoi davvero muovere:
// dopo l'animazione della distribuzione o della presa. Riprendere dopo una pausa non lo ripete.
// (La scritta grande a tutto schermo non c'è più: bastano campanello, bordo arancione e "Tocca a te!" in alto.)
let lastTurnKey = null;
watch(
   () => canAct.value && (bidding.value || playingPhase.value),
   (on) => {
      if (!on) return;
      const v = props.view;
      const key = `${v.handIndex}-${v.phase}-${v.trickNo}-${v.trick.length}`;
      if (key === lastTurnKey) return;
      lastTurnKey = key;
      sound.yourTurn();
   },
   { immediate: true },
);

// ---------- schermo largo (PC, tablet in orizzontale): la colonna a destra ospita anche classifica e chat ----------

// Stessa condizione della disposizione di base negli stili (né telefono né verticale)
const ROOMY_QUERY = '(orientation: landscape) and (min-width: 600px) and (min-height: 541px)';
const roomyMedia = window.matchMedia(ROOMY_QUERY);
const roomy = ref(roomyMedia.matches);
const onRoomy = (e) => (roomy.value = e.matches);
roomyMedia.addEventListener('change', onRoomy);
// Molto largo (PC): la classifica diventa una colonna a sé, a sinistra del tavolo
const wideMedia = window.matchMedia('(orientation: landscape) and (min-width: 1200px) and (min-height: 600px)');
const wide = ref(wideMedia.matches);
const onWide = (e) => (wide.value = e.matches);
wideMedia.addEventListener('change', onWide);

function readFlag(key, fallback) {
   try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v === 'on';
   } catch {
      return fallback;
   }
}
function writeFlag(key, on) {
   try {
      localStorage.setItem(key, on ? 'on' : 'off');
   } catch {
      // vale solo per questa sessione
   }
}

// Chat nella colonna (solo schermo largo): resta aperta o chiusa come la lasci
const CHAT_KEY = 'sette-chat-open';
const chatOpen = ref(readFlag(CHAT_KEY, true));
function toggleChat() {
   chatOpen.value = !chatOpen.value;
   writeFlag(CHAT_KEY, chatOpen.value);
}

// ---------- classifica: nella colonna (schermo largo) o in un pannello sopra il tavolo ----------

// Due stati separati, così girando il tablet la classifica della colonna non finisce sopra il tavolo.
// Restano aperti (o chiusi) come li hai lasciati.
const RANK_KEY = 'sette-rank-open'; // pannello sopra il tavolo (telefono, verticale): di base chiuso
const RANK_DOCK_KEY = 'sette-rank-dock'; // nella colonna (schermo largo): di base aperta, c'è posto
const rankPanel = ref(readFlag(RANK_KEY, false));
const rankDock = ref(readFlag(RANK_DOCK_KEY, true));
const rankLand = ref(false); // telefono in orizzontale: nella colonna a destra, al posto di briscola e pulsanti
const rankOpen = computed(() => (roomy.value ? rankDock.value : phoneLand.value ? rankLand.value : rankPanel.value));
function toggleRank(open = !rankOpen.value) {
   if (roomy.value) {
      rankDock.value = open;
      writeFlag(RANK_DOCK_KEY, open);
   } else if (phoneLand.value) {
      rankLand.value = open;
   } else {
      rankPanel.value = open;
      writeFlag(RANK_KEY, open);
   }
}
const closeRank = () => toggleRank(false);

// [{ seat, points, place, gap }] dal primo; gap = punti di distanza dal primo
// Classifica viva (colonna a sinistra su PC): posto, punti, prese su dichiarate a pallini, punti dell'ultimo turno
const railRows = computed(() =>
   rankRows.value.map((r) => {
      const last = props.view.history[props.view.history.length - 1];
      const bid = props.view.bids?.[r.seat] ?? null;
      return {
         ...r,
         bid,
         taken: props.view.taken?.[r.seat] ?? 0,
         delta: last ? (last.points?.[r.seat] ?? null) : null,
         pips:
            bid === null
               ? []
               : Array.from({ length: Math.max(bid, 1) }, (_, k) => k < (props.view.taken?.[r.seat] ?? 0)),
      };
   }),
);
const afterText = computed(() =>
   props.view.history.length
      ? `dopo ${props.view.history.length} ${props.view.history.length === 1 ? 'turno' : 'turni'}`
      : 'nessun turno giocato',
);

// Quando tocca a te giocare: cosa puoi fare, in poche parole
const SUIT_WORD = { H: 'cuori', D: 'quadri', S: 'picche', C: 'fiori' };
const handRef = ref(null);
const sortCards = (descending) => handRef.value?.sortHandNow(descending);

const playHint = computed(() => {
   const lead = props.view.trick?.[0]?.card?.suit;
   if (!lead) return 'Apri tu la presa.';
   const has = (props.view.hand ?? []).some((c) => c.suit === lead);
   return has ? `Rispondi a ${SUIT_WORD[lead]}.` : `Non hai ${SUIT_WORD[lead]}: gioca quello che vuoi.`;
});

const rankRows = computed(() => {
   const rows = ranking(props.view.totals);
   const first = rows[0]?.points ?? 0;
   return rows.map((r) => ({ ...r, gap: first - r.points }));
});

// ---------- tabellone a tutto schermo ----------

const boardOpen = ref(false);
const closeBtn = ref(null);
let boardOpener = null;

async function openBoard(event) {
   boardOpener = event?.currentTarget ?? null;
   boardOpen.value = true;
   await nextTick();
   closeBtn.value?.focus();
}

function closeBoard() {
   boardOpen.value = false;
   boardOpener?.focus?.();
}

function onKey(event) {
   if (event.key !== 'Escape') return;
   if (menuOpen.value) menuOpen.value = false;
   else if (infoOpen.value) infoOpen.value = false;
   else if (moneyOpen.value) moneyOpen.value = false;
   else if (confirmCancel.value) confirmCancel.value = false;
   else if (boardOpen.value) closeBoard();
   else if (rankOpen.value && !roomy.value) closeRank();
}
window.addEventListener('keydown', onKey);

// Una riga per ognuna delle 14 mani: le giocate con i punti, quella in corso con le dichiarazioni, le altre vuote
const boardRows = computed(() =>
   HANDS.map((cards, index) => {
      const played = props.view.history.find((h) => h.handIndex === index) ?? null;
      const current = !played && !finished.value && index === props.view.handIndex;
      return { index, cards, played, current };
   }),
);
const bestTotal = computed(() => Math.max(...props.view.totals));

onBeforeUnmount(() => {
   clearInterval(tick);
   clearTimeout(collectTimer);
   clearTimeout(sweepTimer);
   clearTimeout(bidsTimer);
   clearTimeout(shuffleTimer);
   clearTimeout(dealTimer);
   clearTimeout(drawTimer);
   window.removeEventListener('keydown', onKey);
   roomyMedia.removeEventListener('change', onRoomy);
   wideMedia.removeEventListener('change', onWide);
   document.removeEventListener('fullscreenchange', onFullscreenChange);
});
</script>

<template>
   <div
      class="game"
      :class="{
         roomy,
         wide: roomy && wide,
         'big-cards': cardSize === 'large',
         'left-side': roomy && actionsSide === 'left',
      }"
   >
      <!-- Sempre visibile: stanza, mano, di chi è il turno, tempo -->
      <header class="bar">
         <div class="info">
            <span class="room-code extra" title="Codice della stanza">{{ code }}</span>
            <span class="hand-no"
               >Turno {{ Math.min(view.handIndex + 1, view.handsTotal)
               }}<span class="of">/{{ view.handsTotal }}</span></span
            >
            <!-- su telefono questi dati stanno nell'icona ⓘ -->
            <span class="extra extra-group">
               <template v-if="!finished && !setupPhase">
                  <span class="sep">·</span>
                  <span :title="`${view.cards} carte a testa, quindi ${view.cards} prese in palio`"
                     >Mano da {{ view.cards }}</span
                  >
               </template>
               <span v-if="stake" class="money-tag" :title="`Partita a soldi: ${formatMoney(stake)} a testa`"
                  >· in palio {{ formatMoney(stake * view.playerCount) }}</span
               >
               <span
                  v-if="!spectating && spectators.length"
                  class="muted"
                  :title="spectators.map((s) => s.name).join(', ')"
                  >· {{ spectators.length }} a guardare</span
               >
            </span>
            <span class="low-chip" :title="`Con ${view.playerCount} giocatori il mazzo parte dal ${lowestCard}`"
               ><span class="low-label">Carta più bassa</span><span class="low-short">dal</span
               ><span class="low-card">{{ lowestCard }}</span></span
            >
            <span v-if="spectating" class="watch-tag">Stai guardando</span>
            <button
               v-if="viewers.length"
               type="button"
               class="eye-tag"
               :title="viewersText"
               :aria-label="viewersText"
               @click="infoOpen = true"
            >
               <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path
                     d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="2.2"
                     stroke-linejoin="round"
                  />
                  <circle cx="12" cy="12" r="3" fill="currentColor" />
               </svg>
               <span class="eye-names">{{ viewersText }}</span>
            </button>
            <button type="button" class="info-btn" aria-label="Informazioni sulla partita" @click="infoOpen = true">
               <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2" />
                  <path d="M12 11v6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
                  <circle cx="12" cy="7.5" r="1.4" fill="currentColor" />
               </svg>
            </button>
            <!-- Solo su telefono: tabellone, tempo e suono stanno in alto, al posto delle scritte -->
            <button
               type="button"
               class="top-btn board-top"
               aria-haspopup="dialog"
               aria-label="Tabellone"
               @click="openBoard"
            >
               <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <!-- il foglio dei punti: riquadro con la riga dei nomi e la colonna dei turni -->
                  <g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                     <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
                     <path d="M3.5 9.2h17M9 4v16M9 14.6h11.5" />
                  </g>
               </svg>
            </button>
            <button
               type="button"
               class="top-btn board-top"
               :class="{ on: rankOpen }"
               aria-label="Classifica"
               :aria-pressed="rankOpen"
               @click="toggleRank()"
            >
               <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path
                     d="M4 20h16M6 20v-6h4v6M10 20V9h4v11M14 20v-8h4v8"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="2"
                     stroke-linejoin="round"
                  />
               </svg>
            </button>
            <span
               v-if="clock && !paused && !finished"
               class="clock clock-top"
               :class="{ low: secondsLeft <= HURRY_SECONDS }"
               >{{ clock }}</span
            >
         </div>

         <div
            class="turn-line"
            :class="{ mine: myTurn && !finished && !paused && !took && !dealing, took: !!took }"
            aria-live="polite"
         >
            <span v-if="took" class="turn"
               >★ {{ took.name }} ha preso con
               <span class="tcard" :class="{ red: took.red }">{{ took.value }}<SuitIcon :suit="took.suit" /></span
            ></span>
            <span v-else class="turn">{{ turnText }}</span>
            <span
               v-if="clock && !paused && !finished"
               class="clock"
               :class="{ low: secondsLeft <= HURRY_SECONDS }"
               :title="`Tempo rimasto per la mossa: ${clock}`"
               >{{ clock }}</span
            >
         </div>

         <div class="tools">
            <div class="menu-wrap">
               <button
                  type="button"
                  class="tool-btn"
                  :class="{ on: menuOpen }"
                  aria-haspopup="menu"
                  :aria-expanded="menuOpen"
                  aria-label="Impostazioni"
                  @click="menuOpen = !menuOpen"
               >
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                     <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2" />
                     <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2" />
                     <path
                        d="M19.6 12h2.6M17.37 17.37l1.84 1.84M12 19.6v2.6M6.63 17.37l-1.84 1.84M4.4 12H1.8M6.63 6.63L4.79 4.79M12 4.4V1.8M17.37 6.63l1.84-1.84"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="3"
                        stroke-linecap="round"
                     />
                  </svg>
               </button>

               <template v-if="menuOpen">
                  <div class="menu-backdrop" @click="menuOpen = false"></div>
                  <div class="menu" role="menu" aria-label="Impostazioni">
                     <!-- resta qui anche dopo aver chiuso l'avviso in alto -->
                     <button
                        v-if="updateReady"
                        type="button"
                        role="menuitem"
                        class="menu-item"
                        :disabled="updating"
                        @click="applyUpdate"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <path
                              d="M19.5 12a7.5 7.5 0 11-2.2-5.3M19.5 3.5v4h-4"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                           />
                        </svg>
                        <span>{{ updating ? 'Aggiorno…' : 'Aggiorna il sito' }}</span>
                     </button>
                     <button
                        v-if="waiting"
                        type="button"
                        role="menuitem"
                        class="menu-item"
                        @click="pick(() => emit('waiting'))"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <circle cx="10" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="2" />
                           <path
                              d="M3.5 20a6.5 6.5 0 0113 0M19 8v6M16 11h6"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                           />
                        </svg>
                        <span>In attesa di un posto ({{ waiting }})</span>
                     </button>
                     <!-- chi giocava ed è finito a guardare: si mette in attesa di un posto -->
                     <button
                        v-if="spectating && !finished"
                        type="button"
                        role="menuitem"
                        class="menu-item"
                        @click="pick(() => emit('play-instead'))"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <path
                              d="M10 7l5 5-5 5M15 12H3M13 4h5a2 2 0 012 2v12a2 2 0 01-2 2h-5"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                           />
                        </svg>
                        <span>Rientra a giocare</span>
                     </button>
                     <button type="button" role="menuitem" class="menu-item" @click="toggleSound">
                        <svg v-if="soundOn" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
                           <path
                              d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                           />
                        </svg>
                        <svg v-else viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
                           <path
                              d="M16 9.5l5 5M21 9.5l-5 5"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                           />
                        </svg>
                        <span>{{ soundOn ? 'Suono attivo' : 'Suono disattivato' }}</span>
                     </button>
                     <button
                        type="button"
                        role="menuitem"
                        class="menu-item"
                        @click="
                           menuOpen = false;
                           emit('history');
                        "
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2" />
                           <path
                              d="M12 7v5l3.2 2"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                           />
                        </svg>
                        <span>Storico partite</span>
                     </button>
                     <button
                        v-if="phoneLand"
                        type="button"
                        role="menuitem"
                        class="menu-item"
                        @click="pick(() => (infoOpen = true))"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2" />
                           <path d="M12 11v6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
                           <circle cx="12" cy="7.5" r="1.4" fill="currentColor" />
                        </svg>
                        <span>Informazioni</span>
                     </button>
                     <!-- Admin (solo il creatore): in un'altra scheda, così la partita resta aperta -->
                     <a
                        v-if="canEditWords"
                        href="/admin"
                        target="_blank"
                        rel="noopener"
                        role="menuitem"
                        class="menu-item"
                        @click="menuOpen = false"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <path
                              d="M4 7h10M18 7h2M4 17h4M12 17h8"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                           />
                           <circle cx="16" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="2" />
                           <circle cx="10" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="2" />
                        </svg>
                        <span>Admin</span>
                     </a>
                     <button
                        v-if="canEditWords"
                        type="button"
                        role="menuitem"
                        class="menu-item"
                        @click="pick(() => emit('words'))"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <path
                              d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linejoin="round"
                           />
                        </svg>
                        <span>Parole della chat</span>
                     </button>
                     <button
                        v-if="!spectating"
                        type="button"
                        role="menuitem"
                        class="menu-item"
                        @click="pick(() => emit('link-device'))"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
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
                        <span>Gioca da un altro dispositivo</span>
                     </button>
                     <button
                        v-if="canFullscreen"
                        type="button"
                        role="menuitem"
                        class="menu-item"
                        @click="pick(toggleFullscreen)"
                     >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                           <path
                              d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                           />
                        </svg>
                        <span>{{ isFullscreen ? 'Esci da schermo intero' : 'Schermo intero' }}</span>
                     </button>
                     <template v-if="isHost">
                        <button
                           type="button"
                           role="menuitem"
                           class="menu-item"
                           @click="pick(() => emit('share-spectator'))"
                        >
                           <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                              <path
                                 d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"
                                 fill="none"
                                 stroke="currentColor"
                                 stroke-width="2"
                                 stroke-linecap="round"
                              />
                           </svg>
                           <span>Link per guardare</span>
                        </button>
                        <button
                           v-if="!finished"
                           type="button"
                           role="menuitem"
                           class="menu-item"
                           @click="pick(() => (moneyOpen = true))"
                        >
                           <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" />
                              <path
                                 d="M15.5 8.5a4.5 4.5 0 100 7M7 11h6M7 13.5h6"
                                 fill="none"
                                 stroke="currentColor"
                                 stroke-width="2"
                                 stroke-linecap="round"
                              />
                           </svg>
                           <span>Partita a soldi</span>
                        </button>
                        <button
                           v-if="!finished"
                           type="button"
                           role="menuitem"
                           class="menu-item"
                           @click="pick(() => emit('names'))"
                        >
                           <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                              <path
                                 d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"
                                 fill="none"
                                 stroke="currentColor"
                                 stroke-width="2"
                                 stroke-linejoin="round"
                              />
                           </svg>
                           <span>Nomi dei giocatori</span>
                        </button>
                        <button
                           v-if="!finished"
                           type="button"
                           role="menuitem"
                           class="menu-item"
                           @click="pick(() => (kickOpen = true))"
                        >
                           <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                              <circle cx="10" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="2" />
                              <path
                                 d="M3.5 20a6.5 6.5 0 0113 0M17 9l5 5M22 9l-5 5"
                                 fill="none"
                                 stroke="currentColor"
                                 stroke-width="2"
                                 stroke-linecap="round"
                              />
                           </svg>
                           <span>Espelli e spettatori</span>
                        </button>
                        <button
                           v-if="!finished"
                           type="button"
                           role="menuitem"
                           class="menu-item danger"
                           @click="pick(askCancel)"
                        >
                           <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                              <path
                                 d="M6 6l12 12M18 6L6 18"
                                 stroke="currentColor"
                                 stroke-width="2.4"
                                 stroke-linecap="round"
                              />
                           </svg>
                           <span>Annulla partita</span>
                        </button>
                     </template>
                  </div>
               </template>
            </div>

            <!--
               PAUSA DISATTIVATA (20/12, John non la usa). Per rimetterla: togliere questo commento e la riga
               "PAUSA DISATTIVATA" in setPause (server/room.js). Il resto (riquadro "Partita in pausa", Riprendi,
               timer fermo) è rimasto tutto al suo posto.
            <button
               v-if="isHost && !finished && !paused && !setupPhase"
               type="button"
               class="tool-btn"
               aria-label="Metti in pausa"
               title="Pausa"
               @click="emit('pause', true)"
            >
               <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />
               </svg>
            </button>
            -->
         </div>
      </header>

      <!-- Tavolo -->
      <div class="table-area">
         <PokerTable
            :view="view"
            :players="players"
            :shown="shown"
            :collecting="sweeping"
            :shuffling="shuffling"
            :show-bids="showBids"
            :deal-anim="dealAnim"
            :reveal-delay-ms="revealDelay"
            :time-fraction="paused ? null : timeFraction"
            :draw-shown="drawShown"
            :seat-shuffle-key="seatShuffleKey"
            :bubbles="bubbles"
         >
            <div v-if="paused" class="overlay" role="status">
               <p class="overlay-title">Partita in pausa</p>
               <template v-if="isHost">
                  <TimerSelect
                     id="pause-timer"
                     :model-value="timer.seconds"
                     @update:model-value="emit('settings', $event)"
                  />
                  <button type="button" class="btn btn-primary btn-lg" @click="emit('pause', false)">Riprendi</button>
               </template>
               <p v-else class="muted">Aspettiamo che {{ nameOf(0) }} riprenda.</p>
            </div>

            <!-- Fine partita, dopo aver chiuso i risultati a tutto schermo -->
            <section
               v-else-if="finished && !finalOpen && !summaryOpen && !shown"
               class="overlay final"
               aria-labelledby="final-title"
            >
               <h2 id="final-title" class="overlay-title">Partita finita</h2>
               <button type="button" class="btn btn-lg" @click="finalOpen = true">Risultati completi</button>
               <button v-if="isHost" type="button" class="btn btn-primary btn-lg" @click="emit('cancel')">
                  Torna alla stanza
               </button>
               <p v-else class="muted">Aspettiamo che {{ nameOf(0) }} torni alla stanza.</p>
               <router-link to="/" class="link">Torna in Home</router-link>
            </section>
         </PokerTable>

         <!-- Nuvolette: solo chi gioca (chi guarda le legge e basta) -->
         <SayBox v-if="!view.spectator && !phoneLand" @say="emit('say', $event)" @edit="emit('words')" />

         <!-- Riepilogo di fine mano, classifica finale, espulsioni -->
         <HandSummary
            v-if="summaryOpen && view.lastHand"
            :view="view"
            :players="players"
            @close="summaryOpen = false"
         />
         <FinalResults
            v-if="finished && finalOpen && !summaryOpen && !shown"
            :view="view"
            :players="players"
            :is-host="isHost"
            :stake="stake"
            :paid-places="paidPlaces"
            @close="finalOpen = false"
            @new-game="emit('cancel')"
         />
         <KickDialog
            v-if="kickOpen"
            :players="kickable"
            :spectators="spectators"
            :replace-with-bot="!setupPhase"
            @close="kickOpen = false"
            @kick="doKick"
            @reveal="emit('reveal', $event)"
         />

         <!-- Su telefono: i dati non rilevanti si aprono dall'icona ⓘ -->
         <div v-if="infoOpen" class="confirm-backdrop" @click.self="infoOpen = false">
            <section class="confirm info-card" role="dialog" aria-modal="true" aria-labelledby="info-title">
               <h2 id="info-title">Informazioni</h2>
               <dl class="info-list">
                  <dt>Stanza</dt>
                  <dd class="room-code">{{ code }}</dd>
                  <dt>Turno</dt>
                  <dd>{{ Math.min(view.handIndex + 1, view.handsTotal) }} di {{ view.handsTotal }}</dd>
                  <template v-if="!finished && !setupPhase">
                     <dt>Mano da</dt>
                     <dd>{{ view.cards }} carte</dd>
                  </template>
                  <dt>Carta più bassa</dt>
                  <dd class="lowest-value">{{ lowestCard }}</dd>
                  <dt>Giocatori</dt>
                  <dd>{{ view.playerCount }}</dd>
                  <template v-if="stake">
                     <dt>Partita a soldi</dt>
                     <dd>
                        {{ formatMoney(stake * view.playerCount) }} in palio ·
                        {{ paidPlaces === 2 ? 'vincono primo e secondo' : 'vince solo il primo' }}
                     </dd>
                  </template>
                  <template v-if="spectators.length">
                     <dt>A guardare</dt>
                     <dd>{{ spectators.map((w) => w.name).join(', ') }}</dd>
                  </template>
                  <template v-if="viewers.length">
                     <dt>Vedono le carte</dt>
                     <dd>{{ viewers.map((w) => w.name).join(', ') }}</dd>
                  </template>
               </dl>
               <button type="button" class="btn btn-lg" @click="infoOpen = false">Chiudi</button>
            </section>
         </div>
      </div>

      <!-- PC: classifica viva a sinistra del tavolo -->
      <aside v-if="roomy && wide" class="rank-rail" aria-labelledby="rail-title">
         <header class="rail-head">
            <h2 id="rail-title">Classifica</h2>
            <span class="muted">{{ afterText }}</span>
         </header>
         <ol class="rail-list">
            <li v-for="r in railRows" :key="r.seat" :class="{ me: r.seat === view.seat }">
               <span class="rl-place" :class="{ first: r.place === 1 }">{{ r.place }}</span>
               <span class="rl-ava" :style="{ background: seatColor(r.seat) }" aria-hidden="true">{{
                  initialOf(nameOf(r.seat))
               }}</span>
               <span class="rl-who">
                  <span class="rl-name">{{ nameOf(r.seat) }}</span>
                  <span v-if="r.bid !== null" class="rl-pips" :aria-label="`Prese ${r.taken} su ${r.bid}`">
                     <i v-for="(full, k) in r.pips" :key="k" :class="{ full, zero: r.bid === 0 }"></i>
                     <span>{{ r.bid ? `${r.taken} su ${r.bid}` : r.taken ? `${r.taken} su 0` : 'dice 0' }}</span>
                  </span>
               </span>
               <span class="rl-pts"
                  ><b>{{ r.points }}</b
                  ><small v-if="r.delta !== null" :class="{ up: r.delta > 0, down: r.delta < 0 }"
                     >{{ r.delta > 0 ? '+' : r.delta < 0 ? '−' : '' }}{{ Math.abs(r.delta) }}</small
                  ></span
               >
            </li>
         </ol>
         <div class="rail-foot">
            <div v-if="stake" class="rail-pot">
               <span>In palio</span><b>{{ formatMoney(stake * view.playerCount) }}</b>
            </div>
            <button type="button" class="link" aria-haspopup="dialog" @click="openBoard">
               Apri il tabellone completo
            </button>
         </div>
      </aside>

      <!-- Colonna laterale: tabellone e la tua azione -->
      <aside class="dock" aria-label="Azioni">
         <!-- Tabellone (a tutto schermo) e classifica (pannello a destra), affiancati -->
         <div class="dock-tabs">
            <button type="button" class="board-btn" aria-haspopup="dialog" @click="openBoard">
               <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <!-- il foglio dei punti: riquadro con la riga dei nomi e la colonna dei turni -->
                  <g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                     <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
                     <path d="M3.5 9.2h17M9 4v16M9 14.6h11.5" />
                  </g>
               </svg>
               <span>Tabellone</span>
            </button>
            <button
               type="button"
               class="board-btn"
               :class="{ on: rankOpen }"
               :aria-pressed="rankOpen"
               @click="toggleRank()"
            >
               <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path
                     d="M4 20h16M6 20v-6h4v6M10 20V9h4v11M14 20v-8h4v8"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="2"
                     stroke-linejoin="round"
                  />
               </svg>
               <span>Classifica</span>
            </button>
         </div>

         <!-- Telefono in orizzontale: la classifica si apre qui, al posto di briscola e pulsanti -->
         <section v-if="phoneLand && rankOpen" class="land-rank" aria-label="Classifica">
            <ol>
               <li v-for="r in rankRows" :key="r.seat" :class="{ me: r.seat === view.seat, first: r.place === 1 }">
                  <span class="lr-place">{{ r.place }}</span>
                  <span class="lr-ava" :style="{ background: seatColor(r.seat) }" aria-hidden="true">{{
                     initialOf(nameOf(r.seat))
                  }}</span>
                  <span class="lr-name">{{ nameOf(r.seat) }}</span>
                  <b>{{ r.points }}</b>
               </li>
            </ol>
         </section>

         <!-- Telefono in orizzontale: la briscola sta qui, non sul tavolo -->
         <div v-else-if="phone && landscape && !setupPhase && !finished" class="trump-box">
            <span v-if="view.trump && !dealing" class="tb-card"><PlayingCard :card="view.trump" /></span>
            <span class="tb-text">
               <span v-if="view.trump && !dealing"
                  >Briscola <b>{{ SUIT_WORD[view.trump.suit] }}</b></span
               >
               <span
                  >Mano da <b>{{ view.cards }}</b> · dal <b>{{ lowestCard }}</b></span
               >
            </span>
         </div>

         <!-- Le interazioni principali, in un riquadro a sé (su schermo largo sta in cima, staccato da classifica e chat) -->
         <div class="dock-main" :class="{ now: myTurn && !paused && !finished && !dealing }">
            <!-- Per tutta la partita: quante prese sono state dichiarate in questa mano; a chi chiude il giro, cosa non può dire -->
            <p
               v-if="!setupPhase && !finished && !(roomy && !bidding) && !(phoneLand && rankOpen)"
               class="bid-total"
               aria-live="polite"
            >
               <span
                  >Dichiarate <b>{{ declaredTotal }}</b> su {{ view.cards }}</span
               >
               <span v-if="view.forbiddenBid !== null && canAct" class="forbidden"
                  >Non puoi dire <b>{{ view.forbiddenBid }}</b></span
               >
               <!-- telefono: le tue prese stanno qui, sempre in vista, anche mentre tocca a te -->
               <span
                  v-else-if="phone && !spectating && !bidding && myBid !== null && myBid !== undefined"
                  class="mine-inline"
                  >Le tue
                  <b :class="{ exact: myTaken === myBid, over: myTaken > myBid }">{{ myTaken }}/{{ myBid }}</b></span
               >
            </p>

            <div class="action">
               <!-- Chi guarda non ha azioni -->
               <div v-if="spectating" class="mine-box watching">
                  <span class="mine-label">Stai guardando</span>
                  <span class="muted">{{
                     view.hands ? 'Vedi le carte di tutti' : 'Non vedi le carte di nessuno'
                  }}</span>
               </div>

               <!-- Prima della prima mano: l'host sceglie i posti e il dealer -->
               <div v-else-if="setupPhase" class="setup-box" role="group" aria-label="Prima della partita">
                  <template v-if="isHost">
                     <p class="step-label">{{ view.draw ? '2 · Si parte' : '1 · Posti e dealer' }}</p>
                     <button
                        v-if="drawDone"
                        type="button"
                        class="btn btn-primary btn-lg wide-btn"
                        @click="emit('begin')"
                     >
                        Inizia la partita
                     </button>
                     <button
                        v-else
                        type="button"
                        class="btn btn-primary btn-lg wide-btn"
                        :disabled="drawBusy"
                        @click="emit('draw')"
                     >
                        {{ drawBusy ? 'Si estrae…' : 'Estrai dealer' }}
                     </button>
                     <div class="link-row">
                        <button v-if="!view.draw" type="button" class="link" @click="emit('shuffle-seats')">
                           Randomizza posti
                        </button>
                        <button v-else-if="drawDone" type="button" class="link" @click="emit('draw')">
                           Estrai di nuovo
                        </button>
                     </div>
                     <p v-if="drawDone" class="muted hint">Dealer: {{ dealerName }}. I posti ora sono bloccati.</p>
                  </template>
                  <p v-else class="wait-text">{{ nameOf(0) }} sceglie i posti e il dealer.</p>
                  <!-- parità sulla carta più alta: ripescano solo i pari -->
                  <p v-if="drawTieNames" class="tie-note" role="status">
                     <b>Spareggio</b> tra {{ drawTieNames }}: ripescano una carta.
                  </p>
               </div>

               <!-- Presa completa: chi ha vinto la raccoglie -->
               <div v-else-if="collectingPhase && myTurn && collectReady && !paused" class="do-box">
                  <p class="step-label">Hai preso tu</p>
                  <button type="button" class="btn btn-primary btn-lg wide-btn" @click="emit('collect')">
                     Raccogli carte
                  </button>
               </div>

               <!-- Il dealer dà le carte, dopo aver mescolato -->
               <div v-else-if="dealingPhase && myTurn && !shown && !paused && !summaryOpen" class="do-box">
                  <p class="step-label">Sei il dealer</p>
                  <button
                     type="button"
                     class="btn btn-primary btn-lg wide-btn"
                     :disabled="shuffling"
                     @click="emit('deal')"
                  >
                     {{ shuffling ? 'Sto mescolando…' : 'Distribuisci le carte' }}
                  </button>
               </div>

               <!-- Il dealer è un altro: si aspetta lui -->
               <p v-else-if="dealingPhase && !paused" class="wait-text">{{ dealerName }} mescola e dà le carte.</p>

               <!-- Dichiarazione: un tocco e fatto -->
               <div v-else-if="bidding && canAct" class="bid-box" role="group" aria-labelledby="bid-title">
                  <p id="bid-title" class="bid-title">Quante prese farai?</p>
                  <div class="bid-grid">
                     <button
                        v-for="n in bidOptions"
                        :key="n"
                        type="button"
                        class="btn bid"
                        :disabled="n === view.forbiddenBid"
                        @click="emit('bid', n)"
                     >
                        {{ n }}
                     </button>
                  </div>
               </div>

               <!-- Hai appena dichiarato: puoi cambiare finché il giocatore dopo di te non dichiara -->
               <div
                  v-else-if="bidding && view.canChangeBid && !dealing && !paused"
                  class="bid-box"
                  role="group"
                  aria-labelledby="change-title"
               >
                  <p id="change-title" class="bid-title">
                     {{ phone ? `Hai detto ${myBid}. Cambi?` : `Hai dichiarato ${myBid}. Vuoi cambiare?` }}
                  </p>
                  <div class="bid-grid">
                     <button
                        v-for="n in bidOptions"
                        :key="n"
                        type="button"
                        class="btn bid"
                        :class="{ on: n === myBid }"
                        :disabled="n === myBid"
                        :aria-pressed="n === myBid"
                        @click="emit('bid', n)"
                     >
                        {{ n }}
                     </button>
                  </div>
                  <p class="muted hint">Puoi cambiare finché {{ nameOf(view.turn) }} non dichiara.</p>
               </div>

               <!-- Si dichiara, ma non è ancora il tuo turno -->
               <p v-else-if="bidding && (myBid === null || myBid === undefined) && !dealing" class="wait-text">
                  Dichiara {{ nameOf(view.turn) }}, poi tocca agli altri.
               </p>

               <!-- Tocca a te giocare: cosa puoi fare -->
               <div v-else-if="playingPhase && canAct" class="do-box play-box">
                  <p class="step-label">Tocca a te</p>
                  <p class="do-title">Gioca una carta</p>
                  <p class="do-text">{{ playHint }}</p>
               </div>

               <!-- PC e telefono: quando non tocca a te, chi si aspetta (le tue prese stanno in un altro riquadro) -->
               <p
                  v-else-if="(roomy || phone) && (playingPhase || collectingPhase || bidding) && !finished"
                  class="wait-text"
               >
                  {{ took ? `${took.name} ha preso` : turnText }}
               </p>

               <!-- Altrimenti: come stai andando in questa mano -->
               <div v-else-if="!finished && myBid !== null && myBid !== undefined" class="mine-box">
                  <span class="mine-label">Le tue prese</span>
                  <span class="mine-value" :class="{ exact: myTaken === myBid, over: myTaken > myBid }"
                     >{{ myTaken }}<small>/{{ myBid }}</small></span
                  >
               </div>
            </div>
         </div>

         <!-- Telefono in orizzontale: chat e ordine delle carte, in fondo alla colonna -->
         <div v-if="phoneLand && !spectating && !rankOpen" class="land-foot">
            <SayBox docked @say="emit('say', $event)" @edit="emit('words')" />
            <template v-if="view.hand.length > 1 && !dealing">
               <button type="button" aria-label="Ordina crescente" @click="sortCards(false)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>Cresc.
               </button>
               <button type="button" aria-label="Ordina decrescente" @click="sortCards(true)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>Decr.
               </button>
            </template>
         </div>

         <!-- Schermo largo: la classifica sta qui, sempre in vista (si chiude con "Classifica" in alto) -->
         <section v-if="roomy && !wide && rankOpen" class="dock-card dock-rank" aria-labelledby="dock-rank-title">
            <header class="card-head">
               <h2 id="dock-rank-title">Classifica</h2>
               <span class="muted card-sub">{{
                  view.history.length
                     ? `dopo ${view.history.length} ${view.history.length === 1 ? 'turno' : 'turni'}`
                     : 'nessun turno giocato'
               }}</span>
            </header>
            <ol class="rank-list">
               <li v-for="r in rankRows" :key="r.seat" :class="{ me: r.seat === view.seat, first: r.place === 1 }">
                  <span class="rplace">{{ r.place }}°</span>
                  <span class="rava" :style="{ background: seatColor(r.seat) }" aria-hidden="true">{{
                     initialOf(nameOf(r.seat))
                  }}</span>
                  <span class="rwho">
                     <span class="rname">{{ nameOf(r.seat) }}</span>
                     <span v-if="r.gap" class="rgap">−{{ r.gap }} dal primo</span>
                  </span>
                  <span class="rpts">{{ r.points }}</span>
               </li>
            </ol>
            <p v-if="stake" class="muted card-sub">
               In palio {{ formatMoney(stake * view.playerCount) }} ·
               {{ paidPlaces === 2 ? 'vincono primo e secondo' : 'vince solo il primo' }}
            </p>
         </section>

         <!-- Schermo largo: le tue prese, sempre in vista -->
         <section
            v-if="roomy && !spectating && !finished && !setupPhase && myBid !== null && myBid !== undefined"
            class="mine-card"
            aria-label="Le tue prese"
         >
            <div class="mc-top">
               <span>Le tue prese</span>
               <span class="mc-pips" aria-hidden="true"
                  ><i v-for="k in Math.max(myBid, 1)" :key="k" :class="{ full: k <= myTaken, zero: myBid === 0 }"></i
               ></span>
            </div>
            <div class="mc-val" :class="{ exact: myTaken === myBid, over: myTaken > myBid }">
               <b>{{ myTaken }}</b><span>su {{ myBid }} {{ myBid === 1 ? 'dichiarata' : 'dichiarate' }}</span>
            </div>
            <div class="mc-line">
               <span>Dichiarate al tavolo</span
               ><span
                  ><b>{{ declaredTotal }}</b> su {{ view.cards }}</span
               >
            </div>
         </section>
      </aside>

      <!-- Classifica (telefono e verticale): pannello sopra il tavolo, il tavolo resta in vista -->
      <aside v-if="rankOpen && !roomy && !phoneLand" class="rank-panel" aria-labelledby="rank-title">
         <header class="rank-head">
            <h2 id="rank-title">Classifica</h2>
            <p class="muted rank-sub">
               {{
                  view.history.length
                     ? `Dopo ${view.history.length} ${view.history.length === 1 ? 'turno' : 'turni'}`
                     : 'Nessun turno ancora giocato'
               }}
            </p>
            <button type="button" class="rank-close" aria-label="Chiudi la classifica" @click="closeRank">
               <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
               </svg>
            </button>
         </header>
         <ol class="rank-list">
            <li v-for="r in rankRows" :key="r.seat" :class="{ me: r.seat === view.seat, first: r.place === 1 }">
               <span class="rplace">{{ r.place }}°</span>
               <span class="rava" :style="{ background: seatColor(r.seat) }" aria-hidden="true">{{
                  initialOf(nameOf(r.seat))
               }}</span>
               <span class="rwho">
                  <span class="rname">{{ nameOf(r.seat) }}</span>
                  <span v-if="r.gap" class="rgap">−{{ r.gap }} dal primo</span>
               </span>
               <span class="rpts">{{ r.points }}</span>
            </li>
         </ol>
         <p v-if="stake" class="muted rank-sub">
            In palio {{ formatMoney(stake * view.playerCount) }}:
            {{ paidPlaces === 2 ? 'vincono primo e secondo' : 'vince solo il primo' }}.
         </p>
      </aside>

      <!-- La mia mano: un tocco gioca, trascinando si riordina -->
      <SpectatorHands v-if="view.hands" class="hand-slot spec-hands" :view="view" :players="players" />
      <Hand
         v-else-if="view.hand.length"
         ref="handRef"
         :flat="phoneLand"
         class="hand-slot"
         :class="{ concealed: dealing }"
         :cards="view.hand"
         :playable="view.playable"
         :enabled="canAct && !bidding"
         @play="emit('play', $event)"
      />
      <div v-else class="hand-slot empty" aria-hidden="true"></div>

      <!-- Ultimi secondi: aura rossa intorno alla pagina -->
      <div v-if="myTurnBorder && !hurry" class="turn-aura" aria-hidden="true"></div>
      <div v-if="hurry" class="hurry-aura" aria-hidden="true"></div>
      <p v-if="hurry" class="sr-only" role="alert">Mancano {{ secondsLeft }} secondi</p>

      <!-- Partita a soldi, a partita in corso (solo l'host): ogni modifica vale subito per tutti -->
      <Teleport to="body">
         <div v-if="moneyOpen && isHost && !finished" class="confirm-backdrop" @click.self="moneyOpen = false">
            <section class="confirm money-card" role="dialog" aria-modal="true" aria-labelledby="money-title">
               <h2 id="money-title">Partita a soldi</h2>
               <p class="muted">Le modifiche valgono subito e le vedono tutti.</p>
               <MoneySettings
                  id-prefix="game-money"
                  :stake="stake"
                  :paid-places="paidPlaces"
                  :player-count="view.playerCount"
                  @stake="emit('stake', $event)"
                  @paid-places="emit('paid-places', $event)"
               />
               <button type="button" class="btn btn-primary btn-lg money-done" @click="moneyOpen = false">Fatto</button>
            </section>
         </div>
      </Teleport>

      <!-- Conferma prima di annullare la partita -->
      <Teleport to="body">
         <div v-if="confirmCancel" class="confirm-backdrop" @click.self="confirmCancel = false">
            <div
               class="confirm"
               role="alertdialog"
               aria-modal="true"
               aria-labelledby="cancel-title"
               aria-describedby="cancel-text"
            >
               <h2 id="cancel-title">Annullare la partita?</h2>
               <p id="cancel-text" class="muted">
                  La partita finisce per tutti e si torna alla sala d'attesa. I punti di questa partita vanno persi.
               </p>
               <div class="confirm-actions">
                  <button type="button" class="btn btn-lg btn-danger" @click="doCancel">Annulla la partita</button>
                  <button ref="keepPlayingBtn" type="button" class="btn btn-lg" @click="confirmCancel = false">
                     Continua a giocare
                  </button>
               </div>
            </div>
         </div>
      </Teleport>

      <!-- Tabellone a tutto schermo -->
      <Teleport to="body">
         <div v-if="boardOpen" class="board" role="dialog" aria-modal="true" aria-labelledby="board-title">
            <header class="board-head">
               <h2 id="board-title">Tabellone</h2>
               <span class="muted"
                  >Turno {{ Math.min(view.handIndex + 1, view.handsTotal) }} di {{ view.handsTotal }}</span
               >
               <button ref="closeBtn" type="button" class="close" aria-label="Chiudi il tabellone" @click="closeBoard">
                  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                     <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
                  </svg>
               </button>
            </header>

            <div class="board-scroll">
               <table class="score" :style="{ minWidth: `calc(7.5em + ${seats.length * 68}px)` }">
                  <!-- colonne dei giocatori tutte uguali, qualunque sia la lunghezza del nome -->
                  <colgroup>
                     <col class="c-turn" />
                     <col v-for="seat in seats" :key="seat" />
                  </colgroup>
                  <thead>
                     <tr>
                        <th scope="col" class="hcol">Turno</th>
                        <th v-for="seat in seats" :key="seat" scope="col" :class="{ me: seat === view.seat }">
                           {{ nameOf(seat) }}
                        </th>
                     </tr>
                  </thead>
                  <tbody>
                     <tr
                        v-for="row in boardRows"
                        :key="row.index"
                        :class="{ current: row.current, future: !row.played && !row.current }"
                     >
                        <th scope="row" class="hcol">
                           <span class="hrow">
                              <span class="hnum">{{ row.index + 1 }}</span>
                              <span class="hcards">{{ row.cards }} {{ row.cards === 1 ? 'carta' : 'carte' }}</span>
                           </span>
                        </th>
                        <td v-for="seat in seats" :key="seat" :class="{ me: seat === view.seat }">
                           <template v-if="row.played">
                              <span class="pts" :class="{ exact: row.played.bids[seat] === row.played.taken[seat] }">{{
                                 row.played.points[seat]
                              }}</span>
                              <span class="detail">{{ row.played.taken[seat] }}/{{ row.played.bids[seat] }}</span>
                           </template>
                           <template v-else-if="row.current && view.bids[seat] !== null">
                              <span class="detail now">{{ view.taken[seat] }}/{{ view.bids[seat] }}</span>
                           </template>
                        </td>
                     </tr>
                  </tbody>
                  <tfoot>
                     <tr>
                        <th scope="row" class="hcol">Totale</th>
                        <td
                           v-for="seat in seats"
                           :key="seat"
                           :class="{
                              me: seat === view.seat,
                              best: view.history.length && view.totals[seat] === bestTotal,
                           }"
                        >
                           {{ view.totals[seat] }}
                        </td>
                     </tr>
                  </tfoot>
               </table>
            </div>
         </div>
      </Teleport>
   </div>
</template>

<style scoped>
.game {
   height: 100%;
   display: grid;
   grid-template-columns: minmax(0, 1fr) clamp(200px, 20vw, 280px);
   grid-template-rows: auto minmax(0, 1fr) auto;
   grid-template-areas:
      'bar bar'
      'table dock'
      'hand dock';
   gap: 8px 12px;
}

/* ---------- Barra in alto ---------- */

.bar {
   grid-area: bar;
   display: grid;
   grid-template-columns: 1fr auto 1fr;
   align-items: center;
   gap: 16px;
   min-height: 56px;
   padding: 6px 4px;
   border-bottom: 1px solid var(--c-line);
}

.info {
   display: flex;
   align-items: baseline;
   flex-wrap: wrap;
   gap: 6px 8px;
   font-size: 0.95rem;
   min-width: 0;
}

.room-code {
   padding: 2px 8px;
   border-radius: 8px;
   background: var(--c-surface-2);
   font-weight: 700;
   letter-spacing: 0.12em;
   font-size: 0.85rem;
}

.hand-no {
   font-weight: 700;
}

.hand-no .of {
   color: var(--c-faint);
}

.sep {
   color: var(--c-faint);
}

/* la riga del turno non va mai a capo: altrimenti la barra cambia altezza e il tavolo salta */
.turn-line {
   min-width: 0;
   text-align: center;
   font-size: clamp(1.2rem, 2.2vw, 1.6rem);
   font-weight: 700;
   color: var(--c-muted);
}

/* quando tocca a te la riga diventa una capsula arancione */
.turn-line.mine {
   color: var(--c-accent);
   background: var(--c-accent-bg);
   border-color: var(--c-accent);
}

.turn-line.took {
   color: var(--c-accent);
}

.turn-line {
   display: flex;
   align-items: center;
   justify-content: center;
   gap: 12px;
   justify-self: center;
   max-width: 100%;
   padding: 4px 18px;
   border-radius: 999px;
   border: 1px solid transparent;
}

.turn {
   min-width: 0;
   white-space: nowrap;
   overflow: hidden;
   text-overflow: ellipsis;
}

.tcard {
   padding: 0 6px;
   border-radius: 6px;
   background: var(--card-face);
   color: var(--card-black);
}

.tcard.red {
   color: var(--card-red);
}

.tools {
   display: flex;
   align-items: center;
   justify-content: flex-end;
   gap: 8px;
}

/* ingranaggio e pausa: pulsanti rotondi (icona sola) */
.tool-btn {
   display: inline-grid;
   place-items: center;
   width: 44px;
   height: 44px;
   padding: 0;
   border-radius: 12px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface);
   color: var(--c-text);
   cursor: pointer;
}

.tool-btn:hover,
.tool-btn.on {
   background: var(--c-hover);
}

.tool-btn:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

/* il menu dell'ingranaggio */
.menu-wrap {
   position: relative;
}

.menu-backdrop {
   position: fixed;
   inset: 0;
   z-index: 1590;
}

.menu {
   position: absolute;
   top: calc(100% + 8px);
   right: 0;
   z-index: 1600;
   display: flex;
   flex-direction: column;
   gap: 2px;
   width: max-content;
   min-width: 230px;
   max-width: calc(100vw - 16px);
   padding: 6px;
   border-radius: 16px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   box-shadow: var(--c-shadow);
}

.menu-item {
   display: flex;
   align-items: center;
   gap: 12px;
   min-height: 48px;
   padding: 0 14px;
   border: 0;
   border-radius: 12px;
   background: none;
   color: var(--c-text);
   font: inherit;
   font-size: 1rem;
   text-align: left;
   cursor: pointer;
   text-decoration: none;
}

.menu-item svg {
   flex-shrink: 0;
   color: var(--c-muted);
}

.menu-item:hover,
.menu-item:focus-visible {
   background: var(--c-hover);
   outline: none;
}

.menu-item.danger {
   margin-top: 4px;
   color: var(--c-danger);
}

.menu-item.danger svg {
   color: var(--c-danger);
}

/* chi vede le carte di tutti: lo sanno tutti i giocatori */
.eye-tag {
   display: inline-flex;
   align-items: center;
   gap: 5px;
   padding: 2px 9px;
   border-radius: 999px;
   border: 1px solid var(--c-accent-line);
   background: var(--c-accent-bg);
   color: var(--c-accent);
   font: inherit;
   font-size: 0.8rem;
   font-weight: 600;
   cursor: pointer;
}

.spec-hands {
   max-height: 34dvh;
}

/* Il tempo rimasto sta accanto al turno, in una pastiglia ben visibile */
.clock {
   flex-shrink: 0;
   padding: 2px 12px;
   border-radius: 999px;
   background: var(--c-surface-2);
   border: 1px solid var(--c-line-strong);
   color: var(--c-text);
   font-size: 1.15em;
   font-weight: 700;
   font-variant-numeric: tabular-nums;
}

.clock.low {
   background: #3a1212;
   border-color: #ff4d4d;
   color: #ff6b6b;
   animation: clock-pulse 1s ease-in-out infinite;
}

@keyframes clock-pulse {
   50% {
      transform: scale(1.12);
   }
}

/* ---------- Carta più bassa: sempre in vista nella barra, con una mini carta ---------- */

.low-chip {
   align-self: center;
   display: inline-flex;
   align-items: center;
   gap: 8px;
   padding: 3px 4px 3px 11px;
   border-radius: 999px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   font-size: 0.78rem;
   font-weight: 600;
   color: var(--c-muted);
   white-space: nowrap;
}

.low-short {
   display: none;
}

.low-card {
   display: grid;
   place-items: center;
   min-width: 20px;
   height: 27px;
   padding: 0 3px;
   border-radius: 4px;
   background: #fff;
   color: var(--card-black);
   font-weight: 800;
   font-size: 0.9rem;
   letter-spacing: -0.04em;
   line-height: 1;
}

.lowest-value {
   font-size: 1.35rem;
   font-weight: 700;
   color: var(--c-accent);
}

/* ---------- Icona ⓘ con i dati non rilevanti (solo telefono) ---------- */

.extra-group {
   display: contents;
}

.info-btn {
   display: none;
   place-items: center;
   width: 36px;
   height: 36px;
   padding: 0;
   border-radius: 50%;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-muted);
   cursor: pointer;
}

.info-btn:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

.money-card {
   border-color: var(--c-line-strong);
}

.money-done {
   width: 100%;
   margin-top: 20px;
}

.info-card .btn {
   width: 100%;
}

.info-list {
   display: grid;
   grid-template-columns: auto 1fr;
   gap: 8px 16px;
   margin: 12px 0 18px;
}

.info-list dt {
   color: var(--c-muted);
}

.info-list dd {
   margin: 0;
   font-weight: 700;
   justify-self: end;
   text-align: right;
}

@media (max-width: 599px), (max-height: 540px) {
   .extra {
      display: none;
   }

   /* su telefono la carta più bassa resta, con la scritta corta: "dal 6" */
   .low-label {
      display: none;
   }

   .low-short {
      display: inline;
   }

   .low-chip {
      gap: 5px;
      padding: 2px 2px 2px 8px;
   }

   .low-card {
      min-width: 18px;
      height: 24px;
      font-size: 0.9rem;
   }

   .info-btn {
      display: inline-grid;
   }

   .info-card {
      padding: 16px;
   }

   .info-list {
      gap: 4px 16px;
      margin: 8px 0 12px;
   }
}

/* ---------- Tocca a te ---------- */

.turn-aura {
   position: fixed;
   inset: 0;
   z-index: 1300;
   pointer-events: none;
   box-shadow: inset 0 0 0 5px var(--c-accent); /* il bordo semplice resta per tutto il turno */
}

/* ---------- Totale delle dichiarazioni, sotto il tabellone ---------- */

.setup-box {
   display: flex;
   flex-direction: column;
   gap: 8px;
}

.bid-total {
   margin: 0;
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 2px;
   padding: 8px 12px;
   border-radius: 14px;
   background: var(--c-panel);
   font-size: 1rem;
   color: var(--c-muted);
   text-align: center;
}

.bid-total b {
   color: var(--c-text);
   font-size: 1.25em;
}

.bid-total .forbidden {
   color: var(--c-accent);
   font-weight: 700;
}

.bid-total .forbidden b {
   color: var(--c-accent);
}

.top-btn,
.clock-top {
   display: none;
}

.top-btn {
   place-items: center;
   width: 36px;
   height: 36px;
   padding: 0;
   border-radius: 50%;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-text);
   cursor: pointer;
}

.top-btn:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

.board-top svg {
   color: var(--c-accent);
}

/* Telefono: niente scritta del turno (lo dicono bordo e riquadro); tabellone, ingranaggio e pausa sono icone in alto */
@media (max-width: 599px), (max-height: 540px) {
   .turn-line,
   .game .dock-tabs {
      display: none; /* sono già le icone in alto */
   }

   .top-btn,
   .info-btn {
      width: 32px;
      height: 32px;
   }

   .tool-btn {
      width: 34px;
      height: 34px;
   }

   .top-btn {
      display: inline-grid;
   }

   .info {
      align-items: center;
      gap: 4px;
   }

   .clock-top {
      display: inline-block;
      font-size: 1rem;
   }

   .eye-names {
      display: none;
   }

   .eye-tag {
      padding: 2px 7px;
   }

   .bid-total {
      order: -1;
      flex-direction: row;
      justify-content: center;
      gap: 14px;
      padding: 4px 10px;
      font-size: 0.9rem;
   }
}

/* ---------- Ultimi secondi ---------- */

.hurry-aura {
   position: fixed;
   inset: 0;
   z-index: 1400;
   pointer-events: none;
   box-shadow:
      inset 0 0 0 4px rgba(255, 64, 64, 0.9),
      inset 0 0 90px 24px rgba(255, 40, 40, 0.55);
   animation: aura 1s ease-in-out infinite;
}

@keyframes aura {
   50% {
      opacity: 0.45;
   }
}

.sr-only {
   position: absolute;
   width: 1px;
   height: 1px;
   overflow: hidden;
   clip-path: inset(50%);
   white-space: nowrap;
}

/* ---------- Conferma annullamento ---------- */

.confirm-backdrop {
   position: fixed;
   inset: 0;
   z-index: 2100;
   display: grid;
   place-items: center;
   padding: 16px;
   background: rgba(5, 6, 8, 0.72);
   animation: fade-in 0.15s ease-out;
}

@keyframes fade-in {
   from {
      opacity: 0;
   }
}

.confirm {
   width: min(100%, 440px);
   padding: 24px;
   border-radius: 24px;
   background: var(--c-surface);
   border: 1px solid var(--c-danger-line);
   box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.05),
      0 30px 80px rgba(0, 0, 0, 0.6);
}

.confirm h2 {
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

.btn-danger {
   background: #c93636;
   border-color: #c93636;
   color: #fff;
}

.btn-danger:hover:not(:disabled) {
   background: #dc4545;
   border-color: #dc4545;
}

/* ---------- Tavolo e colonna laterale ---------- */

.table-area {
   grid-area: table;
   position: relative;
   min-width: 0;
   min-height: 0;
}

.dock {
   grid-area: dock;
   display: flex;
   flex-direction: column;
   gap: 12px;
   min-height: 0;
}

.board-btn {
   display: flex;
   align-items: center;
   justify-content: center;
   gap: 10px;
   min-height: 56px;
   padding: 0 16px;
   border-radius: 16px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface);
   color: var(--c-text);
   font: inherit;
   font-size: 1.05rem;
   font-weight: 700;
   cursor: pointer;
   flex-shrink: 0;
}

.board-btn:hover {
   background: var(--c-hover);
}

/* Tabellone | Classifica: due schede affiancate in un unico riquadro */
.dock-tabs {
   display: grid;
   grid-template-columns: 1fr 1fr;
   gap: 4px;
   padding: 4px;
   border-radius: 16px;
   background: var(--c-panel);
   border: 1px solid var(--c-line);
   flex-shrink: 0;
}

.dock-tabs .board-btn {
   flex-direction: column;
   gap: 2px;
   min-height: 56px;
   padding: 6px 4px;
   border: 0;
   border-radius: 12px;
   background: transparent;
   color: var(--c-muted);
   font-size: 0.9rem;
}

.dock-tabs .board-btn:hover {
   background: var(--c-surface);
   color: var(--c-text);
}

.board-btn.on,
.dock-tabs .board-btn.on {
   background: var(--c-surface-2);
   color: var(--c-text);
}

/* Il riquadro delle interazioni principali: fuori dallo schermo largo non esiste (i figli stanno nella striscia) */
.dock-main {
   display: contents;
}

/* Schermo largo: in cima l'azione del momento, in un riquadro a sé; sotto, staccate e più discrete,
   le schede con classifica e chat */
.roomy .dock-main {
   order: 0;
   display: flex;
   flex-direction: column;
   gap: 10px;
   padding: 10px;
   border-radius: 18px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
}

.roomy .dock-main.now {
   border-color: var(--c-accent);
}

.roomy .dock-main .bid-total {
   background: transparent;
   border: 0;
   padding: 0;
}

/* dentro il riquadro niente secondo bordo: basta quello del riquadro */
.roomy .dock-main .bid-box,
.roomy .dock-main .mine-box {
   border-color: transparent;
   background: transparent;
}

.roomy .dock-tabs {
   order: 1;
   margin-top: 10px;
}

.roomy .dock-rank {
   order: 2;
}

.roomy .dock-chat {
   order: 3;
}

.roomy .dock-card {
   background: transparent;
}

/* nella colonna la tua riga della classifica non usa l'arancione: l'arancione è per ciò che devi fare */
.roomy .dock-rank .rank-list li.me {
   background: var(--c-surface-2);
   border-color: var(--c-line-strong);
}

/* Schermo largo: tre schede (Tabellone · Classifica · Chat) */
.dock-tabs.three {
   grid-template-columns: repeat(3, 1fr);
}

/* Schermo largo: colonna più larga, scorre se classifica e chat non ci stanno */
.game.roomy {
   grid-template-columns: minmax(0, 1fr) clamp(240px, 22vw, 330px);
}

/* l'azione del momento (dichiarazione, carte…) non si schiaccia mai: se manca posto scorre la colonna */
.roomy .dock > * {
   flex-shrink: 0;
}

.roomy .dock .action {
   flex: 0 0 auto;
   overflow: visible;
}

.roomy .dock {
   overflow-y: auto;
   overscroll-behavior: contain;
   scrollbar-width: thin;
   padding-bottom: 4px;
}

.dock-card {
   display: flex;
   flex-direction: column;
   gap: 8px;
   padding: 12px;
   border-radius: 16px;
   background: var(--c-panel);
   border: 1px solid var(--c-line);
   flex-shrink: 0;
}

.card-head {
   display: flex;
   align-items: baseline;
   justify-content: space-between;
   gap: 8px;
}

.card-head h2 {
   margin: 0;
   font-size: 0.95rem;
   font-weight: 800;
}

.card-sub {
   margin: 0;
   font-size: 0.8rem;
}

.dock-rank .rank-list {
   gap: 4px;
}

.dock-rank .rank-list li {
   padding: 6px 8px;
}

/* sopra al pulsante dell'azione: perché tocca a te */
.tie-note {
   margin: 0;
   padding: 8px 12px;
   border-radius: 12px;
   background: var(--c-inset);
   border: 1px solid var(--c-line-strong);
   font-size: 0.9rem;
   text-align: center;
}

.tie-note b {
   color: var(--c-accent);
}

.step-label {
   margin: 0 0 6px;
   font-size: 0.8rem;
   font-weight: 700;
   text-transform: uppercase;
   letter-spacing: 0.05em;
   color: var(--c-accent-soft);
   text-align: center;
}

.do-box {
   display: flex;
   flex-direction: column;
}

.link-row {
   display: flex;
   justify-content: center;
   min-height: 36px;
}

.link-row .link {
   padding: 8px;
}

/* quando non tocca a te: chi stiamo aspettando */
.wait-text {
   margin: 0;
   padding: 14px;
   border-radius: 18px;
   background: var(--c-panel);
   border: 1px solid var(--c-line);
   color: var(--c-muted);
   text-align: center;
   font-weight: 600;
}

.money-tag {
   color: var(--c-accent-soft);
   font-weight: 600;
}

.top-btn.on {
   background: var(--c-accent-bg);
   border-color: var(--c-accent-line);
}

.board-btn:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

.board-btn svg {
   color: var(--c-accent);
}

.action {
   flex: 1;
   min-height: 0;
   display: flex;
   flex-direction: column;
   justify-content: center;
   overflow-y: auto;
}

.wide-btn {
   width: 100%;
}

.bid-box {
   padding: 16px;
   border-radius: 20px;
   background: var(--c-panel);
   border: 1px solid var(--c-accent-line);
}

.bid-title {
   margin: 0 0 12px;
   text-align: center;
   font-size: 1.1rem;
   font-weight: 700;
}

.bid-grid {
   display: grid;
   grid-template-columns: repeat(auto-fill, minmax(60px, 1fr));
   gap: 8px;
}

.watch-tag {
   padding: 2px 10px;
   border-radius: 999px;
   background: var(--c-surface-2);
   color: var(--c-text);
   font-size: 0.75rem;
   font-weight: 700;
}

.mine-box.watching {
   flex-direction: column;
   gap: 4px;
   text-align: center;
}

.bid.on,
.bid.on:disabled {
   opacity: 1;
   background: var(--c-accent);
   border-color: var(--c-accent);
   color: var(--c-accent-ink);
}

.bid {
   min-height: 60px;
   padding: 0;
   border-radius: 14px;
   font-size: 1.5rem;
   font-weight: 700;
}

/* il numero che il dealer non può dire */
.bid:disabled:not(.on) {
   text-decoration: line-through;
}

.hint {
   margin: 10px 0 0;
   font-size: 0.9rem;
   text-align: center;
}

.mine-box {
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 2px;
   padding: 16px;
   border-radius: 20px;
   background: var(--c-panel);
   border: 1px solid var(--c-accent-line);
}

.mine-label {
   font-size: 0.75rem;
   font-weight: 700;
   letter-spacing: 0.1em;
   text-transform: uppercase;
   color: var(--c-accent-soft);
}

.mine-value {
   font-size: 2.4rem;
   font-weight: 700;
   line-height: 1.1;
   font-variant-numeric: tabular-nums;
}

.mine-value small {
   font-size: 0.55em;
   color: var(--c-muted);
}

.mine-value.exact {
   color: var(--c-success);
}

.mine-value.over {
   color: var(--c-danger);
}

/* ---------- Mano ---------- */

.hand-slot {
   grid-area: hand;
   min-width: 0;
   transition: opacity 0.4s ease;
}

.hand-slot.concealed {
   opacity: 0;
}

/* senza carte (si mescola, fine partita) la mano tiene comunque il suo posto: il tavolo non salta */
.hand-slot.empty {
   height: calc(min(104px, 15dvh) * 1.42 + 26px);
}

/* ---------- Riquadri sopra il tavolo: pausa e classifica finale ---------- */

.overlay {
   position: absolute;
   inset: 10% 12%;
   z-index: 6;
   display: flex;
   flex-direction: column;
   align-items: center;
   justify-content: center;
   gap: 12px;
   padding: 20px;
   border-radius: 20px;
   background: color-mix(in srgb, var(--c-bg) 92%, transparent);
   border: 1px solid var(--c-line-strong);
   text-align: center;
   overflow-y: auto;
}

.overlay p {
   margin: 0;
}

.overlay-title {
   font-size: 1.4rem;
   font-weight: 700;
}

.final {
   justify-content: flex-start;
}

.ranking {
   list-style: none;
   margin: 0;
   padding: 0;
   width: min(100%, 420px);
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.ranking li {
   display: flex;
   align-items: center;
   gap: 12px;
   min-height: 48px;
   padding: 0 14px;
   border-radius: 12px;
   background: var(--c-inset);
   text-align: left;
}

.ranking li.me {
   box-shadow: inset 0 0 0 1px var(--c-accent-line);
}

.place {
   width: 2.2ch;
   font-weight: 700;
   color: var(--c-accent);
}

.who {
   flex: 1;
   font-weight: 600;
}

.ranking .pts {
   font-weight: 700;
   font-size: 1.2rem;
}

/* ---------- Classifica: pannello a destra ---------- */

/* la classifica sta sopra il lato destro del tavolo: il tavolo non si stringe e la partita resta in vista */
.rank-panel {
   grid-area: table;
   justify-self: end;
   align-self: start;
   position: relative;
   z-index: 30;
   width: clamp(190px, 18vw, 250px);
   max-height: calc(100% - 12px);
   margin: 6px;
   min-height: 0;
   background: color-mix(in srgb, var(--c-panel) 94%, transparent);
   box-shadow: var(--c-shadow);
   display: flex;
   flex-direction: column;
   gap: 6px;
   padding: 10px;
   border-radius: 18px;
   border: 1px solid var(--c-line-strong);
   overflow-y: auto;
   animation: rank-in 0.18s ease-out;
}

@keyframes rank-in {
   from {
      opacity: 0;
      transform: translateX(12px);
   }
}

.rank-head {
   display: flex;
   flex-wrap: wrap;
   align-items: center;
   justify-content: space-between;
   gap: 2px 8px;
}

/* su PC e tablet "dopo N turni" va a capo sotto il titolo */
.rank-head .rank-sub {
   order: 3;
   flex-basis: 100%;
}

.rank-head h2 {
   font-size: 1.1rem;
}

.rank-close {
   display: grid;
   place-items: center;
   width: 36px;
   height: 36px;
   flex-shrink: 0;
   border-radius: 50%;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-text);
   cursor: pointer;
}

.rank-close:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

.rank-sub {
   margin: 0;
   font-size: 0.8rem;
}

.rank-list {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 5px;
}

.rank-list li {
   display: flex;
   align-items: center;
   gap: 8px;
   min-height: 44px;
   padding: 4px 10px;
   border-radius: 12px;
   background: transparent;
   border: 1px solid transparent;
}

.rank-list li.first {
   background: var(--c-surface);
}

.rank-list li.me {
   background: var(--c-accent-bg);
   border-color: var(--c-accent-line);
}

.rava {
   display: grid;
   place-items: center;
   flex-shrink: 0;
   width: 26px;
   height: 26px;
   border-radius: 50%;
   color: #14110d;
   font-size: 0.78rem;
   font-weight: 800;
}

.rplace {
   width: 1.8em;
   flex-shrink: 0;
   font-weight: 700;
   color: var(--c-muted);
}

.rank-list li.first .rplace {
   color: var(--c-accent);
}

.rwho {
   flex: 1;
   min-width: 0;
   display: flex;
   flex-direction: column;
   line-height: 1.15;
}

.rname {
   font-weight: 700;
   overflow: hidden;
   text-overflow: ellipsis;
   white-space: nowrap;
}

.rgap {
   font-size: 0.72rem;
   color: var(--c-muted);
   font-variant-numeric: tabular-nums;
}

.rpts {
   font-size: 1.3rem;
   font-weight: 700;
   font-variant-numeric: tabular-nums;
}

/* ---------- Tabellone a tutto schermo ---------- */

.board {
   position: fixed;
   inset: 0;
   z-index: 2000;
   display: flex;
   flex-direction: column;
   gap: 12px;
   padding: calc(12px + env(safe-area-inset-top)) calc(20px + env(safe-area-inset-right))
      calc(16px + env(safe-area-inset-bottom)) calc(20px + env(safe-area-inset-left));
   background: var(--c-bg);
   animation: board-in 0.18s ease-out;
}

@keyframes board-in {
   from {
      opacity: 0;
      transform: translateY(12px);
   }
}

.board-head {
   display: flex;
   align-items: center;
   gap: 16px;
}

.board-head h2 {
   font-size: 1.6rem;
   font-weight: 800;
   letter-spacing: -0.01em;
}

.close {
   margin-left: auto;
   width: 52px;
   height: 52px;
   border-radius: 50%;
   display: grid;
   place-items: center;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface-2);
   color: var(--c-text);
   cursor: pointer;
}

.close:hover {
   background: var(--c-hover);
}

.close:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

.board-scroll {
   flex: 1;
   min-height: 0;
   overflow: auto;
   border-radius: 20px;
   border: 1px solid var(--c-line);
   background: var(--c-panel);
}

.score {
   width: 100%;
   height: 100%; /* le righe si allargano fino a riempire lo schermo; se non ci stanno, si scorre */
   border-collapse: collapse;
   table-layout: fixed;
   font-variant-numeric: tabular-nums;
}

.score th,
.score td {
   padding: 6px 12px;
   text-align: center;
   border-bottom: 1px solid var(--c-line);
   white-space: nowrap;
}

.score .c-turn {
   width: 7.5em;
}

.score thead th {
   overflow: hidden;
   text-overflow: ellipsis;
   position: sticky;
   top: 0;
   z-index: 1;
   background: var(--c-surface);
   padding-block: 12px;
   font-size: 1rem;
   font-weight: 700;
   border-bottom-color: var(--c-line-strong);
}

.score thead th.hcol {
   font-size: 0.72rem;
   letter-spacing: 0.1em;
   text-transform: uppercase;
   color: var(--c-faint);
}

.score thead th.me {
   color: var(--c-accent);
}

.score td.me {
   background: color-mix(in srgb, var(--c-accent) 6%, transparent);
}

.hcol {
   text-align: left;
   width: 1%;
}

.hrow {
   display: flex;
   align-items: baseline;
   gap: 10px;
}

.hnum {
   font-weight: 700;
   min-width: 2ch;
}

.hcards {
   font-size: 0.8rem;
   font-weight: 500;
   color: var(--c-faint);
}

.score .pts {
   display: block;
   font-size: 1.15rem;
   font-weight: 700;
}

.score .pts.exact {
   color: var(--c-success);
}

.detail {
   display: block;
   font-size: 0.75rem;
   color: var(--c-muted);
}

.detail.now {
   font-size: 0.95rem;
   font-weight: 600;
   color: var(--c-accent-soft);
}

.score tr.current {
   background: var(--c-accent-bg);
   box-shadow: inset 3px 0 0 var(--c-accent);
}

.score tr.future {
   color: var(--c-faint);
}

.score tfoot th,
.score tfoot td {
   position: sticky;
   bottom: 0;
   background: var(--c-surface);
   border-top: 1px solid var(--c-line-strong);
   padding-block: 12px;
   font-size: 1.3rem;
   font-weight: 700;
   border-bottom: none;
}

.score tfoot td.best {
   color: var(--c-accent);
}

/* ---------- In verticale: la colonna diventa una striscia sotto il tavolo ---------- */

@media (orientation: portrait), (max-width: 599px) {
   .game {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto auto;
      grid-template-areas: 'bar' 'table' 'dock' 'hand';
   }

   /* informazioni a sinistra e ingranaggio/pausa a destra, poi (solo tablet) il turno */
   .bar {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas: 'info tools' 'turn turn';
      row-gap: 0;
   }

   .info {
      grid-area: info;
   }

   .tools {
      grid-area: tools;
   }

   .turn-line {
      grid-area: turn;
      justify-content: flex-start;
   }

   .dock {
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      min-height: 64px;
   }

   /* in verticale la classifica scorre sopra il lato destro, sotto la barra */
   .rank-panel {
      position: fixed;
      margin: 0;
      top: calc(56px + env(safe-area-inset-top));
      right: calc(8px + env(safe-area-inset-right));
      z-index: 1500;
      width: min(240px, 70vw);
      max-height: 60dvh;
      box-shadow: var(--c-shadow);
   }

   .dock-tabs {
      flex: 0 0 auto;
   }

   .dock-tabs .board-btn {
      min-height: 52px;
      padding: 4px 10px;
   }

   .bid-total {
      flex: 1 0 100%;
   }

   .action {
      flex: 1 1 0;
   }

   .board-btn {
      min-height: 52px;
      font-size: 0.95rem;
   }

   .action {
      overflow: visible;
   }

   .bid-box {
      padding: 10px;
      border-radius: 16px;
   }

   .bid-title {
      margin-bottom: 8px;
      font-size: 0.95rem;
   }

   .bid-grid {
      grid-template-columns: repeat(auto-fit, minmax(44px, 1fr));
      gap: 6px;
   }

   .bid {
      min-height: 52px;
      font-size: 1.3rem;
   }

   .mine-box {
      flex-direction: row;
      align-items: baseline;
      justify-content: center;
      gap: 10px;
      padding: 8px 14px;
   }

   .mine-value {
      font-size: 1.6rem;
   }

   .overlay {
      inset: 6% 4%;
   }
}

/* Tablet in verticale: la striscia sotto il tavolo sta su una riga sola, il tavolo prende il resto */
@media (orientation: portrait) and (min-width: 600px) {
   .dock {
      flex-wrap: nowrap;
      gap: 8px;
      min-height: 0;
   }

   .dock-tabs .board-btn {
      flex-direction: row;
      gap: 6px;
      min-height: 44px;
   }

   .bid-total {
      flex: 0 1 auto;
      white-space: nowrap;
   }

   .mine-box {
      flex: 0 0 auto;
      padding: 6px 12px;
   }

   .board-btn {
      min-height: 46px;
   }
}

/* Telefono: il tabellone diventa solo l'icona, così i numeri da dichiarare stanno su una riga */
@media (max-width: 599px) {
   .board-btn {
      position: relative;
      width: 52px;
      padding: 0;
   }

   .board-btn span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
   }

   .bid-grid {
      grid-template-columns: repeat(auto-fit, minmax(30px, 1fr));
      gap: 4px;
   }

   .bid {
      min-height: 48px;
      font-size: 1.15rem;
   }
}

@media (prefers-reduced-motion: reduce) {
   .board,
   .rank-panel,
   .clock.low,
   .hurry-aura,
   .turn-aura,
   .confirm-backdrop {
      animation: none;
   }
}

/* ===================== Restyling "Notte" (20/12, dal canvas) ===================== */

/* PC: classifica viva a sinistra, tavolo e mano al centro, l'azione del momento a destra */
.game.roomy.wide {
   grid-template-columns: clamp(250px, 19vw, 300px) minmax(0, 1fr) clamp(280px, 23vw, 340px);
   grid-template-areas:
      'bar bar bar'
      'rank table dock'
      'rank hand dock';
   gap: 0 24px;
}

.rank-rail {
   grid-area: rank;
   display: flex;
   flex-direction: column;
   gap: 14px;
   min-height: 0;
   padding: 18px 18px 16px 2px;
   border-right: 1px solid var(--c-line);
   overflow-y: auto;
   scrollbar-width: thin;
}

.rail-head {
   display: flex;
   align-items: baseline;
   justify-content: space-between;
   gap: 8px;
}

.rail-head h2 {
   font-size: 1.4rem;
}

.rail-head .muted {
   font-size: 0.78rem;
}

.rail-list {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.rail-list li {
   display: grid;
   grid-template-columns: 18px 34px minmax(0, 1fr) auto;
   align-items: center;
   gap: 10px;
   padding: 10px;
   border-radius: 12px;
   border: 1px solid transparent;
}

.rail-list li.me {
   background: var(--c-surface);
   border-color: var(--c-line-strong);
}

.rl-place {
   font-family: var(--font-display);
   font-weight: 700;
   color: var(--c-faint);
}

.rl-place.first {
   color: var(--c-accent);
}

.rl-ava {
   width: 34px;
   height: 34px;
   border-radius: 10px;
   display: grid;
   place-items: center;
   color: #14110d;
   font-family: var(--font-display);
   font-weight: 800;
   font-size: 1rem;
}

.rl-who {
   min-width: 0;
   display: flex;
   flex-direction: column;
   gap: 5px;
}

.rl-name {
   font-weight: 600;
   font-size: 0.9rem;
   white-space: nowrap;
   overflow: hidden;
   text-overflow: ellipsis;
}

.rl-pips {
   display: flex;
   align-items: center;
   gap: 4px;
   font-size: 0.72rem;
   color: var(--c-muted);
}

.rl-pips i,
.mc-pips i {
   display: block;
   width: 9px;
   height: 9px;
   border-radius: 50%;
   border: 2px solid var(--c-muted);
}

.rl-pips i.full {
   background: var(--c-muted);
}

.rl-pips i.zero {
   border-color: var(--c-faint);
}

.rl-pips span {
   margin-left: 3px;
}

.rl-pts {
   display: flex;
   flex-direction: column;
   align-items: flex-end;
   gap: 2px;
}

.rl-pts b {
   font-family: var(--font-display);
   font-size: 1.4rem;
   font-weight: 700;
   line-height: 1;
}

.rl-pts small {
   font-size: 0.72rem;
   font-weight: 700;
   color: var(--c-faint);
}

.rl-pts small.up {
   color: var(--c-success);
}

.rl-pts small.down {
   color: var(--c-danger);
}

.rail-foot {
   margin-top: auto;
   display: flex;
   flex-direction: column;
   align-items: flex-start;
   gap: 8px;
}

.rail-pot {
   align-self: stretch;
   display: flex;
   justify-content: space-between;
   align-items: center;
   padding: 12px 14px;
   border-radius: 12px;
   border: 1px dashed var(--c-line-strong);
   font-size: 0.85rem;
   color: var(--c-muted);
}

.rail-pot b {
   font-family: var(--font-display);
   font-size: 1.25rem;
   color: var(--c-accent);
}

.wide .dock {
   padding: 18px 0 16px;
}

.game.wide .dock-tabs {
   display: none;
}

/* il riquadro dell'azione: grande, con il bordo d'accento quando tocca a te */
.roomy .dock-main {
   gap: 12px;
   padding: 18px;
   border-radius: 18px;
   border: 2px solid var(--c-line);
   background: var(--c-surface);
}

.roomy .dock-main.now {
   border-color: var(--c-accent);
}

.roomy .step-label {
   margin: 0 0 8px;
   text-align: left;
   font-size: 0.75rem;
   font-weight: 800;
   letter-spacing: 0.12em;
   color: var(--c-accent);
}

.do-title {
   margin: 0;
   font-family: var(--font-display);
   font-size: clamp(1.6rem, 2.2vw, 2.1rem);
   font-weight: 800;
   letter-spacing: -0.03em;
   line-height: 1.05;
}

.do-text {
   margin: 10px 0 0;
   font-size: 0.95rem;
   color: var(--c-muted);
}

.roomy .bid-title {
   text-align: left;
   font-family: var(--font-display);
   font-size: 1.5rem;
   font-weight: 800;
   letter-spacing: -0.02em;
}

.roomy .wait-text {
   padding: 4px 0;
   border: 0;
   background: transparent;
   text-align: left;
   font-family: var(--font-display);
   font-size: 1.3rem;
   font-weight: 700;
   color: var(--c-text);
}

/* le tue prese, sempre in vista sotto l'azione */
.mine-card {
   display: flex;
   flex-direction: column;
   gap: 12px;
   padding: 16px;
   border-radius: 16px;
   border: 1px solid var(--c-line);
   flex-shrink: 0;
}

.mc-top {
   display: flex;
   justify-content: space-between;
   align-items: center;
   font-size: 0.85rem;
   color: var(--c-muted);
}

.mc-pips {
   display: flex;
   gap: 5px;
}

.mc-pips i {
   width: 14px;
   height: 14px;
   border-color: var(--c-accent);
}

.mc-pips i.full {
   background: var(--c-accent);
}

.mc-pips i.zero {
   border-color: var(--c-faint);
}

.mc-val {
   display: flex;
   align-items: baseline;
   gap: 8px;
}

.mc-val b {
   font-family: var(--font-display);
   font-size: 2.8rem;
   line-height: 1;
}

.mc-val span {
   font-size: 1.05rem;
   color: var(--c-muted);
}

.mc-val.exact b {
   color: var(--c-success);
}

.mc-val.over b {
   color: var(--c-danger);
}

.mc-line {
   display: flex;
   justify-content: space-between;
   padding-top: 12px;
   border-top: 1px solid var(--c-line);
   font-size: 0.85rem;
   color: var(--c-muted);
}

.mc-line b {
   color: var(--c-text);
}

/* barra in alto: dati a capsule */
.room-code {
   border: 1px solid var(--c-line-strong);
   background: transparent;
   color: var(--c-muted);
}

.hand-no {
   font-family: var(--font-display);
}

/* "Il mio tavolo": carte grandi nella mano (sugli schermi bassi non c'è posto: restano come sono) */
@media (min-height: 541px) {
   .game.big-cards :deep(.hand) {
      --cw: min(136px, 20dvh, calc((100cqw - 28px - var(--gap) * (var(--n) - 1)) / var(--n)));
   }
}

/* "Il mio tavolo": azioni sul lato sinistro (per i mancini) */
.game.roomy.left-side {
   grid-template-columns: clamp(240px, 22vw, 330px) minmax(0, 1fr);
   grid-template-areas:
      'bar bar'
      'dock table'
      'dock hand';
}

.game.roomy.wide.left-side {
   grid-template-columns: clamp(280px, 23vw, 340px) minmax(0, 1fr) clamp(250px, 19vw, 300px);
   grid-template-areas:
      'bar bar bar'
      'dock table rank'
      'dock hand rank';
}

/* fuori dallo schermo largo il "Tocca a te" sta già in alto: qui basta cosa fare, più piccolo */
.game:not(.roomy) .play-box .step-label {
   display: none;
}

.game:not(.roomy) .do-title {
   font-size: 1.3rem;
}

.game:not(.roomy) .do-text {
   margin-top: 4px;
   font-size: 0.88rem;
}

/* ---------- Telefono: la striscia delle azioni è sempre alta uguale, così il tavolo non cambia misura a ogni turno ---------- */

@media (max-width: 599px), (max-height: 540px) {
   .bid-total .mine-inline {
      color: var(--c-accent-soft);
      font-weight: 600;
   }

   .mine-inline b.exact {
      color: var(--c-success);
   }

   .mine-inline b.over {
      color: var(--c-danger);
   }

   .wait-text {
      display: grid;
      place-items: center;
      min-height: 52px;
      padding: 4px 12px;
      border-radius: 14px;
      font-size: 0.95rem;
      line-height: 1.2;
   }

   .play-box {
      min-height: 52px;
      justify-content: center;
      align-items: center;
      padding: 4px 12px;
      border-radius: 14px;
      background: var(--c-accent-bg);
      text-align: center;
   }

   .game:not(.roomy) .do-title {
      font-size: 1.15rem;
   }

   .game:not(.roomy) .do-text {
      margin-top: 2px;
      font-size: 0.82rem;
      line-height: 1.2;
   }

   .do-box:not(.play-box) .step-label {
      display: none; /* il pulsante dice già tutto */
   }

   .do-box .wide-btn {
      min-height: 52px;
   }
}

@media (max-width: 599px) and (orientation: portrait) {
   .game {
      gap: 6px;
   }

   .dock {
      gap: 6px;
   }

   .bid-total {
      justify-content: space-between;
      padding: 4px 14px;
   }

   .bid-box {
      padding: 6px 10px 8px;
   }

   .bid-title {
      margin-bottom: 5px;
   }

   .bid {
      min-height: 44px;
   }

   .hand-slot.empty {
      height: calc(min(74px, 12dvh) * 1.42 + 52px);
   }
}

@media (max-width: 599px) and (max-height: 600px) and (orientation: portrait) {
   .hand-slot.empty {
      height: calc(10.5dvh * 1.42 + 42px);
   }

   .wait-text,
   .play-box {
      min-height: 44px;
   }

   .game:not(.roomy) .do-title {
      font-size: 1rem;
   }
}

/* ---------- Telefono in orizzontale: tavolo a colonne e mano a sinistra, tutto il resto nella colonna a destra ---------- */

.trump-box {
   display: flex;
   align-items: center;
   gap: 9px;
   flex-shrink: 0;
   padding: 5px 9px;
   border-radius: 11px;
   background: var(--c-panel);
   border: 1px solid var(--c-line);
   color: var(--c-muted);
   font-size: 0.76rem;
   line-height: 1.35;
}

.trump-box b {
   color: var(--c-text);
}

.tb-card {
   --cw: 25px;
   display: flex;
}

.tb-text {
   display: flex;
   flex-direction: column;
   white-space: nowrap;
}

@media (orientation: landscape) and (max-height: 540px) and (min-width: 600px) {
   .game {
      grid-template-columns: minmax(0, 1fr) 196px;
      grid-template-rows: auto minmax(0, 1fr) auto;
      grid-template-areas:
         'table bar'
         'table dock'
         'hand dock';
      gap: 6px 10px;
   }

   .bar {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 5px;
      min-height: 0;
      padding: 0;
      border: 0;
   }

   .info {
      flex: 1;
      flex-wrap: nowrap;
      gap: 5px;
      font-size: 0.82rem;
   }

   .hand-no {
      margin-right: auto;
      white-space: nowrap;
   }

   /* stanno nel menu e nella colonna */
   .info .low-chip,
   .info .info-btn,
   .info .watch-tag {
      display: none;
   }

   .top-btn,
   .tool-btn {
      width: 34px;
      height: 34px;
      border-radius: 10px;
   }

   .top-btn.on {
      background: var(--c-accent);
      border-color: var(--c-accent);
   }

   .top-btn.on svg {
      color: var(--c-accent-ink);
   }

   .menu {
      max-height: calc(100dvh - 60px);
      overflow-y: auto;
   }

   .game .dock {
      padding: 0;
      gap: 6px;
   }

   .bid-total {
      order: 0;
      flex-direction: row;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 8px;
      padding: 0 3px;
      background: none;
      font-size: 0.78rem;
      white-space: nowrap;
   }

   .bid-total b {
      font-size: 1.1em;
   }

   /* lo dice già il numero barrato */
   .bid-total .forbidden {
      display: none;
   }

   .action {
      justify-content: flex-start;
   }

   .play-box {
      align-items: flex-start;
      padding: 8px 11px;
      border: 2px solid var(--c-accent);
      background: var(--c-surface);
      text-align: left;
   }

   .wait-text {
      min-height: 46px;
   }

   .bid-box {
      padding: 7px;
      border-radius: 13px;
   }

   .bid-title {
      margin-bottom: 5px;
      font-size: 0.82rem;
      line-height: 1.2;
   }

   .bid-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 5px;
   }

   .bid {
      min-height: clamp(34px, 12dvh, 44px);
      font-size: 1.15rem;
      border-radius: 10px;
   }

   .bid-box .hint {
      display: none;
   }

   .hint {
      margin-top: 2px;
      font-size: 0.75rem;
   }

   .wide-btn {
      min-height: 48px;
      padding: 0 10px;
      font-size: 1rem;
   }

   .land-foot {
      display: flex;
      gap: 5px;
      flex-shrink: 0;
   }

   .land-foot > button {
      flex: 1.5;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
      height: 36px;
      padding: 0;
      border-radius: 11px;
      border: 1px solid var(--c-line-strong);
      background: var(--c-surface);
      color: var(--c-text);
      font: inherit;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;
   }

   .land-foot > button svg {
      width: 13px;
      height: 13px;
      fill: none;
      stroke: var(--c-accent);
      stroke-width: 2.6;
      stroke-linecap: round;
      stroke-linejoin: round;
   }

   .land-foot > button:focus-visible {
      outline: 2px solid var(--c-focus);
      outline-offset: 1px;
   }

   /* con la classifica aperta l'azione resta in fondo, sempre in vista */
   .land-rank {
      flex: 0 1 auto;
      min-height: 60px;
      overflow-y: auto;
      padding: 4px;
      border-radius: 11px;
      background: var(--c-panel);
      border: 1px solid var(--c-line);
   }

   .land-rank ol {
      list-style: none;
      margin: 0;
      padding: 0;
   }

   .land-rank li {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 25px;
      padding: 0 6px;
      border-radius: 7px;
      font-size: 0.8rem;
   }

   .land-rank li.me {
      background: var(--c-surface-2);
   }

   .lr-place {
      width: 0.8em;
      font-weight: 700;
      color: var(--c-muted);
   }

   .land-rank li.first .lr-place {
      color: var(--c-accent);
   }

   .lr-ava {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 18px;
      height: 18px;
      border-radius: 30%;
      color: #14110d;
      font-size: 0.65rem;
      font-weight: 800;
   }

   .lr-name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
   }

   .land-rank + .dock-main .action {
      flex: 1 0 auto;
   }

   /* la mano tiene sempre la stessa altezza: il tavolo non cambia misura */
   .hand-slot:not(.spec-hands) {
      height: calc(min(66px, 19dvh) * 1.42 + 18px);
   }

   .overlay {
      inset: 4% 6%;
      gap: 8px;
      padding: 12px;
   }

   .overlay-title {
      font-size: 1.1rem;
   }

   .ranking li {
      min-height: 36px;
   }
}
</style>
