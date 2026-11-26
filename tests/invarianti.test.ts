// Test a invarianti: partite con azioni casuali del giocatore, mescolate al giocatore automatico.
// Dopo ogni azione e a ogni fine turno si controlla che lo stato resti coerente.
// Il caso è riproducibile: ogni partita usa un generatore con seme al posto di Math.random,
// quindi un errore si rigioca identico con lo stesso seme.
//
//   npm test                                   poche partite brevi (anche nel controllo automatico su GitHub)
//   FUZZ_N=60 FUZZ_TURNS=250 npx vitest run tests/invarianti.test.ts    giro lungo
//   FUZZ_SEED=1234 FUZZ_DIFF=1 npx vitest run tests/invarianti.test.ts  rigioca una sola partita
declare const process: { env: Record<string, string | undefined>; stdout: { write(s: string): void } };
import { describe, it, expect, afterAll } from 'vitest';
import { W, H, TERR, GOODS, BLD, BUILDING_KEYS, SHIP_KEYS, RIVALS, HIRE_KEYS, type Good, type BuildingKey } from '../src/engine/data';
import { inb, nbrs } from '../src/engine/hex';
import { S, T, C, U, colWorkers, passengers, holdsUsed, holdsOf, shipDef, isEmporio, colonyAt, cmp } from '../src/engine/state';
import { newGame, endTurn, serialize, deserialize } from '../src/engine/game';
import {
  assignJob, build, armUnit, disarmUnit, mountUnit, dismountUnit, loadCargo, unloadCargo, boardShip, leaveColony,
  startFounding, canFound, orderShip, joinColony,
} from '../src/engine/colony';
import { coursesFor, setCourse } from '../src/engine/school';
import { sell, buy, recruit } from '../src/engine/market';
import { declareWar, makePeace, giftVillage, resolveAttack } from '../src/engine/combat';
import { acceptTax, protestTax, payTribute, declareIndependence, indepBlock } from '../src/engine/company';
import { orderMove } from '../src/engine/movement';
import { startDrain } from '../src/engine/missions';
import { botTurn } from '../src/engine/ai';
import { landBot } from './aiuti';
import { advise } from '../src/ui/advisor';

