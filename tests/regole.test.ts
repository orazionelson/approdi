// Regole del motore che i primi test non coprivano: Emporio, movimento, combattimento, villaggi, salvataggi vecchi.
import { describe, it, expect } from 'vitest';
import { newGame, endTurn, serialize, deserialize, SAVE_VERSION } from '../src/engine/game';
import { S, T, addUnit, passengers, sellP, effTax, cmp, holdsOf, colWorkers, villageAt, isEmporio } from '../src/engine/state';
import { TERR, BASEP, W, H } from '../src/engine/data';
import { nbrs, dist } from '../src/engine/hex';
import { makeColony, joinColony, assignJob } from '../src/engine/colony';
import { sell, buy, recruit, aiSell, recoverMarket } from '../src/engine/market';
import { orderMove, findPath, advance, canEnter, turnsFor } from '../src/engine/movement';
import { resolveAttack, foreignAt, raidColony, destroyVillage, declareWar, makePeace, giftVillage, PEACE_COST, defenseOf, terrBonus } from '../src/engine/combat';
import { startTeaching, finishMissions, TEACH_TURNS, collectTreasure, ruinOutcome } from '../src/engine/missions';
import { nativesTurn } from '../src/engine/natives';
import { coastalSite, withRandom } from './aiuti';

/** La nave del giocatore all'Emporio, con le stive vuote. */
function atEmporio() {
  newGame(5);
  const s = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
  for (const p of passengers(s)) p.aboard = 0;
  s.c = S.emporio[0]; s.r = S.emporio[1];
  return s;
}

describe('Emporio', () => {
  it('vendere paga la decima e abbassa il prezzo della merce', () => {
    const s = atEmporio();
    S.taxBase = 20; s.cargo = { pellicce: 100 };
    const p0 = sellP('pellicce'), g0 = S.gold;
    sell(s, 'pellicce', 100);
    expect(S.gold - g0).toBe(Math.round(p0 * (1 - effTax() / 100)));
    expect(sellP('pellicce')).toBeLessThan(p0);
    expect(s.cargo.pellicce).toBeUndefined();
    // i prezzi tornano piano verso il valore base
    for (let i = 0; i < 60; i++) recoverMarket();
    expect(Math.abs(S.market.pellicce - BASEP.pellicce)).toBeLessThan(BASEP.pellicce * .05);
  });
  it('il sequestro trattiene metà di una sola vendita', () => {
    const s = atEmporio();
    s.cargo = { tessuti: 200 }; cmp().seize = 1;
    const g0 = S.gold, full = Math.round(sellP('tessuti') * (1 - effTax() / 100));
    sell(s, 'tessuti', 100);
    expect(S.gold - g0).toBe(full - Math.round(full / 2));
    expect(cmp().seize).toBe(0);
  });
  it('le reclute costano sempre di più e non entrano in stive piene', () => {
    const s = atEmporio();
    S.gold = 10000;
    const g0 = S.gold;
    expect(recruit(s, null)).toBeNull();
    const first = g0 - S.gold;
    expect(recruit(s, null)).toBeNull();
    expect(g0 - S.gold - first).toBe(first + 40);
    while (passengers(s).length < holdsOf(s)) recruit(s, 'agricoltore');
    expect(recruit(s, null)).toMatch(/Stive piene/);
    S.gold = 5;
    s.cargo = {}; for (const p of passengers(s)) p.aboard = 0;
    expect(recruit(s, null)).toMatch(/Oro insufficiente/);
  });
  it('non si compra senza oro né oltre lo spazio in stiva', () => {
    const s = atEmporio();
    S.gold = 0;
    expect(buy(s, 'attrezzi', 100)).toMatch(/insufficiente/);
    S.gold = 100000;
    for (let i = 0; i < 6; i++) buy(s, 'assi', 100);
    expect(s.cargo!.assi).toBe(holdsOf(s) * 100);
    expect(buy(s, 'legno', 100)).toMatch(/insufficiente/);
  });
  it('i rivali pagano un dazio fisso del 10%', () => {
    const s = atEmporio(); s.own = 'r1'; s.cargo = { tessuti: 100 };
    const F = { gold: 0 }, p = sellP('tessuti');
    S.taxBase = 35;
    expect(aiSell(F, s, 'tessuti')).toBe(Math.round(p * .9));
  });
});

