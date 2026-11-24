// Difesa, attacchi, conquiste, diplomazia.
import { BLD, GOODS, GN, FACT, TERR, REPAIR_TURNS, isRival } from './data';
import type { Owner, Rival, Company, BuildingKey } from './data';
import { idx, dist, nbrs, type Pt } from './hex';
import { S, T, U, colonyAt, villageAt, mapUnitsAt, colWorkers, passengers, killUnit, log, unitName, vis, shipDef, shipKind, captainOf, type Unit, type Colony, type Village } from './state';
import { bestJob, hasDock } from './colony';
import { emit } from './events';

export type Foreign = { k: 'col'; col: Colony } | { k: 'vil'; v: Village } | { k: 'unit'; us: Unit[] } | { k: 'ship'; ships: Unit[] };

export const isArmedU = (u: Unit) => u.type === 'guerriero' || (u.type === 'colono' && !!u.armed);
/** Forza in difesa (per le navi: la robustezza dello scafo). */
export const unitStr = (u: Unit) => u.type === 'nave' ? (u.dmg ? .5 : shipDef(u).def + (captainOf(u) ? 1 : 0)) : isArmedU(u) ? 2 + (u.mounted ? 1 : 0) + (u.skill === 'veterano' ? 1 : 0) : 1;
/** Forza in attacco: per le navi conta l'armamento. */
export const attackStr = (u: Unit) => u.type === 'nave' ? (shipDef(u).atk ? shipDef(u).atk + (captainOf(u) ? 1 : 0) : 0) : unitStr(u);
/** Una nave da guerra in grado di combattere. */
export const isWarship = (u: Unit) => u.type === 'nave' && shipDef(u).atk > 0 && !u.dmg;
/** Bersaglio di una nave da guerra: navi di un'altra compagnia, o una colonia sulla costa. */
export function navalTarget(u: Unit, c: number, r: number): Foreign | null {
  if (!isWarship(u)) return null;
  const col = colonyAt(c, r);
  if (col && col.own !== u.own) return { k: 'col', col };
  const ships = mapUnitsAt(c, r).filter(x => x.type === 'nave' && x.own !== u.own && x.own !== 'n');
  return ships.length ? { k: 'ship', ships } : null;
}
/** Il colono è a bordo di un vascello: può attaccare direttamente la costa vicina. */
export const onWarship = (u: Unit) => { const s = u.aboard ? U(u.aboard) : undefined; return !!s && shipKind(s) === 'vascello'; };
export function terrBonus(c: number, r: number) {
  const t = T(c, r).t;
  return t === 'montagna' ? 2 : (t === 'colline' || t === 'foresta' || t === 'palude') ? 1.5 : 1;
}
export function foreignAt(c: number, r: number, me: Owner): Foreign | null {
  const col = colonyAt(c, r); if (col && col.own !== me) return { k: 'col', col };
  const v = villageAt(c, r); if (v && me !== 'n') return { k: 'vil', v };
  const us = mapUnitsAt(c, r).filter(u => u.own !== me && u.type !== 'nave');
  if (us.length) return { k: 'unit', us };
  return null;
}
export const ownerOf = (f: Foreign): Owner => f.k === 'col' ? f.col.own : f.k === 'vil' ? 'n' : f.k === 'ship' ? f.ships[0].own : f.us[0].own;
export const posOf = (f: Foreign): Pt => f.k === 'col' ? [f.col.c, f.col.r] : f.k === 'vil' ? [f.v.c, f.v.r] : f.k === 'ship' ? [f.ships[0].c, f.ships[0].r] : [f.us[0].c, f.us[0].r];
export function atWar(a: Owner, b: Owner) {
  if (a === b) return false;
  // la Compagnia combatte solo contro chi ha dichiarato l'autogoverno
  if (a === 'c' || b === 'c') return (a === 'p' || b === 'p') && !!S.indep;
  if (a === 'n' || b === 'n') return true;
  if (a === 'p') return !!S.fac[b as Rival].war;
  if (b === 'p') return !!S.fac[a as Rival].war;
  return false;
}
export function defenseOf(f: Foreign): { str: number; def: Unit | null } {
  if (f.k === 'col') {
    const col = f.col, pal = col.b.palizzata ? 2 : 1;
    const ds = mapUnitsAt(col.c, col.r).filter(u => u.own === col.own && isArmedU(u));
    // difende il migliore: un veterano (3) o una milizia a cavallo valgono più di una milizia (2)
    if (ds.length) { const d = ds.reduce((a, b) => unitStr(b) > unitStr(a) ? b : a); return { str: unitStr(d) * pal * 1.25, def: d }; }
    return { str: pal + (colWorkers(col).length >= 6 ? .5 : 0), def: null };
  }
  if (f.k === 'vil') return { str: 2 * terrBonus(f.v.c, f.v.r), def: null };
  if (f.k === 'ship') { const d = f.ships.reduce((a, b) => unitStr(b) > unitStr(a) ? b : a); return { str: unitStr(d), def: d }; }
  const d = f.us.reduce((a, b) => unitStr(b) > unitStr(a) ? b : a);
  return { str: unitStr(d) * terrBonus(d.c, d.r), def: d };
}
export function odds(u: Unit, f: Foreign) { const A = attackStr(u); return A / (A + defenseOf(f).str); }

