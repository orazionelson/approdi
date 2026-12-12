// Scena della colonia: la campagna attorno (vero terreno), la piazza con i lotti degli edifici, la banchina.
import { GOODS, GN, GC, GROW, BLD, SKILL, TERR, SHIPS, SHIP_KEYS } from '../engine/data';
import type { BuildingKey } from '../engine/data';
import { inb, ndir } from '../engine/hex';
import { T, U, colWorkers, mapUnitsAt, passengers, holdsUsed, holdsOf, shipDef, roomFor, unitName, villageAt, type Colony, type Unit } from '../engine/state';
import { calcColony, centerOut, capOf, workerTileOut, bldWorkers, canAfford, tname, tileYield, goodsOfTile, buildBlock, shipBlock } from '../engine/colony';
import { defenseOf } from '../engine/combat';
import { coursesFor, schoolLevel, LEVEL_NAME } from '../engine/school';
import { wc, HEX } from '../render/camera';
import { snapshotTerrain } from '../render/terrain';
import { personArtUrl, artUrl, buildingArt, shipArtUrl } from '../render/art';
import { ui, portShips, portShip } from './state';
import { esc } from './hud';
import { goodIcon } from './icons';
import { glyph } from './glyphs';

/** Lotti della piazza: posizione della base in percentuale sull'immagine della piazza. */
const PLOTS: [BuildingKey, number, number][] = [
  ['consiglio', 30, 30], ['scuola', 70, 30],
  ['falegnameria', 13, 50], ['fucina', 34, 54], ['tessitoria', 66, 54], ['magazzino', 87, 50],
  ['scuderia', 14, 82], ['officine', 38, 88], ['molo', 62, 88], ['palizzata', 86, 82],
];
/** Camini da cui esce il fumo quando si lavora (posizione sull'illustrazione, in percentuale). */
const SMOKE: Partial<Record<BuildingKey, [number, number]>> = { fucina: [62, 16], officine: [68, 12] };
/** Molo, porto e cantiere navale occupano lo stesso lotto: si mostra il livello più alto. */
export const dockLevel = (col: Colony): BuildingKey => col.b.cantiere_navale ? 'cantiere_navale' : col.b.porto ? 'porto' : 'molo';
const plotImg = (col: Colony, k: BuildingKey) => k === 'scuola' ? buildingArt(['scuola', 'collegio', 'accademia'][schoolLevel(col) - 1] ?? 'scuola')
  : k === 'molo' ? buildingArt(dockLevel(col)) ?? buildingArt('molo') : buildingArt(k);
const plotName = (col: Colony, k: BuildingKey) => k === 'scuola' && col.b.scuola ? LEVEL_NAME[schoolLevel(col) as 1 | 2 | 3] : k === 'molo' ? BLD[dockLevel(col)].n : BLD[k].n;
const costText = (cost: object) => Object.entries(cost).map(([g, a]) => `${a} ${GN[g as keyof typeof GN].toLowerCase()}`).join(', ');

/** Figura trascinabile; tocco = sceglie, trascinamento = sposta. */
function fig(u: Unit, extra = '') {
  const url = personArtUrl(u), pk = ui.picked === u.id;
  const badge = u.course ? `<span class="fbadge" title="Turni di studio rimasti">${u.course.left}</span>` : '';
  const img = url ? `<img src="${url}" alt="" draggable="false">` : `<span class="fdot" style="border-color:${u.skill ? SKILL[u.skill].col : '#3a3a3a'}"></span>`;
  return `<button class="fig ${pk ? 'picked' : ''} ${extra}" data-act="pick" data-id="${u.id}" title="${esc(unitName(u))}" aria-label="${esc(unitName(u))}">${img}${badge}</button>`;
}

let landCache: { id: number; url: string } | null = null;
const LAND = 340;
/** Il terreno della campagna, fotografato una volta per colonia. */
function landImage(col: Colony): string | null {
  if (landCache && landCache.id === col.id) return landCache.url;
  const [x, y] = wc(col.c, col.r), R = LAND * .16;
  const shot = snapshotTerrain(x, y, R / HEX, LAND, LAND);
  if (!shot) return null;
  landCache = { id: col.id, url: shot.toDataURL('image/jpeg', .85) };
  return landCache.url;
}
export const resetLand = () => { landCache = null; };