describe('movimento', () => {
  it('un colono sale sulla nave dalla costa, viaggia con lei e sbarca sulla terra', () => {
    newGame(5);
    for (const t of S.map) t.seen = 1;
    const [c, r, [wc, wr]] = coastalSite();
    const s = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
    for (const p of passengers(s)) p.aboard = 0, p.c = c, p.r = r;
    s.c = wc; s.r = wr;
    const u = addUnit('colono', c, r); u.mp = 3;
    expect(orderMove(u, wc, wr)).toEqual({ ok: true });
    expect(u.aboard).toBe(s.id);
    // la nave si sposta e il passeggero con lei
    const sea = nbrs(wc, wr).find(([a, b]) => TERR[T(a, b).t].water && !(a === c && b === r))!;
    s.mp = 6; s.path = findPath(s, sea[0], sea[1]); advance(s);
    expect([u.c, u.r]).toEqual([s.c, s.r]);
    // sbarco su una terra vicina
    const land = nbrs(s.c, s.r).find(([a, b]) => !TERR[T(a, b).t].water && T(a, b).t !== 'emporio' && !villageAt(a, b));
    if (land) {
      u.mp = 3;
      expect(orderMove(u, land[0], land[1])).toEqual({ ok: true });
      expect(u.aboard).toBe(0);
      expect([u.c, u.r]).toEqual(land);
    }
  });
  it('a terra non si entra nel mare senza nave né sull’Emporio', () => {
    newGame(5);
    for (const t of S.map) t.seen = 1;
    const [c, r, [wc, wr]] = coastalSite();
    const u = addUnit('colono', c, r); u.mp = 3;
    for (const s of S.units.filter(x => x.type === 'nave')) s.c = 0, s.r = 0;
    expect(canEnter(u, wc, wr, true)).toBe(false);
    expect(canEnter(u, S.emporio[0], S.emporio[1], true)).toBe(false);
    const res = orderMove(u, wc, wr);
    expect('reason' in res && res.reason).toMatch(/non può arrivare/);
  });
  it('il percorso si divide nei turni secondo il movimento', () => {
    newGame(5);
    const s = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
    const far = S.map.findIndex((t, i) => TERR[t.t].water && dist(s.c, s.r, i % W, (i / W) | 0) === 14);
    const p = findPath(s, far % W, (far / W) | 0)!;
    s.mp = 6;
    const tt = turnsFor(s, p);
    expect(tt[0]).toBe(0);
    expect(tt[tt.length - 1]).toBeGreaterThanOrEqual(1);
    expect(tt.every((x, i) => i === 0 || x >= tt[i - 1])).toBe(true);
  });
  it('le rovine danno oro, naufraghi, una mappa o niente', () => {
    newGame(5);
    const u = addUnit('colono', 10, 10);
    const g0 = S.gold;
    expect(withRandom([.1, .5], () => ruinOutcome(u))).toMatch(/monete/);
    expect(S.gold).toBeGreaterThan(g0);
    expect(withRandom([.5], () => ruinOutcome(u))).toBe('naufraghi');
    expect(withRandom([.7], () => ruinOutcome(u))).toMatch(/mappa/);
    expect(withRandom([.95], () => ruinOutcome(u))).toMatch(/vuote/);
  });
  it('un tesoro si raccoglie una volta sola', () => {
    newGame(5);
    const u = addUnit('colono', 10, 10);
    T(10, 10).treasure = 400;
    const g0 = S.gold;
    collectTreasure(u); collectTreasure(u);
    expect(S.gold - g0).toBe(400);
    expect(T(10, 10).treasure).toBe(0);
  });
  it('alla prima visita un villaggio fa un dono, alla seconda no', () => {
    newGame(9);
    for (const t of S.map) t.seen = 1;
    const v = S.villages[0];
    const spot = nbrs(v.c, v.r).find(([a, b]) => !TERR[T(a, b).t].water && T(a, b).t !== 'emporio' && !foreignAt(a, b, 'p'))!;
    const u = addUnit('colono', spot[0], spot[1]); // senza mestiere: un esperto si fermerebbe a insegnare
    const g0 = S.gold;
    u.mp = 3; withRandom([.5], () => orderMove(u, v.c, v.r));
    expect(v.visited).toBe(1);
    expect(S.gold).toBeGreaterThan(g0);
    const g1 = S.gold;
    u.c = spot[0]; u.r = spot[1]; u.mp = 3; withRandom([.5], () => orderMove(u, v.c, v.r));
    expect(S.gold).toBe(g1);
  });
});

