// Disegno della mappa: terreno (WebGL o riserva 2D) + sprite, selezione e percorsi su canvas 2D.
import { W, H, TERR, FACT } from '../engine/data';
import { idx, ndir, inb } from '../engine/hex';
import { S, T, C, vis, colonyAt, isEmporio } from '../engine/state';
import { turnsFor } from '../engine/movement';
import { isArmedU } from '../engine/combat';
import { cam, view, flags, sc, toScreen, HEX, SQ3 } from './camera';
import { glOn } from './terrain';
import { displayPos, particles, flashes, floaters } from './anim';
import { setCtx, hexPath, drawFlatTile, drawTileMarks, drawColony, drawVillage, drawEmporio, drawRuin, drawTreasure, drawUnit, drawSite, label, COS, SIN } from './sprites';
import { ui, selUnit } from '../ui/state';

let ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, dpr = 1;
export function initOverlay(c: HTMLCanvasElement) { canvas = c; ctx = c.getContext('2d')!; setCtx(ctx); }
export function resizeOverlay(d: number) {
  dpr = d; canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr);
  view.w = canvas.clientWidth; view.h = canvas.clientHeight;
}

export function render(t: number) {
  flags.dirty = false;
  if (!S) return;
  const gl = glOn(), w = view.w, h = view.h;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (gl) ctx.clearRect(0, 0, w, h); else { ctx.fillStyle = '#0e171c'; ctx.fillRect(0, 0, w, h); }
  const s = HEX * cam.z;
  const r0 = Math.max(0, Math.floor((cam.y - HEX * 2) / (HEX * 1.5))), r1 = Math.min(H - 1, Math.ceil((cam.y + h / cam.z) / (HEX * 1.5)));
  const c0 = Math.max(0, Math.floor(cam.x / (HEX * SQ3)) - 1), c1 = Math.min(W - 1, Math.ceil((cam.x + w / cam.z) / (HEX * SQ3)));
  // terreno di riserva e segni sulle caselle
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const tl = T(c, r), [x, y] = sc(c, r);
    if (!tl.seen) { if (!gl) { hexPath(x, y, s + .6); ctx.fillStyle = (c + r) % 2 ? '#18232a' : '#1a262d'; ctx.fill(); } continue; }
    if (!gl) drawFlatTile(tl, c, r, x, y, s);
    drawTileMarks(tl, x, y, s);
  }
  // coste (solo senza WebGL) e confini dei territori
  ctx.lineCap = 'round';
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const tl = T(c, r); if (!tl.seen) continue;
    const [x, y] = sc(c, r), land = !TERR[tl.t].water;
    for (let i = 0; i < 6; i++) {
      const [a, b] = ndir(c, r, i); if (!inb(a, b)) continue;
      const n = T(a, b); if (!n.seen) continue;
      const x1 = x + s * COS[i], y1 = y + s * SIN[i], x2 = x + s * COS[(i + 1) % 6], y2 = y + s * SIN[(i + 1) % 6];
      if (!gl && land && TERR[n.t].water) { ctx.strokeStyle = '#e6d6a2'; ctx.lineWidth = Math.max(1.5, s * .12); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
      if (tl.owner && n.owner !== tl.owner) {
        const oc = C(tl.owner);
        ctx.strokeStyle = !oc || oc.own === 'p' ? 'rgba(255,246,220,.85)' : FACT[oc.own].col;
        ctx.lineWidth = Math.max(1, s * .05); ctx.setLineDash([s * .15, s * .12]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  }
  if (!gl) {
    if (s > 18) { ctx.strokeStyle = 'rgba(0,0,0,.08)'; ctx.lineWidth = 1; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { if (!T(c, r).seen) continue; const [x, y] = sc(c, r); hexPath(x, y, s); ctx.stroke(); } }
  }
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const tl = T(c, r); if (!tl.seen) continue; if (tl.ruin) { const [x, y] = sc(c, r); drawRuin(x, y, s); } if (tl.treasure) { const [x, y] = sc(c, r); drawTreasure(x, y, s); } }
  for (const v of S.villages) { if (!T(v.c, v.r).seen) continue; const [x, y] = sc(v.c, v.r); drawVillage(v, x, y, s); }
  if (T(S.emporio[0], S.emporio[1]).seen) { const [x, y] = sc(S.emporio[0], S.emporio[1]); drawEmporio(x, y, s); }
  if (!gl) {
    ctx.fillStyle = 'rgba(12,20,26,.38)';
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = idx(c, r); if (S.map[i].seen && !vis[i]) { const [x, y] = sc(c, r); hexPath(x, y, s + .6); ctx.fill(); } }
  }
  for (const o of S.colonies) { if (!T(o.c, o.r).seen) continue; const [x, y] = sc(o.c, o.r); drawColony(o, x, y, s, t); }
  // cantieri
  for (const u of S.units) {
    if (!u.task || u.inColony || u.aboard) continue;
    if (u.own !== 'p' && !vis[idx(u.c, u.r)]) continue;
    const [x, y] = sc(u.c, u.r); drawSite(u, x + s * .12, y, s * 1.15, t);
  }
  // unità, raggruppate per casella
  const groups = new Map<number, typeof S.units>();
  for (const u of S.units) {
    if (u.inColony || u.aboard || u.task || u.mission) continue;
    if (u.own !== 'p' && !vis[idx(u.c, u.r)]) continue;
    const k = idx(u.c, u.r); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(u);
  }
  const su = selUnit();
  for (const [k, list] of groups) {
    const c = k % W, r = (k / W) | 0;
    const top = list.find(u => u === su) || list.find(u => u.type === 'nave') || list.find(isArmedU) || list[0];
    let [x, y] = toScreen(...displayPos(top.id, c, r));
    const inTown = colonyAt(c, r) || isEmporio(c, r) || S.units.some(u => u.task && u.c === c && u.r === r && !u.inColony);
    if (inTown) { x -= s * .62; y -= s * .05; }
    drawUnit(top, x, y, s * (colonyAt(c, r) ? .8 : 1), list.length, top === su, t);
  }
  // polvere
  for (const p of particles) {
    const [x, y] = toScreen(p.x, p.y), a = 1 - p.life / p.max;
    ctx.fillStyle = `rgba(${p.rgb},${(.55 * a).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(x, y, p.r * cam.z * (1.6 - a * .6), 0, 7); ctx.fill();
  }
  // lampi di sparo
  for (const f of flashes) {
    const [x, y] = toScreen(f.x, f.y), p = (t - f.t0) / 260, rad = s * (.35 + p * .6);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(255,250,220,${(.9 * (1 - p)).toFixed(3)})`); g.addColorStop(.4, `rgba(255,190,80,${(.6 * (1 - p)).toFixed(3)})`); g.addColorStop(1, 'rgba(255,150,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
  }
  // scritte che salgono
  for (const f of floaters) {
    const p = Math.min(1, (t - f.t0) / f.dur), [x, y] = toScreen(f.x, f.y);
    ctx.globalAlpha = p < .15 ? p / .15 : p > .7 ? (1 - p) / .3 : 1;
    label(f.text, x, y - s * (.6 + p * .7), Math.max(13, s * .46), f.color);
    ctx.globalAlpha = 1;
  }
  // selezione e percorso
  const sel = ui.sel;
  const hl = su ? [su.c, su.r] : sel && sel.kind === 'colony' && C(sel.id) ? [C(sel.id)!.c, C(sel.id)!.r] : sel && sel.kind === 'tile' ? [sel.c, sel.r] : null;
  if (hl) { const [x, y] = su ? toScreen(...displayPos(su.id, su.c, su.r)) : sc(hl[0], hl[1]); hexPath(x, y, s * .94); ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = Math.max(2, s * .09); ctx.stroke(); }
  const path = su && (su.path || ui.hoverPath);
  if (su && path && path.length) {
    const tf = turnsFor(su, path);
    ctx.fillStyle = su.path ? 'rgba(255,211,106,.95)' : 'rgba(255,255,255,.9)';
    path.forEach(([c, r], i) => {
      const [x, y] = sc(c, r); ctx.beginPath(); ctx.arc(x, y, Math.max(2.5, s * .1), 0, 7); ctx.fill();
      if ((i === path.length - 1 || tf[i + 1] !== tf[i]) && tf[i] > 0) label(String(tf[i]), x, y - s * .3, Math.max(10, s * .34), '#ffd36a');
    });
  }
  if (ui.hoverTile && matchMedia('(hover: hover)').matches) { const [x, y] = sc(ui.hoverTile[0], ui.hoverTile[1]); hexPath(x, y, s * .97); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5; ctx.stroke(); }
}
