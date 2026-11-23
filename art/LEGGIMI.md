# Grafica illustrata

Le immagini messe qui sostituiscono i disegni in codice. Le regole complete sono nella
"Scheda tecnica degli sprite di Approdi": https://claude.ai/artifact/YKugAFUCbmX5byY78PpMif

In breve:

- PNG con sfondo trasparente, nomi in minuscolo senza spazi.
- `personaggi/`: tela 256 × 256, piedi in (128, 236), rivolti a destra.
  `colono`, `agricoltore`, `pescatore`, `boscaiolo`, `minatore`, `raccoglitore`, `falegname`,
  `fabbro`, `tessitore`, `oratore`, `milizia`, `guerriero`.
- `navi/veliero.png`: tela 512 × 384, linea di galleggiamento in (256, 300).
- `luoghi/`: tela 512 × 384, base in (256, 290): `colonia_1`…`colonia_4`, `palizzata_retro`,
  `palizzata_fronte`, `cantiere_1`…`cantiere_3`, `villaggio_1`…`villaggio_3`, `emporio`;
  `rovine` in tela 384 × 288, base in (192, 220).
- Facoltativi: varianti `nome_2.png`, `nome_3.png`; maschere di colore `nome_maschera.png`;
  camminata `mestiere_cammina_1.png`…`_4.png`; `colono_martella_1.png`…`_4.png`.

Si possono consegnare a risoluzione doppia o quadrupla, purché le proporzioni restino le stesse.
Ogni immagine presente viene inclusa nella build con `npm run build`; quelle mancanti restano disegnate in codice.
