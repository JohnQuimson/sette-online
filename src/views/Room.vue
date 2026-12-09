<script setup>
import { ref, computed, nextTick, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import { MIN_PLAYERS, MAX_PLAYERS } from '@shared/cards.js';
import { S, C, ERRORS, cleanName, cleanStake, MAX_STAKE } from '@shared/protocol.js';
import { formatMoney } from '@/lib/money.js';
import Game from '@/components/Game.vue';
import TimerSelect from '@/components/TimerSelect.vue';
import JoinForm from '@/components/JoinForm.vue';
import { connectRoom } from '@/lib/room.js';
import { getSavedName, saveName, isProfile, logout } from '@/lib/identity.js';

const props = defineProps({ code: { type: String, required: true } });

// Il link "per guardare" ha ?guarda=1: si entra senza giocare
const route = useRoute();
const wantsSpectate = ref(route.query.guarda !== undefined);

const nameInput = ref(getSavedName());
const joined = ref(false);
const status = ref('idle'); // idle | connecting | open | closed
const mySeat = ref(null);
const spectator = ref(false); // sto solo guardando (nessun posto, nessuna carta)
const spectators = ref([]); // chi sta guardando: [{ id, name, cards }] (cards: vede le mani di tutti)
const players = ref([]);
const game = ref(null); // la partita vista dal mio posto, quando è iniziata
const timer = ref({ seconds: 0, paused: false, remainingMs: null }); // timer per mossa e pausa, dal server
const timerAt = ref(Date.now()); // quando è arrivato `timer`: i secondi rimasti si calcolano da qui
const turnSeconds = ref(0); // impostazione scelta dall'host (vale anche in sala d'attesa)
const stake = ref(0); // partita a soldi: quota a testa in euro (0 = non a soldi)
const stakeInput = ref(''); // la quota mentre l'host la scrive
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
const profileName = isProfile() ? getSavedName() : '';
const myName = ref(''); // il nome con cui sono in questa stanza (cambia se lo cambio in sala d'attesa)
const renaming = ref(false);
const newName = ref('');
const renameField = ref(null);

let socket = null;

const shareUrl = computed(() => `${location.origin}/r/${props.code}`);
const onlineCount = computed(() => players.value.filter((p) => p.online).length);
const missing = computed(() => Math.max(0, MIN_PLAYERS - players.value.length));
const emptySeats = computed(() => Math.max(0, MAX_PLAYERS - players.value.length));
const isHost = computed(() => mySeat.value === 0);
const me = computed(() => players.value.find((p) => p.seat === mySeat.value) ?? null);
// chi non ha ancora toccato "Pronto" (l'host non conta: avviando ha già deciso)
const notReady = computed(() => players.value.filter((p) => !p.ready && !p.host));
const pot = computed(() => stake.value * players.value.length);

function handleMessage(msg) {
   if (msg.type === S.WELCOME) {
      mySeat.value = msg.seat;
      spectator.value = !!msg.spectator;
      error.value = null;
   } else if (msg.type === S.LOBBY) {
      players.value = msg.players;
      spectators.value = msg.spectators ?? [];
      turnSeconds.value = msg.turnSeconds ?? 0;
      paidPlaces.value = msg.paidPlaces ?? 1;
      if ((msg.stake ?? 0) !== stake.value || stakeInput.value === '') {
         stake.value = msg.stake ?? 0;
         stakeInput.value = stake.value ? String(stake.value).replace('.', ',') : '';
      }
      // si è tornati in sala d'attesa (partita annullata, anche mentre eri scollegato): via il tavolo
      if (msg.phase === 'lobby') game.value = null;
   } else if (msg.type === S.GAME) {
      game.value = msg.view;
      timer.value = msg.timer;
      timerAt.value = Date.now();
      error.value = null;
      notice.value = null;
   } else if (msg.type === S.CANCELLED) {
      game.value = null;
      timer.value = { seconds: turnSeconds.value, paused: false, remainingMs: null };
      notice.value = isHost.value ? 'Hai annullato la partita.' : `${msg.by} ha annullato la partita.`;
   } else if (msg.type === S.ERROR) {
      if (msg.code === ERRORS.KICKED) kicked.value = true;
      else if (msg.code === ERRORS.NOT_FOUND) notFound.value = true;
      else error.value = msg.message;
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

// Partita a soldi (solo l'host, in sala d'attesa): acceso con una quota di partenza, spento = quota 0
const stakeOn = ref(false);
function toggleStake(on) {
   stakeOn.value = on;
   if (!on) send({ type: C.SETTINGS, stake: 0 });
   else if (cleanStake(stakeInput.value)) saveStake();
}
function saveStake() {
   const value = cleanStake(stakeInput.value);
   if (!value) {
      stakeInput.value = stake.value ? String(stake.value).replace('.', ',') : '';
      return;
   }
   if (value !== stake.value) send({ type: C.SETTINGS, stake: value });
}
const setPaidPlaces = (value) => send({ type: C.SETTINGS, paidPlaces: value });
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
   const name = cleanName(chosen);
   if (!name) return;
   saveName(name);
   joined.value = true;
   connect(name, opts.spectator ?? wantsSpectate.value);
}

function connect(name, watching) {
   status.value = 'connecting';
   spectator.value = watching;
   myName.value = name;
   socket = connectRoom(props.code, () => myName.value, handleMessage, { spectator: watching });
   socket.addEventListener('open', () => (status.value = 'open'));
   socket.addEventListener('close', (event) => {
      status.value = 'closed';
      // stanza piena o partita iniziata: inutile riprovare
      if (event.code === 4000) socket.close();
   });
}

// Cambiare nome: solo in sala d'attesa (il server rifiuta a partita iniziata)
async function startRename() {
   newName.value = myName.value;
   renaming.value = true;
   await nextTick();
   renameField.value?.select();
}
function confirmRename() {
   const name = cleanName(newName.value);
   if (!name) return;
   renaming.value = false;
   if (name === myName.value) return;
   myName.value = name;
   saveName(name); // il prossimo ingresso da questo dispositivo usa il nome nuovo
   send({ type: C.RENAME, name });
   flash('Nome cambiato');
}

// Fatto uscire dall'host: si può rientrare (di nuovo come giocatore, o a guardare se era così)
function rejoin() {
   kicked.value = false;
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

// Se il nome c'è già (stesso dispositivo), si entra subito
if (cleanName(nameInput.value)) join(nameInput.value);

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

// Esce dal profilo: il dispositivo torna a chiedere chi sei
function leaveProfile() {
   socket?.close();
   logout();
   location.reload();
}

onBeforeUnmount(() => {
   socket?.close();
   clearTimeout(toastTimer);
});
</script>

<template>
   <main class="room" :class="{ wide: game }">
      <header v-if="!game" class="page-head">
         <div>
            <p class="muted eyebrow">Stanza</p>
            <h1 class="code">{{ code }}</h1>
         </div>
         <p v-if="joined && profileName" class="profile-line muted">
            Profilo: <b>{{ profileName }}</b> ·
            <button type="button" class="link" @click="leaveProfile">Esci</button>
         </p>
         <!-- Solo chi ha creato la stanza invita gli amici -->
         <div v-if="joined && isHost && !game" class="invites">
            <button type="button" class="btn" @click="share">{{ copied ? 'Link copiato!' : 'Invita amici' }}</button>
            <button type="button" class="link small" @click="copySpectatorLink">Link per chi vuole guardare</button>
         </div>
      </header>

      <!-- Come entri: ospite o con un profilo (solo la prima volta su questo dispositivo) -->
      <JoinForm
         v-if="!joined"
         :initial-name="nameInput"
         :spectate-only="wantsSpectate"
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

         <Game
            v-if="game"
            :code="code"
            :view="game"
            :players="players"
            :timer="timer"
            :timer-at="timerAt"
            :is-host="isHost"
            :spectators="spectators"
            :stake="stake"
            :paid-places="paidPlaces"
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
            @cancel="cancelGame"
            @kick="kickPlayer"
            @reveal="showCards"
         />

         <section v-else class="panel" aria-labelledby="players-title">
            <p v-if="notice" class="notice" role="status">{{ notice }}</p>

            <div class="panel-head">
               <h2 id="players-title">Giocatori</h2>
               <span class="muted">{{ onlineCount }} online · {{ players.length }}/{{ MAX_PLAYERS }}</span>
            </div>

            <ol class="seats">
               <li v-for="p in players" :key="p.seat" class="seat" :class="{ me: p.seat === mySeat }">
                  <span class="dot" :class="{ on: p.online }" :title="p.online ? 'Online' : 'Offline'"></span>
                  <span class="seat-name">{{ p.name }}</span>
                  <span v-if="p.seat === mySeat" class="tag">tu</span>
                  <span v-if="p.host" class="tag host">crea la partita</span>
                  <span v-if="p.addedBot" class="tag bot" title="Gioca il computer">bot</span>
                  <span v-if="p.ready && !p.bot" class="tag ready">✓ pronto</span>

                  <!-- Un bot si toglie con un tocco (si può sempre rimettere) -->
                  <button v-if="isHost && p.addedBot" type="button" class="link kick" @click="kickPlayer(p.seat)">
                     Togli<span class="sr-only"> {{ p.name }}</span>
                  </button>
                  <!-- Solo l'host può espellere: prima si chiede conferma -->
                  <template v-else-if="isHost && !p.host">
                     <span v-if="confirmKick === p.seat" class="kick-confirm">
                        <button type="button" class="link danger" @click="kickPlayer(p.seat)">Sì, espelli</button>
                        <button type="button" class="link" @click="confirmKick = null">No</button>
                     </span>
                     <button v-else type="button" class="link kick" @click="confirmKick = p.seat">
                        Espelli<span class="sr-only"> {{ p.name }}</span>
                     </button>
                  </template>
               </li>
               <li v-for="n in emptySeats" :key="'empty' + n" class="seat empty">
                  <span class="dot"></span>
                  <span class="seat-name">posto libero</span>
                  <!-- l'host può riempire un posto con un bot -->
                  <button v-if="isHost && n === 1" type="button" class="link kick add-bot" @click="addBot">
                     Aggiungi bot
                  </button>
               </li>
            </ol>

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

            <!-- Il proprio nome si cambia finché si aspetta; a partita iniziata no -->
            <div class="rename">
               <form v-if="renaming" class="rename-form" @submit.prevent="confirmRename">
                  <label for="new-name" class="sr-only">Il tuo nome</label>
                  <input
                     id="new-name"
                     ref="renameField"
                     v-model="newName"
                     class="input"
                     maxlength="20"
                     autocomplete="off"
                     placeholder="Il tuo nome"
                  />
                  <button type="submit" class="btn" :disabled="!newName.trim()">Salva</button>
                  <button type="button" class="link" @click="renaming = false">Annulla</button>
               </form>
               <button v-else type="button" class="link" @click="startRename">Cambia nome</button>
            </div>

            <!-- Impostazioni: le decide l'host, gli altri le vedono prima di dire "Pronto" -->
            <div class="settings">
               <h3 class="settings-title">Impostazioni</h3>
               <TimerSelect v-if="isHost" :model-value="turnSeconds" @update:model-value="setTurnSeconds" />
               <p v-else class="muted">
                  Tempo per ogni mossa: {{ turnSeconds ? turnSeconds + ' secondi' : 'nessun limite' }}
               </p>

               <template v-if="isHost">
                  <label class="check">
                     <input
                        type="checkbox"
                        :checked="stake > 0 || stakeOn"
                        @change="toggleStake($event.target.checked)"
                     />
                     <span>Partita a soldi</span>
                  </label>
                  <div v-if="stake > 0 || stakeOn" class="field stake-field">
                     <label for="stake">Quota a testa (€)</label>
                     <input
                        id="stake"
                        v-model="stakeInput"
                        class="input"
                        inputmode="decimal"
                        autocomplete="off"
                        placeholder="es. 5"
                        :aria-describedby="'stake-hint'"
                        @change="saveStake"
                        @keydown.enter.prevent="saveStake"
                     />
                     <p id="stake-hint" class="muted small-hint">
                        <template v-if="stake > 0">In tutto ci giochiamo {{ formatMoney(pot) }}.</template>
                        <template v-else>Fino a {{ MAX_STAKE }} € a testa.</template>
                     </p>
                  </div>
                  <div v-if="stake > 0 || stakeOn" class="seg" role="radiogroup" aria-label="Chi vince i soldi">
                     <button
                        v-for="opt in [1, 2]"
                        :key="opt"
                        type="button"
                        role="radio"
                        class="seg-btn"
                        :class="{ on: paidPlaces === opt }"
                        :aria-checked="paidPlaces === opt"
                        @click="setPaidPlaces(opt)"
                     >
                        {{ opt === 1 ? 'Vince solo il primo' : 'Vince anche il secondo' }}
                     </button>
                  </div>
               </template>
               <p v-else-if="stake > 0" class="money-line">
                  Partita a soldi: <b>{{ formatMoney(stake) }}</b> a testa, in tutto {{ formatMoney(pot) }}.
                  {{ paidPlaces === 2 ? 'Vincono primo e secondo.' : 'Vince solo il primo.' }}
               </p>
            </div>

            <p v-if="spectator" class="hint muted">
               Stai guardando: non vedrai le carte di nessuno. La partita inizia quando {{ players[0]?.name }} la avvia.
            </p>
            <button v-if="spectator && players.length < MAX_PLAYERS" type="button" class="link" @click="becomePlayer">
               Voglio giocare
            </button>

            <p v-else-if="!spectator" class="hint muted">
               <template v-if="missing > 0">
                  Servono almeno {{ MIN_PLAYERS }} giocatori: ne mancano {{ missing }}.
                  <template v-if="isHost">Se non arriva nessuno, aggiungi dei bot.</template>
               </template>
               <template v-else>Quando sono tutti pronti, la partita parte da sola.</template>
            </p>

            <!-- Pronto: un tocco per dirlo, un tocco per ritirarlo -->
            <div v-if="!spectator && me" class="start-row">
               <button
                  type="button"
                  class="btn btn-lg ready-btn"
                  :class="{ 'btn-primary': !me.ready && !isHost, on: me.ready }"
                  :aria-pressed="me.ready"
                  @click="setReady(!me.ready)"
               >
                  {{ me.ready ? '✓ Sei pronto' : 'Pronto' }}
               </button>
               <button v-if="isHost && missing === 0" type="button" class="btn btn-primary btn-lg" @click="startGame">
                  Avvia la partita
               </button>
            </div>
            <p v-if="me?.ready" class="muted small-hint">Tocca di nuovo se non sei più pronto.</p>
         </section>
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

/* Durante la partita il gioco occupa tutto lo schermo, senza scorrere la pagina */
.room.wide {
   flex: none;
   height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom));
   max-width: 1680px;
   padding: 4px 16px 8px;
   gap: 0;
}

.rename {
   margin-top: 6px;
}

.rename-form {
   display: flex;
   flex-wrap: wrap;
   align-items: center;
   gap: 8px 12px;
}

.rename-form .input {
   flex: 1;
   min-width: 160px;
}

.invites {
   display: flex;
   flex-direction: column;
   align-items: flex-end;
   gap: 2px;
}

.link.small {
   font-size: 0.8rem;
}

.watchers {
   margin-top: 14px;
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

.kick-confirm {
   margin-left: auto;
   display: flex;
   gap: 14px;
   font-size: 0.9rem;
}

.profile-line {
   margin: 0;
   font-size: 0.85rem;
   text-align: right;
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

.settings {
   margin-top: 16px;
   padding-top: 14px;
   border-top: 1px solid var(--c-line);
   display: flex;
   flex-direction: column;
   gap: 12px;
}

.settings p {
   margin: 0;
}

.settings-title {
   margin: 0;
   font-size: 1rem;
   color: var(--c-muted);
}

.check {
   display: flex;
   align-items: center;
   gap: 10px;
   min-height: 44px;
   font-weight: 600;
   cursor: pointer;
}

.check input {
   width: 22px;
   height: 22px;
   accent-color: var(--c-accent);
}

.stake-field .input {
   max-width: 160px;
}

.small-hint {
   margin: 6px 0 0;
   font-size: 0.85rem;
}

.seg {
   display: grid;
   grid-template-columns: 1fr 1fr;
   gap: 6px;
}

.seg-btn {
   min-height: 48px;
   padding: 6px 10px;
   border-radius: 12px;
   border: 1px solid var(--c-line-strong);
   background: var(--c-surface);
   color: var(--c-text);
   font: inherit;
   font-size: 0.9rem;
   font-weight: 600;
   cursor: pointer;
}

.seg-btn.on {
   background: var(--c-accent-bg);
   border-color: var(--c-accent);
   color: var(--c-accent-soft);
}

.seg-btn:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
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

.start-row {
   display: flex;
   gap: 10px;
   margin-top: 14px;
}

.start-row .btn {
   flex: 1;
}

.ready-btn.on {
   background: var(--c-success-bg);
   border-color: var(--c-success-line);
   color: var(--c-success);
}

.tag.ready {
   background: var(--c-success-bg);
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
   border-radius: 22px;
   background: var(--c-panel);
   border: 1px solid var(--c-accent-line);
   box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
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

.eyebrow {
   margin: 0 0 2px;
}

.code {
   font-size: 2.4rem;
   letter-spacing: 0.15em;
}

.name-form {
   display: flex;
   flex-direction: column;
   gap: 16px;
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
   font-size: 1.2rem;
}

.seats {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 6px;
}

.seat {
   display: flex;
   align-items: center;
   gap: 10px;
   min-height: 52px;
   padding: 0 14px;
   border-radius: 14px;
   background: var(--c-inset);
}

.seat.me {
   box-shadow: inset 0 0 0 1px var(--c-accent-line);
}

.seat.empty {
   background: transparent;
   border: 1px dashed var(--c-line);
   color: var(--c-faint);
}

.seat-name {
   font-size: 1.1rem;
   font-weight: 600;
}

.seat.empty .seat-name {
   font-weight: 500;
   font-size: 0.95rem;
}

.dot {
   width: 10px;
   height: 10px;
   border-radius: 50%;
   background: var(--c-line-strong);
   flex-shrink: 0;
}

.dot.on {
   background: var(--c-success);
}

.tag {
   font-size: 0.75rem;
   font-weight: 600;
   padding: 2px 8px;
   border-radius: 999px;
   background: var(--c-surface-2);
   color: var(--c-muted);
}

.tag.bot {
   background: #1d2a36;
   color: #8ec5ff;
}

.add-bot {
   color: var(--c-accent-soft);
}

.tag.host {
   background: var(--c-accent-bg);
   color: var(--c-accent-soft);
}

.hint {
   margin: 14px 0 0;
   font-size: 0.9rem;
}
</style>
