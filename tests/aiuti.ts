// Funzioni di supporto per i test: non contengono test.
import { endTurn } from '../src/engine/game';
import { S, T, passengers } from '../src/engine/state';
import { TERR, W, H } from '../src/engine/data';
import { nbrs, dist } from '../src/engine/hex';
import { findPath, advance } from '../src/engine/movement';
import { canFound, startFounding } from '../src/engine/colony';
import { siteScore } from '../src/engine/ai';

/** Porta a terra i coloni del giocatore automatico nel posto migliore vicino alla nave e apre il cantiere. */
export function landBot() {
  const ship = S.units.find(u => u.type === 'nave')!;
  for (const t of S.map) t.seen = 1;
  const cands: [number, number, [number, number], number][] = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const t = T(c, r);
    if (TERR[t.t].water || t.t === 'emporio') continue;
    const w = nbrs(c, r).find(([a, b]) => TERR[T(a, b).t].water); if (!w) continue;
    const fake = { type: 'colono', own: 'p', c, r, mp: 1, aboard: 0, inColony: 0, armed: 0 } as never;
    if (canFound(fake)) continue;
    cands.push([c, r, w, dist(ship.c, ship.r, c, r) * .8 - siteScore(c, r, 'p')]);
  }
  cands.sort((a, b) => a[3] - b[3]);
  const pick = cands.find(([, , [wc, wr]]) => findPath(ship, wc, wr))!;
  const [c, r, [wc, wr]] = pick;
  ship.path = findPath(ship, wc, wr);
  for (let k = 0; ship.path && k < 20; k++) { advance(ship); if (ship.path) endTurn(); }
  for (const u of passengers(ship)) { u.mp = 3; u.path = findPath(u, c, r); advance(u); }
  endTurn();
  const f = S.units.find(u => u.own === 'p' && u.type === 'colono' && u.c === c && u.r === r && !u.aboard);
  if (f) startFounding(f);
}

/** Una casella costiera dove si può fondare, con l'acqua vicina. */
export function coastalSite(): [number, number, [number, number]] {
  const ship = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
  let best: [number, number, [number, number]] | null = null, bd = 1e9;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const t = T(c, r);
    if (TERR[t.t].water || t.t === 'emporio') continue;
    const w = nbrs(c, r).find(([a, b]) => TERR[T(a, b).t].water); if (!w) continue;
    const fake = { type: 'colono', own: 'p', c, r, mp: 1, aboard: 0, inColony: 0, armed: 0 } as never;
    if (canFound(fake)) continue;
    const d = dist(ship.c, ship.r, c, r); if (d < bd) { bd = d; best = [c, r, w]; }
  }
  return best!;
}
/** Esegue fn con Math.random che restituisce, in ordine, i valori dati (poi l'ultimo, ripetuto). */
export function withRandom<X>(values: number[], fn: () => X): X {
  const real = Math.random; let i = 0;
  Math.random = () => values[Math.min(i++, values.length - 1)];
  try { return fn(); } finally { Math.random = real; }
}