export function resolveAttack(att: Unit, f: Foreign, roll = Math.random()): boolean {
  if (att.type === 'nave') return navalAttack(att, f, roll);
  const tOwn = ownerOf(f), { def, str } = defenseOf(f), A = attackStr(att), win = roll < A / (A + str), pos = posOf(f);
  const from: Pt = [att.c, att.r], aid = att.id;
  const kind = f.k === 'col' && !def && win ? (att.type === 'guerriero' ? 'raid' : 'capture') : f.k === 'vil' ? 'village' : 'battle';
  const an = unitName(att), tn = f.k === 'col' ? f.col.name : f.k === 'vil' ? 'il villaggio di ' + f.v.name : unitName(def!);
  att.mp = 0; att.path = null;
  let msg: string;
  if (!win) {
    msg = an + ' attacca ' + tn + ' ed è respinto.';
    if (f.k === 'vil' && att.own !== 'n') f.v.ten[att.own as Company] = Math.min(100, (f.v.ten[att.own as Company] || 0) + 20);
    if (att.type !== 'guerriero') { att.armed = 0; msg += ' Perde le armi.'; }
  } else if (def) {
    if (isArmedU(def)) {
      msg = an + ' sconfigge ' + tn + '.';
      if (def.type === 'guerriero') killUnit(def); else { def.armed = 0; msg += ' Il difensore perde le armi.'; }
    } else {
      def.own = att.own; if (!att.aboard) { def.c = att.c; def.r = att.r; } def.mp = 0; def.path = null; def.settler = null; def.raid = 0; def.task = null;
      msg = an + ' cattura ' + tn + '.';
    }
  } else if (f.k === 'col') {
    if (att.type === 'guerriero') msg = 'I guerrieri delle Maree assaltano ' + tn + ' e ' + raidColony(f.col) + '.';
    else { captureColony(f.col, att.own); att.c = f.col.c; att.r = f.col.r; att.aboard = 0; att.raid = 0; msg = FACT[att.own].n + ' conquista ' + tn + '!'; }
  } else if (f.k === 'vil') {
    const g = destroyVillage(f.v, att);
    msg = an + ' distrugge ' + tn + ' e trova ' + g + ' monete. Gli altri villaggi sono furiosi.';
  } else msg = '';
  if (att.type === 'guerriero') {
    const v = S.villages.find(x => x.name === att.home);
    if (v && tOwn !== 'n') { v.ten[tOwn as Company] = Math.max(0, (v.ten[tOwn as Company] || 0) - 25); v.raider = 0; }
    killUnit(att);
  }
  const seen = att.own === 'p' || tOwn === 'p' || vis[idx(pos[0], pos[1])];
  if (seen) { log(msg, pos[0], pos[1]); emit({ type: 'combat', c: pos[0], r: pos[1], win, attacker: att.own, defender: tOwn, aid, from, kind }); }
  return win;
}
/** Battaglia di una nave da guerra contro navi nemiche o contro una colonia della costa. */
function navalAttack(att: Unit, f: Foreign, roll: number): boolean {
  const tOwn = ownerOf(f), { def, str } = defenseOf(f), A = attackStr(att), win = roll < A / (A + str), pos = posOf(f);
  const from: Pt = [att.c, att.r], aid = att.id, an = unitName(att);
  const tn = f.k === 'col' ? f.col.name : def ? unitName(def) : '';
  att.mp = 0; att.path = null;
  let msg: string;
  if (!win) msg = an + ' attacca ' + tn + ' ed è respinto: ' + shipBeaten(att);
  else if (f.k === 'ship') msg = an + ' sconfigge ' + tn + ': ' + shipBeaten(def!);
  else if (f.k === 'col' && f.col.b.palizzata) { delete f.col.b.palizzata; msg = an + ' cannoneggia ' + tn + ' e abbatte la palizzata.'; }
  else if (f.k === 'col') msg = an + ' bombarda ' + tn + ' e ' + bombard(f.col) + '.';
  else msg = '';
  const seen = att.own === 'p' || tOwn === 'p' || vis[idx(pos[0], pos[1])];
  if (seen) { log(msg, pos[0], pos[1]); emit({ type: 'combat', c: pos[0], r: pos[1], win, attacker: att.own, defender: tOwn, aid, from, kind: f.k === 'col' ? 'bombard' : 'naval' }); }
  return win;
}
/** Una nave sconfitta perde il carico e va a ripararsi nel porto più vicino; senza porto affonda (il veliero torna all'Emporio). */
export function shipBeaten(s: Unit): string {
  s.cargo = {}; s.path = null; s.mp = 0;
  // con un capitano a bordo la nave non affonda mai: si ritira, al peggio fino all'Emporio
  const port = relocateShip(s, !!captainOf(s));
  if (!port) {
    for (const p of passengers(s)) killUnit(p);
    killUnit(s);
    return 'la nave affonda con chi era a bordo.';
  }
  s.dmg = REPAIR_TURNS;
  return 'la nave, danneggiata, perde il carico e ripara ' + (port === 'emporio' ? 'all’Emporio' : 'a ' + port) + ' per ' + REPAIR_TURNS + ' turni.';
}
/** Porta la nave nel porto più vicino della sua compagnia; restituisce dove, o null se non ce n'è. */
function relocateShip(s: Unit, captain = false): string | null {
  const near = (l: Colony[]) => l.sort((a, b) => dist(a.c, a.r, s.c, s.r) - dist(b.c, b.r, s.c, s.r))[0];
  const port = near(S.colonies.filter(o => o.own === s.own && hasDock(o)));
  // senza porti, un capitano riporta la nave in una colonia sulla costa, o all'Emporio se non è chiuso per lei
  const coast = captain ? near(S.colonies.filter(o => o.own === s.own && nbrs(o.c, o.r).some(([a, b]) => TERR[T(a, b).t].water))) : undefined;
  const emporioOpen = !(s.own === 'p' && S.indep);
  let where: string | null = null, c = 0, r = 0;
  if (port) { c = port.c; r = port.r; where = port.name; }
  else if (shipDef(s).emporio && emporioOpen) { [c, r] = S.emporio; where = 'emporio'; }
  else if (coast) { c = coast.c; r = coast.r; where = coast.name; }
  else if (captain && emporioOpen) { [c, r] = S.emporio; where = 'emporio'; }
  if (!where) return null;
  s.c = c; s.r = r;
  for (const p of passengers(s)) { p.c = c; p.r = r; }
  return where;
}
/** Il bombardamento abbatte un edificio o distrugge parte delle merci. */
export function bombard(col: Colony): string {
  const blds = (Object.keys(col.b) as BuildingKey[]).filter(k => BLD[k].cost);
  if (Math.random() < .4 && blds.length) {
    const k = blds[Math.floor(Math.random() * blds.length)];
    demolish(col, k);
    return 'abbatte ' + BLD[k].n.toLowerCase();
  }
  const g = GOODS.reduce((a, b) => (col.store[b] || 0) > (col.store[a] || 0) ? b : a);
  const amt = Math.round((col.store[g] || 0) * .35);
  if (amt >= 10) { col.store[g] -= amt; return 'manda in fiamme ' + amt + ' ' + GN[g].toLowerCase(); }
  return 'colpisce solo le mura';
}
/**
 * Distrugge un edificio e, a catena, quelli che ne dipendono (la Scuola si porta via Collegio e Accademia,
 * il molo porto e cantiere). Chi lavorava lì, o pescava senza più molo, cerca un altro lavoro.
 */
