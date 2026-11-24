declare const process: { stdout: { write(s: string): void }; env: Record<string, string> };
import { it, describe } from 'vitest';
import { newGame, endTurn } from '../src/engine/game';
import { S, addUnit, cmp, colWorkers } from '../src/engine/state';
import { botTurn } from '../src/engine/ai';
import { declareIndependence } from '../src/engine/company';
import { on } from '../src/engine/events';
import { landBot } from './bilancio.test';
// Banco di prova della guerra d'autogoverno: GUERRA=1 D=1 npx vitest run tests/guerra.test.ts
// Dopo 120 turni del giocatore automatico ogni colonia riceve palizzata e due veterani, poi si dichiara l'autogoverno.
describe.skipIf(!process.env.GUERRA)('guerra d\'autogoverno', () => it('con una difesa preparata', () => {
  const diff = +(process.env.D ?? 1);
  for (const s of (process.env.SEEDS ?? '1,2,3,4,5,6,7,8').split(',').map(Number)) {
    newGame(s * 7919, diff); landBot();
    for (let t = 0; t < 120 && !S.over; t++) { botTurn(); endTurn(); }
    if (S.over) { process.stdout.write(`${s} finita prima\n`); continue; }
    const cols = S.colonies.filter(o => o.own === 'p');
    for (const o of cols) { o.b.palizzata = 1; o.store.attrezzi = Math.max(o.store.attrezzi, 100); for (let k = 0; k < 2; k++) { const v = addUnit('colono', o.c, o.r, 'veterano'); v.armed = 1; } }
    S.auto = Math.max(S.auto, 200); cmp().ten = 50; if (!cols.some(o => o.b.consiglio)) cols[0].b.consiglio = 1;
    const err = declareIndependence();
    let res = '', bomb = 0, att = 0, attWin = 0;
    const off = on(e => { if (e.type === 'combat' && e.attacker === 'c') { if (e.kind === 'bombard') bomb++; else { att++; if (e.win) attWin++; } } if (e.type === 'gameOver' && !res) res = (e.result === 'win' ? 'vinta' : 'persa ' + e.by) + ' T' + S.turn; });
    for (let t = 0; t < 80 && !S.over; t++) { botTurn(); endTurn(); }
    off();
    process.stdout.write(`${s} colonie ${cols.length} · dichiarato ${err ?? 'ok'} T${S.indep?.since} · esito ${res || 'in corso T' + S.turn} · assalti ${att} (riusciti ${attWin}) · cannonate ${bomb} · soldati rimasti ${S.units.filter(u => u.own === 'c' && u.type === 'colono').length} · colonie perse ${S.colonies.filter(o => o.own === 'c').length} · pop ${S.colonies.filter(o => o.own === 'p').reduce((a, o) => a + colWorkers(o).length, 0)}\n`);
  }
}, 600000));
