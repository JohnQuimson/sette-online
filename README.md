# Sette online

Gioca a **Sette** con i tuoi amici, ognuno da casa sua: crei una stanza, mandi il link ed entrate.

- Regolamento: [REGOLE.md](REGOLE.md)
- Il segnapunti per giocare con le carte vere è un progetto separato: `sette-game`.

## Avvio in locale

```bash
npm install
npm run dev
```

Apri http://localhost:5173 e crea una stanza.
Per provare con più giocatori sullo stesso PC, apri il link della stanza in finestre in incognito
o in browser diversi: ogni browser è un giocatore diverso.

### Con altri dispositivi sulla stessa Wi-Fi

```bash
npm run dev:lan
```

Sugli altri dispositivi apri `http://<IP-del-PC>:5173` (Vite lo stampa come "Network").
Se Windows chiede il permesso del firewall per Node, consenti le reti private.

### Con amici fuori casa (senza pubblicare)

Con `npm run dev` avviato, in un altro terminale:

```bash
cloudflared tunnel --url http://localhost:5173
```

Stampa un indirizzo `https://….trycloudflare.com` da mandare agli amici. Funziona finché il PC resta acceso.
Installazione una tantum: `winget install --id Cloudflare.cloudflared`.

## Test

```bash
npm test
```

## Pubblicazione (Cloudflare, gratis)

La prima volta:

```bash
npx wrangler login
```

Poi, a ogni nuova versione:

```bash
npm run deploy
```

L'app è raggiungibile all'indirizzo `https://sette-online.<tuo-account>.workers.dev`.

## Struttura

| Cartella   | Contenuto                                                                 |
| ---------- | ------------------------------------------------------------------------- |
| `src/`     | App Vue: home, stanza, tema                                               |
| `server/`  | Worker Cloudflare e stanza di gioco (Durable Object)                      |
| `shared/`  | Regole del gioco e protocollo dei messaggi, usati da app e server; i test |
| `scripts/` | Piccoli script di supporto                                                |