function landHTML(col: Colony) {
  const R = LAND * .16, ws = colWorkers(col), bg = landImage(col);
  let h = `<section class="sc-land" style="${bg ? `background-image:url(${bg})` : ''}"><div class="sc-label">Campagna</div>`;
  const hex = (c: number, r: number, inner: string, cls: string, attrs: string) => {
    const [x0, y0] = wc(col.c, col.r), [x, y] = wc(c, r), z = R / HEX;
    const cx = LAND / 2 + (x - x0) * z, cy = LAND / 2 + (y - y0) * z;
    return `<div class="hx ${cls}" style="left:${(cx / LAND * 100).toFixed(2)}%;top:${(cy / LAND * 100).toFixed(2)}%;width:${(R * 1.732 / LAND * 100).toFixed(2)}%;height:${(R * 2 / LAND * 100).toFixed(2)}%" ${attrs}>${inner}</div>`;
  };
  const co = centerOut(col);
  h += hex(col.c, col.r, `<span class="hx-out">${Object.entries(co).map(([g, a]) => `+${a} ${GN[g as keyof typeof GN]}`).join('<br>')}</span>`, 'center', '');
  for (let i = 0; i < 6; i++) {
    const [a, b] = ndir(col.c, col.r, i);
    if (!inb(a, b)) continue;
    const t = T(a, b), mine = t.owner === col.id, ok = mine && (!TERR[t.t].water || !!col.b.molo);
    const w = ws.find(u => u.job && u.job.k === 't' && u.job.c === a && u.job.r === b);
    let inner = '';
    if (w && w.job && w.job.k === 't') inner = fig(w) + `<span class="hx-out">+${workerTileOut(w, col, a, b, w.job.g)} ${GN[w.job.g]}</span>`;
    else if (ok) inner = `<span class="hx-yield">${goodsOfTile(t).map(g => `${tileYield(t, g)} ${GN[g].toLowerCase()}`).join('<br>')}</span>`;
    else inner = `<span class="hx-yield">${mine ? 'serve un molo' : villageAt(a, b) ? 'villaggio' : 'fuori'}</span>`;
    const title = esc(tname(t) + (w && w.job && w.job.k === 't' && goodsOfTile(t).length > 1 ? ' · tocca per cambiare merce' : ''));
    h += hex(a, b, inner, `${ok ? 'ok' : 'off'} ${ok && ui.picked ? 'target' : ''}`, ok ? `data-act="tile" data-c="${a}" data-r="${b}" title="${title}"` : `title="${title}"`);
  }
  // cambio merce per i campi con più prodotti
  const multi = ws.filter(u => u.job && u.job.k === 't' && goodsOfTile(T(u.job.c, u.job.r)).length > 1);
  if (multi.length) {
    h += '<div class="sc-goods">';
    for (const u of multi) {
      const j = u.job as { c: number; r: number; g: string };
      h += `<div><b>${esc(tname(T(j.c, j.r)))}</b> ${goodsOfTile(T(j.c, j.r)).map(g => `<button class="gbtn ${g === j.g ? 'on' : ''}" data-act="good" data-id="${u.id}" data-g="${g}">${GN[g]}</button>`).join('')}</div>`;
    }
    h += '</div>';
  }
  return h + '</section>';
}