/** Generatore pseudo-casuale con seme (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ======================= INVARIANTI =======================
/** Nessun numero non finito in tutto lo stato. */
function finiteEverywhere(o: unknown, path: string, out: string[]) {
  if (typeof o === 'number') { if (!Number.isFinite(o)) out.push(path + ' = ' + o); return; }
  if (!o || typeof o !== 'object') return;
  if (out.length > 5) return;
  if (Array.isArray(o)) { o.forEach((v, i) => finiteEverywhere(v, path + '[' + i + ']', out)); return; }
  for (const [k, v] of Object.entries(o)) finiteEverywhere(v, path + '.' + k, out);
}
function check(where: string) {
  const bad: string[] = [];
  const err = (m: string) => { if (bad.length < 12) bad.push(m); };
  finiteEverywhere(S, 'S', bad);
  if (S.gold < 0) err('oro del giocatore negativo: ' + S.gold);
  for (const f of RIVALS) if (S.fac[f].gold < -1e-6) err('oro di ' + f + ' negativo: ' + S.fac[f].gold);
  const c = cmp();
  if (c.ten < 0 || c.ten > 100) err('tensione fuori scala: ' + c.ten);
  if (S.taxBase > 35) err('decima oltre lo statuto: ' + S.taxBase);
  const ids = new Set<number>();
  for (const u of S.units) {
    const n = '#' + u.id + ' ' + u.type + ' di ' + u.own;
    if (ids.has(u.id)) err('id ripetuto ' + n); ids.add(u.id);
    if (u.id >= S.nextId) err('id oltre nextId ' + n);
    if (!inb(u.c, u.r)) { err(n + ' fuori mappa'); continue; }
    if (u.mp < 0) err(n + ' movimento negativo');
    const t = T(u.c, u.r), water = !!TERR[t.t].water;
    if (u.inColony) {
      const o = C(u.inColony);
      if (!o) { err(n + ' lavora in una colonia che non esiste'); continue; }
      if (o.own !== u.own) err(n + ' lavora in una colonia di ' + o.own);
      if (o.c !== u.c || o.r !== u.r) err(n + ' in colonia ma su un\'altra casella');
      if (u.aboard) err(n + ' in colonia e a bordo');
      const j = u.job;
      if (!j) err(n + ' in colonia senza lavoro');
      else if (j.k === 'b') { if (!o.b[j.b]) err(n + ' lavora in ' + j.b + ' che non c\'è'); }
      else {
        const jt = T(j.c, j.r);
        if (jt.owner !== o.id) err(n + ' lavora una casella non della colonia');
        if (TERR[jt.t].water && !o.b.molo) err(n + ' pesca senza molo');
      }
      continue;
    }
    if (u.aboard > 0) {
      const s = U(u.aboard);
      if (!s || s.type !== 'nave') err(n + ' a bordo di una nave che non esiste');
      else { if (s.own !== u.own) err(n + ' a bordo di una nave di ' + s.own); if (s.c !== u.c || s.r !== u.r) err(n + ' a bordo ma non sulla casella della nave'); }
      continue;
    }
    if (u.aboard === -1) { if (!u.voyage) err(n + ' in viaggio senza destinazione'); continue; }
    if (u.mission) continue;
    if (u.type === 'nave') {
      if (!water && !colonyAt(u.c, u.r) && !isEmporio(u.c, u.r)) err(n + ' nave sulla terra');
      const col = colonyAt(u.c, u.r);
      if (col && col.own !== u.own) err(n + ' nave nella colonia di ' + col.own);
      if (holdsUsed(u) > holdsOf(u)) err(n + ' stive oltre il limite: ' + holdsUsed(u) + '/' + holdsOf(u));
      for (const [g, a] of Object.entries(u.cargo || {})) { if ((a || 0) < 0) err(n + ' carico negativo di ' + g); if (!GOODS.includes(g as Good)) err(n + ' merce sconosciuta ' + g); }
      if (!shipDef(u).goods && Object.values(u.cargo || {}).some(a => (a || 0) > 0)) err(n + ' vascello con merci a bordo');
    } else if (water) err(n + ' a terra in mezzo al mare');
    if (t.t === 'emporio' && u.type !== 'nave') err(n + ' a terra sull\'Emporio');
  }
  const worked = new Map<string, number>(), seen = new Set<string>();
  for (const o of S.colonies) {
    const key = o.c + ',' + o.r;
    if (seen.has(key)) err('due colonie sulla stessa casella ' + key); seen.add(key);
    if (T(o.c, o.r).owner !== o.id) err(o.name + ': la casella della colonia non è sua');
    for (const g of GOODS) if ((o.store[g] || 0) < 0) err(o.name + ': scorta negativa di ' + g + ' (' + o.store[g] + ')');
    for (const k of Object.keys(o.b) as BuildingKey[]) { const req = BLD[k]?.requires; if (!BLD[k]) err(o.name + ': edificio sconosciuto ' + k); else if (req && !o.b[req]) err(o.name + ': ' + k + ' senza ' + req); }
    const ws = colWorkers(o);
    for (const k of BUILDING_KEYS) if (ws.filter(u => u.job?.k === 'b' && u.job.b === k).length > 3) err(o.name + ': più di 3 coloni in ' + k);
    for (const u of ws) if (u.job?.k === 't') { const tk = u.job.c + ',' + u.job.r; if (worked.has(tk)) err('casella ' + tk + ' lavorata da due coloni'); worked.set(tk, u.id); }
    if (o.yard && (!o.b.cantiere_navale || o.yard.left < 0)) err(o.name + ': scalo incoerente');
  }
  for (const v of S.villages) for (const [f, x] of Object.entries(v.ten)) if (x < 0 || x > 100) err('villaggio ' + v.name + ' tensione ' + f + ' = ' + x);
  if (bad.length) throw new Error('[' + where + '] stato incoerente:\n  ' + bad.join('\n  '));
}

