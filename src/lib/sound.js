// Suoni del tavolo, generati al volo con Web Audio: niente file da scaricare.
// I browser (iPad compreso) accendono l'audio solo dopo un tocco: basta un tocco qualsiasi sulla pagina.

const KEY = 'sette-sound';
let ctx = null;
let muted = false;
try {
   muted = localStorage.getItem(KEY) === 'off';
} catch {
   // archiviazione non disponibile: suono acceso per questa sessione
}

function context() {
   if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
   }
   if (ctx.state === 'suspended') ctx.resume().catch(() => {});
   return ctx;
}

// Al primo tocco/tasto sulla pagina si "sblocca" l'audio, così i suoni dopo partono anche se non toccati da noi
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => context(), { once: true });

let noiseBuffer = null;
function noise(c) {
   if (!noiseBuffer) {
      noiseBuffer = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
   }
   return noiseBuffer;
}

/** Un breve fruscio filtrato: il "fruscio" di una carta sul panno. */
function burst({ at = 0, duration = 0.06, freq = 2000, q = 1, gain = 0.2, type = 'bandpass', thump = 0 }) {
   if (muted) return;
   const c = context();
   if (!c || c.state !== 'running') return;
   const t = c.currentTime + at;

   const src = c.createBufferSource();
   src.buffer = noise(c);
   src.loop = true;
   const filter = c.createBiquadFilter();
   filter.type = type;
   filter.frequency.value = freq;
   filter.Q.value = q;
   const amp = c.createGain();
   amp.gain.setValueAtTime(0.0001, t);
   amp.gain.exponentialRampToValueAtTime(gain, t + 0.006);
   amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
   src.connect(filter).connect(amp).connect(c.destination);
   src.start(t, Math.random() * 0.5);
   src.stop(t + duration + 0.02);

   if (thump) {
      // un colpetto grave: la carta che tocca il tavolo
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.frequency.setValueAtTime(thump, t);
      osc.frequency.exponentialRampToValueAtTime(thump * 0.5, t + 0.05);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain * 0.9, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.08);
   }
}

/**
 * Un rumore modellato: attacco e coda brevissimi, filtrato da una catena di filtri (ognuno può scivolare di frequenza
 * con `to`). È il mattone dei suoni "veri" delle carte: scatti, strisciate, colpetti sul panno.
 */
function noiseHit({ at = 0, attack = 0.002, decay = 0.03, gain = 0.2, filters = [] }) {
   if (muted) return;
   const c = context();
   if (!c || c.state !== 'running') return;
   const t = c.currentTime + at;
   const src = c.createBufferSource();
   src.buffer = noise(c);
   let node = src;
   for (const f of filters) {
      const filter = c.createBiquadFilter();
      filter.type = f.type;
      filter.frequency.setValueAtTime(f.freq, t);
      if (f.to) filter.frequency.exponentialRampToValueAtTime(f.to, t + attack + decay);
      filter.Q.value = f.q ?? 0.7;
      if (f.gain !== undefined) filter.gain.value = f.gain;
      node = node.connect(filter);
   }
   const amp = c.createGain();
   amp.gain.setValueAtTime(0.0001, t);
   amp.gain.exponentialRampToValueAtTime(gain, t + attack);
   amp.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
   node.connect(amp).connect(c.destination);
   src.start(t, Math.random() * 0.9);
   src.stop(t + attack + decay + 0.02);
}

const rnd = (min, max) => min + Math.random() * (max - min);

/** Lo scatto di una carta che si stacca dal pollice nel riffle: secco, brillante, cortissimo. */
function riffleClick(at, gain) {
   noiseHit({
      at,
      attack: 0.0008,
      decay: rnd(0.006, 0.012),
      gain: gain * rnd(0.7, 1.1),
      filters: [
         { type: 'highpass', freq: rnd(1400, 2200) },
         { type: 'peaking', freq: rnd(3000, 5500), q: 1.2, gain: 6 },
      ],
   });
}

/** Un riffle: le due metà del mazzo si intrecciano carta per carta, prima accelerando e poi rallentando. */
function riffle(at, duration = 0.8, cards = 46) {
   for (let i = 0; i < cards; i++) {
      const x = i / (cards - 1);
      // tempo non uniforme: più fitto nel mezzo (le carte cadono più veloci quando il pollice si scioglie)
      const when = at + duration * (x - (Math.sin(2 * Math.PI * x) / (2 * Math.PI)) * 0.55);
      const swell = 0.6 + 0.4 * Math.sin(Math.PI * x);
      riffleClick(when + rnd(-0.003, 0.003), 0.11 * swell);
   }
   // il fruscio continuo delle carte che si piegano, sotto gli scatti
   noiseHit({
      at,
      attack: duration * 0.3,
      decay: duration * 0.75,
      gain: 0.035,
      filters: [{ type: 'bandpass', freq: 2600, q: 0.5 }],
   });
}

/** Il "ponte": le carte intrecciate si ricompattano con una cascata morbida. */
function bridge(at, duration = 0.35) {
   noiseHit({
      at,
      attack: 0.05,
      decay: duration,
      gain: 0.09,
      filters: [
         { type: 'bandpass', freq: 3800, to: 1500, q: 0.6 },
         { type: 'lowpass', freq: 6000 },
      ],
   });
   for (let i = 0; i < 14; i++) riffleClick(at + 0.03 + (i / 14) * duration * 0.8, 0.035);
}

