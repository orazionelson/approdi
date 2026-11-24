// Movimento, ricerca del percorso, esplorazione.
import { W, H, TERR, SKILL, HIRE_KEYS } from './data';
import { idx, nbrs, dist, inb, type Pt } from './hex';
import { S, T, vis, maxMP, colonyAt, villageAt, isEmporio, boardBlock, shipDef, passengers, addUnit, log, unitName, updateVis, revealRadius, type Unit, type Tile, type Village } from './state';
import { foreignAt, isArmedU, atWar, ownerOf, resolveAttack, navalTarget, onWarship, type Foreign } from './combat';
import { emit } from './events';
import { searchDesert, canTeach, canFoundMission, foundMission, startTeaching, collectTreasure, ruinOutcome, isScout, placeTreasure } from './missions';

/** Navi di una compagnia su questa casella. */
const shipsAt = (c: number, r: number, own: string) => S.units.filter(x => x.type === 'nave' && x.own === own && x.c === c && x.r === r && !x.inColony);
export const moveCost = (u: Unit, t: Tile) => u.type === 'nave' ? 1 : (TERR[t.t].cost || 1);

export function canEnter(u: Unit, c: number, r: number, final: boolean): boolean {
  const t = T(c, r);
  if (!t.seen && u.own === 'p') return true;
  const water = TERR[t.t].water;
  if (u.type === 'nave') { const col = colonyAt(c, r); if (col && col.own !== u.own) return false; return !!(water || col || (t.t === 'emporio' && shipDef(u).emporio && !(u.own === 'p' && S.indep))); }
  if (water) {
    if (u.type !== 'colono' || !final) return false;
    const s = shipsAt(c, r, u.own).find(x => !boardBlock(u, x));
    return !!s;
  }
  if (t.t === 'emporio') return false;
  const f = foreignAt(c, r, u.own);
  if (f) { if (!final) return false; return f.k === 'vil' || isArmedU(u); }
  return true;
}

