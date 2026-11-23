// Intelligenza delle compagnie rivali.
import { W, H, TERR, BLD, BASEP, FACT, RIVALS, SKILL_KEYS, SKILL } from './data';
import type { Rival, BuildingKey, Good, Owner } from './data';
import { nbrs, dist, type Pt } from './hex';
import { S, T, C, colonyAt, villageAt, mapUnitsAt, colWorkers, addUnit, killUnit, log, maxMP, sellP, type Colony, type Unit, type Faction, type Job } from './state';
import { makeColony, joinColony, bestJob, canFound, startFounding, centerOut, workerTileOut, goodsOfTile, baseYield, canAfford } from './colony';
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
      let land = 0; for (const [a, b] of nbrs(c, r)) if (!TERR[T(a, b).t].water) land++;
      const v = land + dist(c, r, ex, ey) * .15 + Math.random() * 2;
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
function aiSite(src: Colony, f: Rival): Pt | null {
  let best: Pt | null = null, bv = -1;
  const fake = { type: 'colono', own: f, c: src.c, r: src.r, mp: 3, aboard: 0, inColony: 0, armed: 0 } as Unit;
  for (let r = Math.max(0, src.r - 7); r <= Math.min(H - 1, src.r + 7); r++) for (let c = Math.max(0, src.c - 8); c <= Math.min(W - 1, src.c + 8); c++) {
    const d = dist(c, r, src.c, src.r); if (d < 3 || d > 7) continue;
    fake.c = c; fake.r = r; if (canFound(fake)) continue;
    let v = 0;
    for (const [a, b] of nbrs(c, r)) { const t = T(a, b); if (t.owner) v -= 3; for (const g of goodsOfTile(t)) v += baseYield(t, g); }
    v -= d * .5;
    if (S.colonies.some(o => o.own !== f && dist(o.c, o.r, c, r) < 5)) v -= 4;
    if (v > bv) { fake.c = src.c; fake.r = src.r; if (findPath(fake, c, r)) { bv = v; best = [c, r]; } }
  }
  return best;
}
/** Il "governatore" dell'IA: prima il cibo, poi legname e assi, poi il Consiglio. */
function aiPlan(col: Colony) {
  const ws = colWorkers(col); if (!ws.length) return;
  for (const u of ws) u.job = null;
  const free = () => {
    const tk = new Set(ws.filter(w => w.job && w.job.k === 't').map(w => { const j = w.job as Extract<Job, { k: 't' }>; return j.c + ',' + j.r; }));
    return nbrs(col.c, col.r).filter(([a, b]) => T(a, b).owner === col.id && !tk.has(a + ',' + b));
  };
  const bestTile = (u: Unit, g: Good): Job | null => {
    let b: Job | null = null, bv = 0;
    for (const [a, c] of free()) { const o = workerTileOut(u, col, a, c, g); if (o > bv) { bv = o; b = { k: 't', c: a, r: c, g }; } }
    return b;
  };
  const inB = (k: BuildingKey) => ws.filter(w => w.job && w.job.k === 'b' && w.job.b === k).length;
  let food = (centerOut(col).cibo || 0) - ws.length * 2; const rest: Unit[] = [];
  const isFarmer = (u: Unit) => u.skill === 'agricoltore' || u.skill === 'pescatore' ? 1 : 0;
  for (const u of ws.slice().sort((a, b) => isFarmer(b) - isFarmer(a))) {
    if (food < 4) { const j = bestTile(u, 'cibo'); if (j && j.k === 't') { u.job = j; food += workerTileOut(u, col, j.c, j.r, 'cibo'); continue; } }
    rest.push(u);
  }
  const order: (Good | BuildingKey)[] = ['legno', 'falegnameria', 'consiglio', 'legno', 'falegnameria', 'consiglio', 'fibra', 'tessitoria', 'minerale', 'fucina'];
  let i = 0;
  for (const u of rest) {
    const sk = u.skill ? SKILL[u.skill] : null;
    if (sk && sk.b && col.b[sk.b] && inB(sk.b) < 3) { u.job = { k: 'b', b: sk.b }; continue; }
    for (let k = 0; k < order.length && !u.job; k++) {
      const o = order[(i + k) % order.length];
      if (o in BLD) { const b = o as BuildingKey; if (col.b[b] && inB(b) < 3) u.job = { k: 'b', b }; }
      else u.job = bestTile(u, o as Good);
      if (u.job) i = i + k + 1;
    }
    if (!u.job) u.job = bestTile(u, 'cibo') || bestTile(u, 'fibra');
    if (!u.job) for (const k of ['tessitoria', 'consiglio', 'fucina'] as BuildingKey[]) if (!u.job && col.b[k] && inB(k) < 3) u.job = { k: 'b', b: k };
  }
}
function aiColony(col: Colony, F: Faction) {
  aiPlan(col);
  const ws = colWorkers(col);
  if (!col.b.consiglio && ws.length >= 2 && (col.store.assi || 0) < 50 && F.gold >= 150) { F.gold -= 120; col.store.assi = (col.store.assi || 0) + 40; }
  for (const k of ['consiglio', 'palizzata', 'molo', 'magazzino', 'officine'] as BuildingKey[]) {
    if (!col.b[k] && canAfford(col, BLD[k].cost)) {
      for (const g in BLD[k].cost) col.store[g as Good] -= BLD[k].cost![g as Good]!;
      col.b[k] = 1;
      if (T(col.c, col.r).seen && k === 'palizzata') log(col.name + ' (' + FACT[col.own].n + ') si circonda di una palizzata.', col.c, col.r);
      break;
    }
  }
  const defs = mapUnitsAt(col.c, col.r).filter(u => u.own === col.own && u.armed).length;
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
function aiUnit(u: Unit, f: Rival, F: Faction) {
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
export function rivalsTurn() {
  for (const f of RIVALS) {
    const F = S.fac[f], cols = S.colonies.filter(o => o.own === f);
    for (const col of cols) aiColony(col, F);
    const near = S.colonies.some(o => o.own === 'p' && cols.some(k => dist(k.c, k.r, o.c, o.r) <= 8));
    F.rel = Math.max(0, Math.min(100, F.rel + (near ? -.5 : .2)));
    if (!F.war && F.rel < 25 && cols.length) { F.war = 1; log(FACT[f].n + ' vi dichiara guerra!'); }
    else if (F.war && F.rel > 45 && Math.random() < .08) { F.war = 0; F.rel = 60; for (const u of S.units) if (u.own === f) u.raid = 0; log(FACT[f].n + ' chiede la pace e cessa le ostilità.'); }
    for (const u of S.units.filter(x => x.own === f && !x.inColony)) { u.mp = maxMP(u); aiUnit(u, f, F); }
    if (cols.length && cols.length < 5 && !S.units.some(u => u.own === f && (u.settler || u.task))) {
      const src = cols.find(o => colWorkers(o).length >= 5);
      if (src) {
        const site = aiSite(src, f);
        if (site) { const w = colWorkers(src).find(u => !u.skill) || colWorkers(src)[0]; w.inColony = 0; w.job = null; w.settler = site; }
      }
    }
    if (cols.length && F.gold >= 380 && Math.random() < .3) {
      const o = cols[Math.floor(Math.random() * cols.length)];
      const u = addUnit('colono', o.c, o.r, Math.random() < .3 ? SKILL_KEYS[Math.floor(Math.random() * SKILL_KEYS.length)] : null, f);
      F.gold -= 350; joinColony(u, o);
    }
  }
}
