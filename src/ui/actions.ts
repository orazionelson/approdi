// Comandi del giocatore: pulsanti, tasti, tocchi sulla mappa.
import type { Good, Rival, SkillKey, BuildingKey, ShipKind } from '../engine/data';
import { S, T, U, C, colWorkers, colonyAt, myUnitsAt, isEmporio, unitName, log, type Unit } from '../engine/state';
import { TERR, isRival } from '../engine/data';
import { endTurn, movable, newGame, serialize, deserialize } from '../engine/game';
import { orderMove, findPath } from '../engine/movement';
import { startFounding, cancelFounding, joinColony, assignJob, setJobGood, leaveColony, boardShip, armUnit, disarmUnit, mountUnit, dismountUnit, build, loadCargo, unloadCargo, orderShip } from '../engine/colony';
import { declareWar, makePeace, giftVillage, foreignAt, navalTarget, posOf, ownerOf, resolveAttack, type Foreign } from '../engine/combat';
import { sell, buy, recruit } from '../engine/market';
import { updateVis } from '../engine/state';
import { cam, centerOn, ensureVisible, flags, pickHex, zoomAt, view, ZOOM_MIN, ZOOM_MAX } from '../render/camera';
import { inb } from '../engine/hex';
import { setCourse } from '../engine/school';
import { animateScene } from './scene';
import { startDrain } from '../engine/missions';
import { acceptTax, protestTax, payTribute, declareIndependence } from '../engine/company';
import { CHAPTERS } from './manual';
import { glyph } from './glyphs';
import { advise } from './advisor';
import { play, audio, setMusic, setSfx, unlockAudio } from '../audio/sound';
import { settings, setSeaAnim } from '../render/terrain';
import { ui, selUnit, portShip } from './state';
import { refresh, renderLog, toast, $ } from './hud';
import { openModal, closeModal, renderModal } from './modals';

const KEY = 'approdi.save.v1';
export function save(quiet = true) {
  try { localStorage.setItem(KEY, serialize()); if (!quiet) toast('Partita salvata.'); }
  catch { if (!quiet) toast('Il browser non permette di salvare qui.'); }
}
export function load(): boolean {
  let txt: string | null = null;
  try { txt = localStorage.getItem(KEY); } catch { return false; }
  if (!txt || !deserialize(txt)) return false;
  ui.sel = null; ui.picked = null;
  const u = S.units.find(x => x.own === 'p' && !x.inColony) || S.colonies.find(o => o.own === 'p');
  if (u) centerOn(u.c, u.r);
  return true;
}
export function startNewGame(diff = 1) {
  closeModal();
  const ship = newGame(undefined, diff);
  ui.sel = { kind: 'unit', id: ship.id }; ui.picked = null;
  centerOn(ship.c + (view.w < 720 ? 2 : 6), ship.r);
  save(true); refresh(); renderLog();
}

export function selectNext(auto: boolean) {
  const list = movable();
  if (!list.length) { ui.sel = null; if (!auto) toast('Tutte le unità hanno mosso: premi Fine turno.'); return; }
  const cur = selUnit();
  let i = cur ? list.findIndex(u => u.id > cur.id) : 0; if (i < 0) i = 0;
  const u = list[i]; ui.sel = { kind: 'unit', id: u.id }; ensureVisible(u.c, u.r);
}
/** Colonia appena fondata dal giocatore: dopo il fine turno la camera ci va. */
export const founded: number[] = [];
export function endTurnUI(keepColony = false) {
  if (!keepColony && ui.modal !== 'win' && ui.modal !== 'lose') closeModal();
  founded.length = 0;
  play('endTurn');
  endTurn();
  save(true);
  const col = founded.length ? C(founded[founded.length - 1]) : undefined;
  if (keepColony) { /* si resta nella scena */ }
  else if (col && col.own === 'p') { ui.sel = { kind: 'colony', id: col.id }; centerOn(col.c, col.r); }
  else selectNext(true);
  refresh();
}
function askAttack(u: Unit, f: Foreign) {
  const [c, r] = posOf(f);
  ui.pending = { uid: u.id, c, r }; openModal('attack');
}
export function onAttackPrompt(unitId: number, c: number, r: number) {
  const u = U(unitId), f = u ? navalTarget(u, c, r) ?? foreignAt(c, r, 'p') : null;
  if (u && f && selUnit() === u) askAttack(u, f);
}
function moveSelected(u: Unit, c: number, r: number) {
  const res = orderMove(u, c, r);
  if ('attack' in res) { askAttack(u, res.attack); return; }
  if (!res.ok) { toast(res.reason); return; }
  refresh();
  if (u.mp <= 0 && !colonyAt(u.c, u.r) && !isEmporio(u.c, u.r) && !(u.type === 'nave' && S.units.some(p => p.aboard === u.id)))
    setTimeout(() => { if (selUnit() === u && u.mp <= 0) { selectNext(true); refresh(); } }, 450);
}
function found(u: Unit | null) {
  if (!u) return;
  const why = startFounding(u);
  if (why) { toast(why); return; }
  refresh();
}