type HeapItem = [number, number];
function heapPush(h: HeapItem[], x: HeapItem) {
  h.push(x); let i = h.length - 1;
  while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; }
}
function heapPop(h: HeapItem[]): HeapItem {
  const top = h[0], last = h.pop()!;
  if (h.length) {
    h[0] = last; let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < h.length && h[l][0] < h[m][0]) m = l;
      if (r < h.length && h[r][0] < h[m][0]) m = r;
      if (m === i) break;
      [h[m], h[i]] = [h[i], h[m]]; i = m;
    }
  }
  return top;
}
export function findPath(u: Unit, tc: number, tr: number): Pt[] | null {
  if (!inb(tc, tr) || (u.c === tc && u.r === tr)) return null;
  if (!canEnter(u, tc, tr, true)) return null;
  const N = W * H, g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N), open: HeapItem[] = [];
  const si = idx(u.c, u.r), ti = idx(tc, tr);
  g[si] = 0; heapPush(open, [dist(u.c, u.r, tc, tr), si]);
  while (open.length) {
    const [, i] = heapPop(open);
    if (closed[i]) continue; closed[i] = 1;
    if (i === ti) break;
    const c = i % W, r = (i / W) | 0;
    for (const [a, b] of nbrs(c, r)) {
      const j = idx(a, b);
      if (closed[j] || !canEnter(u, a, b, j === ti)) continue;
      if (u.type === 'colono' && i !== si && TERR[S.map[i].t].water && S.map[i].seen) continue;
      const t = S.map[j], cost = t.seen ? moveCost(u, t) : (u.type === 'nave' ? 1.3 : 2.2);
      const ng = g[i] + cost;
      if (ng < g[j]) { g[j] = ng; from[j] = i; heapPush(open, [ng + dist(a, b, tc, tr), j]); }
    }
  }
  if (from[ti] < 0) return null;
  const p: Pt[] = [];
  for (let i = ti; i !== si; i = from[i]) p.push([i % W, (i / W) | 0]);
  return p.reverse();
}
/** Per ogni passo del percorso, in quale turno futuro ci si arriva (0 = questo turno). */
export function turnsFor(u: Unit, path: Pt[]) {
  let mp = u.mp, turn = 0; const out: number[] = [];
  for (const [c, r] of path) {
    const t = T(c, r), cost = t.seen ? moveCost(u, t) : 2;
    if (mp < cost && mp < maxMP(u)) { turn++; mp = maxMP(u); }
    if (mp <= 0) { turn++; mp = maxMP(u); }
    mp = Math.max(0, mp - cost); out.push(turn);
  }
  return out;
}
function step(u: Unit, nc: number, nr: number) {
  const from: Pt = [u.c, u.r];
  u.c = nc; u.r = nr;
  if (u.type === 'nave') for (const p of passengers(u)) { p.c = nc; p.r = nr; }
  emit({ type: 'moved', id: u.id, from, to: [nc, nr] });
}
export function advance(u: Unit) {
  let guard = 80;
  while (u.path && u.path.length && u.mp > 0 && guard-- > 0) {
    const [nc, nr] = u.path[0], t = T(nc, nr), final = u.path.length === 1;
    if (!canEnter(u, nc, nr, final)) {
      const goal = u.path[u.path.length - 1], p = findPath(u, goal[0], goal[1]);
      if (!p) { u.path = null; emit({ type: 'blocked', id: u.id }); break; }
      u.path = p; continue;
    }
    const fa = navalTarget(u, nc, nr) ?? foreignAt(nc, nr, u.own);
    if (fa && (fa.k !== 'vil' || isArmedU(u)) && (u.type !== 'nave' || fa.k === 'ship' || fa.k === 'col')) {
      u.path = null;
      if (u.own === 'p') emit({ type: 'attackPrompt', unitId: u.id, c: nc, r: nr });
      else if (atWar(u.own, ownerOf(fa))) resolveAttack(u, fa);
      break;
    }
    const cost = moveCost(u, t);
    if (u.mp < cost && u.mp < maxMP(u)) break;
    const v = villageAt(nc, nr);
    if (v && u.type === 'colono') {
      u.path = null; u.mp = 0; if (u.aboard) u.aboard = 0;
      if (canFoundMission(u, v)) foundMission(u, v); else if (canTeach(u, v)) startTeaching(u, v); else visitVillage(u, v);
      break;
    }
    if (u.type === 'colono' && TERR[t.t].water && t.seen) {
      const s = shipsAt(nc, nr, u.own).find(x => !boardBlock(u, x))!; step(u, nc, nr); u.aboard = s.id; u.mp = 0; u.path = null;
      log(unitName(u) + ' sale a bordo della ' + unitName(s) + '.'); break;
    }
    if (u.aboard) { u.aboard = 0; step(u, nc, nr); u.mp = 0; u.path = null; updateVis(); enterTile(u); break; }
    step(u, nc, nr); u.mp = Math.max(0, u.mp - cost); u.path.shift();
    updateVis(); enterTile(u);
  }
  if (u.path && !u.path.length) u.path = null;
}
function enterTile(u: Unit) {
  const t = T(u.c, u.r);
  if (t.ruin && u.type === 'colono' && u.own === 'p') { t.ruin = 0; exploreRuin(u); }
  else if (t.ruin && u.type === 'colono' && (u.own === 'r1' || u.own === 'r2')) {
    t.ruin = 0; const g = (8 + Math.floor(Math.random() * 18)) * 10; S.fac[u.own].gold += g;
    if (vis[idx(u.c, u.r)]) log(unitName(u) + ' saccheggia le rovine prima di voi.', u.c, u.r);
  }
  if (t.treasure) collectTreasure(u);
  if (t.t === 'deserto') searchDesert(u);
  if (u.type === 'nave' && isEmporio(u.c, u.r)) u.path = null;
}
function exploreRuin(u: Unit) {
  const msg = ruinOutcome(u);
  if (msg === 'naufraghi') {
    const n = addUnit('colono', u.c, u.r, Math.random() < .4 ? HIRE_KEYS[Math.floor(Math.random() * HIRE_KEYS.length)] : null); n.mp = 0;
    log('Tra le rovine vive un gruppo di naufraghi: ' + unitName(n) + ' si unisce a voi.', u.c, u.r);
  } else log(msg, u.c, u.r);
}
function visitVillage(u: Unit, v: Village) {
  if (u.own !== 'p') return; // doni e mestieri dei villaggi solo per il giocatore
  if (v.visited) { log('Il villaggio di ' + v.name + ' vi accoglie con cortesia, ma non ha altro da offrire.', v.c, v.r); return; }
  v.visited = 1; const x = Math.random(), scout = isScout(u);
  // esploratori e cavalieri vengono accolti come ambasciatori: doni più ricchi, a volte una mappa
  if (scout && x < .25) {
    const p = placeTreasure(v.c, v.r, (30 + Math.floor(Math.random() * 41)) * 10);
    if (p) { log('Gli anziani di ' + v.name + ' affidano all’esploratore la mappa di un tesoro dimenticato.', p[0], p[1]); emit({ type: 'treasureMap', c: p[0], r: p[1] }); return; }
  }
  if (x < .4 && !u.skill && !scout) { u.skill = v.skill; log('Al villaggio di ' + v.name + ' il colono impara un mestiere: ora è ' + SKILL[v.skill].n.toLowerCase() + ' esperto.', v.c, v.r); }
  else if (x < .75) { const g = (4 + Math.floor(Math.random() * 9)) * 10 * (scout ? 2 : 1); S.gold += g; log('Il Popolo delle Maree di ' + v.name + ' vi offre doni per ' + g + ' monete.', v.c, v.r); }
  else { revealRadius(v.c, v.r, 6); log('Gli anziani di ' + v.name + ' raccontano le terre attorno: la mappa si allarga.', v.c, v.r); }
}

