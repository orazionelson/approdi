import { describe, it, expect } from 'vitest';
import { newGame, endTurn, serialize, deserialize } from '../src/engine/game';
import { genMap } from '../src/engine/mapgen';
import { S, T, colWorkers, passengers, addUnit, colonyAt, killUnit } from '../src/engine/state';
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
  }, 60000);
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

import { buildBlock, orderShip, loadCargo } from '../src/engine/colony';
import { navalTarget, attackStr } from '../src/engine/combat';
import { orderMove } from '../src/engine/movement';
import { canEnter } from '../src/engine/movement';
import { holdsOf, boardBlock, roomFor } from '../src/engine/state';
import { SHIPS, REPAIR_TURNS } from '../src/engine/data';

/** Una colonia costiera del giocatore con molo, e la casella d'acqua vicina. */
function port() {
  newGame(5);
  for (const t of S.map) t.seen = 1;
  const [c, r, w] = coastalSite();
  for (const u of S.units.filter(x => x.own === 'p')) { u.c = c; u.r = r; }
  const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r), col);
  col.b.molo = 1; col.store.cibo = 150;
  return { col, c, r, w };
}

describe('mastri, porto e cantiere navale', () => {
  it('al Collegio solo il falegname diventa maestro d’ascia e solo il fabbro mastro fabbro', () => {
    const { col, c, r } = port();
    col.b.scuola = 1; col.b.collegio = 1;
    expect(coursesFor(col, addUnit('colono', c, r, 'falegname')).map(x => x.to)).toContain('maestro_ascia');
    expect(coursesFor(col, addUnit('colono', c, r, 'fabbro')).map(x => x.to)).toContain('mastro_fabbro');
    expect(coursesFor(col, addUnit('colono', c, r, 'boscaiolo')).map(x => x.to)).not.toContain('maestro_ascia');
    col.b.scuola = 1; col.b.collegio = undefined;
    expect(coursesFor(col, addUnit('colono', c, r, 'falegname')).map(x => x.to)).not.toContain('maestro_ascia');
  });
  it('porto e cantiere richiedono entrambi i mastri; il porto migliora la pesca', () => {
    const { col, c, r, w } = port();
    col.store.assi = 400; col.store.attrezzi = 200;
    expect(buildBlock(col, 'porto')).toMatch(/maestro/);
    joinColony(addUnit('colono', c, r, 'maestro_ascia'), col);
    expect(buildBlock(col, 'porto')).toMatch(/maestro/);
    joinColony(addUnit('colono', c, r, 'mastro_fabbro'), col);
    expect(buildBlock(col, 'cantiere_navale')).toMatch(/Porto/);
    const fisher = addUnit('colono', c, r, 'pescatore');
    T(w[0], w[1]).owner = col.id;
    expect(assignJob(col, fisher, { k: 't', c: w[0], r: w[1] })).toBeNull();
    const before = calcColony(col).prod.cibo!;
    expect(build(col, 'porto')).toBe(true);
    const fishers = colWorkers(col).filter(u => u.job && u.job.k === 't' && TERR[T(u.job.c, u.job.r).t].water).length;
    expect(fishers).toBeGreaterThan(0);
    expect(calcColony(col).prod.cibo).toBe(before + fishers);
    expect(build(col, 'cantiere_navale')).toBe(true);
  });
  it('il cantiere vara un mercantile dopo i suoi turni, solo con un maestro d’ascia', () => {
    const { col, c, r } = port();
    col.b.porto = 1; col.b.cantiere_navale = 1; col.store.assi = 300; col.store.attrezzi = 200;
    expect(orderShip(col, 'mercantile')).toBeNull();
    expect(orderShip(col, 'vascello')).toMatch(/già una nave/);
    endTurn();
    expect(col.yard!.left).toBe(SHIPS.mercantile.turns); // fermo: manca il maestro d'ascia
    joinColony(addUnit('colono', c, r, 'maestro_ascia'), col);
    for (let i = 0; i < SHIPS.mercantile.turns!; i++) endTurn();
    const m = S.units.find(u => u.ship === 'mercantile' && u.own === 'p')!;
    expect(m).toBeTruthy();
    expect(m.name).toBe('Rondine');
    expect(col.yard).toBeFalsy();
    expect(holdsOf(m)).toBe(2);
    expect(maxMP(m)).toBe(7);
    // non va all'Emporio, ma carica merci
    expect(canEnter(m, S.emporio[0], S.emporio[1], true)).toBe(false);
    col.store.legno = 150; loadCargo(col, 'legno', m);
    expect(m.cargo!.legno).toBe(100);
  });
  it('il vascello imbarca solo milizie, non porta merci e attacca le navi nemiche', () => {
    const { col, c, r, w } = port();
    const v = addUnit('nave', c, r, null, 'p', 'vascello'); v.mp = 6;
    expect(roomFor(v, 'legno')).toBe(0);
    const colono = addUnit('colono', c, r);
    expect(boardBlock(colono, v)).toMatch(/milizie/);
    colono.armed = 1;
    expect(boardBlock(colono, v)).toBeNull();
    expect(attackStr(v)).toBe(4);
    // una nave rivale accanto, in guerra
    const enemy = addUnit('nave', w[0], w[1], null, 'r1'); enemy.cargo = { tessuti: 100 };
    S.fac.r1.war = 1;
    const f = navalTarget(v, w[0], w[1]);
    expect(f && f.k).toBe('ship');
    const res = orderMove(v, w[0], w[1]);
    expect('attack' in res).toBe(true);
    // con un porto la nave sconfitta ripara, senza porto (veliero) torna all'Emporio
    const rivalPort = makeColony('r1', ...((): [number, number] => { const i = S.map.findIndex((t, k) => !TERR[t.t].water && t.t !== 'emporio' && !t.owner && dist(k % W, (k / W) | 0, c, r) > 6); return [i % W, (i / W) | 0]; })());
    rivalPort.b.molo = 1; rivalPort.b.porto = 1;
    expect(resolveAttack(v, f!, 0)).toBe(true);
    expect(enemy.dmg).toBe(REPAIR_TURNS);
    expect(enemy.cargo).toEqual({});
    expect([enemy.c, enemy.r]).toEqual([rivalPort.c, rivalPort.r]);
    expect(maxMP(enemy)).toBe(0);
    for (let i = 0; i < REPAIR_TURNS; i++) endTurn();
    expect(enemy.dmg).toBeFalsy();
    expect(col.own).toBe('p');
  });
  it('un vascello sconfitto senza porti affonda con chi è a bordo', () => {
    const { c, r, w } = port();
    const v = addUnit('nave', c, r, null, 'p', 'vascello'); v.mp = 6;
    const mil = addUnit('colono', c, r); mil.armed = 1; mil.aboard = v.id;
    const enemy = addUnit('nave', w[0], w[1], null, 'r1', 'vascello');
    S.fac.r1.war = 1;
    expect(resolveAttack(v, navalTarget(v, w[0], w[1])!, .99)).toBe(false);
    expect(S.units.includes(v)).toBe(false);
    expect(S.units.includes(mil)).toBe(false);
    expect(S.units.includes(enemy)).toBe(true);
  });
  it('il bombardamento non conquista la colonia', () => {
    newGame(5);
    for (const t of S.map) t.seen = 1;
    const [c, r, w] = coastalSite();
    const col = makeColony('r1', c, r); joinColony(addUnit('colono', c, r, null, 'r1'), col);
    col.b.molo = 1; col.store.assi = 100;
    const v = addUnit('nave', w[0], w[1], null, 'p', 'vascello'); v.mp = 6;
    S.fac.r1.war = 1;
    const f = navalTarget(v, c, r)!;
    expect(f.k).toBe('col');
    expect(resolveAttack(v, f, 0)).toBe(true);
    expect(col.own).toBe('r1');
    expect(S.colonies.includes(col)).toBe(true);
  });
  it('i salvataggi senza tipo di nave caricano il veliero', () => {
    newGame(5);
    const txt = serialize();
    expect(deserialize(txt)).toBe(true);
    const s = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
    expect(holdsOf(s)).toBe(4);
    expect(canEnter(s, S.emporio[0], S.emporio[1], true)).toBe(true);
  });
});

