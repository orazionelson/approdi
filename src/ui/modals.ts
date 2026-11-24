// Finestre: colonia, Emporio, diplomazia, attacco, aiuto, fine partita.
import { DIFF, GOAL, GROW, GOODS, GN, TERR, BLD, SKILL, HIRE_KEYS, BASEP, FACT, RIVALS, BUILDING_KEYS, mood, isRival } from '../engine/data';
import { inb, ndir } from '../engine/hex';
import { S, T, U, C, villageAt, mapUnitsAt, passengers, holdsUsed, holdsOf, shipDef, boardBlock, roomFor, unitName, colWorkers, effTax, sellP, buyP, colonistPrice, expertPrice, cmp, markup, markupParts, type Unit, type Colony } from '../engine/state';
import { tenLabel, tributeCost, canProtest, protestCost, recruitBanned, indepBlock, TEN_INSPECT, TEN_RECRUIT, TEN_SEIZE, TAX_MAX, INDEP_AUTO, INDEP_TEN, WAVES, WAVE_EVERY } from '../engine/company';
import { calcColony, centerOut, capOf, workerTileOut, goodsOfTile, bldWorkers, buildBlock, tname } from '../engine/colony';
import { foreignAt, navalTarget, ownerOf, odds, attackStr, defenseOf, isArmedU, relLabel, PEACE_COST } from '../engine/combat';
import { ui, portShip, portShips } from './state';
import { sceneHTML, resetLand, yardHTML, dockLevel } from './scene';
import { buildingArt } from '../render/art';
import { coursesFor, schoolLevel, LEVEL_NAME } from '../engine/school';
import { $, esc, sw, yieldsText, dotColor, skillDesc } from './hud';

export function openModal(kind: NonNullable<typeof ui.modal>, arg: number | string | null = null) {
  ui.modal = kind; ui.modalArg = arg; ui.picked = null; ui.plot = null;
  if (kind === 'colony') resetLand();
  $('modal').hidden = false; renderModal();
}
export function closeModal() { ui.modal = null; ui.picked = null; $('modal').hidden = true; $('modal').innerHTML = ''; }

export function renderModal() {
  const m = $('modal'); let h = '';
  switch (ui.modal) {
    case 'colony': { const col = C(ui.modalArg as number); if (col && col.own === 'p') h = ui.colonyView === 'scena' ? sceneHTML(col) : colonyHTML(col); else { closeModal(); return; } break; }
    case 'market': { const s = U(ui.modalArg as number); if (s) h = marketHTML(s); break; }
    case 'help': case 'intro': h = helpHTML(ui.modal === 'intro'); break;
    case 'diplo': h = diploHTML(); break;
    case 'attack': h = attackHTML(); break;
    case 'tax': h = taxHTML(); break;
    case 'indep': h = indepHTML(); break;
    case 'new': h = `<div class="dlg narrow"><h1>Nuova partita</h1><p>La partita in corso verrà sostituita. Scegliete la difficoltà:</p><div class="buildlist">${DIFF.map((d, i) => `<div class="buildrow"><div><b>${d.n}</b><small>${d.d}</small></div><button class="btn small ${i === 1 ? 'primary' : ''}" data-act="donew" data-d="${i}">Inizia</button></div>`).join('')}</div><div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn" data-act="close">Annulla</button></div></div>`; break;
    case 'win': h = `<div class="dlg narrow"><h1>${ui.modalArg === 'indep' ? 'Colonie libere' : 'Carta d’Autonomia'}</h1><p>${ui.modalArg === 'indep' ? `Al turno ${S.turn} l’ultima ondata della spedizione è respinta. La Compagnia delle Rotte rinuncia all’arcipelago: le vostre colonie si governano da sole.` : `Al turno ${S.turn} le vostre colonie hanno raccolto ${S.auto} punti di autonomia. La Compagnia delle Rotte riconosce il vostro governo: le terre sono vostre.`}</p><p class="meta">Coloni: ${S.units.filter(u => u.type === 'colono' && u.own === 'p').length} · Colonie: ${S.colonies.filter(o => o.own === 'p').length} · Oro: ${S.gold}</p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-act="close">Continua a giocare</button><button class="btn primary" data-act="donew">Nuova partita</button></div></div>`; break;
    case 'lose': { const by = ui.modalArg as keyof typeof FACT | ''; h = `<div class="dlg narrow"><h1>${by === 'c' ? 'La Compagnia riprende le colonie' : by ? 'Carta a ' + FACT[by].n : 'Fine della spedizione'}</h1><p>${by === 'c' ? 'La spedizione punitiva ha riconquistato tutte le vostre colonie. La partita è persa.' : by ? FACT[by].n + ' ha raccolto ' + GOAL + ' punti di autonomia prima di voi e ottiene la Carta. La partita è persa.' : 'Non vi restano né coloni né colonie. La partita è persa.'}</p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-act="close">Guarda la mappa</button><button class="btn primary" data-act="donew">Nuova partita</button></div></div>`; break; }
  }
  m.innerHTML = h;
  m.classList.toggle('full', ui.modal === 'colony' && ui.colonyView === 'scena');
}