/** Il mazzo battuto sul tavolo per pareggiarlo: un colpo sordo, attutito dal panno. */
function deckTap(at, gain = 0.3) {
   noiseHit({ at, attack: 0.002, decay: 0.07, gain, filters: [{ type: 'lowpass', freq: 520, q: 0.9 }] });
   noiseHit({
      at,
      attack: 0.001,
      decay: 0.018,
      gain: gain * 0.35,
      filters: [{ type: 'bandpass', freq: 1800, q: 0.8 }],
   });
}

/** Una nota di campanello: attacco rapido e coda che sfuma. */
function bell({ at = 0, freq = 880, duration = 0.5, gain = 0.18 }) {
   if (muted) return;
   const c = context();
   if (!c || c.state !== 'running') return;
   const t = c.currentTime + at;
   // fondamentale più un'armonica leggera: suona "di metallo" senza essere stridulo
   for (const [mult, g] of [
      [1, gain],
      [2.01, gain * 0.25],
   ]) {
      const osc = c.createOscillator();
      const amp = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * mult;
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.exponentialRampToValueAtTime(g, t + 0.01);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(amp).connect(c.destination);
      osc.start(t);
      osc.stop(t + duration + 0.02);
   }
}

export const sound = {
   /** Ultimi secondi: un tic secco ogni secondo, più acuto e forte negli ultimi due. */
   tick(urgent = false) {
      bell({ freq: urgent ? 1320 : 990, duration: 0.09, gain: urgent ? 0.2 : 0.12 });
      burst({ duration: 0.03, freq: 4200, q: 1.2, gain: urgent ? 0.14 : 0.08 });
   },

   /** Tocca a te: due note che salgono, ben riconoscibili anche con la chiamata aperta. */
   yourTurn() {
      bell({ freq: 784, duration: 0.35 }); // Sol
      bell({ at: 0.14, freq: 1047, duration: 0.6 }); // Do sopra
   },

   /**
    * Una carta data a qualcuno: lo "sfrish" della carta che scivola via dal mazzo e, dopo il volo, il tocco attutito
    * sul panno. `land`: secondi tra la partenza e l'arrivo.
    */
   deal(land = 0.32) {
      noiseHit({
         attack: 0.012,
         decay: rnd(0.07, 0.1),
         gain: 0.12,
         filters: [
            { type: 'bandpass', freq: rnd(5200, 6200), to: rnd(1700, 2300), q: 0.9 },
            { type: 'highpass', freq: 900 },
         ],
      });
      noiseHit({ at: land, attack: 0.002, decay: 0.035, gain: 0.1, filters: [{ type: 'lowpass', freq: 900, q: 0.7 }] });
      noiseHit({
         at: land,
         attack: 0.001,
         decay: 0.012,
         gain: 0.04,
         filters: [{ type: 'bandpass', freq: 2600, q: 1 }],
      });
   },

   /** Una carta posata sul tavolo. */
   place() {
      burst({ duration: 0.07, freq: 1400, q: 0.7, gain: 0.22, thump: 170 });
   },

   /**
    * Il mazzo che si mescola come al tavolo: due riffle (scatti delle carte che si intrecciano), ognuno chiuso dal
    * "ponte", e alla fine il mazzo battuto due volte sul panno. Si adatta alla durata data (di solito ~2,2 s).
    */
   shuffle(seconds = 2.2) {
      const k = Math.max(0.6, seconds / 2.2);
      riffle(0, 0.75 * k);
      bridge(0.8 * k, 0.3 * k);
      riffle(1.15 * k, 0.65 * k, 40);
      bridge(1.83 * k, 0.26 * k);
      deckTap(2.12 * k);
      deckTap(2.2 * k + 0.06, 0.22);
   },

   /** I posti rimescolati dall'host: un fruscio che passa e tre note che salgono, perché se ne accorgano tutti. */
   /** Nuvoletta di un altro giocatore: un "pop" breve, che non si confonde con il "tocca a te". */
   pop() {
      bell({ freq: 520, duration: 0.08, gain: 0.1 });
      bell({ at: 0.05, freq: 880, duration: 0.12, gain: 0.08 });
   },

   seatShuffle() {
      noiseHit({
         attack: 0.18,
         decay: 0.35,
         gain: 0.08,
         filters: [{ type: 'bandpass', freq: 700, to: 3200, q: 0.8 }],
      });
      bell({ at: 0.1, freq: 659, duration: 0.25, gain: 0.12 }); // Mi
      bell({ at: 0.22, freq: 784, duration: 0.25, gain: 0.12 }); // Sol
      bell({ at: 0.34, freq: 988, duration: 0.45, gain: 0.14 }); // Si
   },

   /** Le carte della presa raccolte e portate via. */
   sweep() {
      burst({ duration: 0.4, freq: 900, q: 0.5, gain: 0.16, type: 'lowpass' });
      burst({ at: 0.08, duration: 0.3, freq: 2600, q: 0.6, gain: 0.08 });
   },

   get muted() {
      return muted;
   },

   setMuted(value) {
      muted = value;
      try {
         localStorage.setItem(KEY, value ? 'off' : 'on');
      } catch {
         // pazienza: vale solo per questa sessione
      }
   },
};