function townHTML(col: Colony) {
  const r = calcColony(col), piazza = artUrl('scena/piazza');
  let h = `<section class="sc-town"><div class="sc-plaza" style="${piazza ? `background-image:url(${piazza})` : ''}"><div class="sc-label">Paese</div>`;
  // due strati: prima le illustrazioni (le più vicine davanti), poi tutte le scritte sopra,
  // così un edificio in primo piano non copre il nome o i lavoratori di quello dietro
  const order = PLOTS.slice().sort((a, b) => a[2] - b[2]);
  const actOf = (k: BuildingKey) => col.b[k] && BLD[k].work && ui.picked ? `data-act="bld" data-b="${k}"` : `data-act="plot" data-b="${k}"`;
  for (const [k, x, y] of order) {
    const B = BLD[k], built = !!col.b[k], img = plotImg(col, k), open = ui.plot === k;
    const ws = built && B.work ? bldWorkers(col, k) : [];
    const target = built && B.work && ui.picked ? 'target' : '';
    h += `<div class="plot ${built ? 'built' : 'empty'} ${target} ${open ? 'open' : ''}" style="left:${x}%;top:${y}%;z-index:${Math.round(y)}" ${actOf(k)} tabindex="0" title="${esc(plotName(col, k))}">`;
    if (built && img) h += `<span class="pimgw"><img class="pimg" src="${img}" alt="" draggable="false">${SMOKE[k] && ws.length ? `<span class="smoke" style="left:${SMOKE[k]![0]}%;top:${SMOKE[k]![1]}%"><i></i><i></i><i></i></span>` : ''}</span>`;
    else if (built) h += `<span class="pph">${esc(plotName(col, k))}</span>`;
    else h += `<span class="pstake"></span>`;
    h += '</div>';
  }
  for (const [k, x, y] of order) {
    const B = BLD[k], built = !!col.b[k];
    const ws = built && B.work ? bldWorkers(col, k) : [];
    h += `<div class="plabel ${built ? 'built' : 'empty'}" style="left:${x}%;top:${y}%" ${actOf(k)}>`;
    if (!built) h += `<span class="ptag">${esc(B.n)}${!buildBlock(col, k) ? ' · si può costruire' : ''}</span>`;
    if (built) h += `<span class="pname">${esc(plotName(col, k))}</span>`;
    if (ws.length || (built && B.work)) {
      h += `<span class="pworkers">${ws.map(u => fig(u, 'small')).join('')}${'<span class="pslot"></span>'.repeat(Math.max(0, 3 - ws.length))}</span>`;
      if (k === 'consiglio') h += `<span class="pout">+${r.bout.consiglio || 1} autonomia</span>`;
      else if (B.out && ws.length) h += `<span class="pout ${r.short[k] ? 'neg' : ''}">+${r.bout[k] || 0} ${GN[B.out].toLowerCase()}${r.short[k] ? ' · manca ' + GN[B.in!].toLowerCase() : ''}</span>`;
    }
    if (k === 'molo' && col.yard) h += `<span class="pout">${SHIPS[col.yard.k].n.toLowerCase()} sullo scalo · ${col.yard.left} ${col.yard.left === 1 ? 'turno' : 'turni'}</span>`;
    h += '</div>';
  }
  h += '</div>';
  if (ui.plot) h += plotPopover(col, ui.plot);
  return h + '</section>';
}

function plotPopover(col: Colony, k: BuildingKey) {
  const B = BLD[k], built = !!col.b[k];
  let h = `<div class="pop" role="dialog" aria-label="${esc(plotName(col, k))}"><div class="pop-head">${plotImg(col, k) ? `<img src="${plotImg(col, k)}" alt="">` : ''}<div><b>${esc(plotName(col, k))}</b><small>${esc(k === 'scuola' && built ? 'Corsi: ' + (schoolLevel(col) >= 3 ? 'tutti' : schoolLevel(col) === 2 ? 'mestieri, veterani, esploratori, agronomi, mastri, piloti' : 'mestieri di base') : k === 'molo' && built ? BLD[dockLevel(col)].d : B.d)}</small></div><button class="btn small" data-act="plot" data-b="">Chiudi</button></div>`;
  if (!built) {
    const req = B.requires && !col.b[B.requires];
    const ok = !buildBlock(col, k);
    h += `<p class="meta">${req ? 'Prima serve: ' + BLD[B.requires!].n + '.' : 'Costo: ' + Object.entries(B.cost!).map(([g, a]) => `<span class="${(col.store[g as keyof typeof GN] || 0) >= a! ? '' : 'neg'}">${a} ${GN[g as keyof typeof GN].toLowerCase()} (${col.store[g as keyof typeof GN] || 0})</span>`).join(', ')}</p>`;
    h += `<button class="btn ${ok ? 'primary' : ''}" data-act="build" data-b="${k}" ${ok ? '' : 'disabled'}>Costruisci</button>`;
  } else {
    if (k === 'scuola') {
      for (const up of ['collegio', 'accademia'] as BuildingKey[]) {
        const U2 = BLD[up];
        if (col.b[up] || (U2.requires && !col.b[U2.requires])) continue;
        const ok = canAfford(col, U2.cost);
        h += `<p class="meta">Ampliamento a ${U2.n}: ${U2.d.toLowerCase()}. Costo ${Object.entries(U2.cost!).map(([g, a]) => `${a} ${GN[g as keyof typeof GN].toLowerCase()}`).join(', ')}.</p><button class="btn small ${ok ? 'primary' : ''}" data-act="build" data-b="${up}" ${ok ? '' : 'disabled'}>Amplia</button>`;
        break;
      }
      for (const st of bldWorkers(col, 'scuola')) {
        const cs = coursesFor(col, st);
        h += `<div class="course"><b>${esc(unitName(st))}</b> studia da ${st.course ? SKILL[st.course.to].n.toLowerCase() + ' · ' + st.course.left + (st.course.left === 1 ? ' turno' : ' turni') : '—'}${cs.length > 1 ? `<span class="goods">${cs.map(c => `<button class="gbtn ${st.course?.to === c.to ? 'on' : ''}" data-act="course" data-id="${st.id}" data-s="${c.to}">${SKILL[c.to].n}</button>`).join('')}</span>` : ''}</div>`;
      }
    }
    if (k === 'molo') h += dockUpgrades(col);
    if (B.work) h += `<p class="meta">Trascina qui un colono, o toccalo e poi tocca l’edificio. Posti: ${bldWorkers(col, k).length} su 3.</p>`;
  }
  return h + '</div>';
}

