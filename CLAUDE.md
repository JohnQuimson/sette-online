# Sette online — contesto per Claude

Versione multiplayer online di **Sette**, il gioco di carte a prese che John gioca con gli amici.
Ognuno gioca dal proprio dispositivo (soprattutto iPad e telefoni), entrando in una stanza privata tramite link.
Niente account e niente ricerca di giocatori. Per parlare usano una chiamata a parte (WhatsApp/Discord).

- **Regole del gioco:** [REGOLE.md](REGOLE.md). È il riferimento unico: il motore deve rispettarle tutte.
- **Progetto fratello:** `../sette-game`, il segnapunti (Vue 3 + Pinia + Bootstrap, PWA su Vercel) usato
  con le carte vere. Da lì si copiano i pezzi utili (tabellone, punteggio, stile), senza dipendere da quel repo.
- **Vecchio tentativo:** `../sette-multiplayer` (Express + Socket.io) è archiviato. Non riprenderlo:
  mandava le carte di tutti a tutti e non gestiva i rientri.
- Lingua: John scrive in italiano. Rispondi in italiano; anche commenti e testi dell'interfaccia sono in italiano.

## Architettura

```
App Vue (src/)  ⇄  WebSocket /parties/room/<CODICE>  ⇄  Worker Cloudflare (server/) → Durable Object "Room"
```

- **Un solo Worker Cloudflare** (piano gratuito) serve sia l'app (`dist/`, come assets) sia le stanze.
  Configurazione: [wrangler.jsonc](wrangler.jsonc).
- **Ogni stanza è un Durable Object** ([server/room.js](server/room.js)), costruito con `partyserver`.
  È autoritativo: tiene lo stato completo (mazzo, mani, turni, punti), valida ogni azione e
  invia a ciascun giocatore **solo ciò che può vedere** (mai le carte degli altri, mai i token).
  Lo stato è salvato in `ctx.storage` e la stanza usa l'ibernazione.
- **Identità:** ogni dispositivo ha un token segreto casuale in localStorage ([src/lib/identity.js](src/lib/identity.js)),
  inviato come query alla connessione. Con lo stesso token si rientra al proprio posto.
- **Codice condiviso** in [shared/](shared/): regole come funzioni pure, usate da server e client
  e coperte da test (Vitest). Il protocollo dei messaggi è in [shared/protocol.js](shared/protocol.js).
- **Nessun database** per ora. In futuro, per lo storico delle partite, si può usare Cloudflare D1.

## Comandi

- Prima volta in locale: serve un file `.dev.vars` con `CREATE_PIN=1234` (il PIN per creare le stanze; non va su git).
- `npm run dev`: Vite su :5173, che inoltra `/parties` a `wrangler dev` su :8787. Apri più schede per
  simulare più giocatori. Ogni scheda condivide lo stesso token (stesso localStorage); per avere giocatori
  diversi usa finestre in incognito o profili/browser diversi.
- `npm test`: test delle regole.
- `npm run deploy`: build e pubblicazione su Cloudflare. Richiede `npx wrangler login` la prima volta.
- Stile: Prettier (`.prettierrc`: 3 spazi, apici singoli, 120 colonne). Esegui `npm run format`.

## Piano di lavoro

1. **Fase 0 · Scaffolding** ✅ — sala d'attesa funzionante: crea stanza, link da condividere,
   giocatori online, rientro con lo stesso posto, tema chiaro/scuro.
2. **Fase 1 · Regole in codice** ✅ — [shared/rules.js](shared/rules.js), testate in
   [shared/rules.test.js](shared/rules.test.js): posti e dealer, mescolare e distribuire con la briscola scoperta,
   dichiarazioni con il vincolo del dealer, carte giocabili, vincitore della presa, punteggio e classifica.
