// Camera: conversione fra caselle, mondo (pixel a zoom 1) e schermo.
import { W, H } from '../engine/data';

export const HEX = 32, SQ3 = Math.sqrt(3);
export const cam = { x: 0, y: 0, z: 1 };
export const view = { w: 800, h: 600 };
export const flags = { dirty: true };

export const wc = (c: number, r: number): [number, number] => [HEX * SQ3 * (c + .5 * (r & 1)) + HEX * SQ3 / 2, HEX * 1.5 * r + HEX];
export const toScreen = (x: number, y: number): [number, number] => [(x - cam.x) * cam.z, (y - cam.y) * cam.z];
export const sc = (c: number, r: number) => { const [x, y] = wc(c, r); return toScreen(x, y); };

export function pickHex(sx: number, sy: number): [number, number] {
  const x = sx / cam.z + cam.x - HEX * SQ3 / 2, y = sy / cam.z + cam.y - HEX;
  const q = (SQ3 / 3 * x - y / 3) / HEX, r = (2 / 3 * y) / HEX, s = -q - r;
  let rq = Math.round(q), rr = Math.round(r); const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
  return [rq + (rr - (rr & 1)) / 2, rr];
}
export function clampCam() {
  const w = view.w / cam.z, h = view.h / cam.z, mw = HEX * SQ3 * (W + 1), mh = HEX * 1.5 * H + HEX;
  cam.x = Math.max(-w * .4, Math.min(mw - w * .6, cam.x));
  cam.y = Math.max(-h * .4, Math.min(mh - h * .6, cam.y));
}
export const isNarrow = () => view.w < 720;
export function centerOn(c: number, r: number) {
  const [x, y] = wc(c, r);
  cam.x = x - view.w / cam.z / 2 + (isNarrow() ? 0 : 150 / cam.z);
  cam.y = y - view.h / cam.z / (isNarrow() ? 3 : 2);
  clampCam(); flags.dirty = true;
}
export function ensureVisible(c: number, r: number) {
  const [x, y] = sc(c, r);
  if (x < 60 || y < 90 || x > view.w - 360 || y > view.h - 180) centerOn(c, r);
}
export const ZOOM_MIN = .4, ZOOM_MAX = 2.4;
export function zoomAt(sx: number, sy: number, z: number) {
  z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
  const wx = sx / cam.z + cam.x, wy = sy / cam.z + cam.y;
  cam.z = z; cam.x = wx - sx / z; cam.y = wy - sy / z;
  clampCam(); flags.dirty = true;
}