// ======================= AZIONI CASUALI =======================
function play(R: () => number, actions: number) {
  const pick = <X>(a: X[]): X | undefined => a.length ? a[Math.floor(R() * a.length)] : undefined;
  const mine = () => S.units.filter(u => u.own === 'p');
  const cols = () => S.colonies.filter(o => o.own === 'p');
  for (let k = 0; k < actions && !S.over; k++) {
    const x = R();
    let what = '';
    if (x < .25) {
      // muovi un'unità verso una casella vicina a caso; a volte attacca quello che trova
      const u = pick(mine().filter(u => !u.inColony && !u.aboard && !u.mission && u.mp > 0)); if (!u) continue;
      const c = Math.max(0, Math.min(W - 1, u.c + Math.floor(R() * 13) - 6)), r = Math.max(0, Math.min(H - 1, u.r + Math.floor(R() * 13) - 6));
      what = 'muovi ' + u.id;
      const res = orderMove(u, c, r);
      if ('attack' in res && R() < .5) resolveAttack(u, res.attack);
    } else if (x < .32) {
      const u = pick(mine().filter(u => u.type === 'colono' && !u.inColony && !u.aboard && !u.armed));
      if (u && !canFound(u)) { what = 'fonda ' + u.id; startFounding(u); }
    } else if (x < .5) {
      // sposta un colono su un campo o un edificio della sua colonia
      const o = pick(cols()); if (!o) continue;
      const u = pick([...colWorkers(o), ...S.units.filter(z => z.own === 'p' && !z.inColony && !z.aboard && z.c === o.c && z.r === o.r && z.type === 'colono')]); if (!u) continue;
      what = 'lavoro ' + u.id;
      if (R() < .5) { const t = pick(nbrs(o.c, o.r)); if (t) assignJob(o, u, { k: 't', c: t[0], r: t[1] }); }
      else { const b = pick(BUILDING_KEYS.filter(k => o.b[k] && BLD[k].work)); if (b) assignJob(o, u, { k: 'b', b }); }
      if (u.job?.k === 'b' && u.job.b === 'scuola') { const cs = coursesFor(o, u); const cc = pick(cs); if (cc) setCourse(o, u, cc.to); }
    } else if (x < .58) {
      const o = pick(cols()); if (!o) continue;
      what = 'costruisci';
      if (R() < .5) for (const g of ['assi', 'attrezzi', 'tessuti'] as Good[]) o.store[g] = (o.store[g] || 0) + Math.floor(R() * 80); // a volte arrivano materiali
      const b = pick(BUILDING_KEYS); if (b) build(o, b);
      if (R() < .3) { const sk = pick(SHIP_KEYS); if (sk) orderShip(o, sk); }
    } else if (x < .66) {
      // fuori dalle mura: armi, cavalli, imbarco, ritorno al lavoro
      const u = pick(mine().filter(u => u.type === 'colono' && !u.inColony && !u.aboard && colonyAt(u.c, u.r)?.own === 'p')); if (!u) continue;
      const o = colonyAt(u.c, u.r)!, y = R();
      what = 'mura ' + u.id;
      if (y < .2) armUnit(u); else if (y < .3) disarmUnit(u); else if (y < .45) { o.store.cavalli = (o.store.cavalli || 0) + 30; mountUnit(u); }
      else if (y < .55) dismountUnit(u); else if (y < .75) { const s = pick(S.units.filter(z => z.own === 'p' && z.type === 'nave' && z.c === u.c && z.r === u.r)); if (s) boardShip(u, s); }
      else joinColony(u, o);
    } else if (x < .72) {
      const o = pick(cols()); if (!o) continue;
      const s = S.units.find(z => z.own === 'p' && z.type === 'nave' && z.c === o.c && z.r === o.r); if (!s) continue;
      const g = pick([...GOODS]); if (!g) continue;
      what = 'carico';
      if (R() < .5) loadCargo(o, g, s); else unloadCargo(o, g, s);
      if (R() < .2) { const w = pick(colWorkers(o)); if (w) leaveColony(w); }
    } else if (x < .8) {
      // all'Emporio
      const s = pick(mine().filter(u => u.type === 'nave' && isEmporio(u.c, u.r))); if (!s) continue;
      what = 'emporio';
      const g = pick([...GOODS])!;
      const y = R();
      if (y < .4) sell(s, g, s.cargo?.[g] || 0); else if (y < .8) buy(s, g, 100); else recruit(s, R() < .5 ? null : pick(HIRE_KEYS)!);
    } else if (x < .86) {
      what = 'compagnia';
      const y = R();
      if (cmp().offer) { if (y < .5) acceptTax(); else protestTax(); }
      else if (y < .2) payTribute();
      // l'autogoverno solo a partita inoltrata, per esplorare anche gli stati di fine partita senza guerra
      else if (y < .23 && S.turn > 90) { S.auto = Math.max(S.auto, 200); cmp().ten = Math.max(cmp().ten, 45); if (!indepBlock()) declareIndependence(); }
    } else if (x < .9) {
      what = 'diplomazia';
      const f = pick(RIVALS)!;
      if (R() < .5) declareWar(f); else makePeace(f);
      const v = pick(S.villages); if (v && R() < .3) giftVillage(v.name);
    } else if (x < .93) {
      const u = pick(mine().filter(u => u.skill === 'agronomo' && !u.inColony && !u.aboard)); if (u) { what = 'bonifica'; startDrain(u); }
    } else {
      // a volte un salvataggio e un caricamento a metà turno
      what = 'salva e carica';
      const txt = serialize();
      expect(deserialize(txt)).toBe(true);
      expect(serialize()).toBe(txt);
    }
    if (what) check('azione: ' + what);
  }
}

