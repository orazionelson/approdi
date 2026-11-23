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

import { mountUnit, dismountUnit } from '../src/engine/colony';
import { startTeaching, placeTreasure, collectTreasure, TEACH_TURNS } from '../src/engine/missions';
import { maxMP, updateVis } from '../src/engine/state';
import { HORSES_PER_RIDER } from '../src/engine/data';

describe('cavalli ed esploratori', () => {
  it('montare costa 25 cavalli, dà una casella in più e li restituisce entrando in colonia', () => {
    newGame(5);
    const [c, r] = coastalSite();
    const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r), col);
    col.store.cavalli = 30;
    const u = addUnit('colono', c, r); u.mp = 3;
    expect(mountUnit(u)).toBeNull();
    expect(col.store.cavalli).toBe(30 - HORSES_PER_RIDER);
    expect(maxMP(u)).toBe(4);
    const e = addUnit('colono', c, r, 'esploratore'); e.mp = 4;
    expect(maxMP(e)).toBe(4);
    expect(mountUnit(e)).toMatch(/cavalli/);
    joinColony(u, col);
    expect(u.mounted).toBeFalsy();
    expect(col.store.cavalli).toBe(30);
    dismountUnit(e);
  });
  it('la scuderia fa nascere cavalli usando il cibo in avanzo', () => {
    newGame(5);
    const [c, r] = coastalSite();
    const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r, 'agricoltore'), col);
    col.b.scuderia = 1; col.store.cavalli = 10;
    const before = col.store.cavalli;
    endTurn();
    if (calcColony(col).net.cibo > 0) expect(col.store.cavalli).toBeGreaterThan(before);
    expect(col.store.cavalli).toBeGreaterThanOrEqual(before);
  });
  it('un esperto insegna per 3 turni, poi torna e il villaggio ricambia', () => {
    newGame(9);
    const v = S.villages[0]; v.ten.p = 60;
    const u = addUnit('colono', v.c, v.r, 'fabbro');
    const gold = S.gold, treasures = S.map.filter(t => t.treasure).length;
    startTeaching(u, v);
    expect(u.mission).toBeTruthy();
    for (let i = 0; i < TEACH_TURNS; i++) endTurn();
    expect(u.mission).toBeNull();
    expect(v.taught).toBe(1);
    expect(v.ten.p).toBeLessThan(60);
    const pelts = S.colonies.filter(o => o.own === 'p').reduce((a, o) => a + (o.store.pellicce || 0), 0);
    expect(S.gold > gold || pelts > 0 || S.map.filter(t => t.treasure).length > treasures).toBe(true);
    expect(u.c !== v.c || u.r !== v.r).toBe(true);
  });
  it('un tesoro si raccoglie entrando nella casella', () => {
    newGame(9);
    const v = S.villages[0];
    const p = placeTreasure(v.c, v.r, 400)!;
    expect(p).toBeTruthy();
    const u = addUnit('colono', p[0], p[1]);
    const gold = S.gold;
    collectTreasure(u);
    expect(S.gold).toBe(gold + 400);
    expect(T(p[0], p[1]).treasure).toBeFalsy();
    updateVis();
  });
  it('i salvataggi precedenti ricevono le nuove merci', () => {
    newGame(3);
    const old = JSON.parse(serialize());
    for (const col of old.colonies) { delete col.store.cavalli; delete col.store.pellicce; }
    delete old.market.cavalli; delete old.market.pellicce;
    expect(deserialize(JSON.stringify(old))).toBe(true);
    for (const col of S.colonies) expect(col.store.cavalli).toBe(0);
    expect(S.market.pellicce).toBeGreaterThan(0);
  });
});

import { coursesFor, setCourse, STUDY_TURNS } from '../src/engine/school';
import { build } from '../src/engine/colony';
import { unitStr } from '../src/engine/combat';
import { canFoundMission, foundMission } from '../src/engine/missions';

