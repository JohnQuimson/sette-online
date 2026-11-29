// wrangler dev serve i file statici da ./dist: in sviluppo basta che la cartella esista
// (l'app la serve Vite sulla porta 5173, wrangler fa solo da server delle stanze).
import { mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
