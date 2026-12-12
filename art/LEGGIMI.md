# Grafica illustrata

Le immagini messe qui sostituiscono i disegni in codice (PNG o WebP). Ogni immagine mancante resta disegnata in codice,
quindi si possono aggiungere una alla volta.

## Stile

- Illustrazione pittorica realistica, come in un gioco di strategia storico curato: luce naturale, tessuti, legno
  e metallo dettagliati. Ambientazione: colonie del Seicento in un arcipelago immaginario.
- Il Popolo delle Maree è inventato: niente costumi, simboli o tratti presi da popoli reali.
- Un solo soggetto per immagine, intero e centrato, con un po' di margine; niente testo, cornici o ombre sul terreno.
- Personaggi in piedi, figura intera con i piedi visibili, di tre quarti rivolti a destra. Navi di fianco, prua a destra.
  Edifici e luoghi visti dall'alto di tre quarti, su un piccolo lembo di terreno.
- Le bandiere delle navi e della colonia più piccola vanno bianche: il gioco le colora con il colore della compagnia.

Per i generatori di immagini si chiude il prompt con il formato, per esempio: «Single character, centered, plain solid
white background, no ground shadow, no text, no border. Square format 1:1.» per un personaggio, oppure
«...plain solid white background, no surrounding landscape, no text, no border. Landscape format 4:3.» per navi,
edifici e luoghi.

## Formati

- PNG con sfondo trasparente, nomi in minuscolo senza spazi.
- `personaggi/`: tela 256 × 256, piedi in (128, 236), rivolti a destra.
  `colono`, `agricoltore`, `pescatore`, `boscaiolo`, `minatore`, `raccoglitore`, `falegname`,
  `fabbro`, `tessitore`, `oratore`, `milizia`, `guerriero`, `maestro_ascia`, `mastro_fabbro`, `pilota`, `capitano`.
- `navi/`: tela 512 × 384, linea di galleggiamento in (256, 300): `veliero`, `mercantile`, `vascello`.
  Finché mancano, mercantile e vascello usano il veliero in scala, con un contrassegno.
- `edifici/`: anche `porto` e `cantiere_navale`, che prendono il posto del molo nella scena della colonia.
- `luoghi/`: tela 512 × 384, base in (256, 290): `colonia_1`…`colonia_4`, `palizzata_retro`,
  `palizzata_fronte`, `cantiere_1`…`cantiere_3`, `villaggio_1`…`villaggio_3`, `emporio`;
  `rovine` in tela 384 × 288, base in (192, 220).
- Facoltativi: varianti `nome_2.png`, `nome_3.png`; maschere di colore `nome_maschera.png`;
  camminata `mestiere_cammina_1.png`…`_4.png`; `colono_martella_1.png`…`_4.png`.

## Preparare le immagini in automatico

Le immagini dei generatori (per esempio i JPEG di Gemini con sfondo bianco) non vanno ritoccate a mano:

1. mettile in `art/originali/` con il nome dello sprite, in qualsiasi formato (`agricoltore.jpg`, `veliero.jpeg`…);
2. lancia `npm run sprite`.

Lo strumento toglie lo sfondo uniforme con bordi morbidi, ritaglia, scala e posa ogni soggetto sul suo punto di appoggio,
e salva gli sprite in WebP con trasparenza nelle cartelle giuste (circa un sesto del peso dei PNG).
Gli originali restano in `art/originali/`: quando lo strumento migliora, `npm run sprite` rigenera tutto. `art/anteprima.png` mostra il risultato su fondo scuro con il punto di appoggio in rosso.

Dopo aver aggiunto o cambiato un personaggio, lancia anche `npm run volti`: trova la testa di ogni figura e aggiorna `src/render/volti.ts`, così i ritratti tondi restano centrati sul volto.
Sfondo consigliato: bianco per i personaggi, verde acceso (#00B140) per nave ed edifici, così bandiere e vele bianche restano.
La palizzata si può dare come un unico recinto completo (`palizzata.jpg`): lo strumento lo divide da solo in
`palizzata_retro` e `palizzata_fronte`, scartando il terreno.
Maschere (`_maschera`) e fotogrammi (`_cammina_N`, `colono_martella_N`) riusano le misure della loro immagine principale.

Si possono consegnare anche PNG già pronti, a risoluzione doppia o quadrupla, purché le proporzioni restino le stesse.
Ogni immagine presente viene inclusa nella build con `npm run build`; quelle mancanti restano disegnate in codice.
