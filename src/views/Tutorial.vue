<script setup>
import { ref, computed } from 'vue';
import { SUIT_SYMBOLS } from '@shared/cards.js';
import PlayingCard from '@/components/PlayingCard.vue';
import SuitIcon from '@/components/SuitIcon.vue';

// La guida per imparare a giocare: una pagina sola, passi numerati, parole semplici, esempi con le carte vere.
// Le regole sono quelle di REGOLE.md (il motore le applica tutte).

const c = (value, suit) => ({ value, suit });
const sym = (suit) => SUIT_SYMBOLS[suit];

// ---- illustrazione: i giocatori intorno al tavolo (come nel gioco: tu in basso, gli altri in senso antiorario) ----
const seatNames = ['Anna', 'Bruno', 'Carla', 'Dario', 'Elena'];
const DEALER = 4; // Elena dà le carte: comincia Anna
const seatStyle = (k) => {
   const angle = Math.PI / 2 - (k * 2 * Math.PI) / seatNames.length;
   return { left: `${50 + Math.cos(angle) * 38}%`, top: `${50 + Math.sin(angle) * 34}%` };
};

// ---- illustrazione: le 14 mani ----
const rounds = [7, 6, 5, 4, 3, 2, 1, 1, 2, 3, 4, 5, 6, 7];

// ---- illustrazione: le carte dalla più bassa alla più alta ----
const order = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

// ---- illustrazione: una presa di esempio ----
const demoTrick = [
   { who: 'Anna', card: c('2', 'C') },
   { who: 'Bruno', card: c('K', 'C') },
   { who: 'Carla', card: c('5', 'S') },
   { who: 'Dario', card: c('A', 'H') },
];

// ---- illustrazione: i punti ----
const scoreExamples = [
   { said: 2, made: 2, points: 12, ok: true, text: '10 + 2 dichiarate' },
   { said: 0, made: 0, points: 10, ok: true, text: '10 + 0 dichiarate' },
   { said: 3, made: 2, points: 2, ok: false, text: '1 punto per ogni presa fatta' },
   { said: 1, made: 3, points: 3, ok: false, text: '1 punto per ogni presa fatta' },
];

// ---- "Prova tu": chi vince la presa? ----
const quizzes = [
   {
      trump: 'S',
      plays: [
         { who: 'Anna', card: c('2', 'C') },
         { who: 'Bruno', card: c('K', 'C') },
         { who: 'Carla', card: c('5', 'S') },
         { who: 'Dario', card: c('A', 'H') },
      ],
      winner: 2,
      why: 'Carla ha giocato una briscola (picche). Una briscola batte tutto, anche il K e l’asso degli altri semi.',
   },
   {
      trump: 'H',
      plays: [
         { who: 'Anna', card: c('7', 'D') },
         { who: 'Bruno', card: c('J', 'D') },
         { who: 'Carla', card: c('A', 'C') },
         { who: 'Dario', card: c('3', 'D') },
      ],
      winner: 1,
      why: 'Nessuno ha giocato briscola (cuori). Conta il seme della prima carta: quadri. Tra i quadri il J è il più alto. L’asso di fiori non conta: è di un altro seme.',
   },
   {
      trump: 'C',
      plays: [
         { who: 'Anna', card: c('9', 'H') },
         { who: 'Bruno', card: c('4', 'C') },
         { who: 'Carla', card: c('Q', 'H') },
         { who: 'Dario', card: c('8', 'C') },
      ],
      winner: 3,
      why: 'Ci sono due briscole (fiori): il 4 e l’8. Vince la briscola più alta, cioè l’8.',
   },
];
const quizIndex = ref(0);
const picked = ref(null);
const quiz = computed(() => quizzes[quizIndex.value]);
const answered = computed(() => picked.value !== null);
const correct = computed(() => picked.value === quiz.value.winner);
const pick = (i) => {
   if (!answered.value) picked.value = i;
};
const nextQuiz = () => {
   quizIndex.value = (quizIndex.value + 1) % quizzes.length;
   picked.value = null;
};
</script>

