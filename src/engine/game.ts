// Ciclo di gioco: nuova partita, fine turno, salvataggi.
import { GOODS, GOAL, GROW, GN, BASEP, RIVALS, TERR, DIFF, isRival } from './data';
import { idx } from './hex';
import type { Good, Rival } from './data';
import { genMap } from './mapgen';
import { S, setState, addUnit, killUnit, log, updateVis, maxMP, colWorkers, unitName, type GameState } from './state';
import { calcColony, bestJob, capOf, completeFoundings, yardTurn, repairTurn } from './colony';
import { advance } from './movement';
import { rivalsTurn, seedRivals, expeditionTurn } from './ai';
import { nativesTurn } from './natives';
import { finishMissions, drainTurn } from './missions';
import { studyTurn } from './school';
import { recoverMarket } from './market';
import { emit } from './events';
import { companyTurn } from './company';

export const SAVE_VERSION = 3;

export function newGame(seed?: number, diff = 1) {
  const D = DIFF[diff] ?? DIFF[1];
  seed = seed ?? (Math.random() * 1e9 | 0);
  const g = genMap(seed);
  const market = {} as Record<Good, number>;
  for (const k of GOODS) market[k] = BASEP[k];
  setState({
    v: SAVE_VERSION, seed, turn: 1, gold: D.myGold, auto: 0, taxBase: 5, map: g.map, villages: g.villages, emporio: g.emporio,
    colonies: [], units: [], market, nextId: 1, log: [], nameIdx: 0, recruits: 0, won: 0, over: 0,
    fac: { r1: { gold: D.gold, auto: 0, rel: 60, war: 0 }, r2: { gold: D.gold, auto: 0, rel: 60, war: 0 } }, diff, cmp: { dep: 0, ten: 0 },
  });
  const [sc, sr] = g.start;
  const ship = addUnit('nave', sc, sr);
  for (const sk of ['agricoltore', 'boscaiolo', null] as const) { const u = addUnit('colono', sc, sr, sk); u.aboard = ship.id; }
  seedRivals();
  for (const u of S.units) u.mp = maxMP(u);
  updateVis();
  log('La Compagnia delle Rotte vi affida il Gabbiano con tre coloni. Le terre emerse sono a est.', sc, sr);
  return ship;
}

function produce() {
  for (const col of S.colonies) {
    const r = calcColony(col), mine = col.own === 'p', L = (m: string) => { if (mine) log(m, col.c, col.r); };
    for (const g of GOODS) col.store[g] = (col.store[g] || 0) + r.net[g];
    if (mine) S.auto += r.auto; else if (isRival(col.own)) { const D = DIFF[S.diff ?? 1]; S.fac[col.own as Rival].auto += r.auto * D.auto; col.store.cibo += D.food; }
    if (col.store.cibo < 0) {
      col.store.cibo = 0;
      const ws = colWorkers(col);
      if (ws.length > 1) { const v = ws.find(w => !w.skill) || ws[ws.length - 1]; killUnit(v); L(col.name + ': la carestia uccide un colono (' + unitName(v).toLowerCase() + ').'); }
      else L(col.name + ': il cibo è finito. Sposta il colono su un terreno che dia cibo.');
    } else if (r.net.cibo < 0 && col.store.cibo + r.net.cibo * 2 < 0) L(col.name + ': le scorte di cibo finiranno tra pochi turni.');
    studyTurn(col, u => { u.job = bestJob(col, u); if (!u.job) u.inColony = 0; });
    yardTurn(col);
    // scuderia: i cavalli si moltiplicano usando il cibo in avanzo
    if (col.b.scuderia && (col.store.cavalli || 0) >= 2 && r.net.cibo > 0) {
      const born = Math.min(r.net.cibo, 2 + Math.floor((col.store.cavalli || 0) / 20));
      col.store.cavalli = (col.store.cavalli || 0) + born; col.store.cibo -= born;
    }
    if (col.store.cibo >= GROW) {
      col.store.cibo -= GROW;
      const n = addUnit('colono', col.c, col.r, null, col.own), j = bestJob(col, n);
      emit({ type: 'grow', colonyId: col.id, pop: colWorkers(col).length + 1 });
      if (j) { n.inColony = col.id; n.job = j; L(col.name + ' cresce: un nuovo colono si mette al lavoro.'); }
      else L(col.name + ' cresce: un nuovo colono aspetta fuori dalle mura.');
    }
    const cap = capOf(col);
    col.full = col.full || {};
    for (const g of GOODS) {
      if (g === 'cibo') { col.store.cibo = Math.min(col.store.cibo, GROW * 2); continue; }
      if (col.store[g] > cap) { if (!col.full[g]) L(col.name + ': magazzino pieno di ' + GN[g].toLowerCase() + ', l’eccesso va perso. Vendilo o costruisci un magazzino.'); col.full[g] = 1; col.store[g] = cap; }
      else col.full[g] = 0;
    }
  }
}

