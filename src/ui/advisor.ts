// Il Consigliere: guarda la partita e suggerisce le mosse più utili in questo momento.
// Non decide al posto vostro: ogni consiglio spiega il perché e porta dove si agisce.
import { W, BLD, GN, SKILL, TERR, GOODS, mood, type Good, type BuildingKey } from '../engine/data';
import { nbrs, dist } from '../engine/hex';
import {
  S, T, colWorkers, mapUnitsAt, passengers, isEmporio, holdsUsed, holdsOf, cmp, villageAt, colonistPrice, shipDef,
  type Unit, type Colony,
} from '../engine/state';
import { calcColony, capOf, buildBlock, canFound, shipBlock, bldWorkers, goodsOfTile, tileYield } from '../engine/colony';
import { movable } from '../engine/game';
import { schoolLevel, coursesFor } from '../engine/school';
import { tributeCost, indepBlock, TEN_INSPECT } from '../engine/company';
import { siteScore } from '../engine/ai';
import { figureUrl } from '../render/art';

export type TipAct =
  | { k: 'colony'; id: number } | { k: 'unit'; id: number } | { k: 'tile'; c: number; r: number }
  | { k: 'modal'; m: 'tax' | 'diplo' | 'market'; id?: number } | { k: 'next' };
export type TipGroup = 'urgente' | 'colonie' | 'navi' | 'esplorazione' | 'rapporti';
export interface Tip { pri: number; group: TipGroup; title: string; why: string; act?: TipAct; label?: string; unit?: number; colony?: number }
export const GROUP_NAME: Record<TipGroup, string> = { urgente: 'Urgente', colonie: 'Colonie', navi: 'Navi ed Emporio', esplorazione: 'Esplorazione', rapporti: 'Rapporti' };

const SELLABLE: Good[] = ['tessuti', 'pellicce', 'attrezzi', 'fibra', 'minerale', 'legno'];
const myCols = () => S.colonies.filter(o => o.own === 'p');
const myShips = () => S.units.filter(u => u.own === 'p' && u.type === 'nave' && !u.aboard);

/** Il posto migliore dove fondare, vicino a questa unità (o nave): buon cibo, risorse, e raggiungibile. */
export function bestSite(u: Unit): [number, number] | null {
  let best: [number, number] | null = null, bv = -1e9;
  for (let i = 0; i < S.map.length; i++) {
    const t = S.map[i]; if (!t.seen || TERR[t.t].water || t.t === 'emporio') continue;
    const c = i % W, r = (i / W) | 0, d = dist(c, r, u.c, u.r);
    if (d > 9) continue;
    const fake = { type: 'colono', own: 'p', c, r, mp: 1, aboard: 0, inColony: 0, armed: 0 } as unknown as Unit;
    if (canFound(fake)) continue;
    const coast = nbrs(c, r).some(([a, b]) => TERR[T(a, b).t].water) ? 3 : 0;
    const v = siteScore(c, r, 'p') + coast - d * .8;
    if (v > bv) { bv = v; best = [c, r]; }
  }
  return best;
}
const dirName = (from: [number, number], to: [number, number]) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const ns = dy < -1 ? 'nord' : dy > 1 ? 'sud' : '', ew = dx < -1 ? 'ovest' : dx > 1 ? 'est' : '';
  return ns && ew ? ns + '-' + ew : ns || ew || 'qui vicino';
};
/** C'è una minaccia vicino a questa colonia? */
function threat(col: Colony): string | null {
  for (const u of S.units) {
    if (u.own === 'p' || u.inColony || u.aboard || dist(u.c, u.r, col.c, col.r) > 4) continue;
    if (u.type === 'guerriero' && u.target === col.id) return 'i guerrieri delle Maree marciano su ' + col.name;
    if (u.own === 'c' && u.armed) return 'truppe della Compagnia vicino a ' + col.name;
    if ((u.own === 'r1' || u.own === 'r2') && u.armed && S.fac[u.own].war) return 'milizie nemiche vicino a ' + col.name;
  }
  return null;
}

