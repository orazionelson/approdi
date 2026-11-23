// Terreno in WebGL2: un solo triangolo a schermo intero, lo shader fa il resto.
import { W, H } from '../engine/data';
import { S, vis } from '../engine/state';
import { cam } from './camera';
import { TERRAIN_VS, TERRAIN_FS } from './shaders';

const TID: Record<string, number> = { oceano: 0, mare: 1, prateria: 2, brughiera: 3, foresta: 4, palude: 5, colline: 6, montagna: 7, emporio: 8, deserto: 9 };
const buf = new Uint8Array(W * H * 4);
let gl: WebGL2RenderingContext | null = null, tex: WebGLTexture | null = null, canvas: HTMLCanvasElement;
const U: Record<string, WebGLUniformLocation | null> = {};
export const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const glOn = () => !!gl;
/** Il mare animato è un'opzione, spenta di partenza: il movimento continuo può dare fastidio. */
export const settings = { seaAnim: false };
try { settings.seaAnim = localStorage.getItem('approdi.seaAnim') === '1'; } catch { /* nessuna memoria disponibile */ }
export function setSeaAnim(on: boolean) { settings.seaAnim = on; try { localStorage.setItem('approdi.seaAnim', on ? '1' : '0'); } catch { /* ignora */ } }
export const seaMoving = () => settings.seaAnim && !reduceMotion;

export function initTerrain(c: HTMLCanvasElement, onLost: () => void): boolean {
  canvas = c;
  try { gl = c.getContext('webgl2', { antialias: false, alpha: false }); } catch { gl = null; }
  if (!gl) return false;
  const g = gl;
  const mk = (t: number, src: string) => {
    const x = g.createShader(t)!; g.shaderSource(x, src); g.compileShader(x);
    if (!g.getShaderParameter(x, g.COMPILE_STATUS)) { console.warn(g.getShaderInfoLog(x)); return null; }
    return x;
  };
  const v = mk(g.VERTEX_SHADER, TERRAIN_VS), f = mk(g.FRAGMENT_SHADER, TERRAIN_FS);
  if (!v || !f) { gl = null; return false; }
  const p = g.createProgram()!; g.attachShader(p, v); g.attachShader(p, f); g.linkProgram(p);
  if (!g.getProgramParameter(p, g.LINK_STATUS)) { console.warn(g.getProgramInfoLog(p)); gl = null; return false; }
  g.useProgram(p);
  const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(p, 'a'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  tex = g.createTexture(); g.bindTexture(g.TEXTURE_2D, tex);
  for (const [k, val] of [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, val);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, W, H, 0, g.RGBA, g.UNSIGNED_BYTE, buf);
  for (const n of ['uTiles', 'uCam', 'uZoom', 'uRes', 'uPR', 'uTime', 'uMap', 'uSeed']) U[n] = g.getUniformLocation(p, n);
  g.uniform1i(U.uTiles, 0);
  c.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; onLost(); });
  return true;
}
export function resizeTerrain(dpr: number) {
  if (!canvas) return;
  const pr = Math.min(dpr, 1.5);
  canvas.width = Math.round(canvas.clientWidth * pr); canvas.height = Math.round(canvas.clientHeight * pr);
}
export function uploadTiles() {
  if (!gl || !S) return;
  for (let i = 0; i < W * H; i++) {
    const t = S.map[i];
    buf[i * 4] = TID[t.t] || 0; buf[i * 4 + 1] = !t.seen ? 0 : vis[i] ? 255 : 128; buf[i * 4 + 2] = (t.f || 0) * 60; buf[i * 4 + 3] = 255;
  }
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
}
export function drawTerrain(t: number) {
  if (!gl || !S) return;
  uploadTiles();
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(U.uCam, cam.x, cam.y); gl.uniform1f(U.uZoom, cam.z);
  gl.uniform2f(U.uRes, canvas.width, canvas.height); gl.uniform1f(U.uPR, canvas.width / Math.max(1, canvas.clientWidth));
  gl.uniform1f(U.uTime, seaMoving() ? t / 1000 : 0); gl.uniform2f(U.uMap, W, H); gl.uniform1i(U.uSeed, S.seed % 100000);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/**
 * Fotografa il terreno attorno a un punto del mondo, per la scena della colonia.
 * Disegna con una camera provvisoria e copia subito il risultato su un canvas 2D (w × h pixel CSS).
 */
export function snapshotTerrain(wx: number, wy: number, zoom: number, w: number, h: number): HTMLCanvasElement | null {
  if (!gl || !S || !canvas) return null;
  const pr = canvas.width / Math.max(1, canvas.clientWidth);
  const vw = canvas.clientWidth, vh = canvas.clientHeight;
  if (w > vw || h > vh) return null;
  const saved = { ...cam };
  cam.z = zoom; cam.x = wx - vw / zoom / 2; cam.y = wy - vh / zoom / 2;
  drawTerrain(0);
  const out = document.createElement('canvas'); out.width = Math.round(w * pr); out.height = Math.round(h * pr);
  out.getContext('2d')!.drawImage(canvas, Math.round((vw - w) / 2 * pr), Math.round((vh - h) / 2 * pr), out.width, out.height, 0, 0, out.width, out.height);
  Object.assign(cam, saved);
  drawTerrain(0);
  return out;
}
