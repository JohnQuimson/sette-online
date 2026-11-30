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

   /** Una carta data a qualcuno. */
   deal() {
      burst({ duration: 0.05, freq: 3200 + Math.random() * 800, q: 0.8, gain: 0.14 });
   },

   /** Una carta posata sul tavolo. */
   place() {
      burst({ duration: 0.07, freq: 1400, q: 0.7, gain: 0.22, thump: 170 });
   },

   /** Il mazzo che si mescola (circa 2 secondi di fruscii). */
   shuffle(seconds = 2.2) {
      const steps = Math.round(seconds / 0.09);
      for (let i = 0; i < steps; i++) {
         const swell = Math.sin((i / steps) * Math.PI); // parte piano, cresce, finisce piano
         burst({
            at: i * 0.09 + Math.random() * 0.02,
            duration: 0.07,
            freq: 1800 + Math.random() * 2200,
            q: 0.6,
            gain: 0.05 + 0.13 * swell,
         });
      }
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
