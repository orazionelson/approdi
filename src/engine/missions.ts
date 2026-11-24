// Esplorazione e missioni: esperti che insegnano nei villaggi, tesori dimenticati.
import { W, H, TERR, SKILL, GN, FACT } from './data';
import type { Company } from './data';
import { nbrs, dist, inb, idx, type Pt } from './hex';
import { S, T, colonyAt, villageAt, log, unitName, revealRadius, killUnit, type Unit, type Village } from './state';
import { emit } from './events';

export const TEACH_TURNS = 3;
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));

/** Esploratori e unità a cavallo trattano meglio con i villaggi e trovano di più nelle rovine. */
export const isScout = (u: Unit) => u.skill === 'esploratore' || !!u.mounted;
/** Può insegnare chi ha un mestiere da insegnare (non l'esploratore). */
export const canTeach = (u: Unit, v: Village) => u.own === 'p' && u.type === 'colono' && !!u.skill && !['esploratore', 'veterano', 'missionario'].includes(u.skill) && !u.armed && !v.taught;
/** Un missionario fonda una missione in un villaggio che non ne ha ancora una. */
export const canFoundMission = (u: Unit, v: Village) => u.own !== 'n' && u.skill === 'missionario' && !u.armed && !v.mission;
/** Chi ha la missione nel villaggio (i salvataggi vecchi hanno solo missioni del giocatore). */
export const missionOwner = (v: Village): Company | null => v.mission ? (v.missionBy ?? 'p') : null;
export function foundMission(u: Unit, v: Village) {
  const f = u.own as Company;
  v.mission = 1; v.missionBy = f; v.ten[f] = Math.max(0, (v.ten[f] || 0) - 30);
  if (f === 'p') { v.visited = 1; log('Il missionario fonda una missione al villaggio di ' + v.name + ': da ora i rapporti resteranno distesi.', v.c, v.r); }
  else if (T(v.c, v.r).seen) log(FACT[f].n + ' fonda una missione al villaggio di ' + v.name + '.', v.c, v.r);
  killUnit(u);
}

/** Nasconde un tesoro su una casella di terra libera, a distanza media dal punto di partenza. */
export function placeTreasure(c: number, r: number, value: number): Pt | null {
  const cands: Pt[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = T(x, y), d = dist(c, r, x, y);
    if (d < 4 || d > 10 || TERR[t.t].water || t.t === 'emporio' || t.ruin || t.treasure || villageAt(x, y) || colonyAt(x, y)) continue;
    cands.push([x, y]);
  }
  if (!cands.length) return null;
  // meglio le terre ancora inesplorate: la mappa deve portare da qualche parte di nuovo
  const unseen = cands.filter(([x, y]) => !T(x, y).seen);
  const [x, y] = (unseen.length > 3 ? unseen : cands)[Math.floor(Math.random() * (unseen.length > 3 ? unseen : cands).length)];
  T(x, y).treasure = value;
  revealRadius(x, y, 1);
  return [x, y];
}

export function startTeaching(u: Unit, v: Village) {
  u.mission = { v: v.name, until: S.turn + TEACH_TURNS };
  u.c = v.c; u.r = v.r; u.path = null; u.mp = 0; u.aboard = 0; u.sentry = 0;
  v.visited = 1;
  log(unitName(u) + ' resta al villaggio di ' + v.name + ' a insegnare il suo mestiere per ' + TEACH_TURNS + ' turni.', v.c, v.r);
}

/** Chiude le missioni finite: il maestro torna e il villaggio ricambia. */
export function finishMissions() {
  for (const u of S.units.filter(x => x.mission && S.turn >= x.mission.until)) {
    const v = S.villages.find(x => x.name === u.mission!.v);
    u.mission = null;
    if (!v) continue; // villaggio distrutto: il colono resta dov'era
    v.taught = 1;
    v.ten.p = Math.max(0, v.ten.p - 35);
    const spot = nbrs(v.c, v.r).find(([a, b]) => !TERR[T(a, b).t].water && T(a, b).t !== 'emporio' && !villageAt(a, b) && !(colonyAt(a, b) && colonyAt(a, b)!.own !== 'p'));
    if (spot) { u.c = spot[0]; u.r = spot[1]; }
    u.mp = 0;
    const craft = u.skill ? SKILL[u.skill].n.toLowerCase() : 'colono';
    const x = Math.random();
    let gift: string;
    if (x < .35) { const g = rnd(12, 30) * 10; S.gold += g; gift = g + ' monete'; }
    else if (x < .65) {
      const amt = rnd(6, 12) * 10, col = nearestColony(v.c, v.r);
      if (col) { col.store.pellicce = (col.store.pellicce || 0) + amt; gift = amt + ' ' + GN.pellicce.toLowerCase() + ', portate a ' + col.name; }
      else { const g = amt * 3; S.gold += g; gift = g + ' monete'; }
    } else {
      const p = placeTreasure(v.c, v.r, rnd(30, 70) * 10);
      if (p) {
        log('Il ' + craft + ' torna da ' + v.name + ' con una mappa: indica un tesoro dimenticato, segnato qui.', p[0], p[1]);
        emit({ type: 'treasureMap', c: p[0], r: p[1] });
        continue;
      }
      const g = rnd(12, 30) * 10; S.gold += g; gift = g + ' monete';
    }
    log('Il ' + craft + ' torna da ' + v.name + ': il villaggio, grato per ciò che ha imparato, vi dona ' + gift + '.', u.c, u.r);
  }
}
function nearestColony(c: number, r: number) {
  let best = null as ReturnType<typeof colonyAt> | null, bd = 1e9;
  for (const o of S.colonies) if (o.own === 'p') { const d = dist(o.c, o.r, c, r); if (d < bd) { bd = d; best = o; } }
  return best;
}

