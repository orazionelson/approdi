// Avvio: collega motore, grafica e interfaccia.
import './styles.css';
import { S, U, C, isVisible, updateVis } from './engine/state';
import { on } from './engine/events';
import { initTerrain, resizeTerrain, drawTerrain, glOn, reduceMotion, seaMoving } from './render/terrain';
import { initOverlay, resizeOverlay, render } from './render/renderer';
import { flags, clampCam, wc } from './render/camera';
import { stepAnims, busy, queueMove, startRise, startSite, dust } from './render/anim';
import { refresh, renderLog, $ } from './ui/hud';
import { openModal } from './ui/modals';
import { initActions, load, startNewGame, founded, onAttackPrompt } from './ui/actions';
import { initInput } from './ui/input';
import { initSceneDrag } from './ui/scene';
import { play, unlockAudio } from './audio/sound';
import { loadArt, artKeys } from './render/art';
import { toast } from './ui/hud';
import { ui, selUnit } from './ui/state';

const terrain = $('terrain') as HTMLCanvasElement, overlay = $('map') as HTMLCanvasElement;
initOverlay(overlay);
if (initTerrain(terrain, () => { overlay.style.background = ''; flags.dirty = true; })) overlay.style.background = 'transparent';

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  resizeOverlay(dpr); resizeTerrain(dpr); clampCam(); flags.dirty = true;
}
window.addEventListener('resize', resize);
resize();

// eventi del motore → animazioni e interfaccia
on(e => {
  switch (e.type) {
    case 'log': {
      renderLog();
      const m = e.msg;
      if (/vi dichiara guerra|Avete dichiarato guerra/.test(m)) play('war');
      else if (/Ritrovato un tesoro|si trovano \d+ monete/.test(m)) play('treasure');
      else if (/villaggio di|Popolo delle Maree|anziani/.test(m)) play('village');
      else if (/cresce:/.test(m) && e.c != null && C(S.colonies.find(o => o.c === e.c && o.r === e.r)?.id ?? -1)?.own === 'p') play('grow');
      else if (/marciano verso|sbarca milizie/.test(m)) play('war', .6);
      break;
    }
    case 'moved': {
      const u = U(e.id);
      if (u && (u.own === 'p' || isVisible(e.from[0], e.from[1]) || isVisible(e.to[0], e.to[1]))) queueMove(e.id, e.from, e.to);
      if (u && u.own === 'p') play(u.type === 'nave' ? 'sail' : 'step', u.mounted ? 1.2 : 1);
      break;
    }
    case 'foundingStarted': if (e.own === 'p') play('hammer'); startSite(e.id); { const [x, y] = wc(e.c, e.r); dust(x, y + 8, 8, '150,122,84', 1.5); } break;
    case 'colonyFounded': {
      const col = C(e.colonyId);
      if (!col) break;
      if (col.own === 'p') { founded.push(col.id); play('found'); }
      if (col.own === 'p' || isVisible(col.c, col.r)) { startRise(col.id); const [x, y] = wc(col.c, col.r); dust(x, y + 10, 22, '170,140,96', 2.4); }
      break;
    }
    case 'attackPrompt': onAttackPrompt(e.unitId, e.c, e.r); break;
    case 'combat': { play('combat'); const [x, y] = wc(e.c, e.r); dust(x, y, 14, '200,200,200', 2); break; }
    case 'blocked': if (selUnit()?.id === e.id) toast('Percorso bloccato.'); break;
    case 'treasureMap': play('treasure'); toast('Mappa del tesoro: il punto è segnato sulla carta (tocca il messaggio nel registro).'); break;
    case 'gameOver': play(e.result === 'win' ? 'win' : 'lose'); openModal(e.result === 'win' ? 'win' : 'lose', e.by ?? ''); break;
  }
});

initActions();
initSceneDrag();
// l'audio parte al primo gesto dell'utente, come chiedono i browser
const unlock = () => { unlockAudio(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
loadArt(() => { flags.dirty = true; });
initInput(overlay);
if (!load()) { startNewGame(); openModal('intro'); }
refresh(); renderLog();
if (document.fonts?.ready) document.fonts.ready.then(() => flags.dirty = true);

let lastGL = 0;
function frame(t: number) {
  stepAnims(t);
  const sitesOnScreen = !!S && S.units.some(u => u.task);
  const animating = busy() || (sitesOnScreen && !reduceMotion);
  if (glOn() && S && (flags.dirty || (seaMoving() && t - lastGL > 33))) { drawTerrain(t); lastGL = t; }
  if (flags.dirty || animating) render(t);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// per i test automatici
import { endTurnUI } from './ui/actions';
import { startFounding } from './engine/colony';
import { findPath, advance } from './engine/movement';
import { newGame } from './engine/game';
import { centerOn, zoomAt } from './render/camera';
(window as any).__approdi = { get S() { return S; }, ui, refresh, endTurnUI, startFounding, findPath, advance, newGame, centerOn, zoomAt, U, C, openModal, artKeys, updateVis, play };