3. **Fase 2 · Prototipo giocabile** ✅ — macchina a stati pura in [shared/game.js](shared/game.js)
   (`startGame`, `applyAction`, `viewFor`), testata in [shared/game.test.js](shared/game.test.js) con partite complete
   da 4 a 7 giocatori. Collegata a [server/room.js](server/room.js): l'host avvia (minimo 4), il server manda a
   ciascuno solo la sua vista. Interfaccia minima in [src/components/Game.vue](src/components/Game.vue):
   dichiarazioni con un tocco, carte da toccare, tabellone. Provata con 4 client reali su `wrangler dev`.
   Il motore gioca già tutte le 14 mani e la classifica; la Fase 3 è soprattutto collaudo e rifinitura.
   **Dopo il primo collaudo di John** (30/11): tavolo da poker visto dall'alto
   ([PokerTable.vue](src/components/PokerTable.vue): io in basso, gli altri in senso antiorario, briscola e mazzo al centro,
   carta giocata davanti a chi l'ha giocata, alone sulla carta che sta vincendo, ★ su chi ha preso l'ultima presa),
   mano riordinabile a trascinamento ([Hand.vue](src/components/Hand.vue), ordine solo lato app; nessun riordino automatico, le carte restano nell'ordine in cui sono state date), presa chiusa che resta
   sul tavolo 2,5 s, barra sempre in vista con mano/carte/turno, invito solo per l'host, **timer per mossa e pausa**
   (solo l'host; il server usa un allarme del Durable Object e a scadenza gioca lui: dichiara 0 o gioca la carta
   ammessa più bassa, vedi `autoAction`). Dopo una presa il timer parte con 3 s di margine.
   **Animazioni e dealer** (30/11): ogni mano parte nella fase `dealing` (il server ha già mescolato ma nessuno vede
   carte né briscola): il dealer vede il mazzo che si mescola per 2,5 s, poi preme "Distribuisci le carte"
   (azione `deal`; a timer scaduto la dà il server). Le carte volano una a una ai giocatori e poi si scopre la briscola.
   Dopo una presa: scritta "★ X ha preso con K♥", carte raccolte verso la pila di chi ha preso (le pile restano accanto
   ai riquadri fino a fine mano). Suoni sintetizzati con Web Audio in [src/lib/sound.js](src/lib/sound.js), con
   link "Suono/Muto". Le animazioni sono solo lato app (tempi in `Game.vue`); lo stato resta quello del server.
   **Presa e dichiarazioni** (30/11): a presa completa la fase è `collecting`: le carte restano sul tavolo, la carta
   vincente è illuminata, la barra dice "★ X ha preso con K♥" e solo a chi ha vinto compare "Raccogli carte" (azione
   `collect`; a timer scaduto raccoglie il server). Le prese e i punti si assegnano al `collect`, non prima. Le
   dichiarazioni compaiono in grande accanto al nome di chi le ha fatte e spariscono ~1,6 s dopo l'ultima.
   Per provare da soli con più schede: apri il sito con `?g=1`, `?g=2`, … (token e nome separati per scheda).
   **Layout per PC e tablet** (30/11): la partita occupa tutto lo schermo senza scorrere. Barra in alto (codice
   stanza, mano, turno, tempo, Suono/Pausa), tavolo al centro che si adatta a larghezza e altezza, colonna a destra
   con il pulsante "Tabellone" (si apre a tutto schermo, tutte le 14 mani, Esc o ✕ per chiudere) e l'azione del
   momento (dichiarazione, distribuisci, raccogli, oppure "Le tue prese"), mano in basso con carte grandi.
   In verticale o sotto i 900px la colonna diventa una striscia sotto il tavolo. A ogni tuo turno (dichiarazione o
   carta) compare "Tocca a te" in grande con un campanello (`sound.yourTurn`). La mano si riordina trascinando o con il
   pulsantino "Ordina carte" (vedi 09/12). Tolto il tema chiaro.
   **Telefono** (30/11): si gioca bene in **orizzontale**. Lì la barra in alto sparisce: turno, tempo e link vanno in
   testa alla colonna destra (che va dall'alto in fondo), il tavolo prende tutta l'altezza e si allunga (container
   query in `PokerTable.vue`: più è largo e basso lo spazio, più il tavolo è allungato e le carte giocate si spostano
   verso i giocatori), la mano sta sotto il tavolo. In verticale resta usabile, con un suggerimento chiudibile
   "Gira il telefono". Link "Schermo intero" dove il browser lo permette (Android, PC; non Safari su iPhone, dove
   conviene aggiungere il sito alla schermata Home: c'è `apple-mobile-web-app-capable` in `index.html`).
   **Annulla, tempo e tavolo** (30/11): l'host ha il link "Annulla partita" (con finestra di conferma nell'app);
   il server (`C.CANCEL`) torna alla sala d'attesa con gli stessi giocatori e impostazioni e avvisa tutti
   (`S.CANCELLED`). A fine partita l'host ha "Nuova partita" (stesso messaggio). Il tempo rimasto sta accanto al
   turno; negli ultimi 5 secondi, a chi deve muovere: aura rossa intorno alla pagina, numero grande al centro del
   tavolo e un tic al secondo (`sound.tick`). In alto a sinistra del tavolo la carta più bassa del mazzo (dipende dai
   giocatori, `getCardsToRemove`). Tavolo a forma di tavolo da poker (stadio con bordo imbottito e riga interna).
   La mano sta sotto il tavolo, centrata rispetto a lui. "Schermo intero" solo su touch.
   **Riepilogo, classifica finale, espulsioni e profili** (30/11): a fine mano compare il riepilogo
   ([HandSummary.vue](src/components/HandSummary.vue): dichiarate/prese/✓✗, punti della mano, totale, posti guadagnati o
   persi) e il dealer mescola solo dopo "Continua" (il server dà al dealer 9 s in più, `SUMMARY_GRACE_MS`). A fine
   partita [FinalResults.vue](src/components/FinalResults.vue): podio, riconoscimenti, classifica con statistiche e grafico
   dei punti per mano (colori validati con il validatore dataviz, un colore per posto). Le statistiche sono funzioni pure in
   [shared/stats.js](shared/stats.js), testate. L'host può **espellere** (`C.KICK`): in sala d'attesa il posto si libera e i
   posti si rinumerano (il server rimanda `welcome` a tutti); a partita iniziata il posto resta e gioca un **bot**
   (`player.bot`: muove da solo dopo 1,3 s con `autoAction`; i bot spariscono quando l'host annulla). L'espulso viene
   **solo fatto uscire, nessun divieto** (modifica 01/12): dal link può rientrare; in sala d'attesa come ultimo arrivato, a mano
   iniziata riprende il suo posto dal bot (`onConnect`: `player.bot = false`); in app il pannello "Sei stato fatto uscire" ha il
   pulsante "Rientra". Non esiste più `state.banned`. **Profili con PIN**: opzionali (si può sempre entrare da ospite). Un profilo è
   un Durable Object `Profile` ([server/profile.js](server/profile.js), API `/api/profile/register|login` in
   [server/index.js](server/index.js)) con nome, impronta PBKDF2 del PIN (4–6 cifre) e **token**: accedendo da un altro
   dispositivo si riceve lo stesso token, quindi si rientra allo stesso posto (le stanze non sanno nulla dei profili).
   5 PIN sbagliati bloccano il profilo (1 min, poi raddoppia fino a 1 h). Il PIN non si può recuperare. Lato app:
   [JoinForm.vue](src/components/JoinForm.vue) (Ospite / Accedi / Registrati), [src/lib/profile.js](src/lib/profile.js).
   **Dealer estratto, cambio dichiarazione, bordo** (30/11): il dealer della prima mano si estrae **al tavolo** (vedi
   "Tavolo prima della partita" sotto; la prima versione lo faceva in sala d'attesa, ora non più). Chi ha appena dichiarato può **cambiare la dichiarazione** finché il giocatore dopo non ha
   dichiarato (`changeableBidder`, `view.canChangeBid`; il dealer non può, la sua chiude le dichiarazioni; un cambio non
   ricarica il tempo di chi deve dichiarare). In alto: "N prese" della mano e, in dichiarazione, "dichiarate X su N".
   Quando tocca a te compare un bordo arancione intorno alla pagina (`.turn-aura`); negli ultimi 5 s resta l'aura rossa e il
   ticchettio, ma **non** più il numero grande sul tavolo (il tempo si legge solo accanto al turno).
   **Spettatori** (30/11): si entra a guardare senza giocare, in qualsiasi momento, dal link `/r/CODICE?guarda=1`
   (l'host lo copia da "Link per chi vuole guardare" in sala d'attesa o "Link per guardare" in partita) oppure da "Entra solo a
   guardare" nel modulo d'ingresso. Il client si collega con `role=spectator`; lo spettatore non ha un posto
   (`WELCOME { seat: null, spectator: true }`), non conta nei 4–7 giocatori e vive solo nello stato della connessione
   (nessun salvataggio, max `MAX_SPECTATORS` = 20). Riceve `viewFor(game, -1)`: solo ciò che è pubblico, mai le mani
   (`view.spectator`, `view.seat = -1`, `view.pov = 0` per disporre il tavolo). Non può fare nessuna azione. Se il token
   del dispositivo è già di un giocatore, rientra al suo posto anche con il link per guardare. L'host vede chi guarda
   (`lobby.spectators`, senza token), può farlo uscire (`C.KICK { spectator: id }`, senza divieto) e in sala d'attesa chi
   guardava può passare a giocare ("Voglio giocare").
   **Telefono: icona ⓘ e stanze abbandonate** (30/11): sotto i 600px di larghezza o i 540px di altezza (telefono, in
   verticale e in orizzontale) la carta più bassa e i dati secondari (codice stanza, prese in palio, passo, spettatori)
   spariscono dalla vista e stanno nella finestra aperta dall'icona ⓘ accanto a "Mano N/14" in `Game.vue` (`infoOpen`; Esc
   la chiude). Su tablet e PC restano com'erano. Una stanza **rimasta senza nessuno collegato per 6 ore**
   (`ROOM_TTL_MS` in `server/room.js`) si cancella da sola: `state.emptySince` parte quando se ne va l'ultimo
   (`onClose`) e si azzera quando qualcuno rientra (`markActive`); l'allarme del Durable Object è uno solo, `schedule()`
   sceglie la prima tra scadenza del turno e scadenza della stanza; allo scadere `expire()` fa `deleteAll()` e il codice
   può essere riusato. Stanze con qualcuno collegato non si chiudono mai.
   **Telefono, seconda passata** (30/11): nello stesso criterio (sotto i 600px di larghezza o i 540px di altezza) sparisce
   la riga del turno ("Tocca a X", "X ha preso con…"; resta il tempo, in alto accanto alle icone) e in alto stanno
   le icone ⓘ, tabellone e suono (altoparlante/barrato, a destra) al posto dei link. In dichiarazione, sotto il tabellone
   (su telefono sopra le dichiarazioni) c'è sempre "Dichiarate N su M"; a chi chiude il giro compare anche "Non puoi
   dire X" (`.bid-total`). Il bordo arancione del "tocca a te" è fisso per tutto il turno; il bagliore interno
   (`.turn-aura::after`) si vede solo all'inizio, una volta. L'aura rossa degli ultimi secondi non è cambiata.
   **Ingranaggio e carte agli spettatori** (30/11): in alto a destra restano solo due icone, l'**ingranaggio** e (solo
   l'host, a partita in corso) la **pausa**. Il menu dell'ingranaggio (`menuOpen` in `Game.vue`) ha Suono attivo/disattivato
   (icona altoparlante/barrato), Schermo intero (solo touch) e, per l'host, Link per guardare, "Espelli e spettatori" e
   Annulla partita. Su telefono suono e link non sono più in barra. **Carte agli spettatori**: di base chi guarda non vede
   nessuna mano. L'host, persona per persona (occhio accanto a ogni spettatore in "Espelli e spettatori",
   [KickDialog.vue](src/components/KickDialog.vue)), può far vedere a uno spettatore le mani di tutti: `C.SHOW_CARDS
{ spectator: id, on }`, token in `state.cardViewers` (salvato; decade con espulsione o se diventa giocatore).
   `viewFor(state, -1, { reveal: true })` aggiunge `view.hands` (la chiave non esiste per nessun altro, nemmeno per i
   giocatori; test in `game.test.js`); `sendGame` la dà solo a chi è in `cardViewers`. Lo sanno tutti: `lobby.spectators[].cards`
   e l'etichetta con l'occhio "Marco vede le carte" accanto a "Mano N/14". Lo spettatore autorizzato vede
   [SpectatorHands.vue](src/components/SpectatorHands.vue) sotto il tavolo: le carte di ogni posto, ordinate per seme.
   **Tavolo prima della partita** (30/11): "Avvia la partita" in sala d'attesa (`C.START`, min 4) porta tutti al tavolo con i
   giocatori intorno, in una fase della partita a sé, `'setup'` (`setupGame` in [shared/game.js](shared/game.js): nessuna
   carta, `dealer = -1`). L'host ha due pulsanti, visibili insieme: **Estrai dealer** (`C.DRAW` → `drawForSetup`: ognuno pesca una
   carta scoperta che sta sul tavolo davanti a lui, vince la più alta (conta solo il valore); **a parità ripescano solo i pari**, finché ne resta uno (modifica 11/12: `view.draw = { cards, rounds, dealer, key }`, `rounds` = gli spareggi `[{ seat, card }]`, `drawSteps(draw)` in `game.js` dà la sequenza da girare; in app pausa prima dello spareggio, carte di chi è fuori ingrigite, "Spareggio tra X e Y"),
   `key` cresce a ogni estrazione; le carte si girano una a una in `Game.vue`, `drawShown`, e solo alla fine compare la "D" e la
   carta del dealer si illumina) e **Randomizza posti** (`C.SHUFFLE_SEATS`: il server rimescola i posti 1..n−1, l'host resta
   al posto 0 perché host = posto 0 in tutto il codice; `welcomeAll` rimanda a ognuno il suo posto; poi manda a tutti
   `S.SEATS_SHUFFLED { by }`: l'app suona `sound.seatShuffle`, i riquadri arrivano dal centro ai nuovi posti e compare
   "X ha rimescolato i posti"). **Dopo l'estrazione i posti
   sono bloccati** (il server rifiuta `SHUFFLE_SEATS`, il pulsante si disabilita); si può ri-estrarre quante volte si vuole.
   Appena c'è un'estrazione compare **Inizia la partita** (`C.BEGIN` → `beginGame`: parte la prima mano, il dealer mescola come
   al solito). Nessun timer né pausa in `setup` (`arm` non parte, `C.PAUSE` rifiutato). Espellere al tavolo non mette un bot:
   toglie il giocatore e il tavolo ricomincia (posti ed estrazione da rifare); sotto i 4 si torna in sala d'attesa
   (`S.CANCELLED`). Nessuno può più entrare come giocatore (solo spettatori). Il vecchio `DealerDraw.vue` non c'è più.
   **Creare una stanza richiede il PIN del creatore** (30/11): `POST /api/rooms { pin }` ([server/index.js](server/index.js)) →
   Durable Object `Gate` ([server/gate.js](server/gate.js)): confronta con il segreto `CREATE_PIN` del Worker, stesso blocco dei
   profili (5 errori → 1 minuto, poi raddoppia fino a 1 h) e risponde con un codice stanza casuale valido 15 minuti. La stanza,
   alla prima connessione (nessun giocatore ancora), chiama `gate.consume(codice)`: senza codice riservato risponde
   `ERRORS.NOT_FOUND` ("Questa stanza non esiste") e non nasce. Chi entra in una stanza già nata non ha bisogno del PIN, né
   come giocatore né come spettatore. Una stanza scaduta (6 ore vuota) non si ricrea dal vecchio link. App: `Home.vue` mostra il
   campo "PIN del creatore" al tocco di "Crea stanza" ([src/lib/rooms.js](src/lib/rooms.js)); [Room.vue](src/views/Room.vue)
   ha il pannello "Questa stanza non esiste". **Configurazione**: in locale il PIN sta in `.dev.vars` (`CREATE_PIN=1234`, il
   file è in `.gitignore`); sul Worker pubblicato si imposta **una sola volta** con `npx wrangler secret put CREATE_PIN` (resta
   tra un deploy e l'altro). Senza segreto nessuno può creare stanze (`not_configured`, 503). Migrazione `v3` per la classe `Gate`.
   **Bot da aggiungere** (01/12): in sala d'attesa l'host tocca "Aggiungi bot" (`C.ADD_BOT`, nome a caso tra `BOT_NAMES`,
   `player.bot` + `player.addedBot`, token finto `bot-…`) per arrivare al minimo o giocare da solo; "Togli" lo rimuove
   (`C.KICK`, senza ban). A partita iniziata un bot aggiunto non si espelle; annullando la partita i bot aggiunti restano
   seduti (gli espulsi no). Il cervello è [shared/bot.js](shared/bot.js) (`botAction(view, random, { level })`, testato in
   [shared/bot.test.js](shared/bot.test.js)): **riceve solo `viewFor(state, posto)`**, quindi non conosce le carte degli altri né
   il mazzo. Due livelli: **`strong` (di base)** e `easy` (il vecchio bot a regole, con errori "da persona" in `BOT_STYLE`, tenuto
   per i test e come riferimento). **Il bot forte** ([shared/bot-mc.js](shared/bot-mc.js)) simula la mano (Monte Carlo): ipotizza le
   carte non viste distribuendole agli altri **rispettando i semi che non hanno più** (chi non ha risposto al seme di una presa;
   per questo la vista ora ha `view.tricks`, le prese chiuse della mano con chi ha giocato cosa) e preferendo le mani coerenti con
   **le dichiarazioni già fatte** (`worldWeight`); poi, per ogni mossa possibile, fa giocare tutti fino a fine mano (`pickCard`: una
   strategia a regole che punta a fare esattamente le prese dichiarate) e sceglie la dichiarazione o la carta che rende più punti,
   cioè indovina più spesso. Parametri in `MC` (`worldsBid` 300, `worldsPlay` 200, `oracle` 3: con 3 carte o meno prova ogni carta
   nelle simulazioni). Una decisione costa ~5–10 ms. **Misurato** (bot contro bot, partite 4–7 giocatori): il vecchio bot indovina
   il 57% (6 errori su 14 mani); il forte il **~74% contro altri forti** (3,7 errori a partita) e **~80% contro avversari meno
   coerenti** (2,6–3 errori). Il limite fisico è vicino: per la regola del dealer in ogni mano almeno un giocatore sbaglia
   (a 4 giocatori il 25% delle dichiarazioni, a 7 il 14%), cioè ~2,7 errori a testa a partita anche tra giocatori perfetti;
   più simulazioni o più "prove di ogni carta" non cambiano più il risultato (+0,3%), il resto è fortuna. Pensa 1–3,5 s prima di
   muovere (`botDelayMs`, usato in `arm`). Anche i giocatori espulsi giocano con questo bot; chi lascia scadere il tempo riceve
   ancora `autoAction`. Per misurare: gioca N partite con `botAction` e conta `history[].bids` contro `taken` (vedi i test).
   **Tutorial** (01/12): pagina `/tutorial` ([Tutorial.vue](src/views/Tutorial.vue)), raggiungibile dal link "Tutorial" in
   basso a sinistra nella Home. Guida semplice per chi non conosce il gioco (anche bambini): il gioco in una frase, quattro parole
   (mano, presa, dealer, briscola), 10 passi numerati con illustrazioni fatte con i componenti veri (carte `PlayingCard`, tavolo,
   dichiarazioni, punti), un "Prova tu" interattivo (tocca la carta che vince la presa, 3 esempi) e come si fa su questo sito.
   Le regole sono quelle di REGOLE.md: se cambiano, vanno aggiornate anche lì.
   **Storico, raccolta automatica, cambio nome** (01/12): (1) **Storico**: a fine partita la stanza scrive una voce nel Durable
   Object `History` ([server/history.js](server/history.js), un'istanza sola per tutto il sito, migrazione `v4`): data, codice
   stanza e, per ogni giocatore, nome, bot sì/no, posizione (a pari merito), punti, **mani centrate** (dichiarate = prese,
   `exact` di `seatStats`) e prese totali. Si scrive una volta sola (`state.recorded`), le partite annullate non entrano, un
   errore di scrittura non ferma il gioco. `GET /api/history` dà le ultime 100; la pagina `/storico`
   ([History.vue](src/views/History.vue)) le mostra dalla più recente, con il link "Storico" in basso a destra nella Home. Lo storico si apre anche **dentro la stanza** (11/12), senza uscire: link "Storico partite" sotto il codice in sala d'attesa e voce "Storico partite" nel menu dell'ingranaggio al tavolo (`@history` da `Game.vue`); finestra in `Room.vue` con "Tutte" / "Stanza CODICE". L'elenco è un componente unico, [HistoryList.vue](src/components/HistoryList.vue) (prop `room` per filtrare), usato anche da `/storico`.
   **È pubblica**: chi ha l'indirizzo del sito la vede. (2) **Raccolta automatica**: a presa completa, se chi ha vinto non
   tocca "Raccogli carte", dopo 5 s dalla comparsa del pulsante (`COLLECT_READY_MS` 1,2 s + `COLLECT_AUTO_MS` 5 s) il server
   raccoglie da solo (`arm` in `collecting`, anche senza timer per mossa; non mostra il conto alla rovescia). (3) **Cambio nome**
   (`C.RENAME`): giocatori e spettatori lo cambiano **solo in sala d'attesa** ("Cambia nome" sotto i posti); a partita iniziata,
   anche al tavolo, il server rifiuta. Il nome nuovo si salva sul dispositivo e `connectRoom` rilegge il nome a ogni
   riconnessione, così non torna indietro.
   **Classifica e fine partita** (08/12, rivisto 09/12): nella colonna destra "Tabellone" e "Classifica" stanno affiancati.
   La **Classifica** non è più a tutto schermo: apre un **pannello sopra il lato destro del tavolo** (stessa area della
   griglia, `grid-area: table`: il tavolo **non si stringe**; in verticale scorre sopra il lato destro) e si continua a giocare; resta aperta o chiusa come la si lascia (localStorage
   `sette-rank-open`). Su telefono si apre dall'icona in alto; **in orizzontale** è un foglio in alto largo tutto lo schermo,
   con i giocatori su più colonne (attenzione: Chrome applica `justify-self` anche ai `position: fixed`, serve `stretch`). Dopo la 14ª mano **niente riepilogo**: si va dritti a
   `FinalResults`, senza i riconoscimenti (`awards` resta in `stats.js`) e con il link **"Torna all'inizio"** (anche sul
   tavolo a partita finita). Il riepilogo di mano non ha più la legenda sul punteggio.
   **Sala d'attesa: Pronto, soldi, invito** (09/12): "Invita amici" **copia solo il link** (niente finestra di condivisione).
   Ognuno tocca **Pronto** (`C.READY { ready }`, `player.ready`; i bot sono sempre pronti): quando sono pronti tutti, host
   compreso, e sono almeno 4, la partita parte da sola (`goToTable`). L'host può sempre "Avvia la partita": se qualcuno (host
   escluso) non è pronto compare "Attenzione, non tutti i giocatori hanno messo pronto" con **Gioca lo stesso** / **Annulla**.
   Il "pronto" si azzera andando al tavolo, annullando e quando cambia la quota. **Partita a soldi**: in "Impostazioni" l'host
   spunta "Partita a soldi" e scrive la quota a testa (`C.SETTINGS { stake }`, `state.stake` in euro, `cleanStake` in
   `protocol.js`, max `MAX_STAKE`). L'host sceglie anche **"Vince solo il primo" / "Vince anche il
   secondo"** (`C.SETTINGS { paidPlaces: 1 | 2 }`, `state.paidPlaces`; cambiarla azzera i "pronto"). Chi vince lo dice
   `moneyWinners` in `stats.js` (testato): a pari merito per il primo posto i primi si dividono il piatto (e non c'è un
   secondo); secondi a pari merito si dividono la loro parte. **Non si scrive mai quanto guadagna ognuno**: al tavolo "in
   palio X €" (e nella ⓘ e nella classifica), nei risultati "Ci siamo giocati X €. Vince …". Quota e `paidPlaces` si cambiano
   anche **a partita in corso** (solo l'host, ingranaggio → "Partita a soldi", stesso componente
   [MoneySettings.vue](src/components/MoneySettings.vue) della sala d'attesa; agli altri compare un avviso); il server
   rifiuta solo a partita finita (`moneyLocked`). Nello storico va il valore di fine partita e la pagina `/storico` mostra
   "A soldi · Ci siamo giocati X € (Y a testa). Vince …".
   **Comandi nella colonna** (09/12): un solo pulsante principale alla volta con una riga sopra che dice perché tocca a te
   ("Sei il dealer", "Hai preso tu", "1 · Posti e dealer"); le azioni secondarie al tavolo sono link ("Randomizza posti",
   "Estrai di nuovo"). Quando non tocchi tu c'è scritto chi si aspetta ("X mescola e dà le carte", "Dichiara X…").
   **Ordina carte**: pulsantino sopra la mano ([Hand.vue](src/components/Hand.vue), `sortHand` in `shared/cards.js`,
   testato): per seme, dalla più bassa alla più alta, alternando semi neri e rossi quando si può. Solo un tocco, mai automatico.
   Dal 20/12 sono due: "Ordina · **basse prima** · **alte prima**" (`sortHand(cards, { descending: true })` = lo stesso
   ordine al contrario, chiesto da alcuni amici).
   **PWA** (09/12): il sito si installa come app (`vite-plugin-pwa` in [vite.config.js](vite.config.js), `registerType: 'autoUpdate'`).
   Il service worker salva solo l'app (html, js, css, font, icone); `/parties/*` e `/api/*` passano sempre dalla rete
   (`navigateFallbackDenylist`). Senza rete l'app si apre ma non si gioca. L'icona (proposta B del mockup: 7 di picche e 7 di
   cuori a ventaglio sul panno verde) si disegna con `node scripts/make-icons.mjs` ([scripts/make-icons.mjs](scripts/make-icons.mjs),
   usa `@resvg/resvg-js`) e finisce in `public/` (favicon.svg, icons/: 192, 512, maskable 512, apple-touch 180, favicon 32):
   se cambia il disegno, rilanciarlo. In `npm run dev` il service worker non c'è (solo nella build).
   **Restyling grafico** (09/12): fatto, dal mockup approvato sul canvas https://claude.ai/artifact/AaaypZozTVjWdgCuPJSjPw.
   Font **Manrope** (testi) e **Playfair Display** 800 (la scritta "Sette", `.wordmark`, e il titolo dei risultati), tutti
   self-hosted con `@fontsource` (import in `src/main.js`); gli indici delle carte usano `'Card Index'` (Roboto Serif stretto,
   `@font-face` in `theme.css`). Token nuovi in `theme.css` (`--felt`, `--wood`, `--font-display`). **Carte**
   ([PlayingCard.vue](src/components/PlayingCard.vue)): stile poker classico, bianche, indici negli angoli, semi SVG
   ([src/lib/suits.js](src/lib/suits.js): `SUIT_PATHS`, `PIPS` per la disposizione), asso con seme grande (picche più grande e
   pieno), J/Q/K senza figure ma con il loro segno al centro (`COURT_PATHS`: K corona, Q diadema, J berretto piumato) e un
   seme piccolo sotto; sotto i 54px di larghezza diventano "mini" (solo valore e seme); dorso con bordo bianco e reticolo
   rosso. **Mai i caratteri ♠♥♦♣ nell'interfaccia**: nelle frasi si usa [SuitIcon.vue](src/components/SuitIcon.vue)
   (restano solo negli `aria-label`). **Colore del posto**: `seatColor(seat)` e `initialOf(name)` in
   [src/lib/seats.js](src/lib/seats.js) (iniziale nel cerchio su tavolo, sala d'attesa, classifica, riepilogo, podio; il
   grafico dei risultati tiene la sua palette validata). Tavolo: panno verde con bordo di legno; le pile delle prese stanno in uno strato
   a sé (`.pile-seat`, z-index 1) **sotto** le carte giocate, che non devono mai finirci sotto; riquadri con iniziale,
   nome e numeri (sotto i 640px di tavolo niente iniziale e "BOT" su una riga sua). Mano a ventaglio (`fanStyle` in
   `Hand.vue`). Parole: **"Turno N/14"** (non "Mano"), **"Mano da N"** (non "N prese in palio"), riepilogo "Turno N di 14
   concluso"; la **carta più bassa** è sempre in vista in alto ("Carta più bassa" + mini carta; su telefono "dal"). Sala
   d'attesa a due colonne (giocatori a schede con "Pronto"/"Non ancora", impostazioni a destra), "Cambia nome" accanto al
   proprio nome, timer a chip ([TimerSelect.vue](src/components/TimerSelect.vue)), partita a soldi con interruttore. Home
   con 7♠ e 7♥ a ventaglio sul panno. Idee future (non fatte): scelta del mazzo, vista in prima persona, suoni delle carte.
   **Niente "AI slop"** (11/12): nessun alone/bagliore colorato (via le ombre arancioni dei pulsanti, del "tocca a te",
   della carta vincente, dei riquadri), nessuno sfondo a sfumature decorative né sfocature: superfici piatte e bordi netti
   (la carta che vince ha solo un bordo arancione). Icona del tabellone: un foglio a righe e colonne. **Suoni delle carte**
   ([sound.js](src/lib/sound.js), sintetizzati con `noiseHit`): mescolata a riffle (scatti carta per carta che accelerano e
   rallentano, il "ponte", due volte, e il mazzo battuto sul panno), carta data = strisciata che parte dal mazzo + tocco
   attutito all'arrivo (`deal(land)`).
   **Carte minimali, nuvolette, tablet** (15/12): le carte ora sono la **proposta A** della tavola "Carte minimali" del canvas
   ([PlayingCard.vue](src/components/PlayingCard.vue)): bianche, valore (Manrope 800) e seme piccolo nell'angolo in alto a
   sinistra, un solo seme grande in basso a destra; niente semi disposti né segni sulle figure (`PIPS` e `COURT_PATHS` in
   `suits.js` non si usano più). **Nuvolette** ([SayBox.vue](src/components/SayBox.vue), fumetto in basso a sinistra del
   tavolo, solo giocatori): frasi pronte con un tocco o testo libero con Invio (`C.SAY { text }`, `cleanSay` in
   `protocol.js`, max 60 caratteri, una ogni 1,2 s per connessione); il server le gira a tutti (`S.SAID { seat, text }`)
   senza salvarle; la nuvoletta compare accanto al riquadro di chi l'ha scritta per 3–7 s, con un "pop" (`sound.pop`) per gli
   altri. **Tablet**: la "D" del dealer sta fuori dal riquadro (sull'angolo in alto a destra), "BOT" ha una riga sua,
   sotto i 900px di tavolo niente iniziale nel riquadro (il nome ha tutto il posto), la mano lascia 28px per il ventaglio e
   su tablet in verticale "Ordina carte" sta sopra la mano.
   **Risultati finali** (20/12): la classifica ha solo #, giocatore, punti e centrate (tolte Prese, Turno migliore e
   Turno peggiore); niente frase sotto "Andamento dei punti"; niente "Torna al tavolo" (si chiude con Esc). L'host ha
   **"Torna alla stanza"** (prima "Nuova partita", stesso `C.CANCEL`), gli altri leggono "Aspettiamo che X torni alla
   stanza"; il link è **"Torna in Home"** (prima "Torna all'inizio"). Uguale nel riquadro "Partita finita" sul tavolo.
   **Colonna piena su PC, parole della chat, altro dispositivo** (20/12): su schermo largo (`roomy` in `Game.vue`, stessa
   condizione della disposizione di base: orizzontale, almeno 600×541) la colonna destra è più larga e scorre; ha tre schede
   **Tabellone · Classifica · Chat**: la classifica sta **nella colonna** (stato `rankDock`, localStorage `sette-rank-dock`,
   di base aperta) e la chat è sempre aperta in fondo con le parole come pulsanti ([SayBox.vue](src/components/SayBox.vue)
   `inline`; `sette-chat-open`). Su telefono e in verticale restano il pannello sopra il tavolo (`rankPanel`,
   `sette-rank-open`, stati separati così girando il tablet non copre il tavolo) e il fumetto flottante. L'azione del momento
   non si schiaccia mai (la colonna scorre). **Parole della chat** (rivisto 20/12): **uguali per tutti, le decide solo John**.
   Stanno nel Durable Object `Gate` (`getWords`/`setWords`, stesso PIN del creatore e stesso blocco dopo 5 errori):
   `GET /api/words` (senza nulla salvato: `DEFAULT_WORDS`) e `POST /api/words { pin, words }`; pulizia con `tidyWords` in
   `protocol.js` (max `MAX_WORDS` 16, testata). App: [src/lib/quickWords.js](src/lib/quickWords.js) (copia in
   `sette-words-cache`, `refreshWords()` a ogni ingresso in una stanza). "Parole della chat" (sala d'attesa, ingranaggio) e
   "Modifica" nella chat si vedono solo sul **dispositivo del creatore** (`isOwner`, localStorage `sette-owner`: diventa
   tale creando una stanza con il PIN o salvando le parole). La finestra
   [QuickWordsDialog.vue](src/components/QuickWordsDialog.vue) chiede il PIN del creatore la prima volta (resta solo in
   memoria finché la pagina è aperta, mai salvato; creando una stanza è già dato), poi ogni modifica vale subito per tutti;
   gli altri la ricevono al prossimo ingresso nella stanza. **Pausa disattivata** (20/12, John non la usa): il pulsante
   è commentato in `Game.vue` e `setPause` in `server/room.js` rifiuta di mettere in pausa (riprendere funziona ancora);
   tutto il resto del codice della pausa è rimasto. Per rimetterla: cercare "PAUSA DISATTIVATA" nei due file. **Colonna su schermo largo**: in cima un riquadro a sé con le
   interazioni principali (`.dock-main`: dichiarate, dichiarazione/carte/raccogli/distribuisci, le tue prese; bordo
   arancione quando tocca a te), sotto, staccate e senza arancione, le schede e classifica/chat. Fuori dallo schermo largo
   `.dock-main` è `display: contents`. **Continuare da un
   altro dispositivo** (anche a partita iniziata): il giocatore chiede un codice (`C.LINK_CODE` → `S.LINK_CODE { code,
   expiresAt }`: 6 cifre, vale 10 minuti, una volta sola, `state.links`), dall'ingranaggio "Gioca da un altro dispositivo" o
   da "Altro dispositivo" in sala d'attesa ([LinkDeviceDialog.vue](src/components/LinkDeviceDialog.vue), anche come link
   `/r/CODICE?codice=123456`). Sull'altro dispositivo, nel modulo d'ingresso, "Stai già giocando da un altro dispositivo?"
   e il codice: il client si collega con `link=`, il server risponde `S.ADOPT { token, name }` e da lì quel dispositivo usa
   il token del giocatore (`adoptIdentity`), quindi rientra sempre al suo posto; se lo stava giocando un bot, torna lui.
   Codice sbagliato o scaduto: `ERRORS.BAD_LINK`; dopo 8 errori la stanza cancella tutti i codici. Il primo dispositivo
   resta collegato. Altre rifiniture: niente più "Tocca a te" grande a tutto schermo (restano campanello, bordo e scritta in
   alto); mentre volano le carte la barra dice "Si danno le carte…"; riquadri "prese 0/1 · 12 pt" (prima della dichiarazione
   solo i punti; "prese" sparisce sui tavoli piccoli); sul telefono in verticale le carte giocate stanno lontane da briscola
   e mazzo; tabellone con colonne uguali; sala d'attesa: "Non pronto", nomi che non si spezzano a metà, su telefono
   Pronto/Avvia fissi in fondo; tablet in verticale con la striscia sotto il tavolo su una riga.
   **Restyling "Notte"** (20/12, dal canvas https://claude.ai/artifact/8NaKg1cWjvb9fsSX2tUJCd): sfondo nero caldo, accento
   giallo `#f5c451` (non più arancione), panno bordeaux `--felt` con bordo scuro `--rail`, carte avorio, dorso rosso a righe.
   Font **Inter** (testi) e **Bricolage Grotesque** (titoli, numeri, carte, la scritta "sette" minuscola); "classici" per i
   numeri delle carte = Fraunces. Tutti i colori derivati dall'accento con `color-mix` in `theme.css`, così basta cambiare
   `--c-accent`. Colori dei posti nuovi in `seats.js`. **Su PC largo** (`wide`: orizzontale, almeno 1200×600) tre colonne:
   classifica viva a sinistra (`rank-rail`, con dichiarate/prese a pallini e ±punti dell'ultimo turno, "In palio", link al
   tabellone), tavolo e mano al centro, a destra il riquadro dell'azione ("Tocca a te · Gioca una carta · Rispondi a cuori.")
   e "Le tue prese"; la chat è sempre il fumetto sul tavolo. Mano: le carte giocabili salgono, le altre scendono e si
   ingrigiscono. **Tempo per mossa tolto** (`TURN_TIMER = false` in `server/room.js`, il server rifiuta `turnSeconds`; per
   rimetterlo cercare "TEMPO DISATTIVATO"). **Sala d'attesa**: i giocatori seduti intorno a un tavolo quando il pannello è
   largo almeno 600px (container query `lobby`; altrimenti elenco), in mezzo "Mancano N pronti"; "Sono pronto" grande per
   tutti, l'host ha il link "Avvia lo stesso"; "Aggiungi un bot" in alto. **"Il mio tavolo"** (solo su questo dispositivo,
   [src/lib/prefs.js](src/lib/prefs.js)): carte piccole/grandi e azioni a destra/sinistra (per i mancini). **Admin**
   (`/admin`, [Admin.vue](src/views/Admin.vue)): PIN del creatore (`POST /api/admin`, stesso blocco), poi **Aspetto per tutti**
   (panno, bordo, dorso e motivo righe/quadri/tinta, fronte, numeri moderni/classici, colore del "tocca a te", con anteprima),
   **Amici** (rubrica: aggiungi, rinomina, togli) e **Parole della chat**. Tutto nel Durable Object `Gate` (`getSite`/`setSite`),
   `GET /api/site` lo dà a tutti all'avvio ([src/lib/site.js](src/lib/site.js) mette l'aspetto come variabili CSS; copia in
   `sette-site-cache`); pulizia con `tidyRoster`/`cleanLook` in `protocol.js` (testate). Link "Admin" nell'ingranaggio
   (in un'altra scheda) solo sul dispositivo del creatore; nella Home non c'è più (28/12): si va su `/admin`. **"Chi sei?"**: se c'è la rubrica, all'ingresso si
   tocca il proprio nome (ci si fida: nessun controllo, come da scelta di John); "Non sei in elenco? Scrivi il tuo nome" e
   "Voglio solo guardare" restano.
   **Tavolo da telefono rifatto** (26/12, dagli screenshot di John su iPhone): con le percentuali i riquadri coprivano le carte
   giocate, briscola e mazzo. Sul telefono (`phone` in [src/lib/screen.js](src/lib/screen.js), stessa condizione degli stili)
   posti e misure li calcola [shared/table-layout.js](shared/table-layout.js) dallo spazio vero in px, in due disposizioni
   (`stack` in verticale, `row` in orizzontale: carta di fianco al riquadro). I test controllano che da 4 a 7 giocatori niente
   si copra: se si toccano le misure, aggiungere lì lo schermo nuovo. PC e tablet non cambiano. Sempre sul telefono: "Le tue
   0/2" sta nella riga "Dichiarate N su M", la striscia delle azioni è alta uguale in tutta la mano (il tavolo non salta), niente
   mazzetti delle prese, stella di chi ha preso sull'angolo del riquadro; in verticale le carte della mano hanno misura fissa e
   si sovrappongono quando sono tante. Tolto il suggerimento "Gira il telefono".
   **Nomi solo dalla rubrica** (26/12, sostituisce tutto ciò che sopra dice di nomi scritti a mano, "Cambia nome" e profili
   nell'ingresso): nessuno scrive o cambia il proprio nome. In "Chi sei?" ([JoinForm.vue](src/components/JoinForm.vue)) si tocca
   un nome della rubrica (`/admin`); quelli già dentro sono grigi (`GET /parties/room/<CODICE>` → `{ names }`). "Non sono in
   elenco" entra come **"Player N"** (chi guarda: "Spettatore N"). Lo decide comunque il server: `assignName` in
   [shared/names.js](shared/names.js) (testato), mai due nomi uguali; chi ha già un posto tiene il suo nome. **Solo l'host dà i
   nomi** (`C.RENAME { seat, name }`, anche il proprio, non ai bot; fino a fine partita, poi è già nello storico):
   "Rinomina" in sala d'attesa, "Nomi dei giocatori" nell'ingranaggio ([RenameDialog.vue](src/components/RenameDialog.vue),
   rubrica oppure un nome scritto). Il dispositivo ricorda il nome solo se è in rubrica, e l'ultima stanza (`sette-room`) per
   rientrare senza ripassare da "Chi sei?". I profili con PIN non si usano più nell'app (il server ha ancora le API).
   **Telefono in orizzontale rifatto** (26/12, tavola "PhoneLand" del canvas; `phoneLand` in `screen.js`): tavolo a colonne, una
   per giocatore, riquadro sopra e carta sotto (`lanes` in `table-layout.js`; io in mezzo, il turno va da sinistra a destra,
   i posti non si spostano mai). Mano in riga senza ventaglio. Colonna a destra: turno, tabellone, **classifica** (si apre lì
   dentro, al posto di briscola e pulsanti; l'azione resta in fondo), ingranaggio (con "Informazioni"), briscola, dichiarate,
   azione, chat e **Cresc. / Decr.** I punti stanno solo nella classifica. In verticale non cambia niente. Zoom disattivato su
   telefoni e tablet (`index.html`, `main.js`, `theme.css`).
   **Avviso "Nuova versione disponibile"** (28/12): ogni build ha un numero (`__BUILD__` in [vite.config.js](vite.config.js)),
   scritto anche in `/version.json`, che il service worker non salva. [src/lib/update.js](src/lib/update.js) li confronta
   all'avvio, ogni 5 minuti e quando si torna sulla pagina; se sono diversi compare in alto
   [UpdateNotice.vue](src/components/UpdateNotice.vue) con "Aggiorna" (scarica la versione nuova e ricarica; posto e nome
   restano). Chiuso con ✕, resta "Aggiorna il sito" nell'ingranaggio. Mai ricaricare da soli: si può essere a metà partita.
   Ogni deploy conta come versione nuova. In `npm run dev` non c'è.
   **Lista d'attesa e giocatori offline** (28/12): chi arriva a partita iniziata da un dispositivo sconosciuto (ha perso il
   token: navigazione privata, link aperto dentro WhatsApp…) non viene più respinto: aspetta (`S.WAITING`, `lobby.waiting`,
   non riceve la partita) e chi ha creato la stanza lo fa sedere (`C.ADMIT { waiting, seat }`,
   [WaitingDialog.vue](src/components/WaitingDialog.vue): avviso in alto "Sara aspetta di rientrare" e voce nell'ingranaggio)
   al posto di un giocatore offline o espulso (`players[].vacant`) con un tocco, o anche di uno che **risulta online** (a volte
   resta appeso) dopo una conferma (`force: true`; chi c'era viene scollegato e, se è vivo, va in attesa). Mai il proprio
   posto né quello di un bot aggiunto (`canGive`). Il posto passa al token
   nuovo: nome, carte e punti restano; se il dispositivo di prima ricompare va lui in attesa. Se è offline l'host, decide il
   primo giocatore collegato (`lobby.gatekeeper`). Regole in [shared/waiting.js](shared/waiting.js) (testate). In "Chi sei?", a
   partita iniziata, si possono toccare anche i nomi già dentro. Uno spettatore ha "Rientra a giocare" nell'ingranaggio. **Presenza**: l'app manda
   `ping` ogni 15 s ([src/lib/room.js](src/lib/room.js)) e il Durable Object risponde da solo senza svegliarsi
   (`setWebSocketAutoResponse`); dopo 75 s di silenzio il server chiude la connessione (`sweep`, ogni 30 s) e il giocatore
   risulta "offline" sul riquadro. Senza `pong` in 8 s l'app si ricollega da sola.
4. **Fase 3 · Partita completa** (prossima) — collaudo delle 14 mani dall'interfaccia, riconnessione a metà mano
   (il server rimanda la vista al rientro: da verificare sul telefono), stanza che si chiude o si azzera a fine partita,
   prova con gli amici. Prima di dare il link: gestire le stanze salvate con un formato vecchio (versione nello stato).
5. **Fase 4 · Rifinitura** — grafica nello stile del segnapunti, carte grandi da toccare,
   carte non giocabili ingrigite, animazione della presa, "tocca a te" evidente.

## Pubblicazione

- Online su **https://sette-online.sette-online.workers.dev** (Cloudflare Workers, account di John,
  piano gratuito). `npm run deploy` pubblica la versione corrente.
- Non dare ancora il link agli amici: per ora c'è solo la sala d'attesa.
- **Manutenzione** (10/12): interruttore unico `MAINTENANCE` in [shared/maintenance.js](shared/maintenance.js). Con `true`
  l'app mostra solo [Maintenance.vue](src/views/Maintenance.vue) ("Sette in manutenzione") a qualsiasi indirizzo
  (`App.vue`), il Worker risponde 503 a `/parties/*` e `/api/*` e la stanza chiude chi era già collegato alla prima mossa.
  Vale anche in locale: per sviluppare mettere `false`. Per riaprire il sito: `false` e `npm run deploy`.

## Preferenze di John

- Si gioca soprattutto da **PC, tablet e iPad** (anche in orizzontale): il layout è ottimizzato per questi schermi,
  con target tattili grandi. Almeno un amico gioca dal **telefono**, soprattutto in orizzontale: deve essere comodo
  anche lì (provato a 667×320 e 844×340, cioè iPhone con le barre di Safari).
- Stile "Notte" (dal 20/12): **solo scuro**, accento giallo `#f5c451` (l'admin può cambiarlo), font Inter + Bricolage
  Grotesque (non gli piaceva Space Grotesk), carte minimali avorio (token in [src/theme.css](src/theme.css)).
- Ama le interazioni immediate: un tocco su un numero salva e passa al prossimo, senza pulsanti Avanti/Indietro.
  Le azioni secondarie vanno come link di testo, non come pulsanti.
- Fai commit solo quando lo chiede.
