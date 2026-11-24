// Colonie: produzione, lavori, edifici, fondazione.
import { GOODS, GROW, TERR, RES, SKILL, BLD, BASEP, COLONY_NAMES, FACT, RIVALS, HORSES_PER_RIDER, SHIPS, MASTERS } from './data';
import type { Good, GoodMap, BuildingKey, Owner, ShipKind } from './data';
import { nbrs, dist } from './hex';
import {
  S, T, unitName, colonyAt, maxMP, villageAt, colWorkers, log, updateVis, shipAt, boardBlock, roomFor,
  type Colony, type Unit, type Job, type Tile,
} from './state';
import { emit } from './events';
import { addUnit } from './state';
import { enroll, coursesFor, schoolLevel } from './school';

export const FISHN = ['', 'povere', '', 'pescose'];
export function baseYield(t: Tile, g: Good) {
  if (TERR[t.t].water) return g === 'cibo' ? (t.f || TERR[t.t].y.cibo || 0) : 0;
  return TERR[t.t].y[g] || 0;
}
export const tname = (t: Tile) => t.t === 'mare' && t.f && FISHN[t.f] ? 'Acque ' + FISHN[t.f] : TERR[t.t].n;
export function goodsOfTile(t: Tile): Good[] {
  const o = new Set(Object.keys(TERR[t.t].y) as Good[]);
  if (t.res) o.add(RES[t.res].g);
  return [...o];
}
export function tileYield(t: Tile, g: Good) {
  let v = baseYield(t, g);
  if (t.res && RES[t.res].g === g) v += RES[t.res].a;
  return v;
}
export const capOf = (col: Colony) => col.b.magazzino ? 200 : 100;

export function workerTileOut(u: Unit, col: Colony, c: number, r: number, g: Good) {
  const t = T(c, r), TT = TERR[t.t];
  let v = tileYield(t, g);
  if (v <= 0) return 0;
  if (TT.water && !col.b.molo) return 0;
  const sk = u.skill ? SKILL[u.skill] : null;
  if (sk && sk.g === g && !(sk.land && TT.water) && !(sk.water && !TT.water)) v *= 2;
  if (TT.water && col.b.porto) v += 1;
  return v;
}
export function centerOut(col: Colony): GoodMap {
  const t = T(col.c, col.r), o: GoodMap = { ...TERR[t.t].y };
  if (t.res) o[RES[t.res].g] = (o[RES[t.res].g] || 0) + RES[t.res].a;
  o.cibo = (o.cibo || 0) + 1;
  return o;
}
export function bldRate(u: Unit, key: BuildingKey) {
  const base = key === 'consiglio' ? 1 : 3;
  if (!u.skill || SKILL[u.skill].b !== key) return base;
  // un mastro rende più di un esperto
  return MASTERS.includes(u.skill) ? base * 2 + 2 : base * 2;
}
export const bldWorkers = (col: Colony, key: BuildingKey) => colWorkers(col).filter(u => u.job && u.job.k === 'b' && u.job.b === key);

export interface ColonyCalc { prod: GoodMap; use: GoodMap; net: Record<Good, number>; auto: number; short: Partial<Record<BuildingKey, boolean>>; bout: Partial<Record<BuildingKey, number>>; eat: number; pop: number }
export function calcColony(col: Colony): ColonyCalc {
  const ws = colWorkers(col), prod: GoodMap = {}, use: GoodMap = {}, short: ColonyCalc['short'] = {}, bout: ColonyCalc['bout'] = {};
  const add = (g: Good, a: number) => { prod[g] = (prod[g] || 0) + a; };
  for (const [g, a] of Object.entries(centerOut(col))) add(g as Good, a!);
  for (const u of ws) if (u.job && u.job.k === 't') add(u.job.g, workerTileOut(u, col, u.job.c, u.job.r, u.job.g));
  let auto = 0;
  for (const key of ['falegnameria', 'fucina', 'tessitoria', 'consiglio'] as BuildingKey[]) {
    if (!col.b[key]) continue;
    const bw = bldWorkers(col, key);
    if (key === 'consiglio') { auto = 1 + bw.reduce((s, u) => s + bldRate(u, key), 0); bout[key] = auto; continue; }
    if (!bw.length) continue;
    const B = BLD[key], inG = B.in!, outG = B.out!;
    const want = bw.reduce((s, u) => s + bldRate(u, key), 0);
    const avail = (col.store[inG] || 0) + (prod[inG] || 0) - (use[inG] || 0);
    const used = Math.max(0, Math.min(want, avail));
    if (used < want) short[key] = true;
    use[inG] = (use[inG] || 0) + used;
    const out = col.b.officine ? Math.floor(used * 1.5) : used;
    add(outG, out); bout[key] = out;
  }
  const net = {} as Record<Good, number>;
  for (const g of GOODS) net[g] = (prod[g] || 0) - (use[g] || 0);
  net.cibo -= ws.length * 2;
  return { prod, use, net, auto, short, bout, eat: ws.length * 2, pop: ws.length };
}