/** Illustrazione dell'edificio, o una sagoma finché manca. */
function bImg(key: string) {
  const url = buildingArt(key);
  if (url) return `<img class="bimg" src="${url}" alt="" loading="lazy">`;
  return `<span class="bimg ph" aria-hidden="true"><svg viewBox="0 0 64 48"><path d="M10 40V22l22-14 22 14v18z" fill="currentColor" opacity=".25"/><path d="M6 24 32 7l26 17" fill="none" stroke="currentColor" stroke-width="3" opacity=".5"/><rect x="27" y="28" width="10" height="12" fill="currentColor" opacity=".4"/></svg></span>`;
}
function schoolDesc(col: Colony) {
  const l = schoolLevel(col);
  return l >= 3 ? 'Mestieri di base, veterani, esploratori, oratori e missionari' : l === 2 ? 'Mestieri di base, veterani, esploratori, agronomi e mastri' : 'Insegna i mestieri di base ai coloni che non ne hanno uno';
}
function chip(u: Unit) {
  const pk = ui.picked === u.id;
  return `<button class="chip ${pk ? 'picked' : ''}" data-act="pick" data-id="${u.id}"><span class="dot" style="border-color:${pk ? '' : dotColor(u.skill)}"></span>${esc(unitName(u))}</button>`;
}
function colonyHTML(col: Colony) {
  const r = calcColony(col), ws = colWorkers(col), outside = mapUnitsAt(col.c, col.r).filter(u => u.type === 'colono' && u.own === 'p' && !u.task), ship = portShip(col), cap = capOf(col);
  const pu = ui.picked ? U(ui.picked) : undefined;
  let h = `<div class="dlg"><header><h1>${esc(col.name)}</h1><button class="btn small" data-act="colview">Vista illustrata</button><span class="meta">${r.pop} coloni · consumano ${r.eat} cibo a turno · +${r.auto} autonomia · difesa ${defenseOf({ k: 'col', col }).str}</span><span class="spacer" style="flex:1"></span><button class="btn" data-act="close">Chiudi <kbd>Esc</kbd></button></header>`;
  if (pu) h += `<div class="pickbar"><span>Hai scelto <b>${esc(unitName(pu))}</b>. Tocca un terreno o un edificio per assegnarlo.</span><span class="spacer"></span>
    ${pu.inColony && ws.length > 1 ? '<button class="btn small" data-act="leave">Esci dalle mura</button>' : ''}${ship && !boardBlock(pu, ship) && (!pu.inColony || ws.length > 1) ? `<button class="btn small" data-act="boardp" data-id="${ship.id}">Imbarca sul ${esc(unitName(ship))}</button>` : ''}<button class="btn small" data-act="unpick">Annulla</button></div>`;
  else h += `<p class="meta" style="margin:4px 0 10px">Tocca un colono per sceglierlo, poi il terreno o l’edificio dove deve lavorare.</p>`;
  h += `<div class="cols"><div style="min-width:0"><div class="label">Territorio</div><div class="ring">`;
  const card = (i: number) => {
    if (i < 0) {
      const o = centerOut(col), t = T(col.c, col.r);
      return `<div class="tcard center"><span class="tstripe" style="background:${TERR[t.t].col}"></span><span class="tn">${TERR[t.t].n}</span><span class="ty">Centro della colonia</span><span class="out">${Object.entries(o).map(([g, a]) => '+' + a + ' ' + GN[g as keyof typeof GN]).join('<br>')}</span></div>`;
    }
    const [a, b] = ndir(col.c, col.r, i);
    if (!inb(a, b)) return '<div class="tcard off"></div>';
    const t = T(a, b), mine = t.owner === col.id, own = mine && (!TERR[t.t].water || !!col.b.molo);
    const w = ws.find(u => u.job && u.job.k === 't' && u.job.c === a && u.job.r === b);
    let x = `<div class="tcard ${own ? '' : 'off'} ${own && pu ? 'target' : ''}" ${own ? `data-act="tile" data-c="${a}" data-r="${b}" tabindex="0"` : ''}><span class="tstripe" style="background:${TERR[t.t].col}"></span><span class="tn">${tname(t)}${t.res ? ' ◆' : ''}</span><span class="ty">${own ? yieldsText(t) : mine ? yieldsText(t) + ' · serve un molo' : villageAt(a, b) ? 'Villaggio' : 'Fuori dal territorio'}</span>`;
    if (w && w.job && w.job.k === 't') {
      const g = w.job.g, out = workerTileOut(w, col, a, b, g);
      x += chip(w) + `<span class="out">+${out} ${GN[g]}</span>`;
      const gs = goodsOfTile(t);
      if (gs.length > 1) x += `<span class="goods">${gs.map(q => `<button class="gbtn ${q === g ? 'on' : ''}" data-act="good" data-id="${w.id}" data-g="${q}">${GN[q]}</button>`).join('')}</span>`;
    }
    return x + '</div>';
  };
  h += `<div class="rrow">${card(4)}${card(5)}</div><div class="rrow">${card(3)}${card(-1)}${card(0)}</div><div class="rrow">${card(2)}${card(1)}</div></div>`;
  h += `<div class="label">Edifici</div><div class="blds">`;
  for (const key of BUILDING_KEYS) {
    const B = BLD[key]; if (!col.b[key] || !B.work) continue;
    const bw = bldWorkers(col, key);
    h += `<div class="bcard ${pu ? 'target' : ''}" data-act="bld" data-b="${key}" tabindex="0"><span class="bhead">${bImg(key === 'scuola' ? (['scuola', 'collegio', 'accademia'][schoolLevel(col) - 1] ?? 'scuola') : key)}<span><span class="bn">${key === 'scuola' ? LEVEL_NAME[schoolLevel(col) as 1 | 2 | 3] : B.n}</span><span class="meta" style="font-size:12px;display:block">${key === 'scuola' ? schoolDesc(col) : B.d}</span></span></span><span class="slots">${bw.map(chip).join('')}${'<span class="slot">libero</span>'.repeat(Math.max(0, 3 - bw.length))}</span>`;
    if (key === 'scuola') for (const st of bw) {
      const cs = coursesFor(col, st);
      h += `<span class="course"><b>${esc(unitName(st))}</b> studia da ${st.course ? SKILL[st.course.to].n.toLowerCase() + ' · ' + st.course.left + (st.course.left === 1 ? ' turno' : ' turni') : '—'}${cs.length > 1 ? `<span class="goods">${cs.map(c => `<button class="gbtn ${st.course?.to === c.to ? 'on' : ''}" data-act="course" data-id="${st.id}" data-s="${c.to}">${SKILL[c.to].n}</button>`).join('')}</span>` : ''}</span>`;
    }
    if (key === 'consiglio') h += `<span>+${r.bout.consiglio || 1} autonomia</span>`;
    else if (bw.length && B.out) h += `<span>Produce ${r.bout[key] || 0} ${GN[B.out!].toLowerCase()}${r.short[key] ? ` <span class="neg">· manca ${GN[B.in!].toLowerCase()}</span>` : ''}</span>`;
    h += '</div>';
  }
  h += '</div>';
  const todo = BUILDING_KEYS.filter(k => BLD[k].cost && !col.b[k] && (!BLD[k].requires || col.b[BLD[k].requires!]));
  if (todo.length) {
    h += `<div class="label">Costruzioni</div><div class="buildlist">`;
    for (const k of todo) {
      const B = BLD[k], why = buildBlock(col, k), ok = !why;
      h += `<div class="buildrow">${bImg(k)}<div style="flex:1"><b>${B.n}</b><small>${B.d}</small><small>Costo: ${Object.entries(B.cost!).map(([g, a]) => `<span class="${(col.store[g as keyof typeof GN] || 0) >= a! ? '' : 'neg'}">${a} ${GN[g as keyof typeof GN].toLowerCase()} (${col.store[g as keyof typeof GN] || 0})</span>`).join(', ')}</small>${why && B.masters && why !== 'Materiali insufficienti.' ? `<small class="neg">${esc(why)}</small>` : ''}</div><button class="btn small ${ok ? 'primary' : ''}" data-act="build" data-b="${k}" ${ok ? '' : 'disabled'}>Costruisci</button></div>`;
    }
    h += '</div>';
  }
  if (col.b.cantiere_navale) h += `<div class="label">${BLD[dockLevel(col)].n}</div>${yardHTML(col)}`;
  h += `</div><div style="min-width:0"><div class="label">Magazzino · capienza ${cap}</div><div class="tablewrap"><table class="store"><thead><tr><th>Merce</th><th>Scorta</th><th>Per turno</th>${ship ? '<th>In nave</th><th></th>' : ''}</tr></thead><tbody>`;
  for (const g of GOODS) {
    const n = r.net[g];
    h += `<tr><td>${sw(g)}${GN[g]}</td><td>${col.store[g]}${g === 'cibo' ? ' / ' + GROW : ''}</td><td class="${n > 0 ? 'pos' : n < 0 ? 'neg' : ''}">${n > 0 ? '+' : ''}${n}</td>`;
    if (ship) { const shq = ship.cargo?.[g] || 0; h += `<td>${shq}</td><td><button class="btn small" data-act="load" data-g="${g}" ${col.store[g] > 0 && roomFor(ship, g) > 0 ? '' : 'disabled'} title="Carica fino a 100">Carica</button> <button class="btn small" data-act="unload" data-g="${g}" ${shq ? '' : 'disabled'} title="Scarica fino a 100">Scarica</button></td>`; }
    h += '</tr>';
  }
  h += '</tbody></table></div>';
  if (r.net.cibo > 0) h += `<p class="meta">Nuovo colono tra ${Math.ceil((GROW - col.store.cibo) / r.net.cibo)} turni.</p>`;
  else if (r.net.cibo < 0) h += `<p class="neg">Le scorte di cibo calano: sposta un colono su un terreno che dia cibo.</p>`;
  if (ship) h += `<p class="meta">${esc(unitName(ship))} in porto · stive ${holdsUsed(ship)}/${holdsOf(ship)}. ${shipDef(ship).goods ? 'Ogni stiva tiene 100 merci o un passeggero.' : 'Il vascello imbarca solo milizie.'}</p>`;
  if (portShips(col).length > 1) h += `<div class="row" style="margin-top:0">${portShips(col).map(s => `<button class="chip ${s === ship ? 'picked' : ''}" data-act="dockship" data-id="${s.id}">${esc(unitName(s))}</button>`).join('')}</div>`;
  if (ship && passengers(ship).length) h += `<div class="label">A bordo</div><div style="display:flex;gap:6px;flex-wrap:wrap">${passengers(ship).map(chip).join('')}</div>`;
  if (outside.length) h += `<div class="label">Fuori dalle mura</div><div style="display:flex;gap:6px;flex-wrap:wrap">${outside.map(chip).join('')}</div>`;
  h += '</div></div></div>';
  return h;
}
function marketHTML(ship: Unit) {
  if (S.indep) return `<div class="dlg narrow"><h1>Emporio chiuso</h1><p>Avete dichiarato l’autogoverno: la Compagnia non commercia più con voi. Assi, attrezzi e cavalli vanno prodotti nelle colonie.</p><div style="display:flex;justify-content:flex-end"><button class="btn" data-act="close">Chiudi</button></div></div>`;
  const tax = effTax(), full = holdsUsed(ship) >= holdsOf(ship);
  const c = cmp(), ban = recruitBanned();
  let h = `<div class="dlg"><header><h1>Emporio della Compagnia</h1><span class="meta">Oro ${S.gold} · decima sulle vendite ${tax}% · ricarico sugli acquisti ${markup()}% · stive ${holdsUsed(ship)}/${holdsOf(ship)}</span><span class="spacer" style="flex:1"></span><button class="btn" data-act="close">Chiudi <kbd>Esc</kbd></button></header>
  <p class="meta">Prezzi per 100 unità. Ogni vendita abbassa il prezzo di quella merce; i prezzi risalgono piano a ogni turno. Il ricarico della Compagnia sugli acquisti cresce col tempo e con quanto comprate: ciò che producete da voi non lo paga.</p>
  ${c.seize ? '<p class="warn">Sequestro in corso: alla prossima vendita la Compagnia trattiene metà del ricavato.</p>' : ''}
  <div class="cols"><div style="min-width:0"><div class="tablewrap"><table class="store"><thead><tr><th>Merce</th><th>In nave</th><th>Vendi a</th><th>Compra a</th><th></th></tr></thead><tbody>`;
  for (const g of GOODS) {
    const a = ship.cargo?.[g] || 0, trend = S.market[g] < BASEP[g] * .92 ? ' ↓' : S.market[g] > BASEP[g] * 1.08 ? ' ↑' : '';
    h += `<tr><td>${sw(g)}${GN[g]}</td><td>${a}</td><td>${sellP(g)}${trend}</td><td>${buyP(g)}</td><td><button class="btn small" data-act="sell" data-g="${g}" ${a ? '' : 'disabled'}>Vendi</button> <button class="btn small" data-act="buy" data-g="${g}" ${S.gold >= buyP(g) / 10 && roomFor(ship, g) > 0 ? '' : 'disabled'}>Compra 100</button></td></tr>`;
  }
  h += `</tbody></table></div></div><div style="min-width:0"><div class="label">Recluta coloni</div><div class="buildlist">`;
  if (ban) h += `<p class="warn">La Compagnia ha sospeso le reclute fino al turno ${c.noRecruit}.</p>`;
  h += `<div class="buildrow"><div><b>Colono</b><small>Lavora qualsiasi terreno o edificio</small></div><button class="btn small primary" data-act="recruit" data-s="" ${S.gold >= colonistPrice() && !full && !ban ? '' : 'disabled'}>${colonistPrice()} oro</button></div>`;
  for (const k of HIRE_KEYS) {
    const sk = SKILL[k];
    h += `<div class="buildrow"><div><b>${sk.n} esperto</b><small>${skillDesc(k)}</small></div><button class="btn small" data-act="recruit" data-s="${k}" ${S.gold >= expertPrice() && !full && !ban ? '' : 'disabled'}>${expertPrice()} oro</button></div>`;
  }
  h += `</div>${full ? '<p class="neg">Stive piene: libera spazio per imbarcare altri coloni.</p>' : ''}<p class="meta">Ogni recluta alza il prezzo delle successive di 40 oro.</p></div></div></div>`;
  return h;
}
function helpHTML(intro: boolean) {
  return `<div class="dlg narrow"><h1>${intro ? 'Approdi' : 'Come si gioca'}</h1>
  ${intro ? `<p class="meta">Difficoltà: ${DIFF[S.diff ?? 1].n}. Si cambia da Menu → Nuova partita.</p>` : ''}
  ${intro ? '<p>La Compagnia delle Rotte vi ha portati ai margini di un arcipelago sconosciuto. Fondate colonie, fatele crescere e commerciate, finché le colonie potranno governarsi da sole. Altre due compagnie hanno lo stesso obiettivo.</p>' : ''}
  <p><b>Obiettivo.</b> Raccogliete ${GOAL} punti di <b>autonomia</b>. Li produce la Sala del Consiglio di ogni colonia (50 assi per costruirla). Ogni 100 punti la decima della Compagnia cala del 5%.</p>
  <p><b>Muovere.</b> Tocca un’unità, poi la casella di destinazione: la rotta viene calcolata da sola, anche su più turni. I numeri gialli indicano in che turno si arriva. Un colono sale su una nave toccandola dalla costa e sbarca toccando la terra vicina.</p>
  <p><b>Colonie.</b> Un colono a terra apre un cantiere, ad almeno 3 caselle da un’altra colonia: lavora per un turno e al turno dopo la colonia è pronta. Ogni colono mangia 2 cibo e lavora un terreno vicino o un edificio. Per pescare nei tratti di mare serve un molo. Con ${GROW} cibo in scorta nasce un nuovo colono. Gli esperti producono il doppio nel loro mestiere.</p>
  <p><b>Merci.</b> Legname, minerale e fibra diventano assi, attrezzi e tessuti nelle botteghe. Le assi servono a costruire; tessuti e attrezzi rendono di più all’Emporio. Il magazzino tiene 100 unità per merce: l’eccesso si perde.</p>
  <p><b>Esplorare.</b> I villaggi del Popolo delle Maree insegnano mestieri e fanno doni. Le rovine possono nascondere oro, naufraghi o mappe.</p>
  <p><b>La Compagnia.</b> Ogni 12 turni la Compagnia propone di alzare la decima: potete accettare o presentare una rimostranza dal Consiglio, che la blocca ma fa salire la tensione. Con la tensione alta arrivano ispezioni con multe, la sospensione delle reclute e sequestri sulle vendite; un tributo la abbassa. Gli acquisti all’Emporio costano sempre di più: il ricarico cresce col tempo e con quanto comprate, quindi conviene produrre assi, attrezzi e cavalli nelle colonie.</p>
  <p><b>Autogoverno.</b> Con almeno ${INDEP_AUTO} di autonomia e rapporti tesi con la Compagnia potete dichiarare l’autogoverno dal pannello Diplomazia, senza aspettare la Carta. L’Emporio chiude e la Compagnia manda ondate di soldati veterani e vascelli: vincete quando l’ultima ondata è respinta, nessun soldato della Compagnia resta a terra e avete ripreso le colonie che vi ha tolto.</p>
  <p><b>Rivali.</b> Casa Velmar e la Lega di Ostro colonizzano le stesse terre e puntano alla stessa Carta: se ci arrivano prima, perdete. Fondare colonie vicino alle loro peggiora i rapporti, fino alla guerra. Dal pannello Diplomazia potete dichiarare guerra o comprare la pace.</p>
  <p><b>Nativi.</b> Ogni colonia vicina a un villaggio ne aumenta la tensione. Oltre la soglia «Irritati» i guerrieri razziano merci o incendiano edifici. I doni (100 oro, dal pannello Diplomazia) calmano gli animi.</p>
  <p><b>Esploratori e cavalli.</b> L’esploratore si muove di una casella in più e vede più lontano; nelle rovine trova sempre qualcosa e i villaggi gli affidano doni migliori, a volte la mappa di un tesoro. I cavalli si comprano all’Emporio e, in una colonia con la Scuderia, si moltiplicano usando il cibo in avanzo. Con 25 cavalli qualunque colono monta in sella: una casella in più, vista più ampia, e una milizia a cavallo combatte con forza 3.</p>
  <p><b>Paludi e deserti.</b> Le paludi rendono poco, ma un agronomo può bonificarle in 4 turni trasformandole in prateria. Il deserto non produce nulla, però chi lo attraversa per primo può trovare un tesoro sepolto nella sabbia.</p>
  <p><b>Scuola.</b> Nella Scuola un colono senza mestiere studia 4 turni e diventa esperto nel mestiere che scegliete. Con il Collegio un esperto può diventare veterano (combatte meglio) o esploratore in 6 turni, e un agricoltore può diventare agronomo, capace di bonificare le paludi; con l’Accademia oratore o missionario in 8. Il missionario fonda una missione in un villaggio, che da allora resta amico e manda doni.</p>
  <p><b>Mastri, porto e cantiere navale.</b> Al Collegio un falegname può diventare maestro d’ascia e un fabbro mastro fabbro. Con entrambi in colonia il molo si amplia in porto (pesca più ricca, ripara le navi) e poi in cantiere navale, dove si varano due navi nuove. Il <b>mercantile</b> (2 stive, veloce) porta merci e coloni tra le colonie e li sbarca su qualunque costa, ma non va all’Emporio. Il <b>vascello</b> (2 stive, solo milizie) attacca le navi nemiche e bombarda le colonie della costa; le milizie a bordo possono attaccare direttamente da lì. Una nave sconfitta perde il carico e ripara per 4 turni nel porto più vicino; se la compagnia non ha porti, affonda (il veliero ripara all’Emporio).</p>
  <p><b>Insegnare ai villaggi.</b> Un esperto che entra in un villaggio vi resta tre turni a insegnare il suo mestiere. Poi torna, la tensione cala e il villaggio vi ringrazia con oro, pellicce o la mappa di un tesoro dimenticato.</p>
  <p><b>Difesa.</b> Un colono fuori dalle mura si arma con 50 attrezzi e diventa milizia (forza 2). Una colonia senza milizie resiste con forza 1, la palizzata raddoppia la difesa. Colline, foreste e paludi danno +50% a chi difende, le montagne +100%. Una colonia senza difensori sconfitta passa al vincitore.</p>
  <p><b>Suoni.</b> Musica ed effetti si accendono e si spengono separatamente dal Menu.</p>
  <p class="meta">Tasti: N prossima unità · F fonda · S riposa · D diplomazia · Invio fine turno · Esc chiudi. La partita si salva da sola a ogni turno, solo in questo browser.</p>
  <div style="display:flex;justify-content:flex-end"><button class="btn primary" data-act="close">${intro ? 'Salpa' : 'Chiudi'}</button></div></div>`;
}
function attackHTML() {
  const p = ui.pending, u = p ? U(p.uid) : undefined, f = p && u ? navalTarget(u, p.c, p.r) ?? foreignAt(p.c, p.r, 'p') : null;
  if (!u || !f) return `<div class="dlg narrow"><h1>Attacco</h1><p>Il bersaglio non è più lì.</p><div style="display:flex;justify-content:flex-end"><button class="btn" data-act="close">Chiudi</button></div></div>`;
  const own = ownerOf(f), pct = Math.round(odds(u, f) * 100), d = defenseOf(f);
  let what: string;
  const naval = u.type === 'nave';
  if (f.k === 'col' && naval) what = `la colonia di <b>${esc(f.col.name)}</b>: se vincete ${f.col.b.palizzata ? 'abbattete la palizzata' : 'abbattete un edificio o bruciate merci'}. Dal mare non si conquista`;
  else if (f.k === 'col') what = `la colonia di <b>${esc(f.col.name)}</b>` + (d.def ? `, difesa da una milizia${f.col.b.palizzata ? ' dietro la palizzata' : ''}` : `, senza milizie: se vincete la conquistate`);
  else if (f.k === 'ship') what = `<b>${esc(unitName(d.def!))}</b>: se vincete la nave perde il carico e va in riparazione, o affonda se non ha un porto`;
  else if (f.k === 'vil') what = `il villaggio di <b>${esc(f.v.name)}</b>`;
  else what = `<b>${esc(unitName(d.def!))}</b>` + (isArmedU(d.def!) ? '' : ': se vincete lo catturate');
  let warn = '';
  if (isRival(own) && !S.fac[own].war) warn += `<p class="warn">Siete in pace con ${FACT[own].n}: attaccando dichiarate guerra.</p>`;
  if (f.k === 'vil') warn += `<p class="warn">Distruggere un villaggio frutta oro, ma fa infuriare tutti gli altri villaggi.</p>`;
  return `<div class="dlg narrow"><h1>${naval ? 'Battaglia navale' : 'Attacco'}</h1><p>${esc(unitName(u))} (forza ${attackStr(u)}) contro ${what} (difesa ${d.str}).</p>
  <div class="goalbar" style="height:10px"><i style="width:${pct}%"></i></div><p>Probabilità di vittoria: <b>${pct}%</b>. ${naval ? 'Se perde, il vascello è danneggiato e torna in porto a ripararsi (senza porto affonda).' : 'Se perde, la milizia perde le armi.'}</p>${warn}
  <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-act="close">Annulla</button><button class="btn primary" data-act="doattack">Attacca</button></div></div>`;
}
/** La Compagnia delle Rotte: decima, ricarico, tensione, ritorsioni. */
/** Lo stato della guerra d'autogoverno, oppure i requisiti per dichiararlo. */
function indepSection() {
  const X = S.indep;
  if (X) {
    const foes = S.units.filter(u => u.own === 'c'), troops = foes.filter(u => u.type === 'colono'), ships = foes.filter(u => u.type === 'nave');
    const held = S.colonies.filter(o => o.own === 'c');
    return `<div class="buildrow"><div style="flex:1"><b class="neg">Guerra d’autogoverno</b><small>Dichiarata al turno ${X.since} · ondate partite ${X.sent} su ${X.waves}${X.sent < X.waves ? ` · la prossima salpa tra ${Math.max(0, X.next - S.turn)} turni` : ''}</small>
      <small>Forze della Compagnia nell’arcipelago: ${troops.length} soldati, ${ships.length} ${ships.length === 1 ? 'vascello' : 'vascelli'}${held.length ? ` · tiene ${held.map(o => esc(o.name)).join(', ')}` : ''}</small>
      <small>Vincete quando tutte le ondate sono partite, non resta un soldato della Compagnia e avete ripreso le colonie che vi ha tolto: i vascelli superstiti allora si ritirano.</small></div></div>`;
  }
  const why = indepBlock();
  return `<div class="buildrow"><div style="flex:1"><b>Autogoverno</b><small>Con almeno ${INDEP_AUTO} di autonomia e rapporti almeno tesi (tensione ${INDEP_TEN}) potete rompere con la Compagnia senza aspettare la Carta.</small>${why ? `<small class="meta">${esc(why)}</small>` : ''}</div><button class="btn small ${why ? '' : 'primary'}" data-act="indep" ${why ? 'disabled' : ''}>Dichiara l’autogoverno</button></div>`;
}
function indepHTML() {
  const why = indepBlock(), waves = WAVES[S.diff ?? 1] ?? 3;
  return `<div class="dlg narrow"><h1>Dichiarare l’autogoverno</h1>
  <p>Le colonie smettono di obbedire alla Compagnia delle Rotte. Da quel momento:</p>
  <ul><li>l’Emporio chiude: niente più vendite, acquisti né reclute, e niente decima;</li>
  <li>la Carta d’Autonomia non si ottiene più: la vittoria passa per le armi;</li>
  <li>la Compagnia manda ${waves} ondate, una ogni ${WAVE_EVERY} turni circa, di fanteria e dragoni veterani (forza 3 e 4) e vascelli che bombardano le coste;</li>
  <li>vincete quando l’ultima ondata è partita, non resta un soldato della Compagnia e avete ripreso le colonie che vi ha tolto; perdete se cadono tutte le vostre colonie, o se un rivale ottiene la Carta prima.</li></ul>
  <p class="meta">Preparatevi con milizie, veterani, palizzate e vascelli.</p>
  ${why ? `<p class="neg">${esc(why)}</p>` : ''}
  <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-act="close">Non ora</button><button class="btn primary" data-act="doindep" ${why ? 'disabled' : ''}>Dichiara l’autogoverno</button></div></div>`;
}
function companyHTML() {
  if (S.indep) return `<div class="label">La Compagnia delle Rotte</div><div class="buildlist">${indepSection()}</div>`;
  const c = cmp(), m = markupParts(), t = Math.round(c.ten);
  const cls = t >= TEN_RECRUIT ? 'neg' : t >= TEN_INSPECT ? 'warn' : 'pos';
  let h = `<div class="label">La Compagnia delle Rotte</div><div class="buildlist"><div class="buildrow"><div style="flex:1">
    <small>Decima sulle vendite <b>${effTax()}%</b> · ricarico sugli acquisti <b>${markup()}%</b> (base ${m.base}, col tempo +${m.time}${m.dep ? `, dipendenza +${m.dep}` : ''}${m.ten ? `, tensione +${m.ten}` : ''})</small>
    <small>Rapporti <span class="${cls}">${tenLabel(t)}</span> · tensione ${t} / 100</small>
    <div class="goalbar"><i style="width:${t}%;background:${t >= TEN_RECRUIT ? 'var(--danger)' : t >= TEN_INSPECT ? 'var(--warn)' : 'var(--accent)'}"></i></div>
    ${recruitBanned() ? `<small class="neg">Reclute sospese fino al turno ${c.noRecruit}.</small>` : ''}${c.seize ? '<small class="neg">Sequestro ordinato sulla prossima vendita.</small>' : ''}</div>
    <button class="btn small" data-act="tribute" ${c.ten > 0 && S.gold >= tributeCost() ? '' : 'disabled'} title="Abbassa la tensione di 20">Tributo (${tributeCost()} oro)</button></div>`;
  if (c.offer) h += `<div class="buildrow"><div style="flex:1"><b>Proposta in attesa</b><small>Decima al ${Math.max(0, c.offer.tax - 5 * Math.floor(S.auto / 100))}%: senza risposta, a fine turno vale come accettata.</small></div><button class="btn small" data-act="taxok">Accetta</button><button class="btn small" data-act="taxno" ${canProtest() ? '' : 'disabled'}>Rimostranza</button></div>`;
  h += indepSection();
  h += `</div><p class="meta">Oltre tensione ${TEN_INSPECT} arrivano ispezioni con multe, oltre ${TEN_RECRUIT} la Compagnia sospende le reclute, oltre ${TEN_SEIZE} sequestra metà di una vendita. La tensione cala da sola, piano, e con i tributi; accettare un aumento la abbassa di 5.</p>`;
  return h;
}
function taxHTML() {
  const c = cmp();
  if (!c.offer) return `<div class="dlg narrow"><h1>La Compagnia delle Rotte</h1><p>Nessuna proposta in attesa.</p><div style="display:flex;justify-content:flex-end"><button class="btn" data-act="close">Chiudi</button></div></div>`;
  const now = effTax(), next = Math.max(0, c.offer.tax - 5 * Math.floor(S.auto / 100)), t = Math.round(c.ten);
  return `<div class="dlg narrow"><h1>La Compagnia alza la decima</h1>
  <p>La Compagnia delle Rotte comunica che la decima sulle vendite salirà dal <b>${now}%</b> al <b>${next}%</b>${c.offer.tax >= TAX_MAX ? ', il massimo previsto dallo statuto' : ''}.</p>
  <p><b>Accettare</b> distende i rapporti (tensione −5). <b>Presentare una rimostranza</b> dal Consiglio lascia la decima com’è, ma la tensione sale di ${protestCost()}${canProtest() ? '' : ' (serve una Sala del Consiglio)'}; ogni oratore al lavoro nel Consiglio la rende più persuasiva.</p>
  <p class="meta">Rapporti ${tenLabel(t)} · tensione ${t} / 100. Oltre ${TEN_INSPECT} arrivano ispezioni, oltre ${TEN_RECRUIT} reclute sospese, oltre ${TEN_SEIZE} sequestri.</p>
  <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"><button class="btn" data-act="taxno" ${canProtest() ? '' : 'disabled'}>Rimostranza</button><button class="btn primary" data-act="taxok">Accetta</button></div></div>`;
}
function diploHTML() {
  let h = `<div class="dlg"><header><h1>Diplomazia</h1><span class="spacer" style="flex:1"></span><button class="btn" data-act="close">Chiudi <kbd>Esc</kbd></button></header>
  <div class="cols"><div style="min-width:0">${companyHTML()}<div class="label">Corsa alla Carta d’Autonomia</div><div class="buildlist">`;
  h += `<div class="buildrow"><div style="flex:1"><b style="color:var(--accent)">${FACT.p.n}</b><small>${S.colonies.filter(o => o.own === 'p').length} colonie · autonomia ${S.auto} / ${GOAL}</small><div class="goalbar"><i style="width:${Math.min(100, S.auto / GOAL * 100)}%"></i></div></div></div>`;
  for (const f of RIVALS) {
    const F = S.fac[f], cols = S.colonies.filter(o => o.own === f), known = S.colonies.some(o => o.orig === f && T(o.c, o.r).seen);
    h += `<div class="buildrow"><div style="flex:1"><b style="color:${FACT[f].col}">${FACT[f].n}</b><small>${known ? cols.length + (cols.length === 1 ? ' colonia' : ' colonie') : 'Colonie non ancora avvistate'} · autonomia ${Math.floor(F.auto)} / ${GOAL}</small>
      <div class="goalbar"><i style="width:${Math.min(100, F.auto / GOAL * 100)}%;background:${FACT[f].col}"></i></div>
      <small>${F.war ? '<span class="neg">In guerra con voi</span>' : 'In pace'} · rapporti ${relLabel(F.rel)}</small></div>
      ${F.war ? `<button class="btn small" data-act="peace" data-f="${f}" ${S.gold >= PEACE_COST ? '' : 'disabled'}>Pace per ${PEACE_COST} oro</button>` : `<button class="btn small" data-act="war" data-f="${f}">Dichiara guerra</button>`}</div>`;
  }
  h += `</div><p class="meta">I rapporti peggiorano quando le vostre colonie sorgono vicino alle loro. Sotto la soglia «ostili» vi dichiarano guerra e mandano milizie contro le colonie più vicine.</p></div>
  <div style="min-width:0"><div class="label">Villaggi del Popolo delle Maree</div><div class="buildlist">`;
  const vs = S.villages.filter(v => T(v.c, v.r).seen);
  if (!vs.length) h += `<p class="meta">Nessun villaggio avvistato.</p>`;
  for (const v of vs) {
    const m = mood(v.ten.p);
    h += `<div class="buildrow"><div><b>${esc(v.name)}</b><small>${v.visited ? `<span class="${m[2]}">${m[1]}</span> · tensione ${Math.round(v.ten.p)}` : 'Mai visitato: l’umore è sconosciuto'}</small></div>
    ${v.visited ? `<button class="btn small" data-act="gift" data-v="${esc(v.name)}" ${S.gold >= 100 && v.ten.p > 0 ? '' : 'disabled'}>Doni (100 oro)</button>` : ''}</div>`;
  }
  h += `</div><p class="meta">Oltre la soglia «Irritati» i villaggi mandano guerrieri contro la colonia più vicina. Un dono abbassa la tensione di 25.</p></div></div></div>`;
  return h;
}