/** Tocco sulla mappa: seleziona, muove, attacca o mostra informazioni. */
export function tap(sx: number, sy: number) {
  if (!S) return;
  const [c, r] = pickHex(sx, sy); if (!inb(c, r)) return;
  const t = T(c, r), su = selUnit(), here = myUnitsAt(c, r), c0 = colonyAt(c, r), col = c0 && c0.own === 'p' ? c0 : undefined;
  ui.hoverPath = null;
  if (su && !(su.c === c && su.r === r)) {
    const others = here.filter(u => u !== su);
    const boarding = su.type === 'colono' && TERR[t.t].water && here.some(x => x.type === 'nave');
    if (others.length && !col && !boarding) { ui.sel = { kind: 'unit', id: others[0].id }; others[0].sentry = 0; play('select'); refresh(); return; }
    moveSelected(su, c, r); return;
  }
  if (su && su.c === c && su.r === r && !su.aboard) {
    if (col) { ui.sel = { kind: 'colony', id: col.id }; refresh(); return; }
    if (here.length > 1) { const i = here.indexOf(su); const n = here[(i + 1) % here.length]; ui.sel = { kind: 'unit', id: n.id }; refresh(); return; }
    refresh(); return;
  }
  if (col) { ui.sel = { kind: 'colony', id: col.id }; refresh(); return; }
  if (here.length) { const u = here.find(x => x.mp > 0) || here[0]; ui.sel = { kind: 'unit', id: u.id }; u.sentry = 0; play('select'); refresh(); return; }
  ui.sel = { kind: 'tile', c, r }; refresh();
}
export function hover(sx: number, sy: number) {
  const [c, r] = pickHex(sx, sy);
  if (ui.hoverTile && ui.hoverTile[0] === c && ui.hoverTile[1] === r) return;
  ui.hoverTile = inb(c, r) ? [c, r] : null;
  const su = selUnit();
  ui.hoverPath = su && !su.inColony && !su.task && ui.hoverTile && !su.path ? findPath(su, c, r) : null;
  flags.dirty = true;
}