export function canFound(u: Unit | undefined, ignoreMp = false): string | null {
  if (!u || u.type !== 'colono' || u.aboard || u.inColony) return 'Serve un colono a terra.';
  if (u.armed) return 'Una milizia non fonda colonie: disarmala prima.';
  const t = T(u.c, u.r);
  if (TERR[t.t].water || t.t === 'emporio') return 'Qui non si può fondare.';
  if (colonyAt(u.c, u.r)) return 'C’è già una colonia.';
  for (const o of S.colonies) if (dist(o.c, o.r, u.c, u.r) < 3) return 'Troppo vicino a ' + o.name + '.';
  for (const s of S.units) if (s !== u && s.task && dist(s.c, s.r, u.c, u.r) < 3) return 'C’è già un cantiere qui vicino.';
  for (const v of S.villages) if (dist(v.c, v.r, u.c, u.r) < 2) return 'Troppo vicino al villaggio di ' + v.name + '.';
  if (!ignoreMp && u.mp <= 0) return 'Movimento esaurito: potrai fondare il prossimo turno.';
  return null;
}

export function makeColony(own: Owner, c: number, r: number): Colony {
  let name: string;
  if (own === 'p') { name = COLONY_NAMES[S.nameIdx % COLONY_NAMES.length] + (S.nameIdx >= COLONY_NAMES.length ? ' II' : ''); S.nameIdx++; }
  else { const k = S.colonies.filter(o => o.orig === own).length, names = FACT[own].names!; name = names[k % names.length]; }
  const col: Colony = { id: S.nextId++, own, orig: own, name, c, r, store: {} as Record<Good, number>, b: { falegnameria: 1, fucina: 1, tessitoria: 1 }, founded: S.turn };
  for (const g of GOODS) col.store[g] = 0;
  S.colonies.push(col);
  for (const [a, b] of nbrs(c, r)) { const t = T(a, b); if (!t.owner && t.t !== 'emporio' && !villageAt(a, b)) t.owner = col.id; }
  T(c, r).owner = col.id;
  if (own !== 'n' && own !== 'c') for (const v of S.villages) { const d = dist(v.c, v.r, c, r); if (d <= 4) v.ten[own] = Math.min(100, (v.ten[own] || 0) + (5 - d) * 6); }
  if (own === 'p') for (const f of RIVALS) if (S.colonies.some(o => o.own === f && dist(o.c, o.r, c, r) <= 5)) S.fac[f].rel -= 12;
  return col;
}

/** Il colono apre un cantiere: la colonia sarà pronta alla fine del turno. */
export function startFounding(u: Unit): string | null {
  const why = canFound(u);
  if (why) return why;
  u.task = { k: 'found', since: S.turn };
  u.mp = 0; u.path = null; u.sentry = 0;
  emit({ type: 'foundingStarted', id: u.id, c: u.c, r: u.r, own: u.own });
  if (u.own === 'p') log('Il cantiere è aperto: la colonia sarà pronta al prossimo turno.', u.c, u.r);
  return null;
}
export function cancelFounding(u: Unit) { u.task = null; }