export function endTurn() {
  produce();
  completeFoundings();
  repairTurn();
  recoverMarket();
  S.turn++;
  finishMissions();
  drainTurn();
  companyTurn();
  for (const u of S.units) if (u.own !== 'p') u.mp = maxMP(u);
  rivalsTurn();
  expeditionTurn();
  nativesTurn();
  for (const u of S.units) if (u.own === 'p') u.mp = u.task || u.drain ? 0 : maxMP(u);
  for (const u of S.units) if (u.own === 'p' && u.path && !u.inColony) advance(u);
  updateVis();
  if (!S.over) {
    const X = S.indep;
    // vittoria: tutte le ondate partite, nessun soldato della Compagnia e nessuna colonia in mano sua; i vascelli rimasti si ritirano
    if (X && X.sent >= X.waves && !S.units.some(u => u.own === 'c' && u.type !== 'nave') && !S.colonies.some(o => o.own === 'c') && S.colonies.some(o => o.own === 'p')) {
      for (const u of S.units.filter(x => x.own === 'c')) killUnit(u);
      S.won = 1; S.over = 1; log('La Compagnia delle Rotte rinuncia all’arcipelago: le vostre colonie sono libere!'); emit({ type: 'gameOver', result: 'win', how: 'indep' });
    }
    else if (X && !S.colonies.some(o => o.own === 'p')) { S.over = 1; emit({ type: 'gameOver', result: 'lose', by: 'c' }); }
    else if (!X && S.auto >= GOAL && !S.won) { S.won = 1; S.over = 1; emit({ type: 'gameOver', result: 'win', how: 'charter' }); }
    else {
      const rv = RIVALS.find(f => S.fac[f].auto >= GOAL);
      if (rv) { S.over = 1; emit({ type: 'gameOver', result: 'lose', by: rv }); }
      else if (!S.units.some(u => u.own === 'p')) { S.over = 1; emit({ type: 'gameOver', result: 'lose', by: '' }); }
    }
  }
}

export const movable = () => S.units.filter(u => u.own === 'p' && !u.inColony && !u.aboard && !u.mission && u.mp > 0 && !u.path && !u.sentry && !u.task && !u.drain);

export function serialize() { return JSON.stringify(S); }
export function deserialize(txt: string): boolean {
  let o: GameState;
  try { o = JSON.parse(txt); } catch { return false; }
  if (!o || (o.v !== 2 && o.v !== 3) || !Array.isArray(o.map)) return false;
  o.v = SAVE_VERSION;
  // merci aggiunte nelle versioni successive (cavalli, pellicce)
  for (const g of GOODS) { if (o.market[g] == null) o.market[g] = BASEP[g]; for (const col of o.colonies) if (col.store[g] == null) col.store[g] = 0; }
  setState(o);
  // salvataggi vecchi: chi pescava senza molo viene riassegnato
  for (const col of S.colonies) for (const u of colWorkers(col)) {
    const j = u.job;
    if (j && j.k === 't' && TERR[S.map[idx(j.c, j.r)].t].water && !col.b.molo) { u.job = bestJob(col, u); if (!u.job) u.inColony = 0; }
  }
  updateVis();
  return true;
}
