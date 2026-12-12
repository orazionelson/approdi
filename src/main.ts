// Avvio: collega motore, grafica e interfaccia.
import './styles.css';
import { S, U, C, isVisible, updateVis } from './engine/state';
import { on } from './engine/events';
import { initTerrain, resizeTerrain, drawTerrain, glOn, reduceMotion, seaMoving } from './render/terrain';
import { initOverlay, resizeOverlay, render } from './render/renderer';
import { flags, clampCam, wc } from './render/camera';
import { stepAnims, busy, queueMove, startRise, startSite, dust, floatText, flash, burst, burn, lunge } from './render/anim';
import { refresh, renderLog, $, fitTop } from './ui/hud';
import { openModal } from './ui/modals';
import { initActions, load, startNewGame, founded, onAttackPrompt } from './ui/actions';
import { initInput } from './ui/input';
import { initSceneDrag } from './ui/scene';
import { resolveAttack } from './engine/combat';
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
window.addEventListener('resize', () => { resize(); fitTop(); });
document.fonts?.ready.then(fitTop);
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
      else if (/marciano verso|sbarca milizie|ondata della spedizione|truppe della Compagnia sbarcano/.test(m)) play('war', .6);
      else if (/dichiarano l’autogoverno/.test(m)) play('war');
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
    case 'combat': {
      play('combat');
      const [x, y] = wc(e.c, e.r), [ax, ay] = wc(e.from[0], e.from[1]);
      if (U(e.aid)) lunge(e.aid, e.from, [e.c, e.r]);
      // lo scontro avviene a metà strada, quando l'attaccante arriva in fondo allo scatto
      setTimeout(() => {
        const mx = ax + (x - ax) * .6, my = ay + (y - ay) * .6 - 10;
        flash(mx, my);
        burst(mx, my, 16, '225,225,215', { up: .02, spread: 1.6, size: 5, life: 1400 });
        burst(x, y + 6, 10, '150,122,84', { up: .015, spread: 1.5, size: 3, life: 800 });
        const mine = e.attacker === 'p' ? e.win : e.defender === 'p' ? !e.win : null;
        const col = mine === null ? '#fff6dc' : mine ? '#9be37a' : '#ff8a70';
        const text = e.kind === 'bombard' ? (e.win ? 'Bombardata!' : 'Respinto') : e.kind === 'naval' ? (e.win ? 'Colpita!' : 'Respinto') : e.kind === 'raid' ? 'Razzia!' : e.kind === 'capture' ? 'Conquistata!' : e.kind === 'village' && e.win ? 'Distrutto' : e.win ? 'Vittoria' : 'Respinto';
        floatText(x, y, text, col, 2400);
        if (e.kind === 'raid' || (e.kind === 'bombard' && e.win)) { burn(x, y + 4); play('war', .5); }
        if (e.kind === 'naval' || e.kind === 'bombard') burst(ax, ay - 4, 14, '235,235,230', { up: .03, spread: 1.2, size: 6, life: 1600 });
        if (e.kind === 'capture') { burst(x, y, 24, '200,200,200', { up: .03, spread: 2.2, size: 6, life: 1800 }); startRise(C(S.colonies.find(o => o.c === e.c && o.r === e.r)?.id ?? -1)?.id ?? -1); }
        flags.dirty = true;
      }, reduceMotion ? 0 : 230);
      break;
    }
    case 'grow': {
      const col = C(e.colonyId);
      if (!col || !(col.own === 'p' || isVisible(col.c, col.r))) break;
      const [x, y] = wc(col.c, col.r);
      floatText(x, y, '+1 colono', col.own === 'p' ? '#9be37a' : '#fff6dc', 2000);
      burst(x, y - 6, 18, '255,236,150', { up: .04, spread: 1.6, size: 2.5, life: 900 });
      // passando a uno stadio più grande, il paese si ricompone
      if ([3, 6, 10].includes(e.pop)) startRise(col.id);
      if (col.own === 'p') play('grow');
      break;
    }
    case 'launched': {
      const col = C(e.colonyId);
      if (!col || !(col.own === 'p' || isVisible(col.c, col.r))) break;
      const [x, y] = wc(col.c, col.r);
      floatText(x, y, 'Varo!', col.own === 'p' ? '#9be37a' : '#fff6dc', 2200);
      burst(x, y + 8, 20, '220,240,250', { up: .03, spread: 1.8, size: 3, life: 1200 });
      if (col.own === 'p') play('build');
      break;
    }
    case 'blocked': if (selUnit()?.id === e.id) toast('Percorso bloccato.'); break;
    case 'taxOffer': if (!S.over) { play('open'); setTimeout(() => { if (!S.over && ui.modal !== 'win' && ui.modal !== 'lose') openModal('tax'); }, 300); } break;
    case 'treasureMap': play('treasure'); toast('Mappa del tesoro: il punto è segnato sulla carta (tocca il messaggio nel registro).'); break;
    case 'gameOver': play(e.result === 'win' ? 'win' : 'lose'); openModal(e.result === 'win' ? 'win' : 'lose', e.result === 'win' ? e.how ?? 'charter' : e.by ?? ''); break;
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
  if (flags.dirty || animating) { render(t); syncZoom(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// per i test automatici
import { endTurnUI, syncZoom } from './ui/actions';
import { startFounding } from './engine/colony';
import { findPath, advance } from './engine/movement';
import { newGame } from './engine/game';
import { centerOn, zoomAt, sc } from './render/camera';
(window as any).__approdi = { get S() { return S; }, ui, refresh, endTurnUI, startFounding, findPath, advance, newGame, centerOn, zoomAt, screenOf: sc, U, C, openModal, artKeys, updateVis, play, resolve: resolveAttack };