describe('combattimento', () => {
  /** Una colonia rivale accanto a una milizia del giocatore. */
  function frontier() {
    newGame(5);
    for (const t of S.map) t.seen = 1;
    const [c, r] = coastalSite();
    const col = makeColony('r1', c, r); joinColony(addUnit('colono', c, r, null, 'r1'), col); joinColony(addUnit('colono', c, r, 'agricoltore', 'r1'), col);
    const spot = nbrs(c, r).find(([a, b]) => !TERR[T(a, b).t].water && T(a, b).t !== 'emporio' && !villageAt(a, b))!;
    const m = addUnit('colono', spot[0], spot[1]); m.armed = 1; m.mp = 3;
    return { col, m };
  }
  it('una colonia senza difensori sconfitta passa al vincitore con i suoi coloni', () => {
    const { col, m } = frontier();
    declareWar('r1');
    expect(resolveAttack(m, foreignAt(col.c, col.r, 'p')!, 0)).toBe(true);
    expect(col.own).toBe('p');
    expect(colWorkers(col).every(u => u.own === 'p')).toBe(true);
    expect([m.c, m.r]).toEqual([col.c, col.r]);
  });
  it('chi attacca e perde rimane senza armi', () => {
    const { col, m } = frontier();
    declareWar('r1');
    expect(resolveAttack(m, foreignAt(col.c, col.r, 'p')!, .999)).toBe(false);
    expect(m.armed).toBe(0);
    expect(col.own).toBe('r1');
  });
  it('palizzata e terreno rafforzano la difesa', () => {
    const { col } = frontier();
    const base = defenseOf({ k: 'col', col }).str;
    col.b.palizzata = 1;
    expect(defenseOf({ k: 'col', col }).str).toBe(base * 2);
    const i = S.map.findIndex(t => t.t === 'montagna');
    expect(terrBonus(i % W, (i / W) | 0)).toBe(2);
  });
  it('pace e guerra con i rivali', () => {
    newGame(5);
    declareWar('r2');
    expect(S.fac.r2.war).toBe(1);
    S.gold = 100;
    expect(makePeace('r2')).toMatch(String(PEACE_COST));
    S.gold = PEACE_COST;
    expect(makePeace('r2')).toBeNull();
    expect(S.fac.r2.war).toBe(0);
    expect(S.gold).toBe(0);
  });
  it('le razzie rubano merci, oro, o bruciano un edificio con quelli che ne dipendono', () => {
    newGame(5);
    const [c, r] = coastalSite();
    const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r), col);
    col.store.legno = 80;
    expect(withRandom([.9], () => raidColony(col))).toMatch(/razziano 40/);
    expect(col.store.legno).toBe(40);
    for (const g of Object.keys(col.store)) (col.store as Record<string, number>)[g] = 0;
    S.gold = 500;
    expect(withRandom([.9, .5], () => raidColony(col))).toMatch(/rubano/);
    expect(S.gold).toBeLessThan(500);
    Object.assign(col.b, { scuola: 1, collegio: 1, accademia: 1 });
    const st = addUnit('colono', c, r); joinColony(st, col); assignJob(col, st, { k: 'b', b: 'scuola' });
    expect(withRandom([0, 0], () => raidColony(col))).toMatch(/scuola/i);
    expect(col.b.collegio).toBeUndefined();
    expect(col.b.accademia).toBeUndefined();
    expect(st.job?.k === 'b' && st.job.b === 'scuola').toBe(false);
    expect(st.course).toBeFalsy();
  });
  it('distruggere un villaggio frutta oro ma fa infuriare gli altri', () => {
    newGame(9);
    const v = S.villages[0], other = S.villages[1];
    const m = addUnit('colono', v.c, v.r); m.armed = 1;
    const g0 = S.gold, t0 = other.ten.p;
    destroyVillage(v, m);
    expect(S.villages.includes(v)).toBe(false);
    expect(S.gold).toBeGreaterThan(g0);
    expect(other.ten.p).toBe(Math.min(100, t0 + 25));
  });
  it('i doni ai villaggi costano 100 e calmano la tensione', () => {
    newGame(9);
    const v = S.villages[0]; v.ten.p = 50; S.gold = 99;
    expect(giftVillage(v.name)).toMatch(/100/);
    S.gold = 100;
    expect(giftVillage(v.name)).toBeNull();
    expect(v.ten.p).toBe(25);
  });
});

