// Geometria esagonale: righe sfalsate ("odd-r"), esagoni a punta in alto.
import { W, H } from './data';

export type Pt = [number, number];
export const idx = (c: number, r: number) => r * W + c;
export const inb = (c: number, r: number) => c >= 0 && r >= 0 && c < W && r < H;

// Direzioni nell'ordine E, SE, SO, O, NO, NE (stesso ordine dei lati disegnati).
const DE: Pt[] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]];
const DO: Pt[] = [[1, 0], [1, 1], [0, 1], [-1, 0], [0, -1], [1, -1]];

export function ndir(c: number, r: number, i: number): Pt {
  const d = (r & 1 ? DO : DE)[i];
  return [c + d[0], r + d[1]];
}
export function nbrs(c: number, r: number): Pt[] {
  const o: Pt[] = [];
  for (let i = 0; i < 6; i++) { const [a, b] = ndir(c, r, i); if (inb(a, b)) o.push([a, b]); }
  return o;
}
export function cube(c: number, r: number): [number, number, number] {
  const q = c - (r - (r & 1)) / 2;
  return [q, r, -q - r];
}
export function dist(a: number, b: number, c: number, d: number) {
  const x = cube(a, b), y = cube(c, d);
  return (Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2])) / 2;
}
