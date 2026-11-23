// Animazioni: unità che scivolano tra le caselle, colonie che sorgono, polvere dei cantieri.
import type { Pt } from '../engine/hex';
import { wc } from './camera';
import { reduceMotion } from './terrain';

interface Mover { x: number; y: number; q: [number, number][] }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; rgb: string }

const movers = new Map<number, Mover>();
/** colonia → istante in cui ha iniziato a sorgere */
export const rises = new Map<number, number>();
/** colono → istante in cui ha aperto il cantiere */
export const sites = new Map<number, number>();
export const particles: Particle[] = [];
export const RISE_MS = 1600;
let clock = 0;
export const now = () => clock;

/** direzione in cui guarda ogni unità: 1 verso est, -1 verso ovest */
const facing = new Map<number, number>();
export const faceOf = (id: number) => facing.get(id) ?? 1;
export function queueMove(id: number, from: Pt, to: Pt) {
  const dx = wc(to[0], to[1])[0] - wc(from[0], from[1])[0];
  if (Math.abs(dx) > 1) facing.set(id, dx > 0 ? 1 : -1);
  if (reduceMotion) return;
  let m = movers.get(id);
  if (!m) { const [x, y] = wc(from[0], from[1]); m = { x, y, q: [] }; movers.set(id, m); }
  m.q.push(wc(to[0], to[1]));
}
export function displayPos(id: number, c: number, r: number): [number, number] {
  const m = movers.get(id), [ox, oy] = lungeOffset(id);
  const [x, y] = m ? [m.x, m.y] : wc(c, r);
  return [x + ox, y + oy];
}
export const isMoving = (id: number) => movers.has(id);
export function startRise(colonyId: number) { if (!reduceMotion) rises.set(colonyId, clock); }
export function startSite(unitId: number) { sites.set(unitId, clock); }

export function dust(x: number, y: number, n: number, rgb = '150,122,84', spread = 1) {
  if (reduceMotion) return;
  for (let i = 0; i < n; i++) particles.push({
    x: x + (Math.random() - .5) * 6 * spread, y,
    vx: (Math.random() - .5) * .05 * spread, vy: -Math.random() * .03 - .008,
    life: 0, max: 500 + Math.random() * 600, r: 2 + Math.random() * 3 * spread, rgb,
  });
}

export function stepAnims(t: number) {
  const dt = Math.min(64, clock ? t - clock : 16);
  clock = t;
  for (const [id, m] of movers) {
    const speed = .32 * (1 + m.q.length * .6); // pixel di mondo per ms
    let rem = speed * dt;
    while (rem > 0 && m.q.length) {
      const [tx, ty] = m.q[0], dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy);
      if (d <= rem) { m.x = tx; m.y = ty; m.q.shift(); rem -= d; }
      else { m.x += dx / d * rem; m.y += dy / d * rem; rem = 0; }
    }
    if (!m.q.length) movers.delete(id);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += .00002 * dt;
    if (p.life >= p.max) particles.splice(i, 1);
  }
  for (const [id, t0] of rises) if (clock - t0 > RISE_MS) rises.delete(id);
  stepEffects();
}
export const busy = () => movers.size > 0 || particles.length > 0 || rises.size > 0 || floaters.length > 0 || flashes.length > 0 || fires.length > 0 || lunges.size > 0;

// ======================= EFFETTI DI COMBATTIMENTO E CRESCITA =======================
export interface Floater { x: number; y: number; text: string; color: string; t0: number; dur: number }
export const floaters: Floater[] = [];
export const flashes: { x: number; y: number; t0: number }[] = [];
const fires: { x: number; y: number; t0: number; dur: number; next: number }[] = [];
const lunges = new Map<number, { dx: number; dy: number; t0: number }>();
const LUNGE_MS = 480;

/** Scritta che sale e svanisce sopra un punto del mondo. */
export function floatText(x: number, y: number, text: string, color = '#fff6dc', dur = 1800) {
  floaters.push({ x, y, text, color, t0: clock, dur: reduceMotion ? 2400 : dur });
}
export function flash(x: number, y: number) { if (!reduceMotion) flashes.push({ x, y, t0: clock }); }
/** Particelle generiche: colore, quantità, velocità verso l'alto, dispersione e durata. */
export function burst(x: number, y: number, n: number, rgb: string, o: { up?: number; spread?: number; size?: number; life?: number } = {}) {
  if (reduceMotion) return;
  const sp = o.spread ?? 1;
  for (let i = 0; i < n; i++) particles.push({
    x: x + (Math.random() - .5) * 14 * sp, y: y + (Math.random() - .5) * 6 * sp,
    vx: (Math.random() - .5) * .07 * sp, vy: -(o.up ?? .03) * (.5 + Math.random()),
    life: 0, max: (o.life ?? 700) * (.6 + Math.random() * .8), r: (o.size ?? 3) * (.6 + Math.random() * .8), rgb,
  });
}
/** Fiamme che durano qualche istante su una colonia razziata. */
export function burn(x: number, y: number, dur = 2600) { if (!reduceMotion) fires.push({ x, y, t0: clock, dur, next: 0 }); }
/** L'attaccante scatta verso il bersaglio e torna indietro. */
export function lunge(id: number, from: Pt, to: Pt) {
  if (reduceMotion) return;
  const [ax, ay] = wc(from[0], from[1]), [bx, by] = wc(to[0], to[1]);
  lunges.set(id, { dx: (bx - ax) * .42, dy: (by - ay) * .42, t0: clock });
}
function stepEffects() {
  for (let i = floaters.length - 1; i >= 0; i--) if (clock - floaters[i].t0 > floaters[i].dur) floaters.splice(i, 1);
  for (let i = flashes.length - 1; i >= 0; i--) if (clock - flashes[i].t0 > 260) flashes.splice(i, 1);
  for (const [id, l] of lunges) if (clock - l.t0 > LUNGE_MS) lunges.delete(id);
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i];
    if (clock - f.t0 > f.dur) { fires.splice(i, 1); continue; }
    if (clock >= f.next) {
      f.next = clock + 70;
      burst(f.x + (Math.random() - .5) * 30, f.y, 3, Math.random() < .5 ? '255,140,40' : '255,200,80', { up: .06, spread: .6, size: 3.5, life: 420 });
      burst(f.x + (Math.random() - .5) * 26, f.y - 18, 1, '70,64,60', { up: .035, spread: .8, size: 6, life: 1300 });
    }
  }
}
/** Spostamento extra (scatto d'attacco) da sommare alla posizione disegnata. */
export function lungeOffset(id: number): [number, number] {
  const l = lunges.get(id); if (!l) return [0, 0];
  const p = Math.min(1, (clock - l.t0) / LUNGE_MS), k = Math.sin(Math.PI * p);
  return [l.dx * k, l.dy * k];
}
export const ease = {
  outBack: (x: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
  outCubic: (x: number) => 1 - Math.pow(1 - x, 3),
};
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