export function initActions() {
  document.addEventListener('click', e => {
    const target = e.target as HTMLElement;
    const logLine = target.closest<HTMLElement>('#log [data-c]');
    if (logLine) { centerOn(+logLine.dataset.c!, +logLine.dataset.r!); return; }
    const el = target.closest<HTMLElement>('[data-act]');
    if (!el) return;
    const a = el.dataset.act!, su = selUnit(), id = el.dataset.id ? +el.dataset.id : 0;
    const colM = ui.modal === 'colony' ? C(ui.modalArg as number) : undefined;
    switch (a) {
      case 'found': found(su); break;
      case 'cancelsite': if (su) { cancelFounding(su); refresh(); } break;
      case 'join': if (su) { const col = colonyAt(su.c, su.r)!; joinColony(su, col); log(unitName(su) + ' entra a ' + col.name + '.', col.c, col.r); ui.sel = { kind: 'colony', id: col.id }; refresh(); } break;
      case 'board': if (su) { const s = U(id); const err = s ? boardShip(su, s) : null; if (err) toast(err); else if (s) ui.sel = { kind: 'unit', id: s.id }; refresh(); } break;
      case 'arm': if (su) { const err = armUnit(su); if (err) toast(err); refresh(); } break;
      case 'disarm': if (su) { disarmUnit(su); refresh(); } break;
      case 'drain': if (su) { const err = startDrain(su); if (err) toast(err); else play('hammer'); refresh(); } break;
      case 'canceldrain': if (su) { su.drain = null; refresh(); } break;
      case 'mount': if (su) { const err = mountUnit(su); if (err) toast(err); refresh(); } break;
      case 'dismount': if (su) { dismountUnit(su); refresh(); } break;
      case 'skip': if (su) { su.sentry = 1; su.path = null; selectNext(false); refresh(); } break;
      case 'cancelpath': if (su) { su.path = null; refresh(); } break;
      case 'toemp': if (su) moveSelected(su, S.emporio[0], S.emporio[1]); break;
      case 'sel': { ui.sel = { kind: 'unit', id }; const u = U(id); if (u) u.sentry = 0; refresh(); break; }
      case 'next': selectNext(false); refresh(); break;
      case 'end': endTurnUI(); break;
      case 'endscene': {
        if (!colM) break;
        const before: Record<string, number> = { ...colM.store }, ids = new Set(colWorkers(colM).map(u => u.id));
        ui.picked = null; ui.plot = null;
        endTurnUI(true);
        if (ui.modal === 'colony' && colM.own === 'p') animateScene(colM, before, ids);
        else if (ui.modal === 'colony') closeModal();
        break;
      }
      case 'opencol': play('open'); openModal('colony', id); break;
      case 'market': if (su) { play('coin'); openModal('market', su.id); } break;
      case 'diplo': openModal('diplo'); break;
      case 'close': closeModal(); refresh(); break;
      case 'donew': startNewGame(el.dataset.d ? +el.dataset.d : (S.diff ?? 1)); openModal('intro'); break;
      case 'pick': e.stopPropagation(); ui.picked = ui.picked === id ? null : id; renderModal(); break;
      case 'unpick': ui.picked = null; renderModal(); break;
      case 'tile': case 'bld': {
        if (!ui.picked || !colM) break;
        const u = U(ui.picked)!;
        const err = assignJob(colM, u, a === 'tile' ? { k: 't', c: +el.dataset.c!, r: +el.dataset.r! } : { k: 'b', b: el.dataset.b as BuildingKey });
        if (err) toast(err);
        ui.picked = null; refresh(); break;
      }
      case 'course': { e.stopPropagation(); const u = U(id); if (u && colM) { const err = setCourse(colM, u, el.dataset.s as SkillKey); if (err) toast(err); else play('select'); } refresh(); break; }
      case 'plot': { e.stopPropagation(); const k = el.dataset.b as BuildingKey; ui.plot = k && ui.plot !== k ? k : null; renderModal(); break; }
      case 'colview': ui.colonyView = ui.colonyView === 'scena' ? 'elenco' : 'scena'; try { localStorage.setItem('approdi.colonyView', ui.colonyView); } catch { /* ignora */ } ui.picked = null; ui.plot = null; renderModal(); break;
      case 'good': { e.stopPropagation(); const u = U(id); if (u) setJobGood(u, el.dataset.g as Good); refresh(); break; }
      case 'leave': { const u = ui.picked ? U(ui.picked) : undefined; if (u) { if (u.aboard) { u.aboard = 0; u.mp = 0; } else { const err = leaveColony(u); if (err) toast(err); } } ui.picked = null; refresh(); break; }
      case 'boardp': { const u = ui.picked ? U(ui.picked) : undefined, s = id ? U(id) : colM ? portShip(colM) : undefined; if (u && s) { const err = boardShip(u, s); if (err) toast(err); } ui.picked = null; refresh(); break; }
      case 'build': if (colM) { if (build(colM, el.dataset.b as BuildingKey)) { play('build'); ui.plot = null; } refresh(); } break;
      case 'dockship': e.stopPropagation(); ui.dockShip = id; renderModal(); break;
      case 'ordership': if (colM) { const err = orderShip(colM, el.dataset.k as ShipKind); if (err) toast(err); else play('hammer'); refresh(); } break;
      case 'load': if (colM) { loadCargo(colM, el.dataset.g as Good, portShip(colM)); refresh(); } break;
      case 'unload': if (colM) { if (unloadCargo(colM, el.dataset.g as Good, portShip(colM))) toast('Oltre la capienza: l’eccesso andrà perso a fine turno.'); refresh(); } break;
      case 'sell': { const s = U(ui.modalArg as number); if (s) { sell(s, el.dataset.g as Good, s.cargo?.[el.dataset.g as Good] || 0); play('coin'); refresh(); } break; }
      case 'buy': { const s = U(ui.modalArg as number); if (s) { const err = buy(s, el.dataset.g as Good, 100); if (err) toast(err); else play('coin'); refresh(); } break; }
      case 'recruit': { const s = U(ui.modalArg as number); if (s) { const err = recruit(s, (el.dataset.s || null) as SkillKey | null); if (err) toast(err); else play('recruit'); refresh(); } break; }
      case 'war': declareWar(el.dataset.f as Rival); refresh(); break;
      case 'peace': { const err = makePeace(el.dataset.f as Rival); if (err) toast(err); refresh(); break; }
      case 'taxok': acceptTax(); play('coin'); if (ui.modal === 'tax') closeModal(); refresh(); renderLog(); break;
      case 'taxno': { const err = protestTax(); if (err) toast(err); else { play('war', .4); if (ui.modal === 'tax') closeModal(); } refresh(); renderLog(); break; }
      case 'indep': openModal('indep'); break;
      case 'doindep': { const err = declareIndependence(); if (err) toast(err); else { play('war'); closeModal(); } refresh(); renderLog(); break; }
      case 'man': {
        ui.manualPage = el.dataset.p as typeof ui.manualPage;
        try { localStorage.setItem('approdi.manuale', ui.manualPage); } catch { /* ignora */ }
        if (ui.modal !== 'manual') openModal('manual'); else renderModal();
        document.querySelector('.manual .mbody')?.scrollTo(0, 0);
        document.querySelector<HTMLElement>('.manual .mnav .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        break;
      }
      case 'advisor': openModal('advisor'); break;
      case 'tip': {
        const t = advise()[+el.dataset.i!]; if (!t?.act) break;
        const a = t.act;
        if (ui.modal) closeModal();
        if (a.k === 'colony') { const o = C(a.id); if (o) { centerOn(o.c, o.r); ui.sel = { kind: 'colony', id: o.id }; play('open'); openModal('colony', o.id); } }
        else if (a.k === 'unit') { const u = U(a.id); if (u) { ui.sel = { kind: 'unit', id: u.id }; u.sentry = 0; centerOn(u.c, u.r); } }
        else if (a.k === 'tile') { ui.sel = { kind: 'tile', c: a.c, r: a.r }; centerOn(a.c, a.r); }
        else if (a.k === 'modal') openModal(a.m, a.id ?? null);
        else selectNext(false);
        refresh(); break;
      }
      case 'tribute': { const err = payTribute(); if (err) toast(err); else play('coin'); refresh(); renderLog(); break; }
      case 'gift': { const err = giftVillage(el.dataset.v!); if (err) toast(err); refresh(); break; }
      case 'doattack': {
        const p = ui.pending, u = p ? U(p.uid) : undefined, f = p && u ? navalTarget(u, p.c, p.r) ?? foreignAt(p.c, p.r, 'p') : null;
        closeModal();
        if (u && f && u.mp > 0) { const o = ownerOf(f); if (isRival(o) && !S.fac[o].war) declareWar(o); resolveAttack(u, f); updateVis(); }
        ui.pending = null; refresh(); break;
      }
    }
  });
  document.addEventListener('keydown', e => {
    if ((e.target as HTMLElement).closest?.('input,textarea')) return;
    if (e.key === 'Escape') {
      if (ui.modal) { if (ui.picked) { ui.picked = null; renderModal(); } else { closeModal(); refresh(); } }
      else { ui.sel = null; refresh(); }
      closeMenu(); return;
    }
    if (ui.modal === 'manual' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const i = CHAPTERS.findIndex(c => c[0] === ui.manualPage), n = CHAPTERS[i + (e.key === 'ArrowRight' ? 1 : -1)];
      if (n) document.querySelector<HTMLElement>(`.manual [data-act="man"][data-p="${n[0]}"]`)?.click();
      return;
    }
    if (ui.modal) return;
    const su = selUnit();
    if (e.key === 'Enter') { e.preventDefault(); endTurnUI(); }
    else if (e.key === 'n' || e.key === 'N') { selectNext(false); refresh(); }
    else if (e.key === 'd' || e.key === 'D') openModal('diplo');
    else if (e.key === 'c' || e.key === 'C') openModal('advisor');
    else if ((e.key === 'f' || e.key === 'F') && su) found(su);
    else if ((e.key === 's' || e.key === 'S') && su) { su.sentry = 1; su.path = null; selectNext(false); refresh(); }
    else if (e.key === '+' || e.key === '=') zoomAt(view.w / 2, view.h / 2, cam.z * 1.2);
    else if (e.key === '-') zoomAt(view.w / 2, view.h / 2, cam.z / 1.2);
  });
  // pulsanti dello zoom: avvicinano o allontanano attorno al centro dello schermo, come i tasti + e −
  $('bZin').onclick = () => { zoomAt(view.w / 2, view.h / 2, cam.z * 1.25); syncZoom(); };
  $('bZout').onclick = () => { zoomAt(view.w / 2, view.h / 2, cam.z / 1.25); syncZoom(); };
  $('modal').addEventListener('click', e => { if (e.target === $('modal')) { closeModal(); refresh(); } });
  $('bEnd').onclick = () => endTurnUI();
  $('bNext').onclick = () => { selectNext(false); refresh(); };
  $('bDip').onclick = () => { closeMenu(); openModal('diplo'); };
  $('bAdv').onclick = () => { closeMenu(); openModal('advisor'); };
  $('bMenu').onclick = e => { e.stopPropagation(); const m = $('menu'); m.hidden = !m.hidden; $('bMenu').setAttribute('aria-expanded', String(!m.hidden)); };
  $('mHelp').onclick = () => { closeMenu(); openModal('manual'); };
  $('mSave').onclick = () => { closeMenu(); save(false); };
  $('mLoad').onclick = () => { closeMenu(); if (load()) { refresh(); renderLog(); toast('Partita caricata.'); } else toast('Nessun salvataggio trovato in questo browser.'); };
  $('mNew').onclick = () => { closeMenu(); openModal('new'); };
  // pulsanti della barra e voci del menu con la loro icona
  const deco = (id: string, icon: string, html: string) => { const el = $(id); el.innerHTML = glyph(icon) + html; if (el.tagName === 'BUTTON' && el.closest('#top') && !el.closest('#menu')) el.setAttribute('aria-label', el.textContent!.replace(/\s+(N|Invio)$/, '').trim()); };
  deco('bNext', 'avanti', '<span class="bl">Prossima</span> <kbd>N</kbd>');
  deco('bEnd', 'timone', '<span class="bl">Fine turno</span> <kbd class="hide-s">Invio</kbd>');
  deco('bDip', 'pergamena', '<span class="bl">Diplomazia</span>');
  deco('bMenu', 'menu', '<span class="bl">Menu</span>');
  deco('mHelp', 'libro', 'Manuale');
  deco('mSave', 'forziere', 'Salva partita');
  deco('mLoad', 'forziere', 'Carica ultimo salvataggio');
  deco('mNew', 'carta', 'Nuova partita…');
  const seaLabel = () => deco('mSea', 'onde', 'Mare animato: ' + (settings.seaAnim ? 'sì' : 'no'));
  seaLabel();
  $('mSea').onclick = () => { setSeaAnim(!settings.seaAnim); seaLabel(); flags.dirty = true; };
  const audioLabels = () => { deco('mMusic', 'nota', 'Musica: ' + (audio.music ? 'sì' : 'no')); deco('mSfx', 'campana', 'Effetti sonori: ' + (audio.sfx ? 'sì' : 'no')); };
  audioLabels();
  $('mMusic').onclick = () => { unlockAudio(); setMusic(!audio.music); audioLabels(); };
  $('mSfx').onclick = () => { unlockAudio(); setSfx(!audio.sfx); audioLabels(); play('select'); };
  document.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('.menuwrap')) closeMenu(); });
}
export function closeMenu() { $('menu').hidden = true; $('bMenu').setAttribute('aria-expanded', 'false'); }

/** Spegne «+» o «−» quando lo zoom è al limite (chiamata a ogni ridisegno della mappa). */
let lastZ = 0;
export function syncZoom() {
  if (cam.z === lastZ) return;
  lastZ = cam.z;
  ($('bZin') as HTMLButtonElement).disabled = cam.z >= ZOOM_MAX - 1e-3;
  ($('bZout') as HTMLButtonElement).disabled = cam.z <= ZOOM_MIN + 1e-3;
}