import { rivalsTurn } from '../src/engine/ai';
describe('flotta delle compagnie rivali', () => {
  it('in guerra il vascello rivale attacca la vostra nave vicina; in pace no', () => {
    const { c, r, w } = port();
    const mine = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
    mine.c = w[0]; mine.r = w[1];
    const e = nbrs(w[0], w[1]).find(([a, b]) => TERR[T(a, b).t].water && !(a === c && b === r))!;
    const v = addUnit('nave', e[0], e[1], null, 'r1', 'vascello');
    S.fac.r1.war = 0; S.fac.r1.rel = 80;
    rivalsTurn();
    expect(mine.dmg).toBeFalsy();
    v.c = e[0]; v.r = e[1];
    S.fac.r1.war = 1; S.fac.r1.rel = 10;
    const rnd = Math.random; Math.random = () => 0.01;
    try { rivalsTurn(); } finally { Math.random = rnd; }
    // il veliero sconfitto ripara all'Emporio
    expect(mine.dmg).toBeGreaterThan(0);
    expect([mine.c, mine.r]).toEqual(S.emporio);
  });
});

import { companyTurn, acceptTax, protestTax, payTribute, tributeCost, TEN_RECRUIT } from '../src/engine/company';
import { buy, recruit } from '../src/engine/market';
import { markup, buyP, cmp, effTax } from '../src/engine/state';
describe('la Compagnia delle Rotte', () => {
  it('il ricarico cresce col tempo e con gli acquisti; i rivali pagano solo quello del tempo', () => {
    newGame(5);
    const m0 = markup();
    S.turn = 100;
    expect(markup()).toBe(m0 + 35);
    expect(markup('r1')).toBe(m0 + 35);
    const ship = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
    for (const p of passengers(ship)) p.aboard = 0;
    S.gold = 5000;
    const p0 = buyP('attrezzi');
    expect(buy(ship, 'attrezzi', 200)).toBeNull();
    expect(markup()).toBeGreaterThan(m0 + 35);
    expect(markup('r1')).toBe(m0 + 35);
    expect(buyP('attrezzi')).toBeGreaterThan(p0);
    // la dipendenza cala se non si compra
    const d = cmp().dep;
    for (let i = 0; i < 10; i++) companyTurn();
    expect(cmp().dep).toBeLessThan(d);
  });
  it('la proposta della decima si accetta o si respinge con una rimostranza', () => {
    newGame(5);
    S.turn = 12; companyTurn();
    expect(cmp().offer!.tax).toBe(8);
    expect(protestTax()).toMatch(/Consiglio/);
    const [c, r] = coastalSite();
    const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r), col); col.b.consiglio = 1;
    expect(protestTax()).toBeNull();
    expect(effTax()).toBe(5);
    expect(cmp().ten).toBeGreaterThan(10);
    S.turn = 24; companyTurn();
    acceptTax();
    expect(effTax()).toBe(8);
    // senza risposta, al turno dopo vale come accettata
    S.turn = 36; companyTurn(); S.turn = 37; companyTurn();
    expect(effTax()).toBe(11);
    expect(cmp().offer).toBeFalsy();
  });
  it('con la tensione alta arrivano le ritorsioni; il tributo la abbassa', () => {
    newGame(5);
    cmp().ten = 90; S.gold = 2000; S.turn = 5;
    const rnd = Math.random; Math.random = () => 0;
    try { companyTurn(); companyTurn(); } finally { Math.random = rnd; }
    expect(cmp().seize).toBe(1);
    expect(cmp().noRecruit).toBeGreaterThan(S.turn);
    const ship = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
    for (const p of passengers(ship)) p.aboard = 0;
    expect(recruit(ship, null)).toMatch(/sospeso/);
    const t = cmp().ten, g = S.gold;
    expect(payTribute()).toBeNull();
    expect(cmp().ten).toBe(t - 20);
    expect(S.gold).toBe(g - tributeCost());
    expect(TEN_RECRUIT).toBeLessThan(90);
  });
});

