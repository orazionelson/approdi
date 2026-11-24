declare const process: { env: Record<string, string | undefined>; stdout: { write(s: string): void } };
// Banco di prova del bilanciamento: si esegue con  SIM=1 npx vitest run tests/bilancio.test.ts
// Il giocatore è guidato dalle stesse regole dell'IA ("giocatore automatico"), così si confrontano ad armi pari.
import { describe, it } from 'vitest';
import { newGame, endTurn } from '../src/engine/game';
import { S, T, passengers, colWorkers } from '../src/engine/state';
import { TERR, W, H, GOAL, RIVALS } from '../src/engine/data';
import type { Company } from '../src/engine/data';
import { nbrs, dist } from '../src/engine/hex';
import { findPath, advance } from '../src/engine/movement';
import { canFound, startFounding } from '../src/engine/colony';
import { botTurn, siteScore, aiStats } from '../src/engine/ai';
import { effTax, markup, cmp } from '../src/engine/state';
import { on } from '../src/engine/events';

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

export interface Report { indep: { at: number; end: string }; extra: string; seed: number; goal: Record<Company, number>; cols100: Record<Company, number>; pop100: Record<Company, number>; cols200: Record<Company, number>; pop200: Record<Company, number>; wars: number; raids: number; captures: number; starve: number; battles: number }
export function simulate(seed: number, turns = 300, bot = true, diff = 1): Report {
  const comp: Company[] = ['p', 'r1', 'r2'];
  const z = () => ({ p: 0, r1: 0, r2: 0 });
  const rep: Report = { indep: { at: 0, end: '' }, extra: '', seed, goal: z(), cols100: z(), pop100: z(), cols200: z(), pop200: z(), wars: 0, raids: 0, captures: 0, starve: 0, battles: 0 };
  const off = on(e => {
    if (e.type === 'gameOver' && !rep.indep.end) rep.indep.end = (e.result === 'win' ? (e.how === 'indep' ? 'vinta' : 'carta') : 'persa ' + (e.by || '')) + ' T' + S.turn;
    if (S && S.over) return; // la partita vera finisce con la prima Carta
    if (e.type === 'combat') { if (e.kind === 'raid') rep.raids++; else if (e.kind === 'capture') rep.captures++; else rep.battles++; }
    if (e.type === 'log' && /vi dichiara guerra/.test(e.msg)) rep.wars++;
    if (e.type === 'log' && /carestia/.test(e.msg)) rep.starve++;
  });
  newGame(seed, diff);
  if (bot) landBot();
  const auto = (f: Company) => f === 'p' ? S.auto : S.fac[f].auto;
  for (let i = 0; i < turns; i++) {
    if (bot) { botTurn({ indep: !!process.env.SIM_INDEP }); if (S.indep && !rep.indep.at) rep.indep.at = S.turn; }
    endTurn();
    for (const f of comp) if (!rep.goal[f] && auto(f) >= GOAL) rep.goal[f] = S.turn;
    const snap = (k: 'cols' | 'pop') => Object.fromEntries(comp.map(f => [f, k === 'cols' ? S.colonies.filter(o => o.own === f).length : S.colonies.filter(o => o.own === f).reduce((a, o) => a + colWorkers(o).length, 0)])) as Record<Company, number>;
    if (S.turn === 100) { rep.cols100 = snap('cols'); rep.pop100 = snap('pop'); }
    if (S.turn === 200) { rep.cols200 = snap('cols'); rep.pop200 = snap('pop'); }
  }
  off();
  const riv = S.units.filter(u => u.own === 'r1' || u.own === 'r2');
  const sk = (k: string) => riv.filter(u => u.skill === k).length;
  rep.extra = `compagnia: decima ${effTax()}% ricarico ${markup()}% tensione ${Math.round(cmp().ten)} · navi: viaggi ${aiStats.trips}, venduto ${aiStats.sold} oro, reclute ${aiStats.recruits} · studenti ${aiStats.students} · veterani ${sk('veterano')} esploratori ${sk('esploratore')} oratori ${sk('oratore')} missionari ${sk('missionario')} agronomi ${sk('agronomo')} · missioni ${S.villages.filter(v => v.missionBy === 'r1' || v.missionBy === 'r2').length} · rovine rimaste ${S.map.filter(t => t.ruin).length} · a cavallo ${riv.filter(u => u.mounted).length} · scuderie ${S.colonies.filter(o => o.own !== 'p' && o.b.scuderia).length} scuole ${S.colonies.filter(o => o.own !== 'p' && o.b.scuola).length} collegi ${S.colonies.filter(o => o.own !== 'p' && o.b.collegio).length} · spese assi ${aiStats.sAssi} milizie ${aiStats.sMil} merci ${aiStats.sNeed} reclute ${aiStats.sRec} · vendita astratta ${aiStats.abs} · mastri ${sk('maestro_ascia')}/${sk('mastro_fabbro')} porti ${aiStats.porti} cantieri ${aiStats.cantieri} vascelli ${aiStats.vascelli} cannonate ${aiStats.cannonate} (T scuola ${aiStats.tScuola} collegio ${aiStats.tCollegio} mastri ${aiStats.tMastri} cantiere ${aiStats.tCantiere} vascello ${aiStats.tVascello}) · ${Object.entries(aiStats).filter(([k]) => k.startsWith('n_')).map(([k, v]) => k + '=' + v).join(' ')} · oro r1 ${Math.round(S.fac.r1.gold)} r2 ${Math.round(S.fac.r2.gold)}`;
  for (const k in aiStats) (aiStats as Record<string, number>)[k] = 0;
  return rep;
}