export type MoveResult = { ok: true } | { ok: false; reason: string } | { attack: Foreign };
/** Ordine di movimento del giocatore. */
export function orderMove(u: Unit, c: number, r: number): MoveResult {
  if (u.inColony) return { ok: false, reason: '' };
  u.drain = null;
  if (u.task) return { ok: false, reason: 'Il colono sta costruendo la colonia: annulla il cantiere per muoverlo.' };
  // nave da guerra: attacca navi o colonie vicine; se il bersaglio è lontano si avvicina
  const nt = navalTarget(u, c, r);
  if (nt) {
    if (dist(u.c, u.r, c, r) === 1) return u.mp > 0 ? { attack: nt } : { ok: false, reason: 'Movimento esaurito: potrai attaccare il prossimo turno.' };
    if (nt.k === 'col') {
      const near = nbrs(c, r).map(([a, b]) => ({ a, b, p: findPath(u, a, b) })).filter(x => x.p).sort((x, y) => x.p!.length - y.p!.length)[0];
      if (!near) return { ok: false, reason: 'Il vascello non può avvicinarsi a questa colonia.' };
      u.path = near.p; u.sentry = 0; advance(u); return { ok: true };
    }
  }
  const fa = u.type === 'nave' ? null : foreignAt(c, r, 'p');
  if (fa && !(fa.k === 'vil' && !isArmedU(u))) {
    if (!isArmedU(u)) return { ok: false, reason: 'Serve una milizia per attaccare: arma un colono con 50 attrezzi in una colonia.' };
    // dal vascello le milizie attaccano direttamente la costa
    if (dist(u.c, u.r, c, r) === 1 && (!u.aboard || onWarship(u))) {
      if (u.mp <= 0) return { ok: false, reason: 'Movimento esaurito: potrai attaccare il prossimo turno.' };
      return { attack: fa };
    }
  }
  const p = findPath(u, c, r);
  if (!p) return { ok: false, reason: u.type === 'nave' ? 'La nave non può arrivare lì.' : 'Il colono non può arrivare lì.' };
  u.path = p; u.sentry = 0; advance(u);
  return { ok: true };
}
