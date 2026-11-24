# Approdi

Gioco di colonizzazione a turni su mappa esagonale: esplora un arcipelago, fonda colonie, produci e commercia, e ottieni la Carta d'Autonomia prima delle compagnie rivali.

## Comandi

```bash
npm install
npm run dev        # server di sviluppo con ricarica automatica
npm test           # test del motore di gioco (vitest)
npm run build      # controllo dei tipi, build in un file unico, pagina da pubblicare
npm run sprite     # prepara le immagini di art/originali
SIM=1 SIM_N=24 SIM_DIFF=1 npx vitest run tests/bilancio.test.ts   # banco di prova del bilanciamento
GUERRA=1 D=1 npx vitest run tests/guerra.test.ts                  # guerra d'autogoverno con una difesa preparata
```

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
