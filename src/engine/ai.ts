// Intelligenza delle compagnie rivali.
import { W, H, DIFF, TERR, BLD, BASEP, FACT, RIVALS, HIRE_KEYS, SKILL, HORSES_PER_RIDER, NAVIGATORS } from './data';
import type { BuildingKey, Good, Owner, Company, SkillKey } from './data';
import { nbrs, dist, type Pt } from './hex';
import { S, T, C, colonyAt, villageAt, mapUnitsAt, colWorkers, addUnit, killUnit, log, maxMP, sellP, buyP, passengers, roomFor, isEmporio, holdsUsed, holdsOf, expertPrice, shipDef, shipKind, cmp, navigatorOf, boardBlock, type Colony, type Unit, type Faction, type Job } from './state';
import { mountUnit, bldWorkers, makeColony, joinColony, bestJob, canFound, startFounding, centerOut, workerTileOut, goodsOfTile, tileYield, canAfford, calcColony, capOf, buildBlock, hasDock, orderShip } from './colony';
import { findPath, advance } from './movement';
import { aiSell, aiBuy, aiRecruit, aiRecruitPrice } from './market';
import { coursesFor, setCourse, schoolLevel } from './school';
import { foreignAt, navalTarget, odds, resolveAttack } from './combat';
import { acceptTax, protestTax, canProtest, payTribute, tributeCost, indepBlock, declareIndependence, WAVE_EVERY } from './company';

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
    const ship = addUnit('nave', best[0], best[1], null, f); ship.name = f === 'r1' ? 'Corvo' : 'Lince'; ship.mp = 6;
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
  const all = colWorkers(col), ws = all.filter(u => !isStudent(u)); if (!ws.length) return;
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
  // con legname o minerale in scorta e nessuno a lavorarli, la colonia rinuncia a un po' di cibo per le botteghe
  const idle = (['falegnameria', 'fucina'] as BuildingKey[]).filter(k => (col.store[BLD[k].in!] || 0) >= 30).length;
  const pop = all.length, target = Math.max(1, (pop < 8 ? 4 : 2) - idle * 1.5);
  let food = (centerOut(col).cibo || 0) - pop * 2;
  const rest: Unit[] = [];
  const isFarmer = (u: Unit) => u.skill === 'agricoltore' || u.skill === 'pescatore' || u.skill === 'agronomo' ? 1 : 0;
  // al cibo prima i contadini, poi chi non ha mestiere; gli esperti di bottega e di legname per ultimi
  const foodRank = (u: Unit) => isFarmer(u) ? 0 : !u.skill ? 1 : SKILL[u.skill].b || SKILL[u.skill].g ? 3 : 2;
  for (const u of ws.slice().sort((a, b) => foodRank(a) - foodRank(b))) {
    const sk = u.skill ? SKILL[u.skill] : null;
    if (food >= target || (sk && sk.b && col.b[sk.b] && food >= 2)) { rest.push(u); continue; }
    const t = bestTile(u, 'cibo');
    if (t && (t.o >= 3 || (t.o >= 2 && food < 2) || food < 0)) { u.job = t.j; food += t.o; } else rest.push(u);
  }
  const wantAssi = !col.b.consiglio || (col.store.assi || 0) < 120;
  const queue: (Good | BuildingKey)[] = wantAssi
    ? ['legno', 'falegnameria', 'consiglio', 'fibra', 'tessitoria', 'legno', 'falegnameria', 'consiglio', 'tessitoria', 'consiglio', 'minerale', 'fucina']
    : ['consiglio', 'fibra', 'tessitoria', 'legno', 'falegnameria', 'consiglio', 'tessitoria', 'consiglio', 'minerale', 'fucina'];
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
  aiSchool(col);
  aiSpecialists(col);
  aiYard(col, F);
  if (col.own !== 'p' && !aiStats.tMastri && hasMasters2(col)) aiStats.tMastri = S.turn;
  const ws = colWorkers(col);
  // attrezzi per il Collegio della colonia principale: i rivali che non li producono li ricevono come le assi
  const isCapital = S.colonies.filter(o => o.own === col.own).sort((a, b) => colWorkers(b).length - colWorkers(a).length)[0] === col;
  if (isCapital && col.own !== 'p' && DIFF[S.diff ?? 1].buyAssi && col.b.scuola && !col.b.collegio && (col.store.assi || 0) >= 70 && (col.store.attrezzi || 0) < 40 && F.gold >= 130) {
    F.gold -= 120; col.store.attrezzi = (col.store.attrezzi || 0) + 40;
  }
  // la casa madre aiuta la colonia principale a costruire il Collegio
  const navy = col.own === 'p' ? 0 : DIFF[S.diff ?? 1].navy;
  if (navy && isCapital && col.b.scuola && !col.b.collegio && ws.length >= 4) {
    col.store.assi = (col.store.assi || 0) + Math.round(3 * navy);
    col.store.attrezzi = (col.store.attrezzi || 0) + Math.round(1.5 * navy);
  }
  // assi per Scuola e Collegio della colonia principale, con lo stesso aiuto del Consiglio
  const study = isCapital && col.b.consiglio && ws.length >= 4 ? (!col.b.scuola ? 'scuola' : !col.b.collegio ? 'collegio' : null) : null;
  if (study && col.own !== 'p' && DIFF[S.diff ?? 1].buyAssi && (col.store.assi || 0) < BLD[study].cost!.assi! && F.gold >= 150) { F.gold -= 120; col.store.assi = (col.store.assi || 0) + 40; }
  // assi per il Consiglio: i rivali le ottengono come aiuto; il giocatore automatico le compra a prezzo di mercato
  // carovane: le colonie vicine della stessa compagnia si passano assi e attrezzi via terra
  const want: [Good, number][] = [];
  if (!col.b.consiglio && ws.length >= 2) want.push(['assi', 50]);
  if (col.b.scuola && !col.b.collegio) want.push(['attrezzi', 40]);
  // la colonia principale raccoglie i materiali per scuola, collegio, porto e cantiere
  if (isCapital && ws.length >= 3) { want.push(['assi', 160]); want.push(['legno', 60]); if (col.b.scuola) want.push(['attrezzi', 100]); }
  for (const [g, amt] of want) for (const o of S.colonies) {
    if ((col.store[g] || 0) >= amt) break;
    // la colonia dei mastri tiene i materiali per porto, cantiere e vascelli
    if (o === col || o.own !== col.own || dist(o.c, o.r, col.c, col.r) > 10 || (hasMasters2(o) && (g === 'assi' || g === 'attrezzi'))) continue;
    const spare = (o.store[g] || 0) - (g === 'assi' ? (o.b.consiglio ? 30 : 60) : g === 'legno' ? (bldWorkers(o, 'falegnameria').length ? 40 : 0) : 50);
    const n = Math.min(spare, amt - (col.store[g] || 0));
    if (n >= 10) { o.store[g] -= n; col.store[g] = (col.store[g] || 0) + n; }
  }
  if (!col.b.consiglio && ws.length >= 2 && (col.store.assi || 0) < 50) {
    if (col.own !== 'p' && DIFF[S.diff ?? 1].buyAssi && F.gold >= 150) { F.gold -= 120; aiStats.sAssi += 120; col.store.assi = (col.store.assi || 0) + 40; }
    else if (trade) { const cost = Math.ceil(50 / 100 * buyP('assi')); if (F.gold >= cost) { F.gold -= cost; col.store.assi = (col.store.assi || 0) + 50; } }
  }
  const ownedWater = nbrs(col.c, col.r).filter(([a, b]) => T(a, b).owner === col.id && TERR[T(a, b).t].water).length;
  const threatened = !!F.war || (col.own === 'p' && botPrep) || S.villages.some(v => dist(v.c, v.r, col.c, col.r) <= 5 && (v.ten[col.own as Company] || 0) > 45)
    || S.colonies.some(o => o.own !== col.own && dist(o.c, o.r, col.c, col.r) <= 6);
  const nearCap = (['legno', 'assi', 'minerale', 'fibra', 'attrezzi', 'tessuti'] as Good[]).some(g => (col.store[g] || 0) >= capOf(col) - 15);
  const wanted: BuildingKey[] = ['consiglio'];
  if (threatened) wanted.push('palizzata');
  if (ownedWater >= 2 && calcColony(col).net.cibo < 3) wanted.push('molo');
  if (nearCap) wanted.push('magazzino');
  // la colonia principale di ogni compagnia diventa il suo centro di studi
  const capital = S.colonies.filter(o => o.own === col.own).sort((a, b) => colWorkers(b).length - colWorkers(a).length)[0] === col;
  if (ws.length >= 6 || (capital && ws.length >= 4 && col.b.consiglio)) wanted.push('scuola');
  if (col.b.scuola && (ws.length >= 7 || (capital && ws.length >= 4))) wanted.push('collegio');
  // con i mastri, porto e cantiere vengono prima dell'Accademia
  const naval: BuildingKey[] = [];
  if ((capital || hasMasters2(col)) && ownedWater >= 1 && col.b.collegio && !col.b.molo) naval.push('molo');
  if (col.b.molo && !buildBlock(col, 'porto')) naval.push('porto');
  // cantiere (120 assi) e vascello (160) non entrano in un magazzino da 100
  if (col.b.molo && hasMasters2(col) && !col.b.magazzino) naval.push('magazzino');
  if (col.b.porto && !buildBlock(col, 'cantiere_navale')) naval.push('cantiere_navale');
  if (hasMasters2(col)) wanted.push(...naval);
  // con un vascello in mare, la colonia del cantiere vuole l'Accademia per formare un capitano
  const forCaptain = !!col.b.cantiere_navale && warships(col.own as Company) > 0;
  if (col.b.collegio && ((ws.length >= 9 || (capital && ws.length >= 7)) && !(hasMasters2(col) && !col.b.cantiere_navale) || forCaptain)) wanted.push('accademia');
  if (!hasMasters2(col)) wanted.push(...naval);
  // nella colonia principale si risparmia per gli edifici di studio prima di stalle e officine
  const saving = capital && (wanted.some(k => (k === 'scuola' || k === 'collegio' || k === 'accademia' || k === 'porto' || k === 'cantiere_navale') && !col.b[k]) || (hasMasters2(col) && !col.b.cantiere_navale));
  if (ws.length >= 6 && calcColony(col).net.cibo >= 3) wanted.push('scuderia');
  if (ws.length >= 6 && col.b.collegio) wanted.push('officine');
  const savingShip = !!col.b.cantiere_navale && !col.yard && wantsWarship(col.own as Company);
  for (const k of wanted) {
    if (saving && (k === 'scuderia' || k === 'officine' || (k === 'magazzino' && !naval.includes(k)))) continue;
    if (savingShip && (k === 'scuderia' || k === 'officine' || k === 'accademia')) continue;
    if (!col.b[k] && canAfford(col, BLD[k].cost)) {
      for (const g in BLD[k].cost) col.store[g as Good] -= BLD[k].cost![g as Good]!;
      col.b[k] = 1; if (k === 'porto' || k === 'cantiere_navale') aiStats[k === 'porto' ? 'porti' : 'cantieri']++; if (col.own !== 'p') { if (k === 'cantiere_navale' && !aiStats.tCantiere) aiStats.tCantiere = S.turn; if (k === 'scuola' && !aiStats.tScuola) aiStats.tScuola = S.turn; if (k === 'collegio' && !aiStats.tCollegio) aiStats.tCollegio = S.turn; }
      if (T(col.c, col.r).seen && (k === 'cantiere_navale'))  log(col.name + ' (' + FACT[col.own].n + ') apre un cantiere navale.', col.c, col.r);
      if (T(col.c, col.r).seen && k === 'palizzata') log(col.name + ' (' + FACT[col.own].n + ') si circonda di una palizzata.', col.c, col.r);
      break;
    }
  }
  const defs = mapUnitsAt(col.c, col.r).filter(u => u.own === col.own && u.armed).length;
  // il giocatore automatico, come un giocatore vero, compra all'Emporio gli attrezzi per una milizia
  if (trade && !defs && ws.length >= 3 && (col.store.attrezzi || 0) < 50) { const cost = Math.ceil(.5 * buyP('attrezzi')); if (F.gold >= cost + 100) { F.gold -= cost; col.store.attrezzi = (col.store.attrezzi || 0) + 50; } }
  const warLike = !!F.war || (col.own === 'p' && botPrep);
  if (!defs || (warLike && defs < 2) || (warLike && defs < 3 && ws.length >= 6)) {
    if ((col.store.attrezzi || 0) < 50 && F.gold >= 200 && (F.war || !hasShip(col.own as Company))) { F.gold -= 180; aiStats.sMil += 180; col.store.attrezzi = (col.store.attrezzi || 0) + 50; }
    if (col.store.attrezzi >= 50 && ws.length >= 3) {
      const w = ws.find(u => u.skill === 'veterano') || ws.find(u => !u.skill && !isStudent(u)) || ws.filter(u => !isStudent(u)).pop() || ws[ws.length - 1];
      w.inColony = 0; w.job = null; w.armed = 1; w.c = col.c; w.r = col.r; col.store.attrezzi -= 50;
    }
  }
  if (!hasShip(col.own as Company)) for (const g of ['legno', 'minerale', 'fibra', 'tessuti', 'attrezzi'] as Good[]) {
    const keep = g === 'legno' ? 30 : g === 'attrezzi' ? 60 : 20, ex = (col.store[g] || 0) - keep;
    if (ex >= 40) { col.store[g] -= ex; aiStats.abs += Math.round(ex / 100 * sellP(g) * .85); F.gold += Math.round(ex / 100 * sellP(g) * .85); S.market[g] = Math.max(BASEP[g] * .3, S.market[g] - BASEP[g] * .05 * ex / 100); }
  }
}
function aiGo(u: Unit, c: number, r: number) { u.path = findPath(u, c, r); if (u.path) advance(u); return !!u.path || (u.c === c && u.r === r); }
function aiUnit(u: Unit, f: Company | 'c', F: Faction) {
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
    if (F.war && (u.raid || defsHere > 1 || (f === 'c' && !(home && home.own === 'c')))) {
      const foe = f === 'p' ? 'c' : 'p'; // il giocatore automatico in guerra d'autogoverno attacca la Compagnia
      const tgt = S.colonies.filter(o => o.own === foe).map(o => [o, dist(o.c, o.r, u.c, u.r)] as const).filter(x => x[1] <= 30).sort((a, b) => a[1] - b[1])[0];
      if (tgt) {
        u.raid = 1; if (aiGo(u, tgt[0].c, tgt[0].r)) return;
        if (defsHere > 1 && Math.random() < .06) {
          const o = S.colonies.filter(x => x.own === foe).sort((a, b) => dist(a.c, a.r, u.c, u.r) - dist(b.c, b.r, u.c, u.r))[0];
          u.voyage = { col: o.id, eta: S.turn + 2 + Math.ceil(dist(o.c, o.r, u.c, u.r) / 6) }; u.aboard = -1; u.path = null; return;
        }
      }
    }
    u.raid = 0;
    if (!home || home.own !== f) { const o = nearestOwn(u, f); if (o) aiGo(u, o.c, o.r); }
    return;
  }
  if (f === 'c' || aiSpecialistUnit(u, f)) return;
  const here = colonyAt(u.c, u.r);
  if (here && here.own === f) { const j = bestJob(here, u); if (j) { u.inColony = here.id; u.job = j; } return; }
  const o = nearestOwn(u, f);
  if (o) { aiGo(u, o.c, o.r); if (u.c === o.c && u.r === o.r) joinColony(u, o); }
}
/** Il turno di una compagnia guidata dal computer: colonie, unità, espansione, reclutamento. */
function runCompany(f: Company, F: Faction, trade = false) {
  const cols = S.colonies.filter(o => o.own === f);
  for (const col of cols) aiColony(col, F, trade);
  for (const u of S.units.filter(x => x.own === f && !x.inColony && !x.mission && !x.aboard)) {
    u.mp = maxMP(u);
    if (u.type === 'nave') { if (u.dmg) continue; if (shipKind(u) === 'vascello') aiWarship(u, f, F); else if (shipDef(u).emporio && !u.stuck) aiShip(u, f, F); }
    else aiUnit(u, f, F);
  }
  if (cols.length && cols.length < 4 && !S.units.some(u => u.own === f && (u.settler || u.task))) {
    // si espande solo da una colonia abbastanza grande e con cibo in avanzo
    const src = cols.find(o => colWorkers(o).length >= 5 && calcColony(o).net.cibo >= 1);
    if (src) {
      const site = aiSite(src, f);
      if (site) { const w = colWorkers(src).find(u => !u.skill) || colWorkers(src)[0]; w.inColony = 0; w.job = null; w.settler = site; }
    }
  }
  if (cols.length && !hasShip(f) && F.gold >= 380 && Math.random() < .3) {
    // le reclute vanno alla colonia più piccola, così le nuove crescono
    const o = cols.slice().sort((x, y) => colWorkers(x).length - colWorkers(y).length)[0];
    const u = addUnit('colono', o.c, o.r, Math.random() < .3 ? HIRE_KEYS[Math.floor(Math.random() * HIRE_KEYS.length)] : null, f);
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
// ======================= LA SPEDIZIONE PUNITIVA DELLA COMPAGNIA =======================
const CF: Faction = { gold: 0, auto: 0, rel: 0, war: 1 };
const ORD = ['prima', 'seconda', 'terza', 'quarta', 'quinta'];
/** La colonia che la Compagnia vuole riprendere: la più popolosa. */
const mainTarget = () => S.colonies.filter(o => o.own === 'p').sort((a, b) => colWorkers(b).length - colWorkers(a).length)[0];
function launchWave(i: number, last: boolean) {
  const tgt = mainTarget(); if (!tgt) return;
  const D = S.diff ?? 1, [ex, ey] = S.emporio;
  const ships = D === 0 && i > 0 ? 0 : last && D === 2 ? 2 : 1;
  const water = nbrs(ex, ey).filter(([a, b]) => TERR[T(a, b).t].water);
  for (let k = 0; k < ships && water.length; k++) { const [a, b] = water[k % water.length]; const s = addUnit('nave', a, b, null, 'c', 'vascello'); s.mp = 0; }
  const n = 2 + i;
  for (let k = 0; k < n; k++) {
    const u = addUnit('colono', ex, ey, 'veterano', 'c'); u.armed = 1; u.raid = 1; u.mp = 0;
    if (i >= 1 && k % 2 === 0) u.mounted = 1;
    u.aboard = -1; u.voyage = { col: tgt.id, eta: S.turn + 3 + Math.ceil(dist(tgt.c, tgt.r, ex, ey) / 6) };
  }
  log('Dall’Emporio salpa la ' + (ORD[i] ?? (i + 1) + 'ª') + ' ondata della spedizione: ' + n + ' soldati' + (ships ? ' e ' + ships + (ships > 1 ? ' vascelli' : ' vascello') : '') + ', diretti a ' + tgt.name + '.', tgt.c, tgt.r);
}
/** I soldati in viaggio sbarcano accanto alla colonia bersaglio (o a un'altra delle vostre, se quella è caduta). */
function landTroops(u: Unit, landed: Set<number>) {
  if (S.turn < u.voyage!.eta) return;
  const first = C(u.voyage!.col);
  const order = [first, ...S.colonies.filter(o => o !== first)].filter((o): o is Colony => !!o && o.own === 'p');
  for (const o of order) {
    const spot = nbrs(o.c, o.r).find(([a, b]) => !TERR[T(a, b).t].water && T(a, b).t !== 'emporio' && !villageAt(a, b) && !foreignAt(a, b, 'c'));
    if (!spot) continue;
    u.voyage = null; u.aboard = 0; u.c = spot[0]; u.r = spot[1]; u.mp = 0; u.raid = 1; u.wait = 0;
    if (!landed.has(o.id)) { landed.add(o.id); log('Le truppe della Compagnia sbarcano vicino a ' + o.name + '!', spot[0], spot[1]); }
    return;
  }
}
/** Il turno della Compagnia in guerra: nuove ondate, sbarchi, assalti e cannonate. */
export function expeditionTurn() {
  const X = S.indep; if (!X) return;
  if (X.sent < X.waves && S.turn >= X.next) { launchWave(X.sent, X.sent === X.waves - 1); X.sent++; X.next = S.turn + WAVE_EVERY; }
  const landed = new Set<number>();
  for (const u of S.units.filter(x => x.own === 'c' && !x.inColony && !x.mission)) {
    if (!S.units.includes(u)) continue;
    // i soldati che hanno perso le armi si ritirano
    if (u.type === 'colono' && !u.armed && !u.voyage) { killUnit(u); continue; }
    if (u.voyage) { landTroops(u, landed); continue; }
    if (u.aboard) continue;
    u.mp = maxMP(u);
    if (u.type === 'nave') { if (!u.dmg) aiWarship(u, 'c', CF); continue; }
    const before = u.c * 1000 + u.r;
    aiUnit(u, 'c', CF);
    // bloccati lontano dalle vostre colonie (per esempio su un'altra isola): si reimbarcano
    const here = colonyAt(u.c, u.r), nearP = S.colonies.some(o => o.own === 'p' && dist(o.c, o.r, u.c, u.r) <= 1);
    if (S.units.includes(u) && !nearP && !(here && here.own === 'c') && before === u.c * 1000 + u.r) {
      u.wait = (u.wait || 0) + 1;
      const tgt = mainTarget();
      if (u.wait >= 3 && tgt) { u.wait = 0; u.aboard = -1; u.path = null; u.voyage = { col: tgt.id, eta: S.turn + 3 }; }
    }
  }
}

/** Il giocatore automatico che punta all'autogoverno si prepara: milizie in ogni colonia e palizzate. */
let botPrep = false;
export function botTurn(opt: { indep?: boolean } = {}) {
  botPrep = !!opt.indep && S.auto >= 120 && !S.indep;
  const mine = S.colonies.filter(o => o.own === 'p'), armed = S.units.filter(u => u.own === 'p' && u.armed).length;
  if (opt.indep && !indepBlock() && (armed >= mine.length * 2 || S.auto >= 330)) declareIndependence();
  // il giocatore automatico protesta contro gli aumenti finché la tensione è bassa, poi accetta
  const c = cmp();
  // chi punta all'autogoverno protesta sempre, per arrivare alla rottura
  if (c.offer) { if ((opt.indep || c.ten < 25) && canProtest()) protestTax(); else acceptTax(); }
  if (!opt.indep && c.ten >= 50 && S.gold >= tributeCost() + 300) payTribute();
  const F: Faction = { get gold() { return S.gold; }, set gold(v: number) { S.gold = v; }, auto: 0, rel: 100, war: S.indep ? 1 : 0 };
  runCompany('p', F, !S.indep);
}

// ======================= NAVE: COMMERCIO E RECLUTE =======================
/** Contatori per il banco di prova (non salvati). */
export const aiStats = { trips: 0, recruits: 0, students: 0, sold: 0, sAssi: 0, sMil: 0, sNeed: 0, sRec: 0, abs: 0, porti: 0, cantieri: 0, vascelli: 0, cannonate: 0, tCantiere: 0, tVascello: 0, tScuola: 0, tCollegio: 0, tMastri: 0, piloti: 0, capitani: 0, imbarchi: 0 };
/** Quanta merce tenere in colonia; il resto si vende. */
function keepOf(col: Colony, g: Good): number {
  switch (g) {
    case 'legno': return 40; case 'minerale': return 30; case 'fibra': return bldWorkers(col, 'tessitoria').length ? 1e9 : 30;
    case 'attrezzi': return col.b.molo && col.b.collegio ? 1e9 : 110; // porto, cantiere e vascelli ne vogliono molti case 'tessuti': return col.b.collegio && !col.b.accademia ? 50 : 0;
    case 'pellicce': return 0; default: return 1e9; // cibo, assi, cavalli non si vendono
  }
}
const SELLABLE: Good[] = ['tessuti', 'pellicce', 'attrezzi', 'fibra', 'minerale', 'legno'];
const shipsOf = (f: Company) => S.units.filter(u => u.own === f && u.type === 'nave' && shipDef(u).emporio && !u.stuck && !u.dmg);
export const hasShip = (f: Company) => shipsOf(f).length > 0;

/** Cosa serve alle colonie: la nave lo compra all'Emporio e lo porta alla colonia indicata. */
function needs(f: Company, ship: Unit): { col: Colony; g: Good; amt: number } | null {
  // solo colonie sulla costa che la nave raggiunge; quelle interne ricevono merci via terra (caravan)
  const cols = S.colonies.filter(o => o.own === f && ((ship.c === o.c && ship.r === o.r) || !!findPath(ship, o.c, o.r)));
  const noC = cols.find(o => !o.b.consiglio && colWorkers(o).length >= 2 && (o.store.assi || 0) < 50);
  if (noC) return { col: noC, g: 'assi', amt: 60 };
  const horses = cols.find(o => o.b.scuderia && (o.store.cavalli || 0) < 2);
  if (horses) return { col: horses, g: 'cavalli', amt: 20 };
  // attrezzi per il Collegio della colonia principale
  const school = cols.find(o => o.b.scuola && !o.b.collegio && colWorkers(o).length >= 5 && (o.store.attrezzi || 0) < 40);
  if (school) return { col: school, g: 'attrezzi', amt: 50 };
  // attrezzi per porto, cantiere e vascelli
  const yard = cols.find(o => {
    const want = !o.b.porto && hasMasters2(o) ? 40 : !o.b.cantiere_navale && o.b.porto ? 60 : o.b.cantiere_navale && !o.yard && wantsWarship(f) ? 100 : 0;
    return want && (o.store.attrezzi || 0) < want;
  });
  if (yard) return { col: yard, g: 'attrezzi', amt: 100 };
  // attrezzi per le milizie solo davanti a una minaccia vera
  const weak = cols.find(o => {
    const n = mapUnitsAt(o.c, o.r).filter(u => u.own === f && u.armed).length;
    return threatenedCol(o) && (o.store.attrezzi || 0) < 50 && (!n || (f !== 'p' && S.fac[f].war && n < 2));
  });
  if (weak) return { col: weak, g: 'attrezzi', amt: 50 };
  return null;
}
function aiShip(u: Unit, f: Company, F: Faction) {
  const cols = S.colonies.filter(o => o.own === f);
  if (!cols.length) return;
  u.cargo = u.cargo || {};
  const here = colonyAt(u.c, u.r);
  // di passaggio in un'altra colonia: prosegue verso quella a cui porta il carico
  if (here && here.own === f && u.dest && u.dest !== here.id && C(u.dest)?.own === f && u.path && u.path.length) { advance(u); return; }
  if (here && here.own === f) {
    u.dest = undefined;
    // scarica merci e passeggeri
    for (const g in u.cargo) { here.store[g as Good] = (here.store[g as Good] || 0) + (u.cargo[g as Good] || 0); }
    u.cargo = {};
    // il pilota o il capitano restano a bordo: guidano la nave
    for (const p of passengers(u)) if (!(p.skill && NAVIGATORS.includes(p.skill))) joinColony(p, here);
    // carica ciò che si può vendere
    let loaded = 0;
    for (const g of SELLABLE) {
      const ex = (here.store[g] || 0) - keepOf(here, g);
      const amt = Math.min(ex, roomFor(u, g));
      if (amt >= 30) { here.store[g] -= amt; u.cargo[g] = (u.cargo[g] || 0) + amt; loaded += amt; }
    }
    // parte con un carico sufficiente, dopo qualche turno d'attesa, o se c'è oro per reclute e necessità
    const total = Object.values(u.cargo).reduce((a, b) => a + (b || 0), 0);
    u.wait = (u.wait || 0) + 1;
    if (total >= 80 || (total > 0 && u.wait >= 8) || F.gold >= aiRecruitPrice(f) + 100 || (needs(f, u) && F.gold >= 200)) {
      u.wait = 0;
      u.path = findPath(u, S.emporio[0], S.emporio[1]);
      if (!u.path) { u.stuck = 1; return; }
      advance(u);
    }
    return;
  }
  if (isEmporio(u.c, u.r)) {
    aiStats.trips++;
    for (const g of Object.keys(u.cargo) as Good[]) aiStats.sold += aiSell(F, u, g);
    const need = needs(f, u);
    // prima le reclute (fanno crescere le colonie), tenendo da parte l'oro per ciò che serve
    const reserve = need ? 250 : 0;
    let n = 0;
    const expert = aiExpertWanted(f);
    if (expert && F.gold >= aiExpertPrice(f) + reserve && holdsUsed(u) < holdsOf(u) - 1) {
      F.gold -= aiExpertPrice(f); aiStats.sRec += aiExpertPrice(f); aiStats.recruits++; n++;
      const e = addUnit('colono', u.c, u.r, expert, f); e.aboard = u.id; e.mp = 0;
    }
    while (n < 3 && F.gold >= aiRecruitPrice(f) + reserve && holdsUsed(u) < holdsOf(u) - (need ? 1 : 0)) {
      const skill = Math.random() < .25 ? (['agricoltore', 'boscaiolo', 'falegname', 'pescatore'] as SkillKey[])[Math.floor(Math.random() * 4)] : null;
      if (!aiRecruit(F, u, skill)) break;
      n++; aiStats.recruits++; aiStats.sRec += aiRecruitPrice(f);
    }
    if (need) { const g0 = F.gold; aiBuy(F, u, need.g, need.amt); aiStats.sNeed += g0 - F.gold; (aiStats as Record<string, number>)['n_' + need.g] = ((aiStats as Record<string, number>)['n_' + need.g] || 0) + g0 - F.gold; u.dest = need.col.id; }
    // si torna alla colonia che ha chiesto merce, o alla più piccola raggiungibile
    const order = cols.slice().sort((a, b) => (a.id === u.dest ? -1 : b.id === u.dest ? 1 : colWorkers(a).length - colWorkers(b).length));
    u.dest = undefined;
    for (const o of order) { const p = findPath(u, o.c, o.r); if (p) { u.path = p; u.dest = o.id; break; } }
    if (u.path) advance(u);
    return;
  }
  if (!u.path) {
    const home = cols.map(o => [o, findPath(u, o.c, o.r)] as const).find(x => x[1]);
    if (home) u.path = home[1];
  }
  if (u.path) advance(u);
}

const aiExpertPrice = (f: Company) => f === 'p' ? expertPrice() : 550;
/** Lo specialista che conviene assoldare all'Emporio: un missionario per un villaggio inquieto, un esploratore per le rovine. */
function aiExpertWanted(f: Company): SkillKey | null {
  const mine = S.units.filter(x => x.own === f), cols = S.colonies.filter(o => o.own === f);
  if (!mine.some(x => x.skill === 'missionario') && S.villages.some(v => !v.mission && ((v.ten[f] || 0) > 15 || S.turn > 60) && cols.some(o => dist(o.c, o.r, v.c, v.r) <= 8))) return 'missionario';
  if (!mine.some(x => x.skill === 'esploratore') && S.turn < 150 && S.map.filter(t => t.ruin).length >= 3) return 'esploratore';
  return null;
}
// ======================= CANTIERE NAVALE E VASCELLI =======================
const hasMasters2 = (col: Colony) => ['maestro_ascia', 'mastro_fabbro'].every(k => colWorkers(col).some(u => u.skill === k));
const warships = (f: Company) => S.units.filter(u => u.own === f && u.type === 'nave' && shipKind(u) === 'vascello').length
  + S.colonies.filter(o => o.own === f && o.yard?.k === 'vascello').length;
/** Una compagnia arma vascelli quando è in guerra, o quando i rapporti si guastano o la partita si allunga. */
function wantsWarship(f: Company) {
  if (f === 'p') return false;
  const F = S.fac[f];
  return warships(f) < (F.war ? 2 : F.rel < 40 || S.turn > 120 ? 1 : 0);
}
function aiYard(col: Colony, F: Faction) {
  void F;
  const f = col.own as Company, navy = f === 'p' ? 0 : DIFF[S.diff ?? 1].navy;
  // la casa madre sostiene il programma navale della colonia che ha i due mastri
  const coastal = nbrs(col.c, col.r).some(([a, b]) => T(a, b).owner === col.id && TERR[T(a, b).t].water);
  if (navy && coastal && hasMasters2(col) && (!col.b.cantiere_navale || wantsWarship(f) || col.yard)) {
    col.store.assi = (col.store.assi || 0) + Math.round(6 * navy);
    col.store.attrezzi = (col.store.attrezzi || 0) + Math.round(5 * navy);
  }
  // e poi l'Accademia, per i capitani dei vascelli
  if (navy && col.b.cantiere_navale && col.b.collegio && !col.b.accademia && warships(f) > 0) {
    col.store.assi = (col.store.assi || 0) + Math.round(3 * navy);
    col.store.attrezzi = (col.store.attrezzi || 0) + Math.round(2 * navy);
    col.store.tessuti = (col.store.tessuti || 0) + Math.round(2 * navy);
  }
  if (!navy && f !== 'p') return;
  if (!col.b.cantiere_navale || col.yard || !wantsWarship(f)) return;
  if (!orderShip(col, 'vascello')) {
    aiStats.vascelli++; if (!aiStats.tVascello) aiStats.tVascello = S.turn;
    if (T(col.c, col.r).seen) log('Nel cantiere di ' + col.name + ' (' + FACT[f].n + ') si impostano le ordinate di un vascello.', col.c, col.r);
  }
}
/**
 * Il vascello dell'IA: in pace resta in porto; in guerra caccia le vostre navi e bombarda le colonie sulla costa,
 * se le probabilità sono buone. Danneggiato, ripara da solo nel porto.
 */
function aiWarship(u: Unit, f: Company | 'c', F: Faction) {
  const home = S.colonies.filter(o => o.own === f && hasDock(o)).sort((a, b) => dist(a.c, a.r, u.c, u.r) - dist(b.c, b.r, u.c, u.r))[0];
  if (!F.war) { if (home && (u.c !== home.c || u.r !== home.r)) aiGo(u, home.c, home.r); return; }
  type Tgt = { c: number; r: number; d: number };
  const tg: Tgt[] = [];
  for (const s of S.units) if (s.type === 'nave' && s.own === 'p' && !s.aboard && !colonyAt(s.c, s.r) && !isEmporio(s.c, s.r)) tg.push({ c: s.c, r: s.r, d: dist(s.c, s.r, u.c, u.r) });
  for (const o of S.colonies) if (o.own === 'p' && nbrs(o.c, o.r).some(([a, b]) => TERR[T(a, b).t].water)) tg.push({ c: o.c, r: o.r, d: dist(o.c, o.r, u.c, u.r) + 2 });
  for (const t of tg.filter(x => x.d <= 18).sort((a, b) => a.d - b.d)) {
    const fa = navalTarget(u, t.c, t.r);
    if (!fa || odds(u, fa) < .45) continue;
    const attack = () => { aiStats.cannonate++; resolveAttack(u, fa); };
    if (dist(u.c, u.r, t.c, t.r) === 1) { attack(); return; }
    if (fa.k === 'ship') { u.path = findPath(u, t.c, t.r); if (u.path) { advance(u); if (u.mp <= 0 || !u.path) return; } continue; }
    // verso una casella d'acqua accanto alla colonia, poi il bombardamento
    const spot = nbrs(t.c, t.r).map(([a, b]) => ({ a, b, p: findPath(u, a, b) })).filter(x => x.p).sort((x, y) => x.p!.length - y.p!.length)[0];
    if (!spot) continue;
    u.path = spot.p; advance(u);
    if (u.mp > 0 && dist(u.c, u.r, t.c, t.r) === 1) attack();
    return;
  }
  if (home && (u.c !== home.c || u.r !== home.r)) aiGo(u, home.c, home.r);
}

// ======================= SCUOLA, SPECIALISTI, CAVALLI =======================
const isStudent = (u: Unit) => !!u.course && !!u.job && u.job.k === 'b' && u.job.b === 'scuola';
function threatenedCol(col: Colony) {
  const f = col.own as Company;
  return (f !== 'p' && !!S.fac[f].war) || (f === 'p' && (!!S.indep || botPrep)) || S.villages.some(v => dist(v.c, v.r, col.c, col.r) <= 5 && (v.ten[f] || 0) > 45);
}
/** Sceglie il corso utile per questo colono, o null se conviene che resti al suo lavoro. */
function chooseCourse(col: Colony, u: Unit, cs: SkillKey[]): SkillKey | null {
  const f = col.own as Company, r = calcColony(col), mine = S.units.filter(x => x.own === f);
  // la colonia principale forma un falegname e un fabbro, poi al Collegio li fa diventare mastri
  const capital = S.colonies.filter(o => o.own === f).sort((a, b) => colWorkers(b).length - colWorkers(a).length)[0] === col;
  const coastal = nbrs(col.c, col.r).some(([a, b]) => T(a, b).owner === col.id && TERR[T(a, b).t].water);
  const has = (k: SkillKey) => colWorkers(col).some(x => x.skill === k || x.course?.to === k);
  if (capital && coastal && u.skill === 'falegname' && cs.includes('maestro_ascia') && !has('maestro_ascia')) return 'maestro_ascia';
  if (capital && coastal && u.skill === 'fabbro' && cs.includes('mastro_fabbro') && !has('mastro_fabbro')) return 'mastro_fabbro';
  if (!u.skill) {
    if (r.net.cibo < 3 && cs.includes('agricoltore')) return 'agricoltore';
    if (capital && coastal && col.b.collegio && !has('fabbro') && !has('mastro_fabbro') && cs.includes('fabbro')) return 'fabbro';
    // un pescatore da mandare poi al Collegio, se mancano navigatori
    if (capital && coastal && col.b.molo && col.b.collegio && navNeeds(f).pilots > 0 && !has('pescatore') && !has('pilota') && cs.includes('pescatore')) return 'pescatore';
    if (capital && coastal && col.b.collegio && !has('falegname') && !has('maestro_ascia') && cs.includes('falegname')) return 'falegname';
    // un falegname o due bastano; poi chi taglia il legname o estrae il minerale che serve alle botteghe
    const n = (k: SkillKey) => colWorkers(col).filter(x => x.skill === k || x.course?.to === k).length;
    if (bldWorkers(col, 'falegnameria').length && n('falegname') < 2 && cs.includes('falegname')) return 'falegname';
    if (n('boscaiolo') < 2 && cs.includes('boscaiolo')) return 'boscaiolo';
    if (n('minatore') < 1 && cs.includes('minatore') && nbrs(col.c, col.r).some(([a, b]) => T(a, b).owner === col.id && (tileYield(T(a, b), 'minerale') || 0) >= 2)) return 'minatore';
    if (n('fabbro') < 1 && cs.includes('fabbro')) return 'fabbro';
    return cs.includes('boscaiolo') ? 'boscaiolo' : cs[0];
  }
  // la carriera di mare: un navigatore per ogni nave, un capitano per ogni vascello
  const nav = navNeeds(f);
  if (u.skill === 'pescatore' && cs.includes('pilota') && nav.pilots > 0) return 'pilota';
  if (u.skill === 'pilota' && cs.includes('capitano') && nav.captains > 0) return 'capitano';
  if (u.skill === 'agricoltore' && cs.includes('agronomo') && nbrs(col.c, col.r).some(([a, b]) => T(a, b).owner === col.id && T(a, b).t === 'palude')) return 'agronomo';
  if (u.skill === 'agricoltore' || u.skill === 'pescatore') return null; // chi sfama la colonia resta al suo posto
  if (cs.includes('missionario') && !mine.some(x => x.skill === 'missionario')
    && S.villages.some(v => !v.mission && dist(v.c, v.r, col.c, col.r) <= 8 && (v.ten[f] || 0) > 30)) return 'missionario';
  if (cs.includes('oratore') && col.b.consiglio && colWorkers(col).filter(x => x.skill === 'oratore').length < 2) return 'oratore';
  if (cs.includes('veterano') && threatenedCol(col) && mine.filter(x => x.skill === 'veterano').length < 2) return 'veterano';
  if (cs.includes('esploratore') && !mine.some(x => x.skill === 'esploratore') && S.map.some(t => t.ruin)) return 'esploratore';
  return null;
}
function aiSchool(col: Colony) {
  if (!schoolLevel(col)) return;
  const ws = colWorkers(col), students = ws.filter(isStudent);
  if (students.length >= (ws.length >= 10 || col.b.collegio ? 2 : 1) || ws.length < (col.b.collegio ? 4 : 5)) return;
  // prima chi può diventare mastro, poi chi non ha un mestiere, poi gli altri esperti
  const nav = navNeeds(col.own as Company);
  const rank = (u: Unit) => col.b.collegio && (u.skill === 'falegname' || u.skill === 'fabbro') ? -1
    : col.b.collegio && u.skill === 'pescatore' && nav.pilots > 0 ? -1 : col.b.accademia && u.skill === 'pilota' && nav.captains > 0 ? -1 : u.skill ? 1 : 0;
  for (const u of ws.slice().sort((a, b) => rank(a) - rank(b))) {
    if (isStudent(u)) continue;
    const cs = coursesFor(col, u).map(c => c.to);
    if (!cs.length) continue;
    const to = chooseCourse(col, u, cs);
    if (!to) continue;
    u.job = { k: 'b', b: 'scuola' };
    setCourse(col, u, to); aiStats.students++;
    if (to === 'pilota') aiStats.piloti++; if (to === 'capitano') aiStats.capitani++;
    return;
  }
}
/** Gli specialisti escono dalla colonia per il loro compito; le milizie montano a cavallo se ci sono cavalli. */
function aiSpecialists(col: Colony) {
  const f = col.own as Company;
  for (const u of colWorkers(col)) {
    if (isStudent(u)) continue;
    const goMission = u.skill === 'missionario' && S.villages.some(v => !v.mission && dist(v.c, v.r, col.c, col.r) <= 12);
    const goExplore = u.skill === 'esploratore' && S.map.some(t => t.ruin) && !S.units.some(x => x.own === f && x.skill === 'esploratore' && !x.inColony);
    if ((goMission || goExplore) && colWorkers(col).length > 2) {
      u.inColony = 0; u.job = null; u.c = col.c; u.r = col.r; u.mp = 0;
      if ((col.store.cavalli || 0) >= HORSES_PER_RIDER + 4) mountUnit(u);
    }
  }
  for (const u of mapUnitsAt(col.c, col.r)) if (u.own === f && u.armed && !u.mounted && (col.store.cavalli || 0) >= HORSES_PER_RIDER + 4) mountUnit(u);
  aiBoardNavigators(col);
}
/** Quanti piloti e capitani mancano alla compagnia: uno per nave, un capitano per ogni vascello (studenti compresi). */
function navNeeds(f: Company) {
  const ships = S.units.filter(u => u.own === f && u.type === 'nave'), mine = S.units.filter(u => u.own === f);
  const count = (k: SkillKey) => mine.filter(u => u.skill === k || u.course?.to === k).length;
  const warships = ships.filter(s => shipKind(s) === 'vascello').length;
  const captains = warships - count('capitano');
  // per un capitano serve un pilota in più, che resti in colonia a studiare all'Accademia
  return { pilots: ships.length + Math.max(0, captains) - count('pilota') - count('capitano'), captains };
}
/** In porto, piloti e capitani della colonia salgono sulle navi che non ne hanno; il capitano preferisce il vascello. */
function aiBoardNavigators(col: Colony) {
  const f = col.own as Company;
  const ships = S.units.filter(s => s.own === f && s.type === 'nave' && s.c === col.c && s.r === col.r && !s.dmg)
    .sort((a, b) => (shipKind(b) === 'vascello' ? 1 : 0) - (shipKind(a) === 'vascello' ? 1 : 0));
  for (const s of ships) {
    const cur = navigatorOf(s), war = shipKind(s) === 'vascello';
    if (cur && (cur.skill === 'capitano' || !war)) continue;
    const ws = colWorkers(col).filter(u => !isStudent(u));
    const pick = ws.find(u => u.skill === 'capitano' && (war || !ships.some(x => shipKind(x) === 'vascello' && !navigatorOf(x)))) ?? (cur ? undefined : ws.find(u => u.skill === 'pilota'));
    if (!pick || ws.length <= 2 || boardBlock(pick, s) && !(cur && holdsUsed(s) >= holdsOf(s))) continue;
    // il capitano dà il cambio al pilota, che torna al lavoro in colonia
    if (cur) joinColony(cur, col);
    pick.inColony = 0; pick.job = null; pick.course = null; pick.aboard = s.id; pick.c = s.c; pick.r = s.r; pick.mp = 0;
    aiStats.imbarchi++;
  }
}
function aiSpecialistUnit(u: Unit, f: Company): boolean {
  if (u.skill === 'missionario' && !u.armed) {
    const v = S.villages.filter(x => !x.mission).sort((a, b) => ((b.ten[f] || 0) - dist(b.c, b.r, u.c, u.r) * 3) - ((a.ten[f] || 0) - dist(a.c, a.r, u.c, u.r) * 3))[0];
    if (v && aiGo(u, v.c, v.r)) return true;
  }
  if (u.skill === 'esploratore' && !u.armed) {
    let best: [number, number] | null = null, bd = 1e9;
    for (let i = 0; i < S.map.length; i++) if (S.map[i].ruin) { const c = i % W, r = (i / W) | 0, d = dist(c, r, u.c, u.r); if (d < bd && d <= 25) { bd = d; best = [c, r]; } }
    if (best && aiGo(u, best[0], best[1])) return true;
  }
  return false;
}