/** Un colono che entra su una casella con un tesoro lo raccoglie. */
export function collectTreasure(u: Unit) {
  const t = T(u.c, u.r);
  if (!t.treasure || u.own !== 'p' || u.type !== 'colono') return;
  const g = t.treasure; t.treasure = 0; S.gold += g;
  log('Ritrovato un tesoro dimenticato: ' + g + ' monete!', u.c, u.r);
}

/** Rovine: l'esploratore e chi va a cavallo trovano sempre qualcosa, e di più. */
export function ruinOutcome(u: Unit) {
  const scout = isScout(u), x = Math.random();
  if (x < (scout ? .45 : .4)) {
    const g = Math.round((6 + Math.floor(Math.random() * 20)) * 10 * (scout ? 1.5 : 1));
    S.gold += g; return 'Tra le rovine di un vecchio avamposto si trovano ' + g + ' monete.';
  }
  if (x < (scout ? .6 : .6)) return 'naufraghi';
  if (x < (scout ? .8 : .8)) { revealRadius(u.c, u.r, scout ? 7 : 5); return 'Su una mappa incisa nella pietra sono segnate le terre vicine.'; }
  if (scout) { const p = placeTreasure(u.c, u.r, rnd(30, 70) * 10); if (p) return 'Tra le rovine c’è la mappa di un tesoro dimenticato.'; }
  return 'Le rovine sono vuote: qualcuno è passato prima di voi.';
}
export const treasureAt = (c: number, r: number) => inb(c, r) ? S.map[idx(c, r)].treasure || 0 : 0;

// ======================= BONIFICHE E DESERTI =======================
export const DRAIN_TURNS = 4;
export function canDrain(u: Unit): string | null {
  if (u.skill !== 'agronomo') return 'Solo un agronomo sa bonificare una palude.';
  if (u.inColony || u.aboard || u.task) return 'Serve un agronomo a terra.';
  if (T(u.c, u.r).t !== 'palude') return 'Qui non c’è una palude.';
  if (u.mp <= 0) return 'Movimento esaurito: potrai iniziare il prossimo turno.';
  return null;
}
export function startDrain(u: Unit): string | null {
  const why = canDrain(u); if (why) return why;
  u.drain = DRAIN_TURNS; u.mp = 0; u.path = null; u.sentry = 0;
  log('L’agronomo comincia a scavare canali di scolo: la palude sarà bonificata tra ' + DRAIN_TURNS + ' turni.', u.c, u.r);
  return null;
}
/** A fine turno le bonifiche avanzano; finita la bonifica la palude diventa prateria. */
export function drainTurn() {
  for (const u of S.units.filter(x => x.drain)) {
    if (T(u.c, u.r).t !== 'palude' || u.inColony || u.aboard) { u.drain = null; continue; }
    u.drain!--;
    if (u.drain! > 0) continue;
    u.drain = null;
    T(u.c, u.r).t = 'prateria';
    if (u.own === 'p') log('Bonifica finita: la palude è diventata una fertile prateria.', u.c, u.r);
  }
}
/** Chi attraversa un deserto per la prima volta può trovare qualcosa sotto la sabbia. */
export function searchDesert(u: Unit) {
  const t = T(u.c, u.r);
  if (t.t !== 'deserto' || t.searched || u.own !== 'p' || u.type !== 'colono') return;
  t.searched = 1;
  if (Math.random() >= (isScout(u) ? .25 : .12)) return;
  const g = rnd(15, 40) * 10; S.gold += g;
  log('Ritrovato un tesoro sepolto nella sabbia: ' + g + ' monete!', u.c, u.r);
}