describe.skipIf(!process.env.SIM)('bilanciamento', () => {
  it('partite simulate', () => {
    const N = +(process.env.SIM_N || 16), rows: Report[] = [];
    for (let s = 1; s <= N; s++) rows.push(simulate(s * 7919, 300, process.env.SIM_BOT !== '0', +(process.env.SIM_DIFF ?? 1)));
    const f = (n: number) => n ? String(n).padStart(3) : '  —';
    const out = ['seme   | Carta  p  r1  r2 | colonie T100 p/r1/r2 | pop T100   | colonie T200 | pop T200    | guerre razzie conquiste battaglie carestie'];
    for (const r of rows) out.push(`${String(r.seed).padStart(6)} |     ${f(r.goal.p)} ${f(r.goal.r1)} ${f(r.goal.r2)} | ${r.cols100.p}/${r.cols100.r1}/${r.cols100.r2}                | ${r.pop100.p}/${r.pop100.r1}/${r.pop100.r2}`.padEnd(64) + `| ${r.cols200.p}/${r.cols200.r1}/${r.cols200.r2}`.padEnd(15) + `| ${r.pop200.p}/${r.pop200.r1}/${r.pop200.r2}`.padEnd(14) + `| ${r.wars} ${r.raids} ${r.captures} ${r.battles} ${r.starve}`);
    const med = (k: Company) => { const v = rows.map(r => r.goal[k] || 999).sort((a, b) => a - b); return v[v.length >> 1]; };
    const never = (k: Company) => rows.filter(r => !r.goal[k]).length;
    out.push(`Mediana del turno della Carta: p ${med('p')}, r1 ${med('r1')}, r2 ${med('r2')} · mai raggiunta: p ${never('p')}, r1 ${never('r1')}, r2 ${never('r2')} (su ${N})`);
    const first = { p: 0, r1: 0, r2: 0, nessuno: 0 } as Record<string, number>;
    for (const r of rows) { const g = (['p', ...RIVALS] as Company[]).filter(k => r.goal[k]).sort((a, b) => r.goal[a] - r.goal[b])[0]; first[g ?? 'nessuno']++; }
    out.push('Primo alla Carta: ' + JSON.stringify(first));
    if (process.env.SIM_EXTRA) for (const r of rows) out.push(r.seed + ' ' + r.extra);
    if (process.env.SIM_INDEP) for (const r of rows) out.push(r.seed + ` autogoverno: dichiarato T${r.indep.at || '—'} · esito ${r.indep.end || '—'}`);
    process.stdout.write('\n' + out.join('\n') + '\n');
  }, 600000);
});