const stats: string[] = [];
function game(seed: number, turns: number, diff: number) {
  const real = Math.random, R = rng(seed);
  Math.random = rng(seed ^ 0x9e3779b9);
  try {
    newGame(seed, diff);
    landBot();
    check('inizio');
    for (let t = 0; t < turns && !S.over; t++) {
      if (R() < .8) botTurn({ indep: S.turn > 90 && R() < .3 });
      play(R, Math.floor(R() * 5));
      endTurn();
      check('fine turno ' + S.turn);
      // il Consigliere deve saper rispondere in qualunque situazione, con consigli ben formati
      for (const t of advise()) if (!t.title || !t.why || !Number.isFinite(t.pri)) throw new Error('consiglio malformato: ' + JSON.stringify(t));
    }
    stats.push(`seme ${seed} diff ${diff}: turno ${S.turn}${S.over ? ' (finita: ' + (S.won ? 'vinta' : 'persa') + ')' : ''} · colonie ${S.colonies.filter(o => o.own === 'p').length} · unità ${S.units.filter(u => u.own === 'p').length} · autogoverno ${S.indep ? 'sì' : 'no'}`);
  } catch (e) {
    throw new Error('partita con seme ' + seed + ' (difficoltà ' + diff + ', turno ' + (S ? S.turn : '?') + '): ' + (e as Error).message);
  } finally { Math.random = real; }
}

describe('invarianti dello stato di gioco', () => {
  if (process.env.FUZZ_VERBOSE) afterAll(() => process.stdout.write(stats.join('\n') + '\n'));
  const one = process.env.FUZZ_SEED ? [+process.env.FUZZ_SEED] : null;
  const N = +(process.env.FUZZ_N ?? 6), TURNS = +(process.env.FUZZ_TURNS ?? 120);
  const seeds = one ?? Array.from({ length: N }, (_, i) => 1000 + i * 7919);
  for (const [i, seed] of seeds.entries()) {
    const diff = process.env.FUZZ_DIFF ? +process.env.FUZZ_DIFF : i % 3;
    it(`partita casuale, seme ${seed}`, () => game(seed, TURNS, diff), 300000);
  }
});

// i salvataggi devono contenere solo dati puri: nessuna funzione, nessun riferimento circolare
describe('salvataggi', () => {
  it('lo stato si serializza e si ricarica identico dopo una partita casuale', () => {
    const real = Math.random; Math.random = rng(7);
    try {
      newGame(77, 1); landBot();
      for (let t = 0; t < 40; t++) { botTurn(); endTurn(); }
      const txt = serialize();
      expect(deserialize(txt)).toBe(true);
      expect(serialize()).toBe(txt);
      check('dopo il caricamento');
    } finally { Math.random = real; }
  });
});
void passengers;