/** Chiude i cantieri aperti: chiamata a fine turno, prima che l'IA muova. */
export function completeFoundings() {
  for (const u of S.units.filter(x => x.task && x.task.k === 'found')) {
    u.task = null;
    if (canFound(u, true)) { if (u.own === 'p') log('Il cantiere viene abbandonato: qui non si può più fondare.', u.c, u.r); continue; }
    const col = makeColony(u.own, u.c, u.r);
    joinColony(u, col);
    emit({ type: 'colonyFounded', colonyId: col.id, own: col.own });
    if (u.own === 'p') log('Fondata la colonia di ' + col.name + '.', col.c, col.r);
    else if (T(col.c, col.r).seen) log(FACT[u.own].n + ' fonda ' + col.name + '.', col.c, col.r);
  }
  updateVis();
}

export function joinColony(u: Unit, col: Colony) {
  if (u.armed) { u.armed = 0; col.store.attrezzi = (col.store.attrezzi || 0) + 50; }
  if (u.mounted) { u.mounted = 0; col.store.cavalli = (col.store.cavalli || 0) + HORSES_PER_RIDER; }
  u.inColony = col.id; u.path = null; u.aboard = 0; u.c = col.c; u.r = col.r; u.settler = null; u.task = null;
  u.job = bestJob(col, u);
}

export function bestJob(col: Colony, u: Unit): Job | null {
  const r = calcColony(col), foodNeg = r.net.cibo < 2, sk = u.skill ? SKILL[u.skill] : null;
  if (sk && sk.b && col.b[sk.b] && bldWorkers(col, sk.b).filter(w => w !== u).length < 3 && !foodNeg) return { k: 'b', b: sk.b };
  const taken = new Set(colWorkers(col).filter(w => w !== u && w.job && w.job.k === 't').map(w => { const j = w.job as Extract<Job, { k: 't' }>; return j.c + ',' + j.r; }));
  let best: Job | null = null, bv = -1;
  for (const [a, b] of nbrs(col.c, col.r)) {
    const t = T(a, b);
    if (t.owner !== col.id || taken.has(a + ',' + b)) continue;
    for (const g of goodsOfTile(t)) {
      const o = workerTileOut(u, col, a, b, g);
      if (o <= 0) continue;
      let v = g === 'cibo' ? o * (foodNeg ? 400 : 55) : o * BASEP[g] * .6;
      if (sk && sk.g === g) v *= 3;
      if (v > bv) { bv = v; best = { k: 't', c: a, r: b, g }; }
    }
  }
  if (best) return best;
  for (const k of ['falegnameria', 'tessitoria', 'fucina'] as BuildingKey[]) if (bldWorkers(col, k).filter(w => w !== u).length < 3) return { k: 'b', b: k };
  return null;
}
export function bestGoodFor(u: Unit, col: Colony, c: number, r: number): Good {
  let bg: Good = 'cibo', bv = -1;
  for (const g of goodsOfTile(T(c, r))) {
    const v = workerTileOut(u, col, c, r, g) * (g === 'cibo' ? 80 : BASEP[g] * .6) * (u.skill && SKILL[u.skill].g === g ? 3 : 1);
    if (v > bv) { bv = v; bg = g; }
  }
  return bg;
}
export function canAfford(col: Colony, cost: GoodMap | undefined) {
  if (!cost) return false;
  for (const g in cost) if ((col.store[g as Good] || 0) < cost[g as Good]!) return false;
  return true;
}
/** Ci sono in colonia (al lavoro o fuori dalle mura) un maestro d'ascia e un mastro fabbro? */
export const hasMasters = (col: Colony) => {
  const here = S.units.filter(u => u.own === col.own && (u.inColony === col.id || (u.c === col.c && u.r === col.r && !u.aboard)));
  return MASTERS.every(k => here.some(u => u.skill === k));
};
/** Perché l'edificio non si può costruire, o null se si può. */
export function buildBlock(col: Colony, key: BuildingKey): string | null {
  const B = BLD[key];
  if (col.b[key]) return 'Già costruito.';
  if (B.requires && !col.b[B.requires]) return 'Prima serve: ' + BLD[B.requires].n + '.';
  if (B.masters && !hasMasters(col)) return 'Servono in colonia un maestro d’ascia e un mastro fabbro (falegname e fabbro diplomati al Collegio).';
  if (!canAfford(col, B.cost)) return 'Materiali insufficienti.';
  return null;
}
export function build(col: Colony, key: BuildingKey): boolean {
  const B = BLD[key];
  if (buildBlock(col, key)) return false;
  for (const g in B.cost) col.store[g as Good] -= B.cost[g as Good]!;
  col.b[key] = 1;
  if (col.own === 'p') log(col.name + ': costruito ' + B.n.toLowerCase() + '.', col.c, col.r);
  return true;
}