/** Ampliamenti del molo (porto, cantiere navale) e navi da varare. */
function dockUpgrades(col: Colony) {
  let h = '';
  for (const up of ['porto', 'cantiere_navale'] as BuildingKey[]) {
    const U2 = BLD[up];
    if (col.b[up] || (U2.requires && !col.b[U2.requires])) continue;
    const why = buildBlock(col, up);
    h += `<p class="meta">Ampliamento a ${U2.n}: ${esc(U2.d.toLowerCase())}. Costo ${costText(U2.cost!)}.${why && why !== 'Materiali insufficienti.' ? ` <span class="neg">${esc(why)}</span>` : ''}</p><button class="btn small ${why ? '' : 'primary'}" data-act="build" data-b="${up}" ${why ? 'disabled' : ''}>Amplia</button>`;
    break;
  }
  return h + yardHTML(col);
}
/** Lo scalo del cantiere navale: la nave in costruzione o le navi da impostare. */
export function yardHTML(col: Colony) {
  if (!col.b.cantiere_navale) return '';
  if (col.yard) {
    const master = colWorkers(col).some(u => u.skill === 'maestro_ascia');
    return `<div class="yard"><b>Sullo scalo: ${SHIPS[col.yard.k].n.toLowerCase()}</b><small>Varo tra ${col.yard.left} ${col.yard.left === 1 ? 'turno' : 'turni'}${master ? '' : ' · <span class="neg">fermo: serve un maestro d’ascia al lavoro in colonia</span>'}</small></div>`;
  }
  let h = '<div class="yard"><b>Varare una nave</b>';
  for (const k of SHIP_KEYS) {
    const D = SHIPS[k]; if (!D.cost) continue;
    const why = shipBlock(col, k);
    h += `<div class="buildrow"><div style="flex:1"><b>${D.n}</b><small>${esc(D.d)}.</small><small>${D.holds} stive · movimento ${D.mp}${D.atk ? ' · attacco ' + D.atk : ''} · difesa ${D.def} · ${D.turns} turni · costo ${Object.entries(D.cost).map(([g, a]) => `<span class="${(col.store[g as keyof typeof GN] || 0) >= a! ? '' : 'neg'}">${a} ${GN[g as keyof typeof GN].toLowerCase()}</span>`).join(', ')}</small></div><button class="btn small ${why ? '' : 'primary'}" data-act="ordership" data-k="${k}" ${why ? 'disabled' : ''}>Imposta</button></div>`;
  }
  return h + '</div>';
}
function dockHTML(col: Colony) {
  const r = calcColony(col), cap = capOf(col), ship = portShip(col), ships = portShips(col);
  const outside = mapUnitsAt(col.c, col.r).filter(u => u.type === 'colono' && u.own === 'p' && !u.task);
  let h = `<section class="sc-dock"><div class="dock-plaque">${glyph('forziere')}<b>Magazzino</b><small>capienza ${cap}</small></div><div class="crates">`;
  for (const g of GOODS) {
    const n = r.net[g], q = col.store[g] || 0;
    if (!q && !n && (g === 'cavalli' || g === 'pellicce')) continue;
    const full = g !== 'cibo' && q >= cap - 10;
    // barra: per il cibo quanto manca al prossimo colono, per le altre merci quanto è pieno il magazzino
    const pct = Math.min(100, Math.round(q / (g === 'cibo' ? GROW : cap) * 100));
    h += `<div class="crate ${full ? 'full' : ''}" data-g="${g}" title="${GN[g]}"><div class="cface">${goodIcon(g)}<span class="cn">${GN[g]}</span><b class="num">${q}${g === 'cibo' ? '/' + GROW : ''}</b><span class="num ${n > 0 ? 'pos' : n < 0 ? 'neg' : ''}">${n > 0 ? '+' : ''}${n || ''}</span><span class="lv ${g === 'cibo' ? 'food' : ''} ${full ? 'full' : ''}"><i style="width:${pct}%;${g === 'cibo' || full ? '' : `background:${g === 'fibra' ? '#a8956a' : GC[g]}`}"></i></span></div>`;
    if (ship) h += `<span class="cbtns"><button class="btn small" data-act="load" data-g="${g}" ${q > 0 && roomFor(ship, g) > 0 ? '' : 'disabled'} title="Carica 100 sulla nave">↑</button><button class="btn small" data-act="unload" data-g="${g}" ${ship.cargo?.[g] ? '' : 'disabled'} title="Scarica 100 dalla nave">↓</button>${ship.cargo?.[g] ? `<small class="num">${ship.cargo[g]}</small>` : ''}</span>`;
    h += '</div>';
  }
  h += '</div><div class="dock-row">';
  for (const s of ships) {
    const sImg = shipArtUrl(s), on = s === ship && ships.length > 1;
    const act = ui.picked ? `data-act="boardp" data-id="${s.id}"` : ships.length > 1 ? `data-act="dockship" data-id="${s.id}"` : '';
    const note = s.dmg ? `in riparazione · ${s.dmg} ${s.dmg === 1 ? 'turno' : 'turni'}` : !shipDef(s).goods ? 'solo milizie, niente merci' : ships.length > 1 ? (on ? 'scelta per ↑ carica, ↓ scarica' : 'tocca per caricare questa') : '↑ carica, ↓ scarica';
    h += `<div class="ship ${ui.picked ? 'target' : ''} ${on ? 'on' : ''}" data-ship="${s.id}" ${act}>${sImg ? `<span class="sea"><img src="${sImg}" alt="" draggable="false"></span>` : ''}<div><b>${esc(unitName(s))}</b><small>stive ${holdsUsed(s)} / ${holdsOf(s)} · ${note}</small><span class="figs">${passengers(s).map(u => fig(u, 'small')).join('')}</span></div></div>`;
  }
  h += `<div class="outside ${ui.picked ? 'target' : ''}" ${ui.picked ? 'data-act="leave"' : ''}><small>${glyph('bandiera')}Fuori dalle mura</small><span class="figs">${outside.map(u => fig(u, 'small')).join('') || '<span class="meta">nessuno</span>'}</span></div>`;
  return h + '</div></section>';
}