describe('scuola, veterani e missionari', () => {
  it('collegio e accademia richiedono il livello precedente', () => {
    newGame(5);
    const [c, r] = coastalSite();
    const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r), col);
    col.store.assi = 500; col.store.attrezzi = 200; col.store.tessuti = 100;
    expect(build(col, 'collegio')).toBe(false);
    expect(build(col, 'scuola')).toBe(true);
    expect(build(col, 'accademia')).toBe(false);
    expect(build(col, 'collegio')).toBe(true);
    expect(build(col, 'accademia')).toBe(true);
  });
  it('un colono senza mestiere studia 4 turni e diventa esperto', () => {
    newGame(5);
    const [c, r] = coastalSite();
    const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r, 'agricoltore'), col);
    col.b.scuola = 1; col.store.cibo = 200;
    const st = addUnit('colono', c, r);
    expect(assignJob(col, st, { k: 'b', b: 'scuola' })).toBeNull();
    expect(setCourse(col, st, 'fabbro')).toBeNull();
    expect(setCourse(col, st, 'veterano')).toMatch(/non è disponibile/);
    for (let i = 0; i < STUDY_TURNS[1]; i++) endTurn();
    expect(st.skill).toBe('fabbro');
    expect(st.course).toBeNull();
    expect(st.job && st.job.k === 'b' && st.job.b === 'scuola').toBeFalsy();
  });
  it('un esperto ha bisogno del collegio; il veterano armato ha forza 3', () => {
    newGame(5);
    const [c, r] = coastalSite();
    const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r), col);
    col.b.scuola = 1;
    const ex = addUnit('colono', c, r, 'boscaiolo');
    expect(assignJob(col, ex, { k: 'b', b: 'scuola' })).toMatch(/Collegio/);
    col.b.collegio = 1;
    expect(coursesFor(col, ex).map(x => x.to)).toEqual(['veterano', 'esploratore']);
    const v = addUnit('colono', c, r, 'veterano'); v.armed = 1;
    expect(unitStr(v)).toBe(3);
    v.mounted = 1; expect(unitStr(v)).toBe(4);
  });
  it('il missionario fonda una missione che tiene bassa la tensione', () => {
    newGame(9);
    const v = S.villages[0]; v.ten.p = 90;
    const m = addUnit('colono', v.c, v.r, 'missionario');
    expect(canFoundMission(m, v)).toBe(true);
    foundMission(m, v);
    expect(v.mission).toBe(1);
    expect(S.units.includes(m)).toBe(false);
    for (let i = 0; i < 5; i++) endTurn();
    expect(v.ten.p).toBeLessThanOrEqual(40);
  });
});

import { startDrain, DRAIN_TURNS, searchDesert } from '../src/engine/missions';

describe('paludi e deserti', () => {
  it('le mappe hanno deserti e paludi', () => {
    let des = 0, pal = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) { const g = genMap(seed); des += g.map.filter(t => t.t === 'deserto').length; pal += g.map.filter(t => t.t === 'palude').length; }
    expect(des).toBeGreaterThan(6);
    expect(pal).toBeGreaterThan(6);
  });
  it('solo un agricoltore diventa agronomo, e l’agronomo bonifica la palude in prateria', () => {
    newGame(5);
    const [c, r] = coastalSite();
    const col = makeColony('p', c, r); col.b.scuola = 1; col.b.collegio = 1;
    expect(coursesFor(col, addUnit('colono', c, r, 'agricoltore')).map(x => x.to)).toContain('agronomo');
    expect(coursesFor(col, addUnit('colono', c, r, 'fabbro')).map(x => x.to)).not.toContain('agronomo');
    const t = T(c, r); t.t = 'palude';
    const a = addUnit('colono', c, r, 'agronomo'); a.mp = 3;
    expect(startDrain(addUnit('colono', c, r, 'agricoltore'))).toMatch(/agronomo/);
    expect(startDrain(a)).toBeNull();
    for (let i = 0; i < DRAIN_TURNS; i++) endTurn();
    expect(T(c, r).t).toBe('prateria');
    expect(a.drain).toBeFalsy();
  });
  it('il deserto si esplora una volta sola', () => {
    newGame(5);
    const i = S.map.findIndex(t => t.t === 'deserto');
    if (i < 0) return;
    const u = addUnit('colono', i % W, (i / W) | 0, 'esploratore');
    searchDesert(u);
    expect(S.map[i].searched).toBe(1);
  });
});