/** Sposta un colono su un terreno o un edificio; chi occupa il posto prende il suo vecchio lavoro. */
export function assignJob(col: Colony, u: Unit, job: { k: 't'; c: number; r: number } | { k: 'b'; b: BuildingKey }): string | null {
  if (job.k === 'b' && job.b === 'scuola' && !coursesFor(col, u).length) return u.skill ? (schoolLevel(col) < 2 ? 'Per un nuovo mestiere a un esperto serve il Collegio.' : 'Non ci sono altri corsi per questo colono.') : 'Nessun corso disponibile.';
  if (job.k === 't') {
    const t = T(job.c, job.r);
    if (t.owner !== col.id) return 'Questo terreno non appartiene alla colonia.';
    if (TERR[t.t].water && !col.b.molo) return 'Per pescare serve un molo.';
  }
  const ws = colWorkers(col);
  let occ: Unit | null = null;
  if (job.k === 't') occ = ws.find(w => w !== u && w.job && w.job.k === 't' && w.job.c === job.c && w.job.r === job.r) || null;
  else { const bw = bldWorkers(col, job.b).filter(w => w !== u); if (bw.length >= 3) occ = bw[0]; }
  const prev = u.inColony ? u.job : null;
  if (occ) {
    if (prev) occ.job = prev.k === 't' ? { ...prev, g: bestGoodFor(occ, col, prev.c, prev.r) } : prev;
    else { occ.inColony = 0; occ.job = null; occ.mp = 0; }
  }
  if (!u.inColony) {
    if (u.armed) { u.armed = 0; col.store.attrezzi += 50; }
    if (u.mounted) { u.mounted = 0; col.store.cavalli = (col.store.cavalli || 0) + HORSES_PER_RIDER; }
    u.inColony = col.id; u.aboard = 0; u.c = col.c; u.r = col.r; u.path = null; u.task = null;
  }
  if (job.k === 'b' && job.b === 'scuola') {
    const err = enroll(col, u);
    if (err) return err;
  } else u.course = null;
  u.job = job.k === 't' ? { k: 't', c: job.c, r: job.r, g: bestGoodFor(u, col, job.c, job.r) } : { k: 'b', b: job.b };
  return null;
}
export function setJobGood(u: Unit, g: Good) { if (u.job && u.job.k === 't') u.job.g = g; }
export function leaveColony(u: Unit): string | null {
  const col = S.colonies.find(o => o.id === u.inColony);
  if (!col) return null;
  if (colWorkers(col).length <= 1) return 'Una colonia non può restare vuota.';
  u.inColony = 0; u.job = null; u.mp = 0;
  return null;
}
export function boardShip(u: Unit, ship: Unit): string | null {
  const why = boardBlock(u, ship); if (why) return why;
  if (u.inColony) { const e = leaveColony(u); if (e) return e; }
  u.aboard = ship.id; u.c = ship.c; u.r = ship.r; u.mp = 0; u.path = null; u.task = null;
  return null;
}
export function armUnit(u: Unit): string | null {
  const col = colonyAt(u.c, u.r);
  if (!col || col.own !== u.own) return 'Serve una colonia per armarsi.';
  if (col.store.attrezzi < 50) return 'Servono 50 attrezzi.';
  col.store.attrezzi -= 50; u.armed = 1;
  if (u.own === 'p') log(unitName(u) + ' si arma a ' + col.name + '.', col.c, col.r);
  return null;
}
export function mountUnit(u: Unit): string | null {
  const col = colonyAt(u.c, u.r);
  if (u.type !== 'colono' || u.mounted) return null;
  if (!col || col.own !== u.own) return 'Si monta a cavallo in una colonia.';
  if ((col.store.cavalli || 0) < HORSES_PER_RIDER) return 'Servono ' + HORSES_PER_RIDER + ' cavalli nella stalla della colonia.';
  col.store.cavalli -= HORSES_PER_RIDER; u.mounted = 1;
  if (u.mp > 0) u.mp += 1;
  return null;
}
export function dismountUnit(u: Unit) {
  const col = colonyAt(u.c, u.r);
  if (!col || !u.mounted) return;
  u.mounted = 0; col.store.cavalli = (col.store.cavalli || 0) + HORSES_PER_RIDER;
  u.mp = Math.min(u.mp, maxMP(u));
}
export function disarmUnit(u: Unit) {
  const col = colonyAt(u.c, u.r);
  if (!col || !u.armed) return;
  u.armed = 0; col.store.attrezzi += 50;
}
export function loadCargo(col: Colony, g: Good, s = shipAt(col.c, col.r)) {
  if (!s) return;
  const amt = Math.min(100, col.store[g], roomFor(s, g));
  if (amt > 0) { col.store[g] -= amt; s.cargo![g] = (s.cargo![g] || 0) + amt; }
}
export function unloadCargo(col: Colony, g: Good, s = shipAt(col.c, col.r)): boolean {
  if (!s) return false;
  const amt = Math.min(100, s.cargo![g] || 0);
  s.cargo![g] = (s.cargo![g] || 0) - amt; if (!s.cargo![g]) delete s.cargo![g];
  col.store[g] += amt;
  return g !== 'cibo' && col.store[g] > capOf(col);
}
// ======================= CANTIERE NAVALE =======================
export const hasDock = (col: Colony) => !!(col.b.porto || col.b.cantiere_navale);
/** Perché questa nave non si può impostare in cantiere, o null se si può. */
export function shipBlock(col: Colony, k: ShipKind): string | null {
  const D = SHIPS[k];
  if (!col.b.cantiere_navale || !D.cost) return 'Serve un cantiere navale.';
  if (col.yard) return 'Sullo scalo c’è già una nave in costruzione.';
  if (!canAfford(col, D.cost)) return 'Materiali insufficienti: ' + Object.entries(D.cost).map(([g, a]) => a + ' ' + g).join(', ') + '.';
  return null;
}
export function orderShip(col: Colony, k: ShipKind): string | null {
  const why = shipBlock(col, k); if (why) return why;
  const D = SHIPS[k];
  for (const g in D.cost) col.store[g as Good] -= D.cost![g as Good]!;
  col.yard = { k, left: D.turns! };
  if (col.own === 'p') log(col.name + ': sullo scalo si impostano le ordinate di un ' + D.n.toLowerCase() + '. Varo tra ' + D.turns + ' turni.', col.c, col.r);
  return null;
}
/** A fine turno il cantiere avanza, se c'è un maestro d'ascia a dirigere i lavori; al termine la nave scende in mare. */
export function yardTurn(col: Colony) {
  if (!col.yard) return;
  if (!col.b.cantiere_navale) { col.yard = null; return; }
  if (!colWorkers(col).some(u => u.skill === 'maestro_ascia')) {
    if (col.own === 'p' && col.yard.left > 0) log(col.name + ': il cantiere è fermo, manca un maestro d’ascia al lavoro in colonia.', col.c, col.r);
    return;
  }
  if (--col.yard.left > 0) return;
  const k = col.yard.k; col.yard = null;
  const s = addUnit('nave', col.c, col.r, null, col.own, k); s.mp = 0;
  emit({ type: 'launched', id: s.id, colonyId: col.id });
  if (col.own === 'p') log(col.name + ': varato il ' + unitName(s) + '!', col.c, col.r);
}
/** Navi danneggiate: un turno di riparazione in meno. */
export function repairTurn() {
  for (const u of S.units) if (u.type === 'nave' && u.dmg) {
    u.dmg--; u.mp = 0;
    if (!u.dmg && u.own === 'p') log('Il ' + unitName(u) + ' è di nuovo in condizione di navigare.', u.c, u.r);
  }
}
export { GROW };