<template>
   <main class="tutorial">
      <header class="head">
         <router-link to="/" class="back link">← Torna all'inizio</router-link>
         <h1>Come si gioca a Sette</h1>
         <p class="lead">
            Una guida facile, passo dopo passo. Bastano pochi minuti: dopo la prima partita ti sembrerà semplicissimo.
         </p>
      </header>

      <!-- Il gioco in una frase -->
      <section class="box idea">
         <h2>Il gioco in una frase</h2>
         <p>
            <b>Prima indovini</b> quante “prese” farai in una mano, <b>poi giochi</b> per farne proprio quante hai
            detto. Né una di più, né una di meno!
         </p>
      </section>

      <!-- Parole da sapere -->
      <section class="box words">
         <h2>Quattro paroline da conoscere</h2>
         <dl>
            <div>
               <dt>Mano</dt>
               <dd>Un “round” del gioco: si danno le carte, si dichiara, si gioca finché le carte sono finite.</dd>
            </div>
            <div>
               <dt>Presa</dt>
               <dd>Un giro di carte: ognuno ne mette una sul tavolo e <b>uno solo</b> se le porta via.</dd>
            </div>
            <div>
               <dt>Dealer</dt>
               <dd>Chi dà le carte. A ogni mano tocca a un giocatore diverso.</dd>
            </div>
            <div>
               <dt>Briscola</dt>
               <dd>Un seme speciale, più forte di tutti gli altri. Cambia a ogni mano.</dd>
            </div>
         </dl>
         <p class="suits">
            I quattro semi:
            <span class="b"><SuitIcon suit="C" /> fiori</span>
            <span class="r"><SuitIcon suit="D" /> quadri</span>
            <span class="r"><SuitIcon suit="H" /> cuori</span>
            <span class="b"><SuitIcon suit="S" /> picche</span>
         </p>
      </section>

      <ol class="steps">
         <!-- 1 -->
         <li class="step">
            <span class="num" aria-hidden="true">1</span>
            <div class="body">
               <h2>Chi gioca e quanto dura</h2>
               <p>
                  Si gioca in <b>4, 5, 6 o 7</b> amici, ognuno dal suo telefono, tablet o computer. Ogni partita è fatta
                  di <b>14 mani</b>. Vince chi, alla fine, ha <b>più punti</b>.
               </p>
               <p>Le carte che ricevi cambiano a ogni mano: prima tante, poi sempre meno, poi di nuovo tante.</p>
               <div class="rounds" role="img" aria-label="Carte per mano: 7, 6, 5, 4, 3, 2, 1, 1, 2, 3, 4, 5, 6, 7">
                  <span v-for="(n, i) in rounds" :key="i" class="round" :class="{ low: n === 1 }">
                     <b>{{ n }}</b>
                     <small>{{ n === 1 ? 'carta' : 'carte' }}</small>
                  </span>
               </div>
               <p class="note">Nella prima mano ricevi 7 carte, nella seconda 6… nella settima e ottava solo 1!</p>
            </div>
         </li>

         <!-- 2 -->
         <li class="step">
            <span class="num" aria-hidden="true">2</span>
            <div class="body">
               <h2>Il dealer dà le carte</h2>
               <p>
                  Il <b>dealer</b> (la “D” bianca) mescola e dà le carte a tutti. A ogni mano il dealer cambia: tocca al
                  giocatore dopo, <b>sempre nello stesso verso</b>, quello contrario alle lancette dell'orologio.
               </p>
               <div class="table" role="img" aria-label="Cinque giocatori intorno a un tavolo; Elena è il dealer">
                  <div class="felt"></div>
                  <span class="turn-arrow" aria-hidden="true">↺</span>
                  <span v-for="(name, k) in seatNames" :key="name" class="seat" :style="seatStyle(k)">
                     <i v-if="k === DEALER" class="dealer-badge">D</i>
                     {{ name }}
                  </span>
               </div>
               <p class="note">
                  Qui il dealer è Elena. Dopo di lei, in quel verso, viene <b>Anna</b>: sarà la prima a dichiarare e a
                  giocare.
               </p>
            </div>
         </li>

         <!-- 3 -->
         <li class="step">
            <span class="num" aria-hidden="true">3</span>
            <div class="body">
               <h2>Si scopre la briscola</h2>
               <p>
                  Dopo aver dato le carte, il dealer gira <b>una carta del mazzo</b>. Il suo seme è la
                  <b>briscola</b> per tutta la mano. Quella carta non va a nessuno.
               </p>
               <div class="cards demo">
                  <div class="with-cap">
                     <PlayingCard :count="12" />
                     <span>mazzo</span>
                  </div>
                  <div class="with-cap">
                     <PlayingCard :card="c('9', 'C')" />
                     <span>briscola <SuitIcon suit="C" /></span>
                  </div>
               </div>
               <p class="note">
                  Qui la briscola è <b>fiori</b> <SuitIcon suit="C" />. Le carte di fiori, in questa mano, sono le più
                  forti.
               </p>
            </div>
         </li>

         <!-- 4 -->
         <li class="step">
            <span class="num" aria-hidden="true">4</span>
            <div class="body">
               <h2>Quale carta vale di più?</h2>
               <p>Dalla più piccola alla più grande:</p>
               <div class="order" role="img" aria-label="Ordine: 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K, A">
                  <span v-for="v in order" :key="v">{{ v }}</span>
               </div>
               <p class="note">
                  Il <b>2</b> è il più piccolo e l'<b>Asso (A)</b> è il più grande. J, Q e K sono il Fante, la Donna e
                  il Re.
               </p>
            </div>
         </li>

         <!-- 5 -->
         <li class="step">
            <span class="num" aria-hidden="true">5</span>
            <div class="body">
               <h2>Dichiara: quante prese farai?</h2>
               <p>
                  Guarda le tue carte e <b>indovina quante prese riuscirai a fare</b>: da 0 fino al numero di carte che
                  hai in mano. Comincia chi sta dopo il dealer e si va in giro. Nel gioco basta
                  <b>toccare un numero</b>.
               </p>
               <p>
                  <b>Regola speciale per il dealer:</b> dichiara per ultimo e c'è un numero che <b>non può dire</b>,
                  cioè quello che farebbe diventare il totale delle prese dichiarate
                  <b>uguale alle carte della mano</b>. Così qualcuno, per forza, sbaglierà!
               </p>
               <div
                  class="bids"
                  role="img"
                  aria-label="Esempio con 3 carte: Anna 1, Bruno 1, Carla 0, il dealer non può dire 1"
               >
                  <span class="bid"><i>1</i><small>Anna</small></span>
                  <span class="bid"><i>1</i><small>Bruno</small></span>
                  <span class="bid"><i>0</i><small>Carla</small></span>
                  <span class="bid no"><i>1</i><small>Dealer</small></span>
               </div>
               <p class="note">
                  Esempio con 3 carte a testa: Anna dice 1, Bruno 1, Carla 0. Il dealer <b>non può dire 1</b>, perché 1
                  + 1 + 0 + 1 = 3, proprio le carte della mano. Può dire 0, 2 o 3.
               </p>
            </div>
         </li>

         <!-- 6 -->
         <li class="step">
            <span class="num" aria-hidden="true">6</span>
            <div class="body">
               <h2>Si gioca: una carta a testa</h2>
               <p>
                  Chi sta dopo il dealer <b>apre la prima presa</b>: mette una carta sul tavolo. Poi, a turno, tutti
                  giocano una carta.
               </p>
               <div class="rule">
                  <b>La regola più importante:</b> se hai una carta dello <b>stesso seme</b> di quella messa per prima,
                  <b>devi</b> giocarla.
               </div>
               <div class="rule soft">
                  Se non ce l'hai, puoi giocare <b>qualsiasi carta</b>, anche una briscola per vincere la presa.
               </div>
               <p class="note">
                  Nel gioco le carte che non puoi giocare sono <b>grigie</b> e non si toccano: così non sbagli mai.
               </p>
            </div>
         </li>

         <!-- 7 -->
         <li class="step">
            <span class="num" aria-hidden="true">7</span>
            <div class="body">
               <h2>Chi vince la presa?</h2>
               <p>Quando tutti hanno giocato, guarda le carte sul tavolo:</p>
               <ol class="who">
                  <li><b>C'è almeno una briscola?</b> Vince la <b>briscola più alta</b>.</li>
                  <li>
                     <b>Nessuna briscola?</b> Vince la carta <b>più alta</b> dello stesso seme della <b>prima carta</b>.
                     Le carte di altri semi non contano niente.
                  </li>
               </ol>
               <p class="example-title">Esempio, la briscola è picche <SuitIcon suit="S" />:</p>
               <div class="cards trick">
                  <div v-for="(p, i) in demoTrick" :key="p.who" class="with-cap" :class="{ win: i === 2 }">
                     <PlayingCard :card="p.card" :glow="i === 2" />
                     <span>{{ p.who }}</span>
                  </div>
               </div>
               <p class="note">
                  Anna ha aperto con il 2 di fiori. Carla non aveva fiori e ha giocato una <b>briscola</b>: il 5 di
                  picche. <b>Carla vince!</b> L'asso di cuori di Dario non basta: è di un altro seme.
               </p>
            </div>
         </li>

         <!-- 8 -->
         <li class="step">
            <span class="num" aria-hidden="true">8</span>
            <div class="body">
               <h2>Chi vince, ricomincia</h2>
               <p>
                  Chi ha preso, <b>si porta via le carte</b> (nel gioco tocca “Raccogli carte”) e
                  <b>apre la presa dopo</b>. Si va avanti finché le carte in mano sono finite.
               </p>
               <p>Poi c'è un riepilogo dei punti, si cambia dealer e comincia la mano successiva.</p>
            </div>
         </li>

         <!-- 9 -->
         <li class="step">
            <span class="num" aria-hidden="true">9</span>
            <div class="body">
               <h2>I punti</h2>
               <p>A fine mano si controlla: hai fatto <b>esattamente</b> le prese che avevi dichiarato?</p>
               <div class="rule good"><b>Sì!</b> Prendi <b>10 punti + le prese che avevi detto</b>.</div>
               <div class="rule bad"><b>No.</b> Prendi <b>1 punto per ogni presa che hai fatto</b>.</div>
               <ul class="scores">
                  <li v-for="(s, i) in scoreExamples" :key="i" :class="{ ok: s.ok }">
                     <span class="said"
                        >Dico <b>{{ s.said }}</b></span
                     >
                     <span class="made"
                        >faccio <b>{{ s.made }}</b></span
                     >
                     <span class="pts">{{ s.ok ? '✓' : '✗' }} {{ s.points }} punti</span>
                     <small>{{ s.text }}</small>
                  </li>
               </ul>
               <p class="note">
                  Dichiarare <b>0</b> è una scelta furba: se non fai nessuna presa, prendi comunque 10 punti!
               </p>
            </div>
         </li>

         <!-- 10 -->
         <li class="step">
            <span class="num" aria-hidden="true">10</span>
            <div class="body">
               <h2>Chi vince la partita?</h2>
               <p>
                  Dopo la 14ª mano si sommano i punti. Vince chi ne ha <b>di più</b>. Se due giocatori hanno lo stesso
                  punteggio, <b>vincono insieme</b>.
               </p>
            </div>
         </li>
      </ol>

      <!-- Prova tu -->
      <section class="box quiz" aria-labelledby="quiz-title">
         <h2 id="quiz-title">Prova tu: chi vince la presa?</h2>
         <p>
            La briscola è
            <b :class="quiz.trump === 'H' || quiz.trump === 'D' ? 'r' : 'b'"><SuitIcon :suit="quiz.trump" /></b>. Anna
            ha aperto. <b>Tocca la carta che vince.</b>
         </p>
         <div class="cards quiz-cards">
            <button
               v-for="(p, i) in quiz.plays"
               :key="quizIndex + p.who"
               type="button"
               class="pick"
               :class="{
                  right: answered && i === quiz.winner,
                  wrong: answered && picked === i && i !== quiz.winner,
               }"
               :disabled="answered"
               :aria-label="`${p.who}: ${p.card.value} ${sym(p.card.suit)}`"
               @click="pick(i)"
            >
               <PlayingCard :card="p.card" />
               <span>{{ p.who }}</span>
            </button>
         </div>
         <div v-if="answered" class="answer" :class="{ yes: correct }" role="status">
            <b>{{ correct ? 'Bravo, esatto! 🎉' : 'Quasi! Ecco perché:' }}</b>
            <p>
               <template v-if="!correct">Vince {{ quiz.plays[quiz.winner].who }}. </template>{{ quiz.why }}
            </p>
            <button type="button" class="btn" @click="nextQuiz">Un altro esempio</button>
         </div>
      </section>

      <!-- Come si fa qui -->
      <section class="box here">
         <h2>E su questo sito?</h2>
         <ol>
            <li>
               Chi organizza crea la stanza e manda il <b>link</b> agli amici. Basta aprirlo e scrivere il proprio nome.
            </li>
            <li>Quando ci sono almeno 4 giocatori, chi ha creato la stanza preme <b>Avvia la partita</b>.</li>
            <li>
               Al tavolo si pesca una carta a testa: <b>la più alta è il dealer</b>. Chi organizza può anche cambiare i
               posti.
            </li>
            <li>Il dealer tocca <b>Distribuisci le carte</b>. Le carte arrivano da sole.</li>
            <li>Quando compare <b>“Tocca a te”</b>, tocca un numero per dichiarare o una carta per giocarla.</li>
            <li>
               Ti scappa un errore? Finché il giocatore dopo di te non ha dichiarato, puoi cambiare la dichiarazione.
            </li>
            <li>Chi vince la presa tocca <b>Raccogli carte</b>. Il computer conta i punti per te!</li>
         </ol>
         <p class="note">Mentre giocate potete parlare in chiamata con WhatsApp o Discord.</p>
      </section>

      <footer class="end">
         <router-link to="/" class="btn btn-primary btn-lg">Ho capito: si gioca!</router-link>
      </footer>
   </main>