export function advise(): Tip[] {
  if (!S || S.over) return [];
  const tips: Tip[] = [];
  const add = (t: Tip) => tips.push(t);
  const cols = myCols(), c0 = cmp();

  // ======================= URGENTE =======================
  if (c0.offer) add({ pri: 100, group: 'urgente', title: 'La Compagnia aspetta una risposta', why: 'Ha proposto di alzare la decima: se non rispondete, a fine turno vale come accettata.', act: { k: 'modal', m: 'tax' }, label: 'Rispondi' });
  for (const col of cols) {
    const r = calcColony(col), ws = colWorkers(col);
    if (r.net.cibo < 0) {
      const turns = Math.floor((col.store.cibo || 0) / -r.net.cibo);
      if (turns <= 4) add({ pri: 95 - turns, group: 'urgente', title: `${col.name}: cibo per ${turns} ${turns === 1 ? 'turno' : 'turni'}`, why: `Il cibo cala di ${-r.net.cibo} a turno: sposta un colono su un campo o in mare (con il molo), o la carestia ucciderà un colono.`, act: { k: 'colony', id: col.id }, colony: col.id });
    }
    const th = threat(col);
    const defs = mapUnitsAt(col.c, col.r).filter(u => u.own === 'p' && u.armed).length;
    if (th && defs === 0) add({ pri: 92, group: 'urgente', title: `${col.name} è indifesa`, why: `Attenzione: ${th}. ${(col.store.attrezzi || 0) >= 50 ? 'Ci sono 50 attrezzi: fai uscire un colono dalle mura e armalo.' : 'Servono 50 attrezzi per armare un colono; una palizzata raddoppia la difesa.'}`, act: { k: 'colony', id: col.id }, colony: col.id });
    if (ws.length === 0) continue;
  }

  // ======================= COLONIE =======================
  if (!cols.length) {
    const carrier = S.units.find(u => u.own === 'p' && u.type === 'colono' && !u.aboard && !u.inColony && !u.task)
      ?? S.units.find(u => u.own === 'p' && u.type === 'nave' && passengers(u).length);
    const site = carrier ? bestSite(carrier) : null;
    if (S.units.some(u => u.own === 'p' && u.task)) add({ pri: 90, group: 'colonie', title: 'Il cantiere è aperto', why: 'Premi «Fine turno»: al prossimo turno la colonia sarà pronta.' });
    else if (carrier && site) add({ pri: 90, group: 'colonie', title: 'Fondate la prima colonia', why: `Un buon posto è verso ${dirName([carrier.c, carrier.r], site)}: cibo abbondante, risorse attorno${nbrs(site[0], site[1]).some(([a, b]) => TERR[T(a, b).t].water) ? ' e il mare vicino' : ''}. Portaci un colono e premi «Fonda colonia».`, act: { k: 'tile', c: site[0], r: site[1] }, label: 'Mostra il posto', unit: carrier.id });
    else if (carrier) add({ pri: 90, group: 'colonie', title: 'Cercate terra', why: 'Navigate verso est con la nave: le terre emerse sono da quella parte.', act: { k: 'unit', id: carrier.id }, unit: carrier.id });
  }
  for (const col of cols) {
    const r = calcColony(col), ws = colWorkers(col), cap = capOf(col);
    const go: TipAct = { k: 'colony', id: col.id };
    if (!col.b.consiglio) {
      if (!buildBlock(col, 'consiglio')) add({ pri: 85, group: 'colonie', title: `Costruisci la Sala del Consiglio a ${col.name}`, why: 'Ci sono le assi: il Consiglio produce autonomia, la strada verso la Carta.', act: go, colony: col.id });
      else {
        const need = 50 - (col.store.assi || 0);
        const carp = bldWorkers(col, 'falegnameria').length;
        add({ pri: 70, group: 'colonie', title: `${col.name}: ${need === 1 ? 'manca 1 asse' : 'mancano ' + need + ' assi'} per il Consiglio`, why: carp ? 'La falegnameria lavora: tienila rifornita di legname.' : (col.store.legno || 0) >= 6 ? 'C’è legname in magazzino ma nessuno in falegnameria: mettici un colono.' : 'Manda un colono a tagliare legname in un bosco e un altro in falegnameria, o compra assi all’Emporio.', act: go, colony: col.id });
      }
    } else if (!bldWorkers(col, 'consiglio').length && ws.length >= 3 && r.net.cibo > 1) {
      add({ pri: 60, group: 'colonie', title: `Nessuno lavora nel Consiglio di ${col.name}`, why: 'Ogni colono nel Consiglio aggiunge 1 autonomia a turno (2 un oratore).', act: go, colony: col.id });
    }
    for (const k of Object.keys(r.short) as BuildingKey[]) if (r.short[k]) add({ pri: 55, group: 'colonie', title: `${col.name}: ${BLD[k].n.toLowerCase()} ferma`, why: `Manca ${GN[BLD[k].in!].toLowerCase()}: produci la materia prima o sposta chi lavora lì.`, act: go, colony: col.id });
    const full = GOODS.filter(g => g !== 'cibo' && (col.store[g] || 0) >= cap - 10);
    if (full.length) add({ pri: 58, group: 'colonie', title: `${col.name}: magazzino pieno di ${full.map(g => GN[g].toLowerCase()).join(', ')}`, why: `L’eccesso oltre ${cap} si perde a fine turno: caricalo sulla nave, lavoralo in bottega${col.b.magazzino ? '' : ' o costruisci un magazzino'}.`, act: go, colony: col.id });
    // esperti fuori dal loro mestiere
    const lost = ws.find(u => {
      if (!u.skill || u.course) return false;
      const sk = SKILL[u.skill];
      if (sk.b && col.b[sk.b] && !(u.job?.k === 'b' && u.job.b === sk.b) && bldWorkers(col, sk.b).length < 3) return true;
      if (sk.g && sk.g !== 'cibo' && u.job?.k === 't' && u.job.g !== sk.g && nbrs(col.c, col.r).some(([a, b]) => T(a, b).owner === col.id && tileYield(T(a, b), sk.g!) > 0 && goodsOfTile(T(a, b)).includes(sk.g!))) return true;
      return false;
    });
    if (lost) add({ pri: 45, group: 'colonie', title: `${col.name}: un ${SKILL[lost.skill!].n.toLowerCase()} fa un altro lavoro`, why: 'Nel suo mestiere renderebbe il doppio.', act: go, colony: col.id });
    // scuola
    if (schoolLevel(col) && !bldWorkers(col, 'scuola').length && ws.some(u => coursesFor(col, u).length) && r.net.cibo >= 2)
      add({ pri: 40, group: 'colonie', title: `La scuola di ${col.name} è vuota`, why: 'Manda a studiare un colono: in pochi turni diventa esperto.', act: go, colony: col.id });
    // edifici utili che si possono costruire subito
    const ownedWater = nbrs(col.c, col.r).filter(([a, b]) => T(a, b).owner === col.id && TERR[T(a, b).t].water).length;
    const useful: [BuildingKey, number, string][] = [
      ['molo', 50, 'Le caselle di mare della colonia si potranno pescare.'],
      ['scuola', 42, 'Forma esperti senza doverli comprare.'],
      ['palizzata', threat(col) ? 80 : 35, 'Raddoppia la difesa della colonia.'],
      ['magazzino', full.length ? 57 : 25, 'Capienza da 100 a 200 per merce.'],
      ['collegio', 38, 'Veterani, esploratori, mastri e piloti.'],
      ['porto', 38, 'Pesca più ricca e riparazione delle navi.'],
      ['cantiere_navale', 36, 'Si possono varare mercantili e vascelli.'],
      ['scuderia', 22, 'Con almeno 2 cavalli, i cavalli si moltiplicano.'],
    ];
    for (const [k, pri, why] of useful) {
      if (k === 'molo' && ownedWater === 0) continue;
      if (k === 'scuola' && ws.length < 4) continue;
      if (k === 'palizzata' && pri < 50 && ws.length < 4) continue;
      if (!buildBlock(col, k)) { add({ pri, group: 'colonie', title: `Puoi costruire: ${BLD[k].n} a ${col.name}`, why, act: go, colony: col.id }); break; }
    }
    // coloni fuori dalle mura senza compito
    const idle = mapUnitsAt(col.c, col.r).find(u => u.own === 'p' && u.type === 'colono' && !u.armed && !u.task && u.mp > 0);
    if (idle) add({ pri: 50, group: 'colonie', title: `Un colono aspetta fuori dalle mura di ${col.name}`, why: 'Fallo entrare a lavorare, oppure mandalo a fondare una nuova colonia o a esplorare.', act: { k: 'unit', id: idle.id }, unit: idle.id });
    // cantiere navale libero
    if (col.b.cantiere_navale && !col.yard) {
      const k = !shipBlock(col, 'mercantile') ? 'mercantile' : !shipBlock(col, 'vascello') ? 'vascello' : null;
      if (k) add({ pri: 30, group: 'navi', title: `Lo scalo di ${col.name} è libero`, why: `Ci sono i materiali per un ${k}.`, act: go, colony: col.id });
    }
  }
  // espansione: una colonia grande e con cibo può fondarne un'altra
  if (cols.length && cols.length < 4 && cols.some(o => colWorkers(o).length >= 5 && calcColony(o).net.cibo >= 2))
    add({ pri: 28, group: 'colonie', title: 'È tempo di una nuova colonia', why: 'Una colonia con 5 coloni e cibo in avanzo può mandarne uno a fondare: più colonie, più Consigli, più autonomia.' });

  // ======================= NAVI ED EMPORIO =======================
  for (const s of myShips()) {
    if (s.dmg) continue;
    const here = S.colonies.find(o => o.c === s.c && o.r === s.r && o.own === 'p');
    const cargo = Object.entries(s.cargo || {}).filter(([, a]) => (a || 0) > 0) as [Good, number][];
    if (isEmporio(s.c, s.r)) {
      if (cargo.length) add({ pri: 65, group: 'navi', title: 'Vendete il carico all’Emporio', why: `Nella stiva: ${cargo.map(([g, a]) => a + ' ' + GN[g].toLowerCase()).join(', ')}.`, act: { k: 'modal', m: 'market', id: s.id }, label: 'Apri l’Emporio', unit: s.id });
      else if (S.gold >= colonistPrice() && holdsUsed(s) < holdsOf(s)) add({ pri: 55, group: 'navi', title: 'Reclutate un colono', why: `Avete ${S.gold} monete: un colono costa ${colonistPrice()}. Più braccia, colonie più grandi.`, act: { k: 'modal', m: 'market', id: s.id }, label: 'Apri l’Emporio', unit: s.id });
      continue;
    }
    if (here && shipDef(s).emporio && !S.indep) {
      const surplus = SELLABLE.filter(g => (here.store[g] || 0) >= 80);
      if (surplus.length && !cargo.length && s.mp > 0) add({ pri: 48, group: 'navi', title: `Merci da vendere a ${here.name}`, why: `${surplus.map(g => GN[g]).join(', ')} in abbondanza: caricale sul ${s.name} e portale all’Emporio.`, act: { k: 'colony', id: here.id }, unit: s.id, colony: here.id });
      else if (cargo.some(([g]) => SELLABLE.includes(g)) && s.mp > 0) add({ pri: 46, group: 'navi', title: `${s.name}: rotta per l’Emporio`, why: 'Il carico è pronto: si vende all’Emporio, a ovest.', act: { k: 'unit', id: s.id }, unit: s.id });
    }
    if (!here && passengers(s).length && s.mp > 0 && nbrs(s.c, s.r).some(([a, b]) => !TERR[T(a, b).t].water && T(a, b).t !== 'emporio'))
      add({ pri: 52, group: 'navi', title: 'Coloni pronti a sbarcare', why: 'La nave è accanto alla costa: tocca un passeggero, poi la terra vicina.', act: { k: 'unit', id: s.id }, unit: s.id });
  }

  // ======================= ESPLORAZIONE =======================
  const land = S.units.filter(u => u.own === 'p' && u.type === 'colono' && !u.inColony && !u.aboard && !u.task && !u.armed);
  const anchors: [number, number][] = [...cols.map(o => [o.c, o.r] as [number, number]), ...land.map(u => [u.c, u.r] as [number, number])];
  const near = (c: number, r: number, d: number) => anchors.some(([a, b]) => dist(a, b, c, r) <= d);
  let ruin: [number, number] | null = null, treasure: [number, number] | null = null;
  for (let i = 0; i < S.map.length && (!ruin || !treasure); i++) {
    const t = S.map[i]; if (!t.seen) continue;
    const c = i % W, r = (i / W) | 0;
    if (!ruin && t.ruin && near(c, r, 8)) ruin = [c, r];
    if (!treasure && t.treasure) treasure = [c, r];
  }
  if (treasure) add({ pri: 54, group: 'esplorazione', title: 'Un tesoro vi aspetta', why: `${t2(treasure)} Basta mandarci un colono.`, act: { k: 'tile', c: treasure[0], r: treasure[1] }, label: 'Mostra' });
  if (ruin) add({ pri: 34, group: 'esplorazione', title: 'Rovine da esplorare', why: 'Un colono può trovarci oro, naufraghi o mappe; un esploratore trova sempre qualcosa.', act: { k: 'tile', c: ruin[0], r: ruin[1] }, label: 'Mostra' });
  const vil = S.villages.find(v => !v.visited && T(v.c, v.r).seen && near(v.c, v.r, 8));
  if (vil) add({ pri: 32, group: 'esplorazione', title: `Visitate il villaggio di ${vil.name}`, why: 'Alla prima visita il Popolo delle Maree fa doni, racconta le terre vicine o insegna un mestiere.', act: { k: 'tile', c: vil.c, r: vil.r }, label: 'Mostra' });

  // ======================= RAPPORTI =======================
  for (const v of S.villages) {
    if (!v.visited || v.ten.p < 60 || !cols.some(o => dist(o.c, o.r, v.c, v.r) <= 6)) continue;
    add({ pri: v.ten.p >= 85 ? 75 : 62, group: 'rapporti', title: `Il villaggio di ${v.name} è ${mood(v.ten.p)[1].toLowerCase()}`, why: S.gold >= 100 ? 'Rischiate una razzia: un dono da 100 monete abbassa la tensione di 25. Un missionario la terrebbe bassa per sempre.' : 'Rischiate una razzia: tenete una milizia nella colonia vicina, o preparate 100 monete per un dono.', act: { k: 'modal', m: 'diplo' }, label: 'Diplomazia' });
    break;
  }
  for (const f of ['r1', 'r2'] as const) {
    const F = S.fac[f];
    if (!F.war && F.rel < 25 && cols.length) add({ pri: 58, group: 'rapporti', title: `Rapporti ostili con un rivale`, why: 'Sta per dichiararvi guerra: armate milizie nelle colonie vicine alle sue e costruite palizzate.', act: { k: 'modal', m: 'diplo' }, label: 'Diplomazia' });
    if (F.war && S.gold >= 300 + 200) add({ pri: 30, group: 'rapporti', title: 'La guerra si può chiudere', why: 'Con 300 monete potete comprare la pace dal pannello Diplomazia.', act: { k: 'modal', m: 'diplo' }, label: 'Diplomazia' });
  }
  if (!S.indep && c0.ten >= TEN_INSPECT && S.gold >= tributeCost() + 150) add({ pri: 44, group: 'rapporti', title: 'La Compagnia è irritata', why: `Con la tensione a ${Math.round(c0.ten)} arrivano ispezioni e sanzioni: un tributo da ${tributeCost()} la abbassa di 20.`, act: { k: 'modal', m: 'diplo' }, label: 'Diplomazia' });
  if (!S.indep && !indepBlock()) add({ pri: 26, group: 'rapporti', title: 'Potete dichiarare l’autogoverno', why: 'Una via più rapida alla vittoria, ma la Compagnia manderà una spedizione: preparatevi prima con milizie e palizzate.', act: { k: 'modal', m: 'diplo' }, label: 'Diplomazia' });

  // unità in attesa di ordini
  const wait = movable();
  if (wait.length) add({ pri: 20, group: 'colonie', title: `${wait.length} ${wait.length === 1 ? 'unità aspetta' : 'unità aspettano'} ordini`, why: 'Tasto N per passare dall’una all’altra; S per lasciarle riposare.', act: { k: 'next' }, label: 'Prossima' });

  return tips.sort((a, b) => b.pri - a.pri);
}
const t2 = (p: [number, number]) => villageAt(p[0], p[1]) ? '' : 'È segnato sulla mappa.';
/** Quanti consigli urgenti ci sono (per il numero sul pulsante). */
export const urgentCount = (tips: Tip[]) => tips.filter(t => t.group === 'urgente').length;

