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
  const m = movers.get(id);
  return m ? [m.x, m.y] : wc(c, r);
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
}
export const busy = () => movers.size > 0 || particles.length > 0 || rises.size > 0;
export const ease = {
  outBack: (x: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
  outCubic: (x: number) => 1 - Math.pow(1 - x, 3),
};
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