</template>

<style scoped>
.tutorial {
   flex: 1;
   width: 100%;
   max-width: 680px;
   margin: 0 auto;
   padding: 20px 16px 48px;
   display: flex;
   flex-direction: column;
   gap: 18px;
}

.head {
   display: flex;
   flex-direction: column;
   gap: 8px;
}

.back {
   align-self: flex-start;
   font-size: 0.95rem;
}

h1 {
   margin: 4px 0 0;
   font-size: clamp(1.8rem, 6vw, 2.4rem);
}

h2 {
   margin: 0 0 8px;
   font-size: 1.25rem;
}

p {
   margin: 0 0 10px;
   font-size: 1.05rem;
   line-height: 1.55;
}

.lead {
   color: var(--c-muted);
}

.note {
   color: var(--c-muted);
   font-size: 0.98rem;
}

.box {
   padding: 18px;
   border-radius: 20px;
   background: var(--c-panel);
   border: 1px solid var(--c-line);
}

.idea {
   border-color: var(--c-accent-line);
   background: var(--c-accent-bg);
}

.idea p {
   margin: 0;
   font-size: 1.15rem;
}

.words dl {
   display: grid;
   gap: 10px;
   margin: 0 0 12px;
}

.words dt {
   font-weight: 700;
   color: var(--c-accent);
}

