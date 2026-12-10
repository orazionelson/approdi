# Approdi

Gioco di colonizzazione a turni su mappa esagonale: esplora un arcipelago, fonda colonie, produci e commercia, e ottieni la Carta d'Autonomia prima delle compagnie rivali.

## Come giocare

Il gioco è un'unica pagina web: gira in qualsiasi browser recente (Chrome, Edge, Firefox, Safari), anche senza connessione.
Ci sono tre modi per aprirlo, dal più semplice.

### 1. Online

La versione pubblicata è su https://claude.ai/artifact/KzwotkQsBcfRoLcnJQgjZW. La pagina è privata: per farla
provare ad altri bisogna condividerla dal suo menu di condivisione.

### 2. Il file pronto, senza installare nulla

A ogni aggiornamento GitHub prepara il gioco in un unico file:

1. nel repository su GitHub apri la scheda **Actions**;
2. scegli l'ultima esecuzione riuscita (spunta verde) di **Controlli**;
3. in fondo alla pagina, sotto **Artifacts**, scarica **approdi-gioco** (serve aver fatto l'accesso a GitHub);
4. estrai lo zip e apri `index.html` con un doppio clic.

I file restano scaricabili per 30 giorni dopo ogni esecuzione.

### 3. Dal codice

Serve [Node.js](https://nodejs.org) 22 (o 20.19 e successivi).

```bash
git clone https://github.com/orazionelson/approdi.git
```

```bash
cd approdi
```

```bash
npm install
```

```bash
npm run dev
```

Poi apri nel browser l'indirizzo che compare nel terminale, di solito http://localhost:5173. Le modifiche al codice si
vedono subito, senza ricaricare. Per avere invece il file unico da aprire con un doppio clic:

```bash
npm run build
```

e apri `dist/index.html`.

### In partita

- **Menu → Manuale** spiega tutto, con le illustrazioni; la prima schermata porta ai «Primi passi».
- Il **Consigliere** (pulsante in alto o tasto `C`) suggerisce le mosse più utili in quel momento.
- **Invio** chiude il turno. La partita si salva da sola a ogni turno, nel browser: ogni browser, e ogni modo di
  aprire il gioco (online, file, `npm run dev`), ha i suoi salvataggi separati.

## Comandi per lo sviluppo

```bash
npm install
npm run dev        # server di sviluppo con ricarica automatica
npm test           # test del motore di gioco (vitest)
npm run build      # controllo dei tipi, build in un file unico, pagina da pubblicare
npm run sprite     # prepara le immagini di art/originali
SIM=1 SIM_N=24 SIM_DIFF=1 npx vitest run tests/bilancio.test.ts   # banco di prova del bilanciamento
GUERRA=1 D=1 npx vitest run tests/guerra.test.ts                  # guerra d'autogoverno con una difesa preparata
```

## Test

- `tests/engine.test.ts`: regole del motore, una per una (colonie, scuola, navi, Compagnia, autogoverno, salvataggi).
- `tests/invarianti.test.ts`: partite con azioni casuali del giocatore, mescolate al giocatore automatico. Dopo ogni
  azione e a ogni turno controlla che lo stato resti coerente: niente numeri non validi, scorte e oro mai negativi,
  unità solo dove possono stare, stive entro il limite, ogni colono con un lavoro valido, edifici con i loro requisiti,
  salvataggi che si ricaricano identici. Ogni partita ha un seme, quindi un errore si rigioca uguale.

```bash
FUZZ_N=150 FUZZ_TURNS=220 npx vitest run tests/invarianti.test.ts   # giro lungo
FUZZ_SEED=278165 FUZZ_DIFF=2 npx vitest run tests/invarianti.test.ts # rigioca una partita
```

- `tests/regole.test.ts`: altre regole del motore (Emporio, movimento, combattimento, villaggi, salvataggi vecchi).
- `tests/browser.test.ts`: l'interfaccia nella pagina compilata, aperta in Chromium con clic, tasti e trascinamenti
  veri: nuova partita e proposta della decima, salvataggio e caricamento, scena della colonia, Emporio, battaglia
  navale, autogoverno, schermo di telefono. In ogni prova la console del browser deve restare senza errori.

```bash
npm run build && npm run test:browser
```

Su GitHub, a ogni push su `main` e a ogni pull request, il workflow `Controlli` (`.github/workflows/ci.yml`) esegue
controllo dei tipi, test del motore, build e test nel browser.

Il banco di prova gioca molte partite con un giocatore automatico guidato dalle stesse regole dell'IA e stampa,
per ogni seme, quando ciascuna compagnia ottiene la Carta, colonie, popolazione, guerre e razzie.

La build produce `dist/index.html`, che si apre direttamente dal disco, e `dist/approdi.html`, la stessa pagina senza lo scheletro HTML, per la pubblicazione.

## Struttura

| Cartella | Contenuto |
|---|---|
| `src/engine/` | Regole e stato del gioco. Non usa il browser: si testa con Node. |
| `src/render/` | Terreno in WebGL2, sprite su canvas 2D, camera e animazioni. |
| `src/ui/` | Pannelli, finestre, comandi da tastiera e tocco. |
| `art/` | Grafica illustrata facoltativa: ogni PNG presente sostituisce il disegno in codice (vedi `art/LEGGIMI.md`). |
| `tests/` | Test del motore, tra cui partite simulate di 300 turni. |
| `legacy/` | La prima versione in un unico file HTML, per confronto. |

Il motore comunica con grafica e interfaccia solo tramite eventi (`src/engine/events.ts`): `moved`, `foundingStarted`, `colonyFounded`, `combat`, `gameOver` e altri. La grafica li usa per far partire le animazioni, quindi le regole non dipendono da come vengono disegnate.

### File principali del motore

- `data.ts`: tabelle di terreni, merci, edifici, mestieri, fazioni.
- `mapgen.ts`: generazione deterministica della mappa a partire da un seme.
- `colony.ts`: produzione, lavori, edifici, cantieri e fondazione.
- `movement.ts`: percorsi (A*), movimento, esplorazione.
- `combat.ts`: difesa, attacchi, conquiste, diplomazia.
- `ai.ts`, `natives.ts`: compagnie rivali e Popolo delle Maree.
- `game.ts`: nuova partita, fine turno, salvataggi.

## Salvataggi

La partita si salva nel `localStorage` del browser a ogni fine turno. Si caricano anche i salvataggi delle versioni precedenti (formato 2).