describe('villaggi e nativi', () => {
  it('un esperto insegna nel villaggio e torna con un dono', () => {
    newGame(9);
    const v = S.villages[0]; v.ten.p = 60;
    const u = addUnit('colono', v.c, v.r, 'fabbro');
    startTeaching(u, v);
    expect(u.mission).toBeTruthy();
    const g0 = S.gold;
    S.turn += TEACH_TURNS;
    withRandom([.1], () => finishMissions());
    expect(u.mission).toBeNull();
    expect(v.taught).toBe(1);
    expect(v.ten.p).toBe(25);
    expect(S.gold).toBeGreaterThan(g0);
  });
  it('un villaggio ostile manda guerrieri contro la colonia vicina', () => {
    newGame(9);
    for (const t of S.map) t.seen = 1;
    const v = S.villages[0];
    // una colonia del giocatore a 3 caselle dal villaggio
    const i = S.map.findIndex((t, k) => !TERR[t.t].water && t.t !== 'emporio' && dist(k % W, (k / W) | 0, v.c, v.r) === 3 && !villageAt(k % W, (k / W) | 0));
    const c = i % W, r = (i / W) | 0;
    const col = makeColony('p', c, r); joinColony(addUnit('colono', c, r), col);
    v.ten.p = 100;
    withRandom([0], () => nativesTurn());
    expect(S.units.some(u => u.type === 'guerriero')).toBe(true);
    expect(v.raider).toBeGreaterThan(0);
  });
});

describe('salvataggi delle versioni precedenti', () => {
  it('un salvataggio di formato 2, senza le novità, si carica e si gioca', () => {
    newGame(5);
    const o = JSON.parse(serialize());
    o.v = 2;
    delete o.cmp; delete o.indep;
    for (const u of o.units) { delete u.ship; delete u.dmg; }
    for (const g of ['cavalli', 'pellicce']) delete o.market[g];
    expect(deserialize(JSON.stringify(o))).toBe(true);
    expect(S.v).toBe(SAVE_VERSION);
    expect(S.market.cavalli).toBe(BASEP.cavalli);
    expect(cmp().ten).toBe(0);
    for (let i = 0; i < 5; i++) endTurn();
    expect(S.turn).toBe(6);
  });
  it('chi pescava senza molo in un salvataggio vecchio viene spostato', () => {
    newGame(5);
    for (const t of S.map) t.seen = 1;
    const [c, r, [wc, wr]] = coastalSite();
    const col = makeColony('p', c, r);
    const u = addUnit('colono', c, r); joinColony(u, col);
    T(wc, wr).owner = col.id;
    u.job = { k: 't', c: wc, r: wr, g: 'cibo' };
    expect(deserialize(serialize())).toBe(true);
    const again = colWorkers(S.colonies[0])[0];
    expect(again.job && again.job.k === 't' && TERR[T(again.job.c, again.job.r).t].water).toBeFalsy();
  });
  it('salvataggi rovinati o di formato sconosciuto vengono rifiutati', () => {
    newGame(5);
    expect(deserialize('non è json')).toBe(false);
    const o = JSON.parse(serialize()); o.v = 99;
    expect(deserialize(JSON.stringify(o))).toBe(false);
    void isEmporio; void H;
  });
});
