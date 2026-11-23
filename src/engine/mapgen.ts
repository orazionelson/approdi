// Generazione procedurale dell'arcipelago.
import { W, H, TERR, VILLAGE_NAMES } from './data';
import type { SkillKey } from './data';
import { idx, nbrs, ndir, dist, type Pt } from './hex';
import { rng, fbm } from './noise';
import type { Tile, Village } from './state';

export interface GeneratedMap { map: Tile[]; villages: Village[]; emporio: Pt; start: Pt }

export function genMap(seed: number): GeneratedMap {
  const R = rng(seed), map: Tile[] = new Array(W * H);
  const LAND = .5;
  const elev = new Float32Array(W * H), moist = new Float32Array(W * H);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const px = c + .5 * (r & 1), py = r * .866;
    const dx = (px - W * .6) / (W * .40), dy = (py - H * .433) / (H * .48);
    const d = Math.sqrt(dx * dx + dy * dy);
    elev[idx(c, r)] = fbm(px / 8, py / 8, seed) * 1.15 - d * .42 + .12 + (fbm(px / 3, py / 3, seed + 7) - .5) * .18;
    moist[idx(c, r)] = fbm(px / 6, py / 6, seed + 333);
  }
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = idx(c, r); let e = elev[i];
    if (c < 9 || c > W - 2 || r < 1 || r > H - 2) e = 0;
    const m = moist[i];
    let t: Tile['t'];
    if (e < LAND) t = 'oceano';
    else if (e > LAND + .27) t = 'montagna';
    else if (e > LAND + .18) t = 'colline';
    else if (m > .6 && e < LAND + .07) t = 'palude';
    else if (m > .5) t = 'foresta';
    else if (m < .27 && e < LAND + .15) t = 'deserto';
    else if (m < .36) t = 'brughiera';
    else t = 'prateria';
    map[i] = { t, res: null, seen: 0, ruin: 0, owner: 0 };
  }
  // distanza dalla terra: le acque entro 2 caselle sono costiere
  const dl = new Int16Array(W * H).fill(99), q: number[] = [];
  for (let i = 0; i < W * H; i++) if (!TERR[map[i].t].water) { dl[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], c = i % W, r = (i / W) | 0;
    for (const [a, b] of nbrs(c, r)) { const j = idx(a, b); if (dl[j] > dl[i] + 1) { dl[j] = dl[i] + 1; q.push(j); } }
  }
  for (let i = 0; i < W * H; i++) if (map[i].t === 'oceano' && dl[i] <= 2) map[i].t = 'mare';
  // Emporio della Compagnia sulla rotta occidentale
  let emp: Pt | null = null, best = 1e9;
  for (let r = 4; r < H - 4; r++) for (let c = 2; c < 8; c++) {
    const i = idx(c, r); if (dl[i] < 4) continue;
    const sc = Math.abs(r - H / 2) * 2 + Math.abs(c - 5) + R() * 2;
    if (sc < best) { best = sc; emp = [c, r]; }
  }
  if (!emp) emp = [4, H >> 1];
  map[idx(emp[0], emp[1])].t = 'emporio';
  for (const [a, b] of nbrs(emp[0], emp[1])) map[idx(a, b)].t = 'mare';
  // pescosità: 1-3 sulle acque costiere, 1 in mare aperto
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = idx(c, r);
    if (map[i].t === 'oceano') { map[i].f = 1; continue; }
    if (map[i].t !== 'mare') continue;
    const n = fbm((c + .5 * (r & 1)) / 4, r * .866 / 4, seed + 555);
    let f = dl[i] <= 1 ? 2 : 1; if (n > .56) f++; if (n < .4) f--;
    map[i].f = Math.max(1, Math.min(3, f));
  }
  // risorse speciali
  for (let i = 0; i < W * H; i++) {
    const t = map[i].t; if (R() > .1) continue;
    if (t === 'mare') map[i].res = 'pesce';
    else if (t === 'foresta') map[i].res = 'selvaggina';
    else if (t === 'colline' || t === 'montagna') map[i].res = 'vena';
    else if (t === 'prateria') map[i].res = 'cotone';
  }
  // villaggi del Popolo delle Maree
  const land: Pt[] = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const t = map[idx(c, r)].t;
    if (!TERR[t].water && t !== 'montagna' && t !== 'emporio') land.push([c, r]);
  }
  for (let i = land.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [land[i], land[j]] = [land[j], land[i]]; }
  const villages: Village[] = [], names = VILLAGE_NAMES.slice();
  const skills: SkillKey[] = ['agricoltore', 'pescatore', 'boscaiolo', 'minatore', 'raccoglitore', 'tessitore', 'agricoltore', 'boscaiolo'];
  for (const [c, r] of land) {
    if (villages.length >= 10) break;
    if (villages.some(v => dist(v.c, v.r, c, r) < 5)) continue;
    villages.push({ c, r, name: names.splice(Math.floor(R() * names.length), 1)[0], visited: 0, skill: skills[Math.floor(R() * skills.length)], ten: { p: 0, r1: 0, r2: 0 }, raider: 0 });
    map[idx(c, r)].res = null;
  }
  let ruins = 0;
  for (const [c, r] of land) {
    if (ruins >= 8) break;
    if (villages.some(v => dist(v.c, v.r, c, r) < 3)) continue;
    const t = map[idx(c, r)]; if (t.ruin || R() < .5) continue;
    t.ruin = 1; ruins++;
  }
  return { map, villages, emporio: emp, start: ndir(emp[0], emp[1], 0) };
}