// ======================= INTERFACCIA =======================
const escH = (s: string) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
const tipRow = (t: Tip, i: number, compact = false) => `<div class="tip ${t.group === 'urgente' ? 'hot' : ''} ${compact ? 'compact' : ''}"><div><b>${escH(t.title)}</b><small>${escH(t.why)}</small></div>${t.act ? `<button class="btn small ${t.group === 'urgente' ? 'primary' : ''}" data-act="tip" data-i="${i}">${escH(t.label ?? 'Vai')}</button>` : ''}</div>`;
/** I primi consigli, per il pannello laterale. */
export function tipsBox(filter?: (t: Tip) => boolean, max = 3) {
  const all = advise(), list = all.map((t, i) => [t, i] as const).filter(([t]) => !filter || filter(t)).slice(0, max);
  if (!list.length) return '';
  return `<div class="tips"><div class="label">Il Consigliere suggerisce</div>${list.map(([t, i]) => tipRow(t, i, true)).join('')}${!filter && all.length > max ? `<button class="btn small" data-act="advisor">Tutti i consigli (${all.length})</button>` : ''}</div>`;
}
/** La finestra del Consigliere: tutti i consigli, divisi per argomento. */
export function advisorHTML() {
  const all = advise(), face = figureUrl('oratore');
  const groups = (Object.keys(GROUP_NAME) as TipGroup[]).map(g => [g, all.map((t, i) => [t, i] as const).filter(([t]) => t.group === g)] as const).filter(([, l]) => l.length);
  let h = `<div class="dlg advisor"><header>${face ? `<img class="adv-face" src="${face}" alt="">` : ''}<div><h1>Il Consigliere</h1><span class="meta">Le mosse più utili adesso, dalla più importante. Tasto C per riaprire.</span></div><span class="spacer" style="flex:1"></span><button class="btn" data-act="close">Chiudi <kbd>Esc</kbd></button></header>`;
  if (!all.length) h += `<p class="meta">Tutto in ordine: nessun consiglio per ora. Premi «Fine turno».</p>`;
  for (const [g, l] of groups) h += `<div class="label">${GROUP_NAME[g]}</div><div class="tiplist">${l.map(([t, i]) => tipRow(t, i)).join('')}</div>`;
  return h + '</div>';
}
