// Barra superiore, pannello laterale, registro, avvisi.
import { GOAL, GROW, GOODS, GN, SKILL, BLD, TERR, RES, RIVALS, FACT, mood, isRival } from '../engine/data';
import type { Good } from '../engine/data';
import { idx } from '../engine/hex';
import {
  S, T, U, C, vis, maxMP, cmp, markup, navigatorOf, colonyAt, villageAt, isEmporio, mapUnitsAt, passengers, holdsUsed, holdsOf, shipDef, boardBlock, unitName, colWorkers, effTax,
  type Tile, type Unit,
} from '../engine/state';
import { calcColony, canFound, goodsOfTile, tileYield, tname } from '../engine/colony';
import { defenseOf, unitStr, isWarship, onWarship } from '../engine/combat';
import { movable } from '../engine/game';
import { HORSES_PER_RIDER } from '../engine/data';
import { dist } from '../engine/hex';
import { canTeach, TEACH_TURNS, canDrain, DRAIN_TURNS } from '../engine/missions';
import { TEN_INSPECT } from '../engine/company';
import { flags } from '../render/camera';
import { ui, selUnit } from './state';
import { renderModal } from './modals';
import { personArtUrl, shipArtUrl, figureFace } from '../render/art';
import { tipsBox, advise, urgentCount } from './advisor';
import { goodIcon } from './icons';
import { glyph } from './glyphs';
import { play } from '../audio/sound';

export const $ = (id: string) => document.getElementById(id)!;
export const esc = (s: unknown) => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
/** Il segno di una merce accanto al suo nome: l'icona disegnata. */
export const sw = (g: Good) => goodIcon(g);
export function yieldsText(t: Tile) {
  const parts = goodsOfTile(t).map(g => GN[g] + ' ' + tileYield(t, g));
  return parts.join(' · ') || '—';
}
export function skillDesc(k: string) {
  const sk = SKILL[k as keyof typeof SKILL];
  if (k === 'agronomo') return 'Produce il doppio di cibo a terra e sa bonificare le paludi, trasformandole in prateria';
  if (k === 'veterano') return 'Combatte meglio: armato ha forza 3, a cavallo 4';
  if (k === 'missionario') return 'Entrando in un villaggio vi fonda una missione: rapporti distesi e doni periodici';
  if (k === 'maestro_ascia') return 'Costruttore di navi: rende più di un falegname in falegnameria; con un mastro fabbro permette porto e cantiere navale, dove dirige il varo delle navi';
  if (k === 'mastro_fabbro') return 'Rende più di un fabbro in fucina; con un maestro d’ascia permette di ampliare il molo in porto e poi in cantiere navale';
  if (k === 'pilota') return 'Pesca come un pescatore esperto; a bordo di una nave le dà +2 movimento e una casella di vista in più';
  if (k === 'capitano') return 'A bordo di una nave: +2 movimento, vista più ampia, +1 in attacco e in difesa; sconfitta, la sua nave non affonda ma si ritira a riparare';
  if (k === 'esploratore') return 'Una casella in più a turno, vista più ampia; doni migliori dai villaggi e più fortuna nelle rovine';
  if (sk.g) return 'Produce il doppio di ' + GN[sk.g].toLowerCase() + (sk.water ? ' in mare' : sk.land ? ' a terra' : '');
  return 'Lavora il doppio in ' + BLD[sk.b!].n.toLowerCase();
}
export const dotColor = (skill: string | null, fallback = '#3a3a3a') => skill ? SKILL[skill as keyof typeof SKILL].col : fallback;
/** Ritratto rotondo di un'unità, ritagliato dal suo sprite (testa e busto); per le navi, la nave intera. */
export function portrait(u: Unit) {
  const url = u.type === 'nave' ? shipArtUrl(u) : personArtUrl(u);
  if (!url) return `<span class="dot" style="border-color:${u.type === 'nave' ? '#7a4b2a' : dotColor(u.skill)}"></span>`;
  if (u.type === 'nave') return `<span class="pt ship" style="--ring:#7a4b2a"><img src="${url}" alt="" draggable="false"></span>`;
  return portraitOf(url, dotColor(u.skill, '#8a8172'));
}
/** Ritratto tondo da un'illustrazione di figura, centrato sulla testa (vedi scripts/volti.mjs). */
export function portraitOf(url: string, ring: string, cls = '') {
  const [cx, top] = figureFace(url);
  return `<span class="pt ${cls}" style="--ring:${ring};--cx:${cx};--top:${top}"><img src="${url}" alt="" draggable="false"></span>`;
}

