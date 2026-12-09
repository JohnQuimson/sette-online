// Disegna l'icona dell'app (proposta B del mockup: il 7 di picche e il 7 di cuori a ventaglio sul panno verde)
// e la salva in tutte le misure che servono alla PWA. Si lancia a mano quando cambia il disegno:
//    node scripts/make-icons.mjs
// I file finiscono in public/ (Vite li copia in dist/ così come sono).
import { mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const HEART = 'M50 92C22 68 4 50 4 31C4 15 15 6 28 6c10 0 18 6 22 15c4-9 12-15 22-15c13 0 24 9 24 25c0 19-18 37-46 61z';
const SPADE =
   'M50 4C62 24 96 40 96 63c0 13-10 22-22 22c-9 0-16-4-20-11c1 10 5 17 13 22H33c8-5 12-12 13-22c-4 7-11 11-20 11C14 85 4 76 4 63C4 40 38 24 50 4z';
// un 7 con le grazie, disegnato in un riquadro 10×13 (così non dipende dai font installati)
const SEVEN = 'M0.4 0H10V1.7L4.7 13H2.1L7.3 2.4H2.3L1.7 4.1H0.4Z';

// Una carta larga w (unità su 100), con l'angolo in alto a sinistra in (x, y), ruotata di r gradi sul suo centro
function card(x, y, w, r, suit, color) {
   const h = w * 1.4;
   const big = w * 0.55;
   const idx = w * 0.2;
   return `
   <g transform="rotate(${r} ${x + w / 2} ${y + h / 2})">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * 0.09}" fill="#fff" filter="url(#ombra)"/>
      <g fill="${color}">
         <path d="${SEVEN}" transform="translate(${x + w * 0.08} ${y + w * 0.07}) scale(${idx / 10})"/>
         <path d="${suit}" transform="translate(${x + w * 0.07} ${y + w * 0.36}) scale(${(w * 0.22) / 100})"/>
         <path d="${suit}" transform="translate(${x + w - big - w * 0.1} ${y + h - big - w * 0.12}) scale(${big / 100})"/>
      </g>
   </g>`;
}

// `rounded`: angoli arrotondati e trasparenti (icona normale, favicon); altrimenti quadrato pieno (iPhone, "maskable")
// `scale`: le carte rimpicciolite verso il centro (le icone "maskable" possono essere tagliate a cerchio)
function svg({ rounded, scale = 1 }) {
   const shape = rounded
      ? '<rect width="100" height="100" rx="22" fill="url(#panno)"/><rect width="100" height="100" rx="22" fill="url(#ombraBordo)"/>'
      : '<rect width="100" height="100" fill="url(#panno)"/><rect width="100" height="100" fill="url(#ombraBordo)"/>';
   const ring = rounded
      ? '<rect x="6" y="6" width="88" height="88" rx="17" fill="none" stroke="#fff" stroke-opacity="0.13" stroke-width="0.8"/>'
      : '';
   return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
   <defs>
      <radialGradient id="panno" cx="50%" cy="38%" r="70%">
         <stop offset="0" stop-color="#2f8a60"/><stop offset="0.55" stop-color="#1b5e40"/><stop offset="1" stop-color="#0f3a28"/>
      </radialGradient>
      <radialGradient id="ombraBordo" cx="50%" cy="50%" r="72%">
         <stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.4"/>
      </radialGradient>
      <filter id="ombra" x="-30%" y="-30%" width="160%" height="160%">
         <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#000" flood-opacity="0.45"/>
      </filter>
   </defs>
   ${shape}
   ${ring}
   <g transform="translate(${50 - 50 * scale} ${50 - 50 * scale}) scale(${scale})">
      ${card(14, 22, 42, -14, SPADE, '#111214')}
      ${card(42, 14, 42, 9, HEART, '#c8102e')}
   </g>
</svg>`;
}

function png(source, size) {
   return new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
}

mkdirSync('public/icons', { recursive: true });
const rounded = svg({ rounded: true });
const square = svg({ rounded: false });
const maskable = svg({ rounded: false, scale: 0.8 });

writeFileSync('public/favicon.svg', rounded);
writeFileSync('public/icons/icon-192.png', png(rounded, 192));
writeFileSync('public/icons/icon-512.png', png(rounded, 512));
writeFileSync('public/icons/maskable-512.png', png(maskable, 512));
writeFileSync('public/icons/apple-touch-icon.png', png(square, 180));
writeFileSync('public/icons/favicon-32.png', png(rounded, 32));
console.log('Icone salvate in public/');