export function sceneHTML(col: Colony) {
  const r = calcColony(col), pu = ui.picked ? U(ui.picked) : undefined;
  const food = r.net.cibo > 0 ? `nuovo colono tra ${Math.ceil((GROW - col.store.cibo) / r.net.cibo)} turni` : r.net.cibo < 0 ? `<span class="neg">il cibo cala di ${-r.net.cibo} a turno</span>` : 'cibo in pari';
  let h = `<div class="dlg scene"><header class="sc-head"><h1>${esc(col.name)}</h1><span class="meta">${r.pop} coloni · ${food} · +${r.auto} autonomia · difesa ${defenseOf({ k: 'col', col }).str}</span><span class="spacer"></span><button class="btn small primary" data-act="endscene" title="Fine turno restando nella colonia">Fine turno</button><button class="btn small" data-act="colview">Vista elenco</button><button class="btn" data-act="close">Chiudi <kbd>Esc</kbd></button></header>`;
  h += pu ? `<div class="pickbar"><span>Hai scelto <b>${esc(unitName(pu))}</b>: tocca un campo, un edificio, la nave o «fuori dalle mura».</span><span class="spacer"></span><button class="btn small" data-act="unpick">Annulla</button></div>`
    : `<div class="sc-hint meta">Trascina i coloni sui campi o sugli edifici. Tocca un lotto per costruire.</div>`;
  h += `<div class="sc-grid">${landHTML(col)}${townHTML(col)}${dockHTML(col)}</div></div>`;
  return h;
}