let toastT = 0;
export function toast(m: string) {
  if (!m) return;
  const t = $('toast'); t.textContent = m; t.hidden = false; play('error');
  clearTimeout(toastT); toastT = window.setTimeout(() => t.hidden = true, 2400);
}
export function refresh() { renderTop(); renderPanel(); renderAdvisorBadge(); if (ui.modal) renderModal(); flags.dirty = true; }
/** Il numero dei consigli urgenti sul pulsante del Consigliere. */
function renderAdvisorBadge() {
  const b = document.getElementById('bAdv'); if (!b || !S) return;
  const n = urgentCount(advise());
  b.innerHTML = glyph('lanterna') + '<span class="bl">Consigliere</span>' + (n ? ` <span class="badge">${n}</span>` : '');
  b.title = n ? n + (n === 1 ? ' consiglio urgente' : ' consigli urgenti') : 'Il Consigliere: le mosse utili adesso (tasto C)';
}

export function renderTop() {
  const pct = Math.min(100, S.auto / GOAL * 100), lead = Math.floor(Math.max(...RIVALS.map(f => S.fac[f].auto)));
  const st = (icon: string, label: string, value: string, cls = '', title = '') => `<div class="stat ${cls}" ${title ? `title="${title}"` : ''}>${glyph(icon, 'st-ic')}<span><small>${label}</small>${value}</span></div>`;
  $('stats').innerHTML = st('clessidra', 'Turno', `<b>${S.turn}</b>`)
    + st('moneta', 'Oro', `<b class="gold">${S.gold}</b>`)
    + st('sigillo', 'Autonomia', `<b>${S.auto} / ${GOAL}</b><div class="prog"><i style="width:${pct}%"></i></div>`)
    + (S.indep ? st('spade', 'Spedizione', `<b class="neg">ondata ${S.indep.sent}/${S.indep.waves} · ${S.units.filter(u => u.own === 'c' && u.armed).length} soldati</b>`, 'hide-s', 'Guerra d’autogoverno')
      : st('bilancia', 'Decima', `<b>${effTax()}%</b>`, 'hide-s', 'Decima della Compagnia sulle vendite all’Emporio')
        + st('cartellino', 'Ricarico', `<b class="${cmp().ten >= TEN_INSPECT ? 'neg' : ''}">${markup()}%</b>`, 'hide-s', 'Ricarico della Compagnia sugli acquisti all’Emporio'))
    + st('bandiera', 'Rivale in testa', `<b>${lead} / ${GOAL}</b>`, 'hide-s');
  fitTop();
}

/* Tiene la barra in alto su una riga: se va a capo toglie, un gradino alla volta,
   il nome del gioco, le scritte dei pulsanti e le icone delle cifre. Sul telefono va a capo per scelta. */
const FIT = ['fit1', 'fit2', 'fit3', 'fit4'];
export function fitTop() {
  const top = document.getElementById('top');
  if (!top) return;
  top.classList.remove(...FIT);
  if (window.innerWidth <= 720) return;
  const bars = [...top.children].filter(e => e.classList.contains('bar')) as HTMLElement[];
  const wrapped = () => bars.some(b => b.offsetTop > bars[0].offsetTop + 4);
  for (const f of FIT) { if (!wrapped()) break; top.classList.add(f); }
}