export function demolish(col: Colony, k: BuildingKey) {
  const gone = [k];
  for (let i = 0; i < gone.length; i++) for (const x of Object.keys(BLD) as BuildingKey[]) if (BLD[x].requires === gone[i] && !gone.includes(x)) gone.push(x);
  for (const x of gone) delete col.b[x];
  if (!col.b.cantiere_navale) col.yard = null;
  for (const u of colWorkers(col)) {
    const j = u.job;
    if (j && ((j.k === 'b' && !col.b[j.b]) || (!col.b.molo && j.k === 't' && TERR[T(j.c, j.r).t].water))) {
      if (j.k === 'b' && j.b === 'scuola') u.course = null;
      u.job = bestJob(col, u); if (!u.job) u.inColony = 0;
    }
  }
}
export function raidColony(col: Colony): string {
  const blds = (Object.keys(col.b) as BuildingKey[]).filter(k => BLD[k].cost && k !== 'palizzata');
  if (Math.random() < .3 && blds.length) {
    const k = blds[Math.floor(Math.random() * blds.length)];
    demolish(col, k);
    return 'incendiano ' + BLD[k].n.toLowerCase();
  }
  const g = GOODS.reduce((a, b) => (col.store[b] || 0) > (col.store[a] || 0) ? b : a);
  const amt = Math.round((col.store[g] || 0) * .5);
  if (amt >= 10) { col.store[g] -= amt; return 'razziano ' + amt + ' ' + GN[g].toLowerCase(); }
  if (col.own === 'p' && S.gold > 0) { const x = Math.min(S.gold, (5 + Math.floor(Math.random() * 11)) * 10); S.gold -= x; return 'rubano ' + x + ' monete'; }
  return 'se ne vanno a mani vuote';
}
export function captureColony(col: Colony, me: Owner) {
  const old = col.own; col.own = me;
  for (const u of colWorkers(col)) { u.own = me; u.path = null; }
  for (const u of mapUnitsAt(col.c, col.r)) if (u.own === old) {
    if (u.type === 'nave') { u.path = null; if (!relocateShip(u)) { for (const q of passengers(u)) killUnit(q); killUnit(u); } }
    else { u.own = me; u.armed = 0; u.path = null; u.settler = null; u.task = null; }
  }
  if (old !== 'p' && !S.colonies.some(o => o.own === old) && !S.units.some(u => u.own === old)) log(FACT[old].n + ' non ha più colonie nell’arcipelago.');
}
export function destroyVillage(v: Village, att: Unit) {
  const g = (10 + Math.floor(Math.random() * 21)) * 10;
  if (att.own === 'p') S.gold += g; else if (isRival(att.own)) S.fac[att.own].gold += g;
  S.villages.splice(S.villages.indexOf(v), 1);
  if (att.own !== 'n') for (const o of S.villages) o.ten[att.own as Company] = Math.min(100, (o.ten[att.own as Company] || 0) + 25);
  for (const u of S.units.filter(x => x.type === 'guerriero' && x.home === v.name)) killUnit(u);
  return g;
}
export function declareWar(f: Rival) {
  if (S.fac[f].war) return;
  S.fac[f].war = 1; S.fac[f].rel = 10;
  log('Avete dichiarato guerra a ' + FACT[f].n + '.');
}
export const PEACE_COST = 300;
export function makePeace(f: Rival): string | null {
  if (S.gold < PEACE_COST) return 'Servono ' + PEACE_COST + ' monete.';
  S.gold -= PEACE_COST; S.fac[f].war = 0; S.fac[f].rel = 60;
  for (const u of S.units) if (u.own === f) u.raid = 0;
  log('Pace firmata con ' + FACT[f].n + ' per ' + PEACE_COST + ' monete.');
  return null;
}
export function giftVillage(name: string): string | null {
  const v = S.villages.find(x => x.name === name);
  if (!v) return null;
  if (S.gold < 100) return 'Servono 100 monete.';
  S.gold -= 100; v.ten.p = Math.max(0, v.ten.p - 25);
  log('Doni al villaggio di ' + v.name + ': la tensione cala.', v.c, v.r);
  return null;
}
export const relLabel = (r: number) => r >= 60 ? 'cordiali' : r >= 40 ? 'freddi' : r >= 25 ? 'tesi' : 'ostili';