// ======================= ANIMAZIONI DOPO IL FINE TURNO =======================
/** Dopo un fine turno fatto dalla scena: le casse contano fino al nuovo valore e i nuovi coloni spuntano. */
export function animateScene(col: Colony, before: Record<string, number>, prevIds: Set<number>) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll<HTMLElement>('.scene .crate').forEach(cr => {
    const g = cr.dataset.g!, from = before[g] ?? 0, to = col.store[g as keyof typeof col.store] ?? 0, d = to - from;
    if (!d) return;
    const b = cr.querySelector<HTMLElement>('b.num');
    const f = document.createElement('span');
    f.className = 'floatup ' + (d > 0 ? 'pos' : 'neg'); f.textContent = (d > 0 ? '+' : '') + d;
    cr.appendChild(f);
    if (!b || reduce) return;
    const suffix = g === 'cibo' ? '/' + GROW : '', t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 900), v = Math.round(from + d * (1 - Math.pow(1 - p, 3)));
      b.textContent = v + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  for (const u of colWorkers(col)) if (!prevIds.has(u.id)) document.querySelectorAll(`.scene .fig[data-id="${u.id}"]`).forEach(e => e.classList.add('born'));
  document.querySelectorAll('.scene .pout, .scene .hx-out').forEach(e => e.classList.add('pulse'));
}

// ======================= TRASCINAMENTO =======================
let drag: { id: number; x: number; y: number; ghost: HTMLElement | null; moved: boolean } | null = null;
let suppressClick = false;
export function initSceneDrag() {
  document.addEventListener('pointerdown', e => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('.scene .fig');
    if (!f || e.button !== 0) return;
    drag = { id: +f.dataset.id!, x: e.clientX, y: e.clientY, ghost: null, moved: false };
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
    if (!drag.moved) {
      drag.moved = true;
      const src = document.querySelector<HTMLElement>(`.scene .fig[data-id="${drag.id}"]`);
      const g = (src?.cloneNode(true) as HTMLElement) || document.createElement('div');
      g.classList.add('ghost'); document.body.appendChild(g); drag.ghost = g;
      document.querySelector('.scene')?.classList.add('dragging');
    }
    if (drag.ghost) { drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px'; }
  });
  const end = (e: PointerEvent) => {
    if (!drag) return;
    const d = drag; drag = null;
    document.querySelector('.scene')?.classList.remove('dragging');
    if (!d.moved) return;
    d.ghost?.remove();
    // il clic nativo che segue il rilascio non deve scegliere o aprire nulla
    const blockNext = () => { suppressClick = true; setTimeout(() => suppressClick = false, 350); };
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.hx.ok, .plot.built, .plabel.built, .ship, .outside');
    if (!el) { blockNext(); return; }
    ui.picked = d.id;
    // la destinazione riceve lo stesso comando di un tocco dopo aver scelto il colono
    if (el.classList.contains('hx')) { el.dataset.act = 'tile'; }
    else if (el.classList.contains('plot') || el.classList.contains('plabel')) { if (!BLD[el.dataset.b as BuildingKey].work) { ui.picked = null; blockNext(); return; } el.dataset.act = 'bld'; }
    else if (el.classList.contains('ship')) { el.dataset.act = 'boardp'; el.dataset.id = el.dataset.ship; }
    else el.dataset.act = 'leave';
    el.click();
    blockNext();
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', () => { drag?.ghost?.remove(); drag = null; });
  document.addEventListener('click', e => { if (suppressClick) { suppressClick = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}