function unitPanel(su: NonNullable<ReturnType<typeof selUnit>>) {
  let h = '';
  if (su.type === 'colono') {
    const t = T(su.c, su.r), c0 = colonyAt(su.c, su.r), col = c0 && c0.own === 'p' ? c0 : undefined, ship = su.aboard ? U(su.aboard) : undefined;
    h += `<h2>${esc(unitName(su))}</h2><div class="sub">${ship ? 'A bordo della ' + esc(unitName(ship)) : tname(t)} · movimento <span class="num">${su.mp}/${maxMP(su)}</span></div>`;
    if (su.drain) {
      return h + `<div class="hint">Bonifica in corso: la palude diventerà prateria tra ${su.drain} ${su.drain === 1 ? 'turno' : 'turni'}.</div>
        <div class="row"><button class="btn primary" data-act="end">Fine turno</button><button class="btn" data-act="canceldrain">Annulla bonifica</button></div>`;
    }
    if (su.task) {
      return h + `<div class="hint">Cantiere aperto: il colono sta costruendo. La colonia sarà pronta all’inizio del prossimo turno.</div>
        <div class="row"><button class="btn primary" data-act="end">Fine turno</button><button class="btn" data-act="cancelsite">Annulla cantiere</button></div>`;
    }
    if (su.armed) h += '<div class="hint">Milizia: difende la colonia in cui si trova. Tocca un nemico vicino per attaccarlo.</div>';
    if (su.mounted) h += '<div class="hint">A cavallo: una casella in più a turno e vista più ampia. Smonta in una colonia, dove i cavalli tornano nella stalla.</div>';
    if (su.skill) h += `<div class="hint">${skillDesc(su.skill)}.</div>`;
    const nearV = S.villages.find(v => dist(v.c, v.r, su.c, su.r) <= 3 && canTeach(su, v));
    if (nearV) h += `<div class="hint">Entra nel villaggio di ${esc(nearV.name)} per insegnare il mestiere: resterai ${TEACH_TURNS} turni e il villaggio vi ricambierà.</div>`;
    h += '<div class="row">';
    if (ship) h += `<div class="hint" style="margin:0">Tocca una casella di terra vicina per sbarcare.${onWarship(su) && su.armed ? ' Dal vascello la milizia può attaccare direttamente una colonia o un’unità nemica sulla costa.' : ''}</div>`;
    else if (col) h += `<button class="btn primary" data-act="join">Entra a lavorare a ${esc(col.name)}</button>`;
    else if (!su.armed) {
      const why = canFound(su);
      h += `<button class="btn primary" data-act="found" ${why ? 'disabled' : ''}>Fonda colonia <kbd>F</kbd></button>`;
      h += `<div class="hint" style="margin:0;width:100%">${why ? esc(why) : 'Il colono lavora per un turno: la colonia sarà pronta al turno successivo.'}</div>`;
    }
    if (!ship && col) for (const s of mapUnitsAt(su.c, su.r).filter(x => x.type === 'nave' && x.own === 'p')) { const why = boardBlock(su, s); h += `<button class="btn" data-act="board" data-id="${s.id}" ${why ? `disabled title="${esc(why)}"` : ''}>Sali sul ${esc(unitName(s))}</button>`; }
    if (col && !su.armed) h += `<button class="btn" data-act="arm" ${(col.store.attrezzi || 0) >= 50 ? '' : 'disabled'} title="Usa 50 attrezzi della colonia">Arma (50 attrezzi)</button>`;
    if (col && su.armed) h += `<button class="btn" data-act="disarm">Disarma</button>`;
    if (col && !su.mounted) h += `<button class="btn" data-act="mount" ${(col.store.cavalli || 0) >= HORSES_PER_RIDER ? '' : 'disabled'} title="Usa ${HORSES_PER_RIDER} cavalli della colonia">Monta a cavallo (${HORSES_PER_RIDER} cavalli)</button>`;
    if (col && su.mounted) h += `<button class="btn" data-act="dismount">Smonta</button>`;
    if (!ship && !col && su.skill === 'agronomo' && t.t === 'palude') h += `<button class="btn" data-act="drain" ${canDrain(su) ? 'disabled' : ''}>Bonifica (${DRAIN_TURNS} turni)</button>`;
    h += `<button class="btn" data-act="skip">Riposa <kbd>S</kbd></button>`;
    if (su.path) h += `<button class="btn" data-act="cancelpath">Annulla rotta</button>`;
    h += '</div>';
    if (!ship && !col) h += `<div class="label">Questa casella</div><div class="kv"><span>Rende</span><span>${yieldsText(t)}</span></div>`;
  } else {
    const pas = passengers(su), c0 = colonyAt(su.c, su.r), col = c0 && c0.own === 'p' ? c0 : undefined;
    const D = shipDef(su);
    h += `<h2>${esc(unitName(su))}</h2><div class="sub">${col ? 'In porto a ' + esc(col.name) : isEmporio(su.c, su.r) ? 'All’Emporio della Compagnia' : tname(T(su.c, su.r))} · movimento <span class="num">${su.mp}/${maxMP(su)}</span></div>`;
    if (su.ship) h += `<div class="hint">${esc(D.d)}.${D.atk ? ` Attacco ${D.atk}, difesa ${D.def}.` : ''}</div>`;
    const nav = navigatorOf(su);
    if (nav) h += `<div class="hint">${esc(unitName(nav))} a bordo: +2 movimento e vista più ampia${nav.skill === 'capitano' ? ', +1 in attacco e in difesa; sconfitta, la nave non affonda' : ''}.</div>`;
    if (su.dmg) return h + `<div class="hint warn">Danneggiata in battaglia: resta in riparazione ancora ${su.dmg} ${su.dmg === 1 ? 'turno' : 'turni'}.</div><div class="row"><button class="btn primary" data-act="end">Fine turno</button></div>`;
    if (isWarship(su)) h += `<div class="hint">Tocca una nave nemica o una colonia nemica sulla costa per attaccarla. Una colonia bombardata perde edifici o merci, ma si conquista solo con le milizie sbarcate.</div>`;
    h += '<div class="row">';
    if (isEmporio(su.c, su.r)) h += `<button class="btn primary" data-act="market">Commercia con l’Emporio</button>`;
    if (col) h += `<button class="btn primary" data-act="opencol" data-id="${col.id}">Apri ${esc(col.name)}</button>`;
    h += `<button class="btn" data-act="skip">Riposa <kbd>S</kbd></button>`;
    if (su.path) h += `<button class="btn" data-act="cancelpath">Annulla rotta</button>`;
    if (!isEmporio(su.c, su.r) && D.emporio && !S.indep) h += `<button class="btn" data-act="toemp">Rotta per l’Emporio</button>`;
    h += '</div>';
    h += `<div class="label">Stive ${holdsUsed(su)} / ${holdsOf(su)}${D.goods ? '' : ' · solo milizie'}</div>`;
    if (pas.length) { h += '<div class="row" style="margin-top:0">'; for (const u of pas) h += `<button class="chip" data-act="sel" data-id="${u.id}">${portrait(u)}${esc(unitName(u))}</button>`; h += '</div>'; }
    const cg = Object.entries(su.cargo || {}) as [Good, number][];
    if (cg.length) { h += '<div class="kv">'; for (const [g, a] of cg) h += `<span>${sw(g)}${GN[g]}</span><span>${a}</span>`; h += '</div>'; }
    if (!pas.length && !cg.length) h += '<div class="sub">Stive vuote.</div>';
    if (pas.length && !col) h += `<div class="hint">Per sbarcare: tocca un passeggero, poi una casella di terra vicina alla nave.</div>`;
  }
  return h;
}
export function renderPanel() {
  const p = $('panel'); let h = '';
  if (ui.sel && ui.sel.kind === 'colony') { const o = C(ui.sel.id); if (!o || o.own !== 'p') ui.sel = o ? { kind: 'tile', c: o.c, r: o.r } : null; }
  const su = selUnit();
  if (su && su.inColony) { ui.sel = { kind: 'colony', id: su.inColony }; return renderPanel(); }
  if (su) h = unitPanel(su) + tipsBox(t => t.unit === su.id, 2);
  else if (ui.sel && ui.sel.kind === 'colony') {
    const col = C(ui.sel.id)!, r = calcColony(col), outside = mapUnitsAt(col.c, col.r);
    const df = defenseOf({ k: 'col', col }), nm = outside.filter(u => u.own === 'p' && u.armed).length;
    h += `<h2>${esc(col.name)}</h2><div class="sub">${r.pop} coloni · fondata al turno ${col.founded}</div>`;
    h += `<div class="sub">Difesa ${df.str} · ${nm ? nm + (nm > 1 ? ' milizie' : ' milizia') : 'nessuna milizia'}${col.b.palizzata ? ' · palizzata' : ''}</div>`;
    h += `<div class="row"><button class="btn primary" data-act="opencol" data-id="${col.id}">Gestisci colonia</button></div>`;
    h += tipsBox(t => t.colony === col.id, 2);
    h += '<div class="kv">';
    for (const g of GOODS) { if (!col.store[g] && !r.net[g]) continue; const n = r.net[g]; h += `<span>${sw(g)}${GN[g]}</span><span>${col.store[g]} <span class="${n > 0 ? 'pos' : n < 0 ? 'neg' : ''}">${n > 0 ? '+' : ''}${n}</span></span>`; }
    h += `<span>Autonomia</span><span class="${r.auto ? 'pos' : ''}">+${r.auto}</span></div>`;
    if (r.net.cibo > 0) h += `<div class="sub">Nuovo colono tra ${Math.ceil((GROW - col.store.cibo) / r.net.cibo)} turni.</div>`;
    else if (r.net.cibo < 0) h += `<div class="hint warn">Il cibo cala di ${-r.net.cibo} a turno.</div>`;
    if (outside.length) {
      h += '<div class="label">Fuori dalle mura</div><div class="row" style="margin-top:0">';
      for (const u of outside) h += `<button class="chip" data-act="sel" data-id="${u.id}">${portrait(u)}${esc(unitName(u))}</button>`;
      h += '</div>';
    }
  } else if (ui.sel && ui.sel.kind === 'tile') {
    const { c, r } = ui.sel, t = T(c, r);
    if (!t.seen) h += `<h2>Zona inesplorata</h2><div class="sub">Manda una nave o un colono a scoprirla.</div>`;
    else {
      const v = villageAt(c, r), fc = colonyAt(c, r), fu = vis[idx(c, r)] ? mapUnitsAt(c, r).filter(u => u.own !== 'p') : [];
      if (fc) h += `<h2>${esc(fc.name)}</h2><div class="sub" style="color:${FACT[fc.own].col}">Colonia di ${FACT[fc.own].n}${isRival(fc.own) && S.fac[fc.own].war ? ' · in guerra' : fc.own === 'c' ? ' · in guerra' : ''}</div><div class="kv"><span>Coloni</span><span>${colWorkers(fc).length}</span><span>Difesa stimata</span><span>${defenseOf({ k: 'col', col: fc }).str}</span></div>`;
      if (fu.length) h += `<div class="label">Unità</div><div class="kv">${fu.map(u => `<span>${esc(unitName(u))}</span><span>${u.type === 'nave' ? 'difesa' : 'forza'} ${unitStr(u)}</span>`).join('')}</div>`;
      if (fc) { /* già descritta */ }
      else if (isEmporio(c, r)) h += `<h2>Emporio della Compagnia</h2><div class="sub">Qui la nave vende le merci, compra provviste e recluta coloni.</div>`;
      else if (v) { const m = mood(v.ten.p); h += `<h2>Villaggio di ${esc(v.name)}</h2><div class="sub">Popolo delle Maree · ${v.visited ? 'già visitato' : 'mai visitato: manda un colono'}</div>${v.taught ? '<div class="sub">Ha imparato un mestiere dai vostri coloni.</div>' : ''}<div class="kv"><span>Umore verso di voi</span><span class="${m[2]}">${m[1]} (${Math.round(v.ten.p)})</span></div>`; }
      else h += `<h2>${tname(t)}</h2>`;
      const site = S.units.find(u => u.task && u.c === c && u.r === r && (u.own === 'p' || vis[idx(c, r)]));
      if (site) h += `<div class="hint">Cantiere di ${FACT[site.own].n}: qui sorgerà una colonia al prossimo turno.</div>`;
      if (!isEmporio(c, r)) {
        h += `<div class="kv"><span>Rende a un lavoratore</span><span>${yieldsText(t)}</span>`;
        if (TERR[t.t].water) h += `<span>Pesca</span><span>serve un molo</span>`;
        else h += `<span>Costo di movimento</span><span>${TERR[t.t].cost}</span>`;
        if (t.res) h += `<span>Risorsa</span><span>${RES[t.res].n}</span>`;
        if (t.owner && C(t.owner)) h += `<span>Territorio di</span><span>${esc(C(t.owner)!.name)}</span>`;
        h += '</div>';
      }
      if (t.t === 'palude') h += `<div class="hint">Palude: rende poco. Un agronomo (agricoltore diplomato al Collegio) può bonificarla in prateria.</div>`;
      if (t.t === 'deserto') h += `<div class="hint">Deserto: non produce nulla${t.searched ? '' : ', ma sotto la sabbia può esserci un tesoro: mandaci un colono'}.</div>`;
      if (t.ruin) h += `<div class="hint">Rovine di un avamposto: un colono può esplorarle.</div>`;
      if (t.treasure) h += `<div class="hint">Qui è sepolto un tesoro dimenticato: manda un colono a prenderlo.</div>`;
    }
  } else {
    const n = movable().length;
    h += `<h2>Rotta libera</h2><div class="sub">${n ? n + ' unità possono ancora muovere.' : 'Tutte le unità hanno mosso.'}</div>`;
    h += `<div class="row">${n ? '<button class="btn" data-act="next">Prossima unità <kbd>N</kbd></button>' : ''}<button class="btn primary" data-act="end">Fine turno</button></div>`;
    h += tipsBox() || `<div class="hint">Tocca un’unità per selezionarla, poi una casella per mandarla lì. Trascina per spostare la carta, pizzica o usa la rotella per lo zoom.</div>`;
  }
  p.innerHTML = h;
}
export function renderLog() {
  const L = $('log'); if (!S) return;
  L.innerHTML = `<div class="loghead">${glyph('libroAperto')}Giornale di bordo</div>` + S.log.slice(-30).map(e => `<div ${e.c != null ? `data-c="${e.c}" data-r="${e.r}"` : ''}><span class="t">T${e.t}</span>${esc(e.m)}</div>`).join('');
  L.scrollTop = L.scrollHeight;
}
