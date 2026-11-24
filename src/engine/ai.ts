// Intelligenza delle compagnie rivali.
import { W, H, DIFF, TERR, BLD, BASEP, FACT, RIVALS, SKILL_KEYS, SKILL } from './data';
import type { BuildingKey, Good, Owner, Company } from './data';
import { nbrs, dist, type Pt } from './hex';
import { S, T, C, colonyAt, villageAt, mapUnitsAt, colWorkers, addUnit, killUnit, log, maxMP, sellP, buyP, type Colony, type Unit, type Faction, type Job } from './state';
import { makeColony, joinColony, bestJob, canFound, startFounding, centerOut, workerTileOut, goodsOfTile, tileYield, canAfford, calcColony, capOf } from './colony';
import { findPath, advance } from './movement';
import { foreignAt } from './combat';

export function seedRivals() {
  const [ex, ey] = S.emporio, placed: Pt[] = [];
  for (const f of RIVALS) {
    let best: Pt | null = null, bv = -1;
    for (let r = 1; r < H - 1; r++) for (let c = 1; c < W - 1; c++) {
      const t = T(c, r);
      if (TERR[t.t].water || t.t === 'emporio' || t.t === 'montagna' || villageAt(c, r)) continue;
      if (!nbrs(c, r).some(([a, b]) => TERR[T(a, b).t].water)) continue;
      if (dist(c, r, ex, ey) < 16 || placed.some(([a, b]) => dist(a, b, c, r) < 12) || S.villages.some(v => dist(v.c, v.r, c, r) < 2)) continue;
      // conta soprattutto il cibo: una partenza tra paludi e colline condanna la compagnia
      const v = siteScore(c, r, f) + dist(c, r, ex, ey) * .1 + Math.random() * 2;
      if (v > bv) { bv = v; best = [c, r]; }
    }
    if (!best) continue;
    placed.push(best);
    const col = makeColony(f, best[0], best[1]);
    for (const sk of [null, null, 'agricoltore'] as const) { const u = addUnit('colono', best[0], best[1], sk, f); joinColony(u, col); }
    const g = addUnit('colono', best[0], best[1], null, f); g.armed = 1;
    col.store.cibo = 30; col.store.assi = 30;
  }
}
function nearestOwn(u: Unit, f: Owner) {
  let b: Colony | null = null, bd = 1e9;
  for (const o of S.colonies) if (o.own === f) { const d = dist(o.c, o.r, u.c, u.r); if (d < bd) { bd = d; b = o; } }
  return b;
}
/** Quanto vale un luogo per una colonia: conta soprattutto il cibo, poi le altre risorse. */
export function siteScore(c: number, r: number, f: Company): number {
  const ct = T(c, r);
  let food = TERR[ct.t].water ? 0 : tileYield(ct, 'cibo') + 1, other = 0, rich = 0;
  for (const [a, b] of nbrs(c, r)) {
    const t = T(a, b);
    if (t.owner || villageAt(a, b)) { other -= 2; continue; }
    const fd = tileYield(t, 'cibo') * (TERR[t.t].water ? .7 : 1);
    food += fd; if (fd >= 3) rich++;
    for (const g of goodsOfTile(t)) if (g !== 'cibo') other += tileYield(t, g) * (g === 'legno' ? 1.2 : .8);
    if (t.t === 'palude' || t.t === 'deserto') other -= 1.5;
  }
  let v = food * 2.4 + other + rich * 2;
  if (rich < 2) v -= 8;
  if (S.colonies.some(o => o.own !== f && dist(o.c, o.r, c, r) < 5)) v -= 5;
  return v;
}
function aiSite(src: Colony, f: Company): Pt | null {
  let best: Pt | null = null, bv = -1e9;
  const fake = { type: 'colono', own: f, c: src.c, r: src.r, mp: 3, aboard: 0, inColony: 0, armed: 0 } as Unit;
  for (let r = Math.max(0, src.r - 8); r <= Math.min(H - 1, src.r + 8); r++) for (let c = Math.max(0, src.c - 9); c <= Math.min(W - 1, src.c + 9); c++) {
    const d = dist(c, r, src.c, src.r); if (d < 3 || d > 8) continue;
    fake.c = c; fake.r = r; if (canFound(fake)) continue;
    const v = siteScore(c, r, f) - d * .6;
    if (v > bv) { fake.c = src.c; fake.r = src.r; if (findPath(fake, c, r)) { bv = v; best = [c, r]; } }
  }
  return bv > 6 ? best : null;
}
/**
 * Il "governatore" dell'IA. Prima un margine di cibo per crescere (senza sprecare coloni su campi
 * che rendono 1), poi legname e assi, il Consiglio, infine le merci da vendere.
 */
