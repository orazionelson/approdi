// Sprite disegnati su canvas 2D, sopra il terreno.
import { TERR, RES, SKILL, FACT, mood } from '../engine/data';
import { S, colWorkers, passengers, type Unit, type Colony, type Village, type Tile } from '../engine/state';
import { isArmedU } from '../engine/combat';
import { hash2 } from '../engine/noise';
import { cam } from './camera';
import { rises, RISE_MS, ease, clamp01, dust, sites } from './anim';
import { reduceMotion } from './terrain';

let ctx: CanvasRenderingContext2D;
export function setCtx(c: CanvasRenderingContext2D) { ctx = c; }

const COS: number[] = [], SIN: number[] = [];
for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); COS.push(Math.cos(a)); SIN.push(Math.sin(a)); }
export { COS, SIN };
export function hexPath(x: number, y: number, s: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) { const px = x + s * COS[i], py = y + s * SIN[i]; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.closePath();
}
export function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = n >> 8 & 255, b = n & 255;
  const f = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round(r + (f - r) * p); g = Math.round(g + (f - g) * p); b = Math.round(b + (f - b) * p);
  return `rgb(${r},${g},${b})`;
}
export function label(text: string, x: number, y: number, size: number, color = '#fff') {
  ctx.font = `700 ${size}px "Alegreya Sans",system-ui,sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size * .3); ctx.strokeStyle = 'rgba(10,18,22,.85)'; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}

/** Fondo di riserva senza WebGL: esagono colorato con decorazioni semplici. */
export function drawFlatTile(t: Tile, c: number, r: number, x: number, y: number, s: number) {
  hexPath(x, y, s + .6); ctx.fillStyle = shade(TERR[t.t].col, (hash2(c, r, S.seed) - .5) * .1); ctx.fill();
  if (s <= 11) return;
  const h = (k: number) => hash2(c * 7 + k, r * 13 + k, S.seed);
  ctx.save();
  if (t.t === 'foresta') for (let k = 0; k < 4; k++) {
    const ox = (h(k) - .5) * s, oy = (h(k + 9) - .5) * s * .9, z = s * (.22 + h(k + 3) * .08);
    ctx.fillStyle = '#3e6a2f'; ctx.beginPath(); ctx.moveTo(x + ox, y + oy - z * 1.4); ctx.lineTo(x + ox + z * .8, y + oy + z * .5); ctx.lineTo(x + ox - z * .8, y + oy + z * .5); ctx.fill();
  } else if (t.t === 'montagna') for (let k = 0; k < 2; k++) {
    const ox = (k ? .28 : -.22) * s, oy = (k ? .15 : -.05) * s, z = s * (k ? .42 : .55);
    ctx.fillStyle = '#6f6a5f'; ctx.beginPath(); ctx.moveTo(x + ox, y + oy - z); ctx.lineTo(x + ox + z * .9, y + oy + z * .55); ctx.lineTo(x + ox - z * .9, y + oy + z * .55); ctx.fill();
    ctx.fillStyle = '#f1efe8'; ctx.beginPath(); ctx.moveTo(x + ox, y + oy - z); ctx.lineTo(x + ox + z * .3, y + oy - z * .5); ctx.lineTo(x + ox - z * .3, y + oy - z * .5); ctx.fill();
  } else if (t.t === 'colline') {
    ctx.strokeStyle = '#7c6c40'; ctx.lineWidth = Math.max(1, s * .07);
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + (k - 1) * s * .38, y + (k === 1 ? -.06 : .27) * s, s * .26, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
  }
  ctx.restore();
}
/** Segni che restano anche sul terreno WebGL: risorse speciali e acque pescose. */
export function drawTileMarks(t: Tile, x: number, y: number, s: number) {
  if (t.f === 3 && s > 12) {
    ctx.fillStyle = 'rgba(235,248,255,.8)'; const fx = x - s * .22, fy = y + s * .32;
    ctx.beginPath(); ctx.ellipse(fx, fy, s * .13, s * .06, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(fx + s * .1, fy); ctx.lineTo(fx + s * .22, fy - s * .07); ctx.lineTo(fx + s * .22, fy + s * .07); ctx.closePath(); ctx.fill();
  }
  if (t.res) {
    const R_ = RES[t.res], rx = x + s * .42, ry = y + s * .36;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(rx, ry + 1, s * .13, 0, 7); ctx.fill();
    ctx.fillStyle = R_.col; ctx.strokeStyle = '#26302f'; ctx.lineWidth = Math.max(1, s * .04);
    ctx.beginPath(); ctx.moveTo(rx, ry - s * .14); ctx.lineTo(rx + s * .12, ry); ctx.lineTo(rx, ry + s * .14); ctx.lineTo(rx - s * .12, ry); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}

function house(hx: number, hy: number, w: number, h: number, sc: number) {
  if (sc <= 0) return;
  ctx.save(); ctx.translate(hx, hy + h); ctx.scale(sc, sc); ctx.translate(-hx, -(hy + h));
  ctx.fillStyle = '#efe4cc'; ctx.fillRect(hx - w / 2, hy, w, h);
  ctx.fillStyle = '#cdbd9c'; ctx.fillRect(hx, hy, w / 2, h); ctx.strokeRect(hx - w / 2, hy, w, h);
  ctx.fillStyle = '#4a3a2a'; ctx.fillRect(hx - w * .32, hy + h * .4, w * .18, h * .6);
  ctx.fillStyle = '#b0523a'; ctx.beginPath(); ctx.moveTo(hx - w * .62, hy + 1); ctx.lineTo(hx, hy - h * .8); ctx.lineTo(hx + w * .62, hy + 1); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#86392a'; ctx.beginPath(); ctx.moveTo(hx, hy - h * .8); ctx.lineTo(hx + w * .62, hy + 1); ctx.lineTo(hx, hy + 1); ctx.closePath(); ctx.fill();
  ctx.restore();
}
export function drawColony(o: Colony, x: number, y: number, s: number, t: number) {
  const pop = colWorkers(o).length, t0 = rises.get(o.id);
  const rp = t0 === undefined ? 1 : clamp01((t - t0) / RISE_MS);
  const g0 = ease.outCubic(clamp01(rp * 2.5));
  ctx.fillStyle = `rgba(0,0,0,${.28 * g0})`; ctx.beginPath(); ctx.ellipse(x + s * .05, y + s * .3, s * .66 * g0, s * .26 * g0, 0, 0, 7); ctx.fill();
  const gr = ctx.createRadialGradient(x, y + s * .12, s * .05, x, y + s * .12, s * .66 * g0 + .1);
  gr.addColorStop(0, 'rgba(205,184,140,1)'); gr.addColorStop(.75, 'rgba(180,156,110,.85)'); gr.addColorStop(1, 'rgba(150,125,85,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y + s * .14, s * .68 * g0, s * .4 * g0, 0, 0, 7); ctx.fill();
  const post = (a: number) => {
    const px = x + Math.cos(a) * s * .64, py = y + s * .16 + Math.sin(a) * s * .38;
    ctx.fillStyle = '#7a5a3a'; ctx.fillRect(px - s * .025, py - s * .13, s * .05, s * .15);
    ctx.fillStyle = '#5a3f26'; ctx.fillRect(px, py - s * .13, s * .025, s * .15);
  };
  if (o.b.palizzata) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; if (Math.sin(a) < 0) post(a); }
  const spots: [number, number, number][] = [[.05, -.14, .25], [-.3, -.02, .22], [.34, 0, .21], [-.12, .18, .2], [.2, .22, .19], [-.44, .22, .17], [.48, .24, .17]];
  const n = Math.min(spots.length, 3 + Math.floor(pop / 2));
  const list = spots.slice(0, n).map((p, i) => [...p, i] as [number, number, number, number]).sort((a, b) => a[1] - b[1]);
  ctx.lineWidth = Math.max(1, s * .03); ctx.strokeStyle = '#3b2f22';
  for (const [ox, oy, z, i] of list) {
    const local = clamp01((rp - .15 - i * .1) / .35);
    house(x + ox * s, y + oy * s, z * s, z * s * .7, ease.outBack(local));
  }
  if (o.b.palizzata) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; if (Math.sin(a) >= 0) post(a); }
  const fp = ease.outCubic(clamp01((rp - .55) / .4));
  if (fp > 0) {
    const top = y - s * .3 - s * .45 * fp;
    ctx.strokeStyle = '#3b2f22'; ctx.lineWidth = Math.max(1, s * .03); ctx.beginPath(); ctx.moveTo(x + s * .05, y - s * .3); ctx.lineTo(x + s * .05, top); ctx.stroke();
    const wave = reduceMotion ? 0 : Math.sin(t / 260 + o.id) * s * .03;
    ctx.fillStyle = FACT[o.own].col; ctx.beginPath(); ctx.moveTo(x + s * .05, top); ctx.lineTo(x + s * .4, top + s * .11 + wave); ctx.lineTo(x + s * .05, top + s * .22); ctx.fill();
  }
  if (s > 14 && rp > .6) { ctx.globalAlpha = clamp01((rp - .6) / .3); label(o.name + '  ' + pop, x, y + s * .78, Math.max(11, s * .38), '#fff6dc'); ctx.globalAlpha = 1; }
}
export function drawVillage(v: Village, x: number, y: number, s: number) {
  const ts: [number, number, number][] = [[-.3, .1, .3], [.08, -.12, .36], [.34, .16, .26]];
  for (const [ox, oy, z] of ts) {
    const tx = x + ox * s, ty = y + oy * s, w = z * s;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(tx + w * .1, ty + w * .48, w * .8, w * .18, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#9a6440'; ctx.beginPath(); ctx.moveTo(tx, ty - w); ctx.lineTo(tx + w * .75, ty + w * .45); ctx.lineTo(tx - w * .75, ty + w * .45); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e4229'; ctx.beginPath(); ctx.moveTo(tx, ty - w); ctx.lineTo(tx + w * .75, ty + w * .45); ctx.lineTo(tx + w * .1, ty + w * .45); ctx.fill();
    ctx.fillStyle = '#2a1a10'; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + w * .18, ty + w * .45); ctx.lineTo(tx - w * .18, ty + w * .45); ctx.fill();
  }
  if (v.visited && s > 12) {
    const m = mood(v.ten.p);
    ctx.fillStyle = ({ pos: '#5fbf6a', '': '#e8c84a', warn: '#e8903a', neg: '#d9493a' } as Record<string, string>)[m[2]];
    ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = Math.max(1, s * .04); ctx.beginPath(); ctx.arc(x + s * .48, y - s * .42, s * .12, 0, 7); ctx.fill(); ctx.stroke();
  }
  if (s > 16) label(v.name, x, y + s * .75, Math.max(10, s * .32), v.visited ? '#d9cdb8' : '#ffe08a');
}
export function drawEmporio(x: number, y: number, s: number) {
  ctx.fillStyle = '#e8dcc0'; ctx.strokeStyle = '#2c2620'; ctx.lineWidth = Math.max(1, s * .05);
  ctx.fillRect(x - s * .18, y - s * .45, s * .36, s * .75); ctx.strokeRect(x - s * .18, y - s * .45, s * .36, s * .75);
  ctx.fillStyle = '#2c4c63'; ctx.beginPath(); ctx.moveTo(x - s * .26, y - s * .45); ctx.lineTo(x, y - s * .75); ctx.lineTo(x + s * .26, y - s * .45); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f4c75a'; ctx.fillRect(x - s * .06, y - s * .25, s * .12, s * .14);
  ctx.strokeStyle = '#2c2620'; ctx.beginPath(); ctx.moveTo(x, y - s * .75); ctx.lineTo(x, y - s * 1.05); ctx.stroke();
  ctx.fillStyle = '#c4523b'; ctx.beginPath(); ctx.moveTo(x, y - s * 1.05); ctx.lineTo(x + s * .3, y - s * .97); ctx.lineTo(x, y - s * .88); ctx.fill();
  if (s > 14) label('Emporio', x, y + s * .62, Math.max(10, s * .34), '#ffe9b0');
}
export function drawRuin(x: number, y: number, s: number) {
  ctx.fillStyle = '#d8d2c4'; ctx.strokeStyle = '#4a463e'; ctx.lineWidth = Math.max(1, s * .04);
  for (const [ox, hh] of [[-.2, .4], [0, .22], [.2, .32]]) { ctx.fillRect(x + ox * s - s * .06, y + s * .15 - hh * s, s * .12, hh * s); ctx.strokeRect(x + ox * s - s * .06, y + s * .15 - hh * s, s * .12, hh * s); }
  ctx.fillRect(x - s * .3, y + s * .15, s * .6, s * .07); ctx.strokeRect(x - s * .3, y + s * .15, s * .6, s * .07);
}

interface FigureOpts { tunic: string; base: string; warrior?: boolean; armed?: boolean; hammer?: number | null }
/** Omino: base colorata della fazione, gambe, tunica, testa, cappello o piuma. */
function figure(x: number, y: number, k: number, o: FigureOpts) {
  ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.beginPath(); ctx.ellipse(x + k * .05, y + k * .36, k * .32, k * .11, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = o.base; ctx.lineWidth = Math.max(1.5, k * .07); ctx.beginPath(); ctx.ellipse(x, y + k * .33, k * .29, k * .1, 0, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#2a2119'; ctx.lineWidth = Math.max(1.5, k * .08); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - k * .07, y + k * .08); ctx.lineTo(x - k * .09, y + k * .31); ctx.moveTo(x + k * .07, y + k * .08); ctx.lineTo(x + k * .09, y + k * .31); ctx.stroke();
  const g = ctx.createLinearGradient(x - k * .2, 0, x + k * .2, 0);
  g.addColorStop(0, shade(o.tunic, .22)); g.addColorStop(1, shade(o.tunic, -.35));
  ctx.fillStyle = g; ctx.strokeStyle = '#1d1813'; ctx.lineWidth = Math.max(1, k * .035);
  ctx.beginPath(); ctx.moveTo(x - k * .13, y - k * .2); ctx.lineTo(x + k * .13, y - k * .2); ctx.lineTo(x + k * .19, y + k * .12); ctx.lineTo(x - k * .19, y + k * .12); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = o.warrior ? '#b7835a' : '#e2b98f'; ctx.beginPath(); ctx.arc(x, y - k * .31, k * .1, 0, 7); ctx.fill(); ctx.stroke();
  if (o.warrior) { ctx.fillStyle = '#c4523b'; ctx.beginPath(); ctx.ellipse(x + k * .06, y - k * .47, k * .035, k * .11, .35, 0, 7); ctx.fill(); }
  else { ctx.fillStyle = '#2a2119'; ctx.beginPath(); ctx.ellipse(x, y - k * .37, k * .17, k * .04, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(x, y - k * .39, k * .08, Math.PI, 0); ctx.fill(); }
  if (o.armed) {
    ctx.strokeStyle = '#4a3420'; ctx.lineWidth = Math.max(1.5, k * .05); ctx.beginPath(); ctx.moveTo(x + k * .12, y + k * .14); ctx.lineTo(x + k * .3, y - k * .48); ctx.stroke();
    ctx.strokeStyle = '#a9b2b8'; ctx.lineWidth = Math.max(1, k * .03); ctx.beginPath(); ctx.moveTo(x + k * .25, y - k * .3); ctx.lineTo(x + k * .3, y - k * .48); ctx.stroke();
  }
  if (o.hammer != null) {
    // braccio con martello che ruota attorno alla spalla
    const sx = x + k * .1, sy = y - k * .14, a = o.hammer, len = k * .26;
    const hx = sx + Math.cos(a) * len, hy = sy + Math.sin(a) * len;
    ctx.strokeStyle = shade(o.tunic, -.2); ctx.lineWidth = Math.max(1.5, k * .07); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
    const hx2 = hx + Math.cos(a) * k * .14, hy2 = hy + Math.sin(a) * k * .14;
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = Math.max(1.2, k * .035); ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx2, hy2); ctx.stroke();
    ctx.save(); ctx.translate(hx2, hy2); ctx.rotate(a + Math.PI / 2); ctx.fillStyle = '#5d646a'; ctx.fillRect(-k * .07, -k * .035, k * .14, k * .07); ctx.restore();
  }
}
export function drawUnit(u: Unit, x: number, y: number, s: number, count: number, selected: boolean) {
  if (u.type === 'nave') {
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x, y + s * .3, s * .5, s * .12, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7a4b2a'; ctx.strokeStyle = '#2a1a10'; ctx.lineWidth = Math.max(1, s * .05); ctx.beginPath();
    ctx.moveTo(x - s * .5, y + s * .08); ctx.lineTo(x + s * .5, y + s * .08); ctx.lineTo(x + s * .34, y + s * .3); ctx.lineTo(x - s * .34, y + s * .3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + s * .08); ctx.lineTo(x, y - s * .6); ctx.stroke();
    ctx.fillStyle = '#f6f1e4'; ctx.beginPath(); ctx.moveTo(x + s * .03, y - s * .56); ctx.quadraticCurveTo(x + s * .45, y - s * .25, x + s * .03, y + s * .02); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - s * .03, y - s * .45); ctx.quadraticCurveTo(x - s * .32, y - s * .2, x - s * .03, y + s * .02); ctx.closePath(); ctx.fill(); ctx.stroke();
    const n = passengers(u).length;
    if (n && s > 14) { ctx.fillStyle = '#1f7368'; ctx.beginPath(); ctx.arc(x - s * .42, y - s * .3, s * .17, 0, 7); ctx.fill(); label(String(n), x - s * .42, y - s * .3, Math.max(9, s * .24)); }
    if (u.mp <= 0 && !selected && s > 14) { ctx.fillStyle = 'rgba(20,20,20,.3)'; ctx.beginPath(); ctx.arc(x, y, s * .36, 0, 7); ctx.fill(); }
  } else {
    const own = u.own || 'p', foe = own !== 'p', war = u.type === 'guerriero';
    ctx.save(); if (u.mp <= 0 && own === 'p' && !selected) ctx.globalAlpha = .72;
    figure(x, y, s * .95, {
      base: foe ? FACT[own].col : war ? '#8a5a33' : '#e9e2cf',
      tunic: war ? '#b07a4f' : foe ? FACT[own].col : (u.skill ? SKILL[u.skill].col : '#7d6a52'),
      warrior: war, armed: isArmedU(u),
    });
    ctx.restore();
  }
  if (count > 1 && s > 14) { ctx.fillStyle = '#c4523b'; ctx.beginPath(); ctx.arc(x + s * .36, y - s * .32, s * .16, 0, 7); ctx.fill(); label(String(count), x + s * .36, y - s * .32, Math.max(9, s * .24)); }
}

const lastHit = new Map<number, number>();
const PERIOD = 720;
/** Cantiere: l'impalcatura sale e il colono martella; a ogni colpo si alza un po' di polvere. */
export function drawSite(u: Unit, x: number, y: number, s: number, t: number) {
  const t0 = sites.get(u.id) ?? t - 99999;
  const p = reduceMotion ? 1 : clamp01((t - t0) / 2600);
  // terreno battuto e materiali
  ctx.fillStyle = 'rgba(120,92,60,.55)'; ctx.beginPath(); ctx.ellipse(x + s * .05, y + s * .22, s * .6, s * .3, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#8a6038'; ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = Math.max(1, s * .025);
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(x - s * .42 + i * s * .03, y + s * .3 - i * s * .07, s * .16, s * .045, 0, 0, 7); ctx.fill(); ctx.stroke(); }
  // impalcatura
  const fx = x + s * .2, fy = y + s * .25, fw = s * .46, fh = s * .5;
  const posts = [fx - fw / 2, fx - fw / 6, fx + fw / 6, fx + fw / 2];
  ctx.strokeStyle = '#7a5530'; ctx.lineWidth = Math.max(1.5, s * .05); ctx.lineCap = 'round';
  posts.forEach((px, i) => {
    const hp = ease.outBack(clamp01((p - i * .12) / .35));
    if (hp <= 0) return;
    ctx.beginPath(); ctx.moveTo(px, fy); ctx.lineTo(px, fy - fh * hp); ctx.stroke();
  });
  const beam = clamp01((p - .5) / .2);
  if (beam > 0) { ctx.beginPath(); ctx.moveTo(posts[0], fy - fh); ctx.lineTo(posts[0] + (posts[3] - posts[0]) * beam, fy - fh); ctx.stroke(); }
  const roof = clamp01((p - .7) / .3);
  if (roof > 0) {
    ctx.strokeStyle = '#8f6a3e'; ctx.lineWidth = Math.max(1.2, s * .035);
    ctx.beginPath(); ctx.moveTo(posts[0] - s * .04, fy - fh); ctx.lineTo(fx, fy - fh - s * .28 * roof); ctx.lineTo(posts[3] + s * .04, fy - fh); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(posts[0], fy - fh * .5); ctx.lineTo(posts[3], fy - fh * .5); ctx.stroke();
  }
  // colono al lavoro
  const ph = reduceMotion ? .5 : ((t - t0) % PERIOD) / PERIOD;
  const ang = ph < .7 ? .35 - 2.2 * ease.outCubic(ph / .7) : ph < .8 ? -1.85 + 2.5 * ((ph - .7) / .1) : .65 - .3 * ((ph - .8) / .2);
  const wx = x - s * .2, wy = y + s * .02;
  figure(wx, wy, s * .9, { base: u.own === 'p' ? '#e9e2cf' : FACT[u.own].col, tunic: u.own === 'p' ? (u.skill ? SKILL[u.skill].col : '#7d6a52') : FACT[u.own].col, hammer: ang });
  if (!reduceMotion) {
    const hit = Math.floor((t - t0 - .78 * PERIOD) / PERIOD);
    if (hit >= 0 && lastHit.get(u.id) !== hit) {
      lastHit.set(u.id, hit);
      dust((fx - fw / 2) / cam.z + cam.x, fy / cam.z + cam.y, 3, '170,140,96', .7);
    }
  }
}