.words dd {
   margin: 0;
   line-height: 1.45;
}

.suits {
   display: flex;
   flex-wrap: wrap;
   gap: 6px 16px;
   align-items: center;
   margin: 0;
   font-size: 1rem;
}

.suits .b,
.suits .r {
   padding: 3px 10px;
   border-radius: 10px;
   background: #fffdf9;
   color: #1b1d22;
   font-weight: 700;
}

.suits .r,
.r {
   color: #cf3333;
}

/* ---------- passi ---------- */

.steps {
   list-style: none;
   margin: 0;
   padding: 0;
   display: flex;
   flex-direction: column;
   gap: 14px;
}

.step {
   display: grid;
   grid-template-columns: auto minmax(0, 1fr);
   gap: 14px;
   padding: 18px 16px;
   border-radius: 20px;
   background: var(--c-panel);
   border: 1px solid var(--c-line);
}

.num {
   display: grid;
   place-items: center;
   width: 44px;
   height: 44px;
   border-radius: 50%;
   background: var(--c-accent);
   color: var(--c-accent-ink);
   font-size: 1.25rem;
   font-weight: 800;
}

.body {
   min-width: 0;
}

/* ---------- illustrazioni ---------- */

.rounds {
   display: flex;
   flex-wrap: wrap;
   gap: 6px;
   margin: 4px 0 10px;
}