function aiPlan(col: Colony) {
  const ws = colWorkers(col); if (!ws.length) return;
  for (const u of ws) u.job = null;
  const free = () => {
    const tk = new Set(ws.filter(w => w.job && w.job.k === 't').map(w => { const j = w.job as Extract<Job, { k: 't' }>; return j.c + ',' + j.r; }));
    return nbrs(col.c, col.r).filter(([a, b]) => T(a, b).owner === col.id && !tk.has(a + ',' + b));
  };
  const bestTile = (u: Unit, g: Good): { j: Job; o: number } | null => {
    let b: Job | null = null, bv = 0;
    for (const [a, c] of free()) { const o = workerTileOut(u, col, a, c, g); if (o > bv) { bv = o; b = { k: 't', c: a, r: c, g }; } }
    return b ? { j: b, o: bv } : null;
  };
  const inB = (k: BuildingKey) => ws.filter(w => w.job && w.job.k === 'b' && w.job.b === k).length;
  const pop = ws.length, target = pop < 8 ? 4 : 2;
  let food = (centerOut(col).cibo || 0) - pop * 2;
  const rest: Unit[] = [];
  const isFarmer = (u: Unit) => u.skill === 'agricoltore' || u.skill === 'pescatore' || u.skill === 'agronomo' ? 1 : 0;
  for (const u of ws.slice().sort((a, b) => isFarmer(b) - isFarmer(a))) {
    const sk = u.skill ? SKILL[u.skill] : null;
    if (food >= target || (sk && sk.b && col.b[sk.b] && food >= 2)) { rest.push(u); continue; }
    const t = bestTile(u, 'cibo');
    if (t && (t.o >= 3 || (t.o >= 2 && food < 2) || food < 0)) { u.job = t.j; food += t.o; } else rest.push(u);
  }
  const wantAssi = !col.b.consiglio || (col.store.assi || 0) < 120;
  const queue: (Good | BuildingKey)[] = wantAssi
    ? ['legno', 'falegnameria', 'consiglio', 'legno', 'falegnameria', 'consiglio', 'fibra', 'tessitoria', 'consiglio', 'minerale', 'fucina']
    : ['consiglio', 'legno', 'falegnameria', 'consiglio', 'fibra', 'tessitoria', 'consiglio', 'minerale', 'fucina'];
  for (const u of rest) {
    const sk = u.skill ? SKILL[u.skill] : null;
    if (sk && sk.b && col.b[sk.b] && inB(sk.b) < 3) { u.job = { k: 'b', b: sk.b }; continue; }
    if (sk && sk.g && sk.g !== 'cibo') { const t = bestTile(u, sk.g); if (t && t.o >= 2) { u.job = t.j; continue; } }
    for (let k = 0; k < queue.length && !u.job; k++) {
      const o = queue[k];
      if (o in BLD) {
        const b = o as BuildingKey, B = BLD[b];
        // una bottega serve solo se ha la sua materia prima
        const hasInput = !B.in || (col.store[B.in] || 0) >= 6 || ws.some(w => w.job && w.job.k === 't' && w.job.g === B.in);
        if (col.b[b] && inB(b) < 3 && hasInput) u.job = { k: 'b', b };
      } else { const t = bestTile(u, o as Good); if (t && t.o >= 2) u.job = t.j; }
      if (u.job) queue.splice(k, 1);
    }
    if (!u.job) { const t = bestTile(u, 'cibo') || bestTile(u, 'fibra') || bestTile(u, 'legno'); if (t) u.job = t.j; }
    if (!u.job) for (const k of ['consiglio', 'tessitoria', 'falegnameria'] as BuildingKey[]) if (!u.job && col.b[k] && inB(k) < 3) u.job = { k: 'b', b: k };
  }
}
function aiColony(col: Colony, F: Faction, trade = false) {
  aiPlan(col);
  const ws = colWorkers(col);
  // assi per il Consiglio: i rivali le ottengono come aiuto; il giocatore automatico le compra a prezzo di mercato
  if (!col.b.consiglio && ws.length >= 2 && (col.store.assi || 0) < 50) {
    if (col.own !== 'p' && DIFF[S.diff ?? 1].buyAssi && F.gold >= 150) { F.gold -= 120; col.store.assi = (col.store.assi || 0) + 40; }
    else if (trade) { const cost = Math.ceil(50 / 100 * buyP('assi')); if (F.gold >= cost) { F.gold -= cost; col.store.assi = (col.store.assi || 0) + 50; } }
  }
  const ownedWater = nbrs(col.c, col.r).filter(([a, b]) => T(a, b).owner === col.id && TERR[T(a, b).t].water).length;
  const threatened = !!F.war || S.villages.some(v => dist(v.c, v.r, col.c, col.r) <= 5 && (v.ten[col.own as Company] || 0) > 45)
    || S.colonies.some(o => o.own !== col.own && dist(o.c, o.r, col.c, col.r) <= 6);
  const nearCap = (['legno', 'assi', 'minerale', 'fibra', 'attrezzi', 'tessuti'] as Good[]).some(g => (col.store[g] || 0) >= capOf(col) - 15);
  const wanted: BuildingKey[] = ['consiglio'];
  if (threatened) wanted.push('palizzata');
  if (ownedWater >= 2 && calcColony(col).net.cibo < 3) wanted.push('molo');
  if (nearCap) wanted.push('magazzino');
  if (ws.length >= 6) wanted.push('officine');
  for (const k of wanted) {
    if (!col.b[k] && canAfford(col, BLD[k].cost)) {
      for (const g in BLD[k].cost) col.store[g as Good] -= BLD[k].cost![g as Good]!;
      col.b[k] = 1;
      if (T(col.c, col.r).seen && k === 'palizzata') log(col.name + ' (' + FACT[col.own].n + ') si circonda di una palizzata.', col.c, col.r);
      break;
    }
  }
  const defs = mapUnitsAt(col.c, col.r).filter(u => u.own === col.own && u.armed).length;
  // il giocatore automatico, come un giocatore vero, compra all'Emporio gli attrezzi per una milizia
  if (trade && !defs && ws.length >= 3 && (col.store.attrezzi || 0) < 50) { const cost = Math.ceil(.5 * buyP('attrezzi')); if (F.gold >= cost + 100) { F.gold -= cost; col.store.attrezzi = (col.store.attrezzi || 0) + 50; } }
  if (!defs || (F.war && defs < 2) || (F.war && defs < 3 && ws.length >= 6)) {
    if ((col.store.attrezzi || 0) < 50 && F.gold >= 200) { F.gold -= 180; col.store.attrezzi = (col.store.attrezzi || 0) + 50; }
    if (col.store.attrezzi >= 50 && ws.length >= 3) {
      const w = ws.find(u => !u.skill) || ws[ws.length - 1];
      w.inColony = 0; w.job = null; w.armed = 1; w.c = col.c; w.r = col.r; col.store.attrezzi -= 50;
    }
  }
  for (const g of ['legno', 'minerale', 'fibra', 'tessuti', 'attrezzi'] as Good[]) {
    const keep = g === 'legno' ? 30 : g === 'attrezzi' ? 60 : 20, ex = (col.store[g] || 0) - keep;
    if (ex >= 40) { col.store[g] -= ex; F.gold += Math.round(ex / 100 * sellP(g) * .85); S.market[g] = Math.max(BASEP[g] * .3, S.market[g] - BASEP[g] * .05 * ex / 100); }
  }
}
function aiGo(u: Unit, c: number, r: number) { u.path = findPath(u, c, r); if (u.path) advance(u); return !!u.path || (u.c === c && u.r === r); }
function aiUnit(u: Unit, f: Company, F: Faction) {
  if (!S.units.includes(u) || u.task) return;
  if (u.voyage) {
    if (S.turn < u.voyage.eta) return;
    const o = C(u.voyage.col); u.voyage = null;
    const spot = o && o.own === 'p' ? nbrs(o.c, o.r).find(([a, b]) => !TERR[T(a, b).t].water && T(a, b).t !== 'emporio' && !foreignAt(a, b, f)) : undefined;
    if (o && spot) { u.aboard = 0; u.c = spot[0]; u.r = spot[1]; u.raid = 1; u.mp = 0; log('Una nave di ' + FACT[f].n + ' sbarca milizie vicino a ' + o.name + '!', spot[0], spot[1]); }
    else { const h = nearestOwn(u, f); if (h) { u.aboard = 0; u.c = h.c; u.r = h.r; } else killUnit(u); }
    return;
  }
  if (u.settler) {
    const [c, r] = u.settler;
    if (u.c === c && u.r === r) { if (!canFound(u)) startFounding(u); u.settler = null; return; }
    if (!aiGo(u, c, r)) u.settler = null;
    else if (u.c === c && u.r === r && u.mp > 0 && !canFound(u)) { startFounding(u); u.settler = null; }
    return;
  }
  if (u.armed) {
    const home = colonyAt(u.c, u.r), defsHere = home && home.own === f ? mapUnitsAt(u.c, u.r).filter(x => x.own === f && x.armed).length : 0;
    if (F.war && (u.raid || defsHere > 1)) {
      const tgt = S.colonies.filter(o => o.own === 'p').map(o => [o, dist(o.c, o.r, u.c, u.r)] as const).filter(x => x[1] <= 30).sort((a, b) => a[1] - b[1])[0];
      if (tgt) {
        u.raid = 1; if (aiGo(u, tgt[0].c, tgt[0].r)) return;
        if (defsHere > 1 && Math.random() < .06) {
          const o = S.colonies.filter(x => x.own === 'p').sort((a, b) => dist(a.c, a.r, u.c, u.r) - dist(b.c, b.r, u.c, u.r))[0];
          u.voyage = { col: o.id, eta: S.turn + 2 + Math.ceil(dist(o.c, o.r, u.c, u.r) / 6) }; u.aboard = -1; u.path = null; return;
        }
      }
    }
    u.raid = 0;
    if (!home || home.own !== f) { const o = nearestOwn(u, f); if (o) aiGo(u, o.c, o.r); }
    return;
  }
  const here = colonyAt(u.c, u.r);
  if (here && here.own === f) { const j = bestJob(here, u); if (j) { u.inColony = here.id; u.job = j; } return; }
  const o = nearestOwn(u, f);
  if (o) { aiGo(u, o.c, o.r); if (u.c === o.c && u.r === o.r) joinColony(u, o); }
}
/** Il turno di una compagnia guidata dal computer: colonie, unità, espansione, reclutamento. */
function runCompany(f: Company, F: Faction, trade = false) {
  const cols = S.colonies.filter(o => o.own === f);
  for (const col of cols) aiColony(col, F, trade);
  for (const u of S.units.filter(x => x.own === f && !x.inColony && !x.mission && x.type !== 'nave')) { u.mp = maxMP(u); aiUnit(u, f, F); }
  if (cols.length && cols.length < 4 && !S.units.some(u => u.own === f && (u.settler || u.task))) {
    // si espande solo da una colonia abbastanza grande e con cibo in avanzo
    const src = cols.find(o => colWorkers(o).length >= 5 && calcColony(o).net.cibo >= 1);
    if (src) {
      const site = aiSite(src, f);
      if (site) { const w = colWorkers(src).find(u => !u.skill) || colWorkers(src)[0]; w.inColony = 0; w.job = null; w.settler = site; }
    }
  }
  if (cols.length && F.gold >= 380 && Math.random() < .3) {
    // le reclute vanno alla colonia più piccola, così le nuove crescono
    const o = cols.slice().sort((x, y) => colWorkers(x).length - colWorkers(y).length)[0];
    const u = addUnit('colono', o.c, o.r, Math.random() < .3 ? SKILL_KEYS[Math.floor(Math.random() * SKILL_KEYS.length)] : null, f);
    F.gold -= 350; joinColony(u, o);
  }
}
export function rivalsTurn() {
  for (const f of RIVALS) {
    const F = S.fac[f], cols = S.colonies.filter(o => o.own === f);
    const near = S.colonies.some(o => o.own === 'p' && cols.some(k => dist(k.c, k.r, o.c, o.r) <= 8));
    const D = DIFF[S.diff ?? 1];
    // in guerra i rapporti migliorano piano (stanchezza); in pace peggiorano se le colonie sono vicine
    F.rel = Math.max(0, Math.min(100, F.rel + (F.war ? .35 : near ? -D.rel : .2)));
    const myArmed = S.units.filter(u => u.own === f && u.armed).length, yourArmed = S.units.filter(u => u.own === 'p' && u.armed).length;
    if (!F.war && F.rel < D.warAt && cols.length && myArmed > yourArmed) { F.war = 1; log(FACT[f].n + ' vi dichiara guerra!'); }
    else if (F.war && F.rel > 30 && Math.random() < .1) { F.war = 0; F.rel = 60; for (const u of S.units) if (u.own === f) u.raid = 0; log(FACT[f].n + ' chiede la pace e cessa le ostilità.'); }
    runCompany(f, F);
  }
}
/** Solo per il banco di prova: la compagnia del giocatore guidata con le stesse regole dell'IA. */
export function botTurn() {
  const F: Faction = { get gold() { return S.gold; }, set gold(v: number) { S.gold = v; }, auto: 0, rel: 100, war: 0 };
  runCompany('p', F, true);
}
