import { describe, it, expect } from 'vitest';
import { newGame, endTurn, serialize, deserialize } from '../src/engine/game';
import { genMap } from '../src/engine/mapgen';
import { S, T, colWorkers, passengers, addUnit, colonyAt } from '../src/engine/state';
import { TERR, W, H, GOODS, RIVALS } from '../src/engine/data';
import { nbrs, dist, ndir } from '../src/engine/hex';
import { findPath, advance } from '../src/engine/movement';
import { canFound, startFounding, calcColony, makeColony, joinColony, assignJob } from '../src/engine/colony';
import { declareWar, odds, resolveAttack, foreignAt } from '../src/engine/combat';

/** Trova una casella costiera dove fondare, vicina alla nave. */
function coastalSite() {
  const ship = S.units.find(u => u.type === 'nave')!;
  let best: [number, number, [number, number]] | null = null, bd = 1e9;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const t = T(c, r);
    if (TERR[t.t].water || t.t === 'emporio') continue;
    const w = nbrs(c, r).find(([a, b]) => TERR[T(a, b).t].water);
    if (!w) continue;
    const fake = { type: 'colono', own: 'p', c, r, mp: 1, aboard: 0, inColony: 0, armed: 0 } as any;
    if (canFound(fake)) continue;
    const d = dist(ship.c, ship.r, c, r);
    if (d < bd) { bd = d; best = [c, r, w]; }
  }
  return best!;
}
/** Porta i coloni a terra e apre il cantiere. Restituisce il colono fondatore. */
function landAndFound() {
  for (const t of S.map) t.seen = 1;
  const ship = S.units.find(u => u.type === 'nave')!;
  const [c, r, [wc, wr]] = coastalSite();
  ship.path = findPath(ship, wc, wr);
  for (let k = 0; ship.path && k < 20; k++) { advance(ship); if (ship.path) endTurn(); }
  for (const u of passengers(ship)) { u.mp = 3; u.path = findPath(u, c, r); advance(u); }
  endTurn();
  const founder = S.units.find(u => u.own === 'p' && u.type === 'colono' && u.c === c && u.r === r && !u.aboard)!;
  return { founder, c, r };
}

describe('mappa', () => {
  it('è deterministica per seme', () => {
    const a = genMap(42), b = genMap(42);
    expect(a.map.map(t => t.t)).toEqual(b.map.map(t => t.t));
    expect(a.villages.map(v => v.name)).toEqual(b.villages.map(v => v.name));
  });
  it('ha emporio, villaggi e pescosità valida', () => {
    for (const seed of [1, 2, 3]) {
      const g = genMap(seed);
      expect(g.map.filter(t => t.t === 'emporio')).toHaveLength(1);
      expect(g.villages.length).toBe(10);
      for (const t of g.map) if (t.t === 'mare') expect(t.f).toBeGreaterThanOrEqual(1), expect(t.f).toBeLessThanOrEqual(3);
      expect(TERR[g.map[g.start[1] * W + g.start[0]].t].water).toBe(true);
    }
  });
  it('le direzioni dei vicini sono reciproche', () => {
    for (const [c, r] of [[5, 4], [6, 5], [10, 11]] as const) for (let i = 0; i < 6; i++) {
      const [a, b] = ndir(c, r, i);
      expect(ndir(a, b, (i + 3) % 6)).toEqual([c, r]);
    }
  });
});

describe('fondazione con cantiere', () => {
  it('la colonia nasce solo alla fine del turno', () => {
    newGame(11);
    const { founder, c, r } = landAndFound();
    expect(canFound(founder)).toBeNull();
    expect(startFounding(founder)).toBeNull();
    expect(colonyAt(c, r)).toBeUndefined();
    expect(founder.task).toBeTruthy();
    expect(founder.mp).toBe(0);
    endTurn();
    const col = colonyAt(c, r)!;
    expect(col).toBeDefined();
    expect(col.own).toBe('p');
    expect(founder.inColony).toBe(col.id);
    expect(founder.task).toBeNull();
  });
  it('un secondo cantiere troppo vicino è vietato', () => {
    newGame(11);
    const { founder, c, r } = landAndFound();
    startFounding(founder);
    const other = addUnit('colono', c, r); other.mp = 3;
    expect(canFound(other)).toMatch(/cantiere/);
  });
});

describe('colonie', () => {
  it('ogni colono mangia 2 cibo', () => {
    newGame(5);
    const site = coastalSite();
    const col = makeColony('p', site[0], site[1]);
    for (let i = 0; i < 3; i++) joinColony(addUnit('colono', site[0], site[1]), col);
    expect(calcColony(col).eat).toBe(6);
  });
  it('senza molo non si pesca', () => {
    newGame(5);
    const [c, r, [wc, wr]] = coastalSite();
    const col = makeColony('p', c, r);
    const u = addUnit('colono', c, r); joinColony(u, col);
    expect(assignJob(col, u, { k: 't', c: wc, r: wr })).toMatch(/molo/);
    col.b.molo = 1;
    expect(assignJob(col, u, { k: 't', c: wc, r: wr })).toBeNull();
  });
});

describe('combattimento', () => {
  it('le probabilità seguono forza e difesa', () => {
    newGame(7);
    const rc = S.colonies.find(o => o.own === 'r1')!;
    const spot = nbrs(rc.c, rc.r).find(([a, b]) => !TERR[T(a, b).t].water && !foreignAt(a, b, 'p'))!;
    const m = addUnit('colono', spot[0], spot[1]); m.armed = 1; m.mp = 3;
    const f = foreignAt(rc.c, rc.r, 'p')!;
    // la colonia rivale parte con una milizia: difesa 2.5, attacco 2
    expect(odds(m, f)).toBeCloseTo(2 / 4.5, 5);
    declareWar('r1');
    resolveAttack(m, f, 0.99); // sconfitta forzata
    expect(m.armed).toBe(0);
  });
});

describe('stabilità', () => {
  it('300 turni senza errori e con stato coerente', () => {
    for (const seed of [11, 22, 33]) {
      newGame(seed);
      const { founder } = landAndFound();
      startFounding(founder);
      for (let i = 0; i < 300 && !S.over; i++) {
        if (i === 60) for (const f of RIVALS) declareWar(f);
        endTurn();
        for (const u of S.units) {
          expect(u.inColony && u.aboard).toBeFalsy();
          if (u.inColony) expect(S.colonies.some(o => o.id === u.inColony)).toBe(true);
        }
        for (const o of S.colonies) for (const g of GOODS) expect(o.store[g]).toBeGreaterThanOrEqual(0);
      }
      expect(S.colonies.filter(o => o.own !== 'p').length).toBeGreaterThan(1);
      expect(colWorkers(S.colonies[0]).length).toBeGreaterThan(0);
    }
  });
  it('salvataggio e caricamento conservano la partita', () => {
    newGame(3);
    for (let i = 0; i < 20; i++) endTurn();
    const txt = serialize(), turn = S.turn, n = S.units.length;
    newGame(4);
    expect(deserialize(txt)).toBe(true);
    expect(S.turn).toBe(turn);
    expect(S.units.length).toBe(n);
    expect(deserialize('non json')).toBe(false);
  });
});