.round {
   display: flex;
   flex-direction: column;
   align-items: center;
   min-width: 44px;
   padding: 6px 4px;
   border-radius: 12px;
   background: var(--c-surface-2);
}

.round b {
   font-size: 1.3rem;
   line-height: 1.1;
}

.round small {
   font-size: 0.68rem;
   color: var(--c-muted);
}

.round.low {
   background: var(--c-accent-bg);
   border: 1px solid var(--c-accent-line);
}

.table {
   position: relative;
   width: min(100%, 420px);
   aspect-ratio: 16 / 11;
   margin: 6px 0 12px;
}

.felt {
   position: absolute;
   inset: 12% 8%;
   border-radius: 999px;
   background: radial-gradient(ellipse at 50% 42%, #23704a 0%, #1a5a3b 60%, #134430 100%);
   border: 6px solid #3a2417;
}

.turn-arrow {
   position: absolute;
   inset: 0;
   display: grid;
   place-items: center;
   font-size: 3rem;
   color: rgba(255, 255, 255, 0.55);
}

.seat {
   position: absolute;
   transform: translate(-50%, -50%);
   padding: 5px 12px;
   border-radius: 12px;
   background: var(--c-surface);
   border: 1px solid var(--c-line-strong);
   font-weight: 700;
   font-size: 0.95rem;
   white-space: nowrap;
}

.dealer-badge {
   display: inline-grid;
   place-items: center;
   width: 1.4em;
   height: 1.4em;
   margin-right: 4px;
   border-radius: 50%;
   background: #fffdf9;
   color: #1b1d22;
   font-style: normal;
   font-size: 0.8em;
}

.cards {
   --cw: 54px;
   display: flex;
   flex-wrap: wrap;
   gap: 10px 14px;
   margin: 6px 0 12px;
}

.with-cap {
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 6px;
   font-size: 0.9rem;
   color: var(--c-muted);
}

.with-cap.win {
   color: var(--c-accent);
   font-weight: 700;
}

.order {
   display: flex;
   flex-wrap: wrap;
   gap: 5px;
   margin: 4px 0 10px;
}

.order span {
   display: grid;
   place-items: center;
   min-width: 38px;
   height: 44px;
   padding: 0 4px;
   border-radius: 10px;
   background: #fffdf9;
   color: #1b1d22;
   font-weight: 800;
   font-size: 1.05rem;
}

.order span:first-child,
.order span:last-child {
   outline: 3px solid var(--c-accent);
}

.bids {
   display: flex;
   flex-wrap: wrap;
   gap: 12px;
   margin: 6px 0 12px;
}

.bid {
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 4px;
}

.bid i {
   display: grid;
   place-items: center;
   width: 46px;
   height: 46px;
   border-radius: 50%;
   background: var(--c-accent);
   color: var(--c-accent-ink);
   font-style: normal;
   font-size: 1.4rem;
   font-weight: 800;
}

.bid small {
   color: var(--c-muted);
}

.bid.no i {
   background: transparent;
   color: var(--c-danger);
   border: 3px dashed var(--c-danger);
}

.rule {
   margin: 6px 0;
   padding: 12px 14px;
   border-radius: 14px;
   background: var(--c-accent-bg);
   border: 1px solid var(--c-accent-line);
   line-height: 1.5;
}

.rule.soft {
   background: var(--c-surface-2);
   border-color: var(--c-line);
}

.rule.good {
   background: rgba(60, 200, 120, 0.12);
   border-color: rgba(60, 200, 120, 0.45);
}

.rule.bad {
   background: rgba(255, 90, 90, 0.1);
   border-color: var(--c-danger-line);
}

.who {
   margin: 4px 0 10px;
   padding-left: 22px;
   line-height: 1.55;
}

.who li {
   margin-bottom: 6px;
}

.example-title {
   margin-bottom: 4px;
   font-weight: 700;
}

.scores {
   list-style: none;
   margin: 10px 0;
   padding: 0;
   display: grid;
   gap: 8px;
}

.scores li {
   display: grid;
   grid-template-columns: auto auto 1fr;
   gap: 4px 12px;
   align-items: baseline;
   padding: 10px 12px;
   border-radius: 12px;
   background: var(--c-surface-2);
   border-left: 4px solid var(--c-danger);
}

.scores li.ok {
   border-left-color: var(--c-success);
}

.scores .pts {
   justify-self: end;
   font-weight: 800;
}

.scores small {
   grid-column: 1 / -1;
   color: var(--c-muted);
}

/* ---------- prova tu ---------- */

.quiz {
   border-color: var(--c-accent-line);
}

.quiz-cards {
   --cw: 52px;
   gap: 8px;
}

.pick {
   display: flex;
   flex-direction: column;
   align-items: center;
   gap: 6px;
   padding: 6px 4px;
   border: 3px solid transparent;
   border-radius: 16px;
   background: var(--c-surface-2);
   color: var(--c-text);
   font: inherit;
   font-size: 0.95rem;
   cursor: pointer;
}

.pick:hover:not(:disabled) {
   border-color: var(--c-accent-line);
}

.pick:focus-visible {
   outline: none;
   box-shadow: 0 0 0 4px var(--c-focus);
}

.pick:disabled {
   cursor: default;
}

.pick.right {
   border-color: var(--c-success);
   background: rgba(60, 200, 120, 0.15);
}

.pick.wrong {
   border-color: var(--c-danger);
   background: rgba(255, 90, 90, 0.12);
}

.answer {
   margin-top: 6px;
   padding: 14px;
   border-radius: 14px;
   background: rgba(255, 90, 90, 0.1);
   border: 1px solid var(--c-danger-line);
}

.answer.yes {
   background: rgba(60, 200, 120, 0.12);
   border-color: rgba(60, 200, 120, 0.45);
}

.answer b {
   display: block;
   margin-bottom: 4px;
   font-size: 1.1rem;
}

/* ---------- su questo sito ---------- */

.here ol {
   margin: 4px 0 10px;
   padding-left: 22px;
   line-height: 1.55;
   font-size: 1.05rem;
}

.here li {
   margin-bottom: 8px;
}

.end {
   display: flex;
   justify-content: center;
   padding-top: 8px;
}

@media (max-width: 520px) {
   .step {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
   }

   .num {
      width: 38px;
      height: 38px;
      font-size: 1.1rem;
   }
}
</style>
