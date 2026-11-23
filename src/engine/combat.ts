// Difesa, attacchi, conquiste, diplomazia.
import { BLD, GOODS, GN, FACT, TERR } from './data';
import type { Owner, Rival, Company, BuildingKey } from './data';
import { idx, type Pt } from './hex';
import { S, T, colonyAt, villageAt, mapUnitsAt, colWorkers, passengers, killUnit, log, unitName, vis, type Unit, type Colony, type Village } from './state';
import { bestJob } from './colony';
import { emit } from './events';

export type Foreign = { k: 'col'; col: Colony } | { k: 'vil'; v: Village } | { k: 'unit'; us: Unit[] };

export const isArmedU = (u: Unit) => u.type === 'guerriero' || (u.type === 'colono' && !!u.armed);
export const unitStr = (u: Unit) => isArmedU(u) ? 2 + (u.mounted ? 1 : 0) + (u.skill === 'veterano' ? 1 : 0) : 1;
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
export const ownerOf = (f: Foreign): Owner => f.k === 'col' ? f.col.own : f.k === 'vil' ? 'n' : f.us[0].own;
export const posOf = (f: Foreign): Pt => f.k === 'col' ? [f.col.c, f.col.r] : f.k === 'vil' ? [f.v.c, f.v.r] : [f.us[0].c, f.us[0].r];
export function atWar(a: Owner, b: Owner) {
  if (a === b) return false;
  if (a === 'n' || b === 'n') return true;
  if (a === 'p') return !!S.fac[b as Rival].war;
  if (b === 'p') return !!S.fac[a as Rival].war;
  return false;
}
export function defenseOf(f: Foreign): { str: number; def: Unit | null } {
  if (f.k === 'col') {
    const col = f.col, pal = col.b.palizzata ? 2 : 1;
    const ds = mapUnitsAt(col.c, col.r).filter(u => u.own === col.own && isArmedU(u));
    if (ds.length) return { str: 2 * pal * 1.25, def: ds[0] };
    return { str: pal + (colWorkers(col).length >= 6 ? .5 : 0), def: null };
  }
  if (f.k === 'vil') return { str: 2 * terrBonus(f.v.c, f.v.r), def: null };
  const d = f.us.reduce((a, b) => unitStr(b) > unitStr(a) ? b : a);
  return { str: unitStr(d) * terrBonus(d.c, d.r), def: d };
}
export function odds(u: Unit, f: Foreign) { const A = unitStr(u); return A / (A + defenseOf(f).str); }

export function resolveAttack(att: Unit, f: Foreign, roll = Math.random()): boolean {
  const tOwn = ownerOf(f), { def, str } = defenseOf(f), A = unitStr(att), win = roll < A / (A + str), pos = posOf(f);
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
      def.own = att.own; def.c = att.c; def.r = att.r; def.mp = 0; def.path = null; def.settler = null; def.raid = 0; def.task = null;
      msg = an + ' cattura ' + tn + '.';
    }
  } else if (f.k === 'col') {
    if (att.type === 'guerriero') msg = 'I guerrieri delle Maree assaltano ' + tn + ' e ' + raidColony(f.col) + '.';
    else { captureColony(f.col, att.own); att.c = f.col.c; att.r = f.col.r; att.raid = 0; msg = FACT[att.own].n + ' conquista ' + tn + '!'; }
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
export function raidColony(col: Colony): string {
  const blds = (Object.keys(col.b) as BuildingKey[]).filter(k => BLD[k].cost && k !== 'palizzata');
  if (Math.random() < .3 && blds.length) {
    const k = blds[Math.floor(Math.random() * blds.length)];
    delete col.b[k];
    for (const u of colWorkers(col)) {
      const j = u.job;
      if (j && ((j.k === 'b' && j.b === k) || (k === 'molo' && j.k === 't' && TERR[T(j.c, j.r).t].water))) { u.job = bestJob(col, u); if (!u.job) u.inColony = 0; }
    }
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
    if (u.type === 'nave') { u.c = S.emporio[0]; u.r = S.emporio[1]; u.path = null; for (const q of passengers(u)) { q.c = u.c; q.r = u.r; } }
    else { u.own = me; u.armed = 0; u.path = null; u.settler = null; u.task = null; }
  }
  if (old !== 'p' && !S.colonies.some(o => o.own === old) && !S.units.some(u => u.own === old)) log(FACT[old].n + ' non ha più colonie nell’arcipelago.');
}
export function destroyVillage(v: Village, att: Unit) {
  const g = (10 + Math.floor(Math.random() * 21)) * 10;
  if (att.own === 'p') S.gold += g; else if (att.own !== 'n') S.fac[att.own as Rival].gold += g;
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