import { declareIndependence, indepBlock, WAVES } from '../src/engine/company';
import { expeditionTurn } from '../src/engine/ai';
describe('autogoverno', () => {
  it('si dichiara solo con autonomia, tensione e Consiglio; poi l’Emporio chiude', () => {
    const { col } = port();
    expect(indepBlock()).toMatch(/autonomia/);
    S.auto = 250;
    expect(indepBlock()).toMatch(/tesi/);
    cmp().ten = 50;
    expect(indepBlock()).toMatch(/Consiglio/);
    col.b.consiglio = 1;
    const ship = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
    ship.c = S.emporio[0]; ship.r = S.emporio[1];
    expect(declareIndependence()).toBeNull();
    expect(isEmporioTile(ship)).toBe(false);
    expect(canEnter(ship, S.emporio[0], S.emporio[1], true)).toBe(false);
    expect(buy(ship, 'assi', 100)).toMatch(/chiuso/);
    expect(S.indep!.waves).toBe(WAVES[1]);
  });
  it('le ondate partono, sbarcano e attaccano; senza più soldati della Compagnia si vince', () => {
    const { col } = port();
    S.auto = 250; cmp().ten = 50; col.b.consiglio = 1;
    expect(declareIndependence()).toBeNull();
    let landed = false;
    for (let i = 0; i < 40 && !S.over; i++) {
      endTurn();
      if (S.units.some(u => u.own === 'c' && u.type === 'colono' && !u.aboard)) landed = true;
      expect(col.own).toBe('p');
      // la difesa è simulata: le truppe appena sbarcate vengono respinte, e alla fine anche i vascelli
      for (const u of S.units.filter(x => x.own === 'c' && x.type === 'colono' && !x.aboard)) killUnit(u);
      if (S.indep!.sent >= S.indep!.waves && !S.units.some(x => x.own === 'c' && x.aboard)) for (const u of S.units.filter(x => x.own === 'c')) killUnit(u);
    }
    expect(landed).toBe(true);
    expect(S.over).toBe(1);
    expect(S.won).toBe(1);
  });
  it('se la Compagnia riprende tutte le colonie la partita è persa', () => {
    const { col } = port();
    S.auto = 250; cmp().ten = 50; col.b.consiglio = 1;
    declareIndependence();
    col.own = 'c';
    endTurn();
    expect(S.over).toBe(1);
    expect(S.won).toBe(0);
    void expeditionTurn;
  });
});
const isEmporioTile = (u: { c: number; r: number }) => u.c === S.emporio[0] && u.r === S.emporio[1];
