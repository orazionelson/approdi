// Il Popolo delle Maree: tensione, razzie, doni.
import { TERR, COMPANIES } from './data';
import { nbrs, dist } from './hex';
import { S, T, C, villageAt, addUnit, killUnit, log } from './state';
import { foreignAt, isArmedU } from './combat';
import { missionOwner } from './missions';
import { findPath, advance } from './movement';

export function nativesTurn() {
  for (const v of S.villages) {
    for (const f of COMPANIES) {
      // un villaggio a cui avete insegnato un mestiere dimentica prima i torti
      const mis = missionOwner(v) === f;
      let add = mis ? -1.5 : f === 'p' && v.taught ? -.8 : -.4;
      for (const o of S.colonies) if (o.own === f) { const d = dist(o.c, o.r, v.c, v.r); if (d <= 5) add += (6 - d) * .3; }
      for (const u of S.units) if (u.own === f && isArmedU(u) && !u.inColony && dist(u.c, u.r, v.c, v.r) <= 1) add += 2;
      v.ten[f] = Math.max(0, Math.min(mis ? 40 : 100, (v.ten[f] || 0) + add));
      // la missione porta ogni tanto doni alla colonia più vicina
      if (mis && Math.random() < .08) {
        const o = S.colonies.filter(x => x.own === f).sort((a, b) => dist(a.c, a.r, v.c, v.r) - dist(b.c, b.r, v.c, v.r))[0];
        if (o && dist(o.c, o.r, v.c, v.r) <= 10) {
          const pelts = Math.random() < .5;
          if (pelts) o.store.pellicce = (o.store.pellicce || 0) + 20; else o.store.cibo += 30;
          if (f === 'p') log('La missione di ' + v.name + ' manda ' + (pelts ? '20 pellicce' : '30 cibo') + ' a ' + o.name + '.', o.c, o.r);
        }
      }
      const t = v.ten[f];
      if (t > 60 && !v.raider && Math.random() < (t - 55) / 300) {
        const tgt = S.colonies.filter(o => o.own === f && dist(o.c, o.r, v.c, v.r) <= 8).sort((a, b) => dist(a.c, a.r, v.c, v.r) - dist(b.c, b.r, v.c, v.r))[0];
        const spot = tgt && nbrs(v.c, v.r).find(([a, b]) => !TERR[T(a, b).t].water && T(a, b).t !== 'emporio' && !villageAt(a, b) && !foreignAt(a, b, 'n'));
        if (tgt && spot) {
          const g = addUnit('guerriero', spot[0], spot[1], null, 'n');
          g.target = tgt.id; g.home = v.name; v.raider = g.id;
          if (f === 'p') log('I guerrieri di ' + v.name + ' marciano verso ' + tgt.name + '!', spot[0], spot[1]);
        }
      }
      if (f === 'p' && t < 15 && v.visited && Math.random() < .02) {
        const o = S.colonies.find(o => o.own === 'p' && dist(o.c, o.r, v.c, v.r) <= 5);
        if (o) { o.store.cibo += 20; log('Il villaggio di ' + v.name + ' porta 20 cibo in dono a ' + o.name + '.', o.c, o.r); }
      }
    }
  }
  for (const g of S.units.filter(u => u.type === 'guerriero')) {
    const tgt = g.target ? C(g.target) : undefined;
    if (!tgt) { killUnit(g); continue; }
    g.mp = 3; g.path = findPath(g, tgt.c, tgt.r);
    if (!g.path) { killUnit(g); continue; }
    advance(g);
  }
}
