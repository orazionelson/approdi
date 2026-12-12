// Grafica illustrata: le immagini nella cartella art/ sostituiscono i disegni in codice.
// Le regole (nomi, tele, punti di appoggio, stile) sono in art/LEGGIMI.md.
// Se un'immagine manca, le funzioni restituiscono false e resta il disegno in codice.
import { FACT } from '../engine/data';
import { colWorkers, shipKind, type Unit, type Colony, type Village } from '../engine/state';
import { faceOf, isMoving, clamp01, ease } from './anim';
import { reduceMotion } from './terrain';
import { VOLTI } from './volti';

// Vite include nella build ogni immagine (PNG o WebP) delle cartelle personaggi, navi e luoghi.
const urls = import.meta.glob(['/art/{personaggi,navi,luoghi,edifici,scena}/*.{png,webp}'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
/** Indirizzo dell'illustrazione di un edificio, per mostrarla nei pannelli HTML. */
export function buildingArt(key: string): string | null {
  if (key === 'palizzata') key = 'palizzata_edificio'; // 'palizzata' è già il recinto sulla mappa
  for (const ext of ['webp', 'png']) { const u = urls['/art/edifici/' + key + '.' + ext]; if (u) return u; }
  return null;
}
const imgs = new Map<string, HTMLImageElement>();
const keyUrl = new Map<string, string>();
for (const [path, url] of Object.entries(urls)) keyUrl.set(path.replace(/^\/art\//, '').replace(/\.(png|webp)$/i, '').toLowerCase(), url);
/** Indirizzo dell'immagine di una figura, scelta come sulla mappa (varianti e figure di riserva comprese). */
const FIG_FALLBACK: Record<string, string> = { esploratore: 'colono', veterano: 'milizia', missionario: 'oratore', agronomo: 'agricoltore', maestro_ascia: 'falegname', mastro_fabbro: 'fabbro', pilota: 'pescatore', capitano: 'veterano', cavaliere_armato: 'milizia', cavaliere: 'colono' };
/** Illustrazione di un tipo di figura (mestiere, milizia, guerriero...), scegliendo una variante con seed. */
export function figureUrl(kind: string, seed = 0): string | null {
  const pickVar = (base: string) => { const l = [base, ...[2, 3, 4, 5, 6, 7, 8, 9].map(i => base + '_' + i)].filter(k => keyUrl.has(k)); return l.length ? l[Math.abs(seed | 0) % l.length] : null; };
  const k = pickVar('personaggi/' + kind) ?? (FIG_FALLBACK[kind] ? pickVar('personaggi/' + FIG_FALLBACK[kind]) : null) ?? pickVar('personaggi/colono');
  return k ? keyUrl.get(k)! : null;
}
export function personArtUrl(u: Unit): string | null {
  return figureUrl(u.type === 'guerriero' ? 'guerriero' : u.armed ? 'milizia' : (u.skill ?? 'colono'), u.id);
}
export const artUrl = (key: string) => keyUrl.get(key) ?? null;
const urlKey = new Map([...keyUrl].map(([k, u]) => [u, k]));
/** Dove sta la testa nell'illustrazione di una figura: [centro orizzontale, cima] sulla tela 256×256. */
export const figureFace = (url: string): [number, number] => VOLTI[urlKey.get(url) ?? ''] ?? [128, 36];
/** Illustrazione della nave: quella del suo tipo, o il veliero finché manca. */
export const shipArtUrl = (u: Unit) => artUrl('navi/' + shipKind(u)) ?? artUrl('navi/veliero');
let ctx: CanvasRenderingContext2D;
export function setArtCtx(c: CanvasRenderingContext2D) { ctx = c; }

/** Carica tutte le immagini; onLoad viene chiamata a ogni immagine pronta, per ridisegnare. */
export function loadArt(onLoad: () => void) {
  for (const [path, url] of Object.entries(urls)) {
    const key = path.replace(/^\/art\//, '').replace(/\.(png|webp)$/i, '').toLowerCase();
    const im = new Image();
    im.onload = () => { imgs.set(key, im); onLoad(); };
    im.onerror = () => console.warn('Immagine non leggibile:', path);
    im.src = url;
  }
}
export const artKeys = () => [...imgs.keys()].sort();
const get = (k: string) => imgs.get(k) ?? null;

/** Varianti: base, base_2, base_3… scelte in modo stabile per ogni unità o luogo. */
function variant(base: string, seed: number): string | null {
  const list: string[] = [];
  if (imgs.has(base)) list.push(base);
  for (let i = 2; i <= 9; i++) if (imgs.has(base + '_' + i)) list.push(base + '_' + i);
  return list.length ? list[Math.abs(seed | 0) % list.length] : null;
}

// Tinta di fazione: dove la maschera è bianca, l'immagine diventa grigia e poi
// viene moltiplicata per il colore, così ombre e pieghe restano.
const tintCache = new Map<string, HTMLCanvasElement>();
function tinted(key: string, color: string): CanvasImageSource | null {
  const im = get(key); if (!im) return null;
  const mask = get(key + '_maschera'); if (!mask) return im;
  const ck = key + '|' + color;
  const hit = tintCache.get(ck); if (hit) return hit;
  const w = im.naturalWidth, h = im.naturalHeight;
  const layer = document.createElement('canvas'); layer.width = w; layer.height = h;
  const l = layer.getContext('2d')!;
  l.drawImage(im, 0, 0);
  l.globalCompositeOperation = 'saturation'; l.fillStyle = '#808080'; l.fillRect(0, 0, w, h);
  l.globalCompositeOperation = 'multiply'; l.fillStyle = color; l.fillRect(0, 0, w, h);
  l.globalCompositeOperation = 'destination-in'; l.drawImage(mask, 0, 0, w, h);
  l.globalCompositeOperation = 'destination-in'; l.drawImage(im, 0, 0);
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d')!;
  g.drawImage(im, 0, 0); g.drawImage(layer, 0, 0);
  tintCache.set(ck, out);
  return out;
}

const dims = (im: CanvasImageSource): [number, number] => im instanceof HTMLImageElement ? [im.naturalWidth, im.naturalHeight] : [(im as HTMLCanvasElement).width, (im as HTMLCanvasElement).height];
/** Disegna l'immagine con il punto di appoggio (ax, ay, in frazioni della tela) in (x, y), larga w pixel. */
function blit(im: CanvasImageSource, x: number, y: number, w: number, ax: number, ay: number, flip = 1) {
  const [iw, ih] = dims(im), h = w * ih / iw;
  ctx.save(); ctx.translate(x, y); ctx.scale(flip, 1);
  ctx.drawImage(im, -ax * w, -ay * h, w, h);
  ctx.restore();
}
function pennant(x: number, y: number, s: number, color: string) {
  ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = Math.max(1, s * .03);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * .32); ctx.stroke();
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x, y - s * .32); ctx.lineTo(x + s * .24, y - s * .26); ctx.lineTo(x, y - s * .19); ctx.closePath(); ctx.fill();
}
function shadow(x: number, y: number, rx: number, ry: number, a = .36) {
  ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill();
}

// Tele e punti di appoggio della scheda tecnica
const PERSON = { ax: .5, ay: 236 / 256, w: 1.36 };
const SHIP = { ax: .5, ay: 300 / 384, w: 2.1 };
const PLACE = { ax: .5, ay: 290 / 384, w: 2.5 };
const RUIN = { ax: .5, ay: 220 / 288, w: 1.8 };

const companyColor = (own: string) => own !== 'n' && own in FACT ? FACT[own as keyof typeof FACT].col : null;

/** Cavallo disegnato in codice, usato finché non c'è l'immagine illustrata del cavaliere. */
export function drawHorse(x: number, fy: number, s: number, face: number, t: number, moving: boolean, front: boolean) {
  const k = s * 1.25, g = (moving && !reduceMotion) ? Math.sin(t / 80) * .06 : 0;
  ctx.save(); ctx.translate(x, fy); ctx.scale(face * k, k);
  const coat = '#6b4426', dark = '#3e2614';
  ctx.lineCap = 'round';
  const leg = (lx: number, sw: number, col: string) => { ctx.strokeStyle = col; ctx.lineWidth = .055; ctx.beginPath(); ctx.moveTo(lx, -.26); ctx.lineTo(lx + sw, -.02); ctx.stroke(); ctx.fillStyle = '#1e140c'; ctx.fillRect(lx + sw - .03, -.04, .06, .04); };
  if (!front) {
    leg(-.22, -g, dark); leg(.2, g, dark);
    ctx.strokeStyle = dark; ctx.lineWidth = .05; ctx.beginPath(); ctx.moveTo(-.32, -.36); ctx.quadraticCurveTo(-.44, -.28, -.42, -.12); ctx.stroke();
    ctx.restore(); return;
  }
  leg(-.16, g, coat); leg(.26, -g, coat);
  const gr = ctx.createLinearGradient(0, -.5, 0, -.2); gr.addColorStop(0, '#8a5a34'); gr.addColorStop(1, coat);
  ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, -.34, .34, .13, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(.22, -.42); ctx.quadraticCurveTo(.3, -.62, .38, -.66); ctx.lineTo(.47, -.6); ctx.quadraticCurveTo(.4, -.48, .32, -.3); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(.45, -.6, .09, .05, .5, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2a1a0e'; ctx.lineWidth = .035; ctx.beginPath(); ctx.moveTo(.24, -.44); ctx.quadraticCurveTo(.3, -.62, .37, -.68); ctx.stroke();
  ctx.fillStyle = '#5a2e1a'; ctx.fillRect(-.12, -.47, .2, .08);
  ctx.restore();
}
export function artPerson(u: Unit, x: number, y: number, s: number, t: number, dim: boolean): boolean {
  if (u.mounted) return artRider(u, x, y, s, t, dim);
  const kind = u.type === 'guerriero' ? 'guerriero' : u.armed ? 'milizia' : (u.skill ?? 'colono');
  const base = 'personaggi/' + kind;
  // figure senza immagine propria: si usa quella più vicina
  const FALLBACK: Record<string, string> = { esploratore: 'colono', veterano: 'milizia', missionario: 'oratore', agronomo: 'agricoltore' };
  let key = variant(base, u.id) ?? (FALLBACK[kind] ? variant('personaggi/' + FALLBACK[kind], u.id) : null);
  if (!key) return false;
  let bob = 0;
  if (isMoving(u.id) && !reduceMotion) {
    const f = 1 + Math.floor(t / 125) % 4;
    if (imgs.has(base + '_cammina_' + f)) key = base + '_cammina_' + f;
    else bob = Math.abs(Math.sin(t / 90)) * s * .035;
  }
  const rival = u.own !== 'p' && u.own !== 'n';
  const im = rival ? tinted(key, FACT[u.own].col) : get(key);
  if (!im) return false;
  const fy = y + s * .31;
  ctx.save(); if (dim) ctx.globalAlpha = .72;
  shadow(x + s * .04, fy + s * .02, s * .28, s * .085);
  // anello della fazione: discreto per il giocatore, pieno per rivali e nativi
  ctx.strokeStyle = rival ? FACT[u.own].col : u.own === 'n' ? '#8a5a33' : 'rgba(240,234,214,.55)';
  ctx.lineWidth = Math.max(1.2, s * (rival ? .05 : .035)); ctx.beginPath(); ctx.ellipse(x, fy, s * .24, s * .075, 0, 0, 7); ctx.stroke();
  blit(im, x, fy - bob, s * PERSON.w, PERSON.ax, PERSON.ay, faceOf(u.id));
  ctx.restore();
  return true;
}

const RIDER_W = PERSON.w * 1.3;
/** In sella: immagine del cavaliere se c'è, altrimenti cavallo disegnato con sopra la figura illustrata. */
function artRider(u: Unit, x: number, y: number, s: number, t: number, dim: boolean): boolean {
  const rival = u.own !== 'p' && u.own !== 'n', face = faceOf(u.id), moving = isMoving(u.id), fy = y + s * .31;
  const rk = variant(u.armed && imgs.has('personaggi/cavaliere_armato') ? 'personaggi/cavaliere_armato' : 'personaggi/cavaliere', u.id);
  const pk = variant('personaggi/esploratore', u.id) ?? variant('personaggi/' + (u.armed ? 'milizia' : (u.skill ?? 'colono')), u.id) ?? variant('personaggi/colono', u.id);
  if (!rk && !pk) return false;
  ctx.save(); if (dim) ctx.globalAlpha = .72;
  shadow(x + s * .04, fy + s * .02, s * .42, s * .1);
  ctx.strokeStyle = rival ? FACT[u.own].col : 'rgba(240,234,214,.55)';
  ctx.lineWidth = Math.max(1.2, s * (rival ? .05 : .035)); ctx.beginPath(); ctx.ellipse(x, fy, s * .38, s * .09, 0, 0, 7); ctx.stroke();
  const bob = moving && !reduceMotion ? Math.abs(Math.sin(t / 80)) * s * .03 : 0;
  if (rk) {
    const im = rival ? tinted(rk, FACT[u.own].col) : get(rk);
    if (im) blit(im, x, fy - bob, s * RIDER_W, PERSON.ax, PERSON.ay, face);
  } else if (pk) {
    const im = rival ? tinted(pk, FACT[u.own].col) : get(pk);
    drawHorse(x, fy - bob, s, face, t, moving, false);
    // il cavaliere siede: i piedi finiscono dietro il corpo del cavallo, disegnato dopo
    if (im) blit(im, x - face * s * .05, fy - s * .3 - bob, s * PERSON.w * .82, PERSON.ax, PERSON.ay, face);
    drawHorse(x, fy - bob, s, face, t, moving, true);
  }
  ctx.restore();
  return true;
}

/** Pescosità delle acque costiere: da 1 a 3 pesci in fila nella parte bassa della casella. */
export function artFish(x: number, y: number, s: number, n: number): boolean {
  const im = get('luoghi/pesce'); if (!im) return false;
  const z = s * .38, step = s * .31, cx = x - s * .2, by = y + s * .66;
  for (let i = 0; i < n; i++) {
    const fx = cx + (i - (n - 1) / 2) * step, fy = by - (i % 2 ? s * .05 : 0);
    ctx.drawImage(im, fx - z / 2, fy - z, z, z);
  }
  return true;
}
export function artTreasure(x: number, y: number, s: number): boolean {
  const im = get('luoghi/tesoro'); if (!im) return false;
  blit(im, x, y + s * .3, s * RUIN.w * .6, RUIN.ax, RUIN.ay);
  return true;
}

/** Scala della nave sulla mappa rispetto al veliero. */
const SHIP_SCALE = { veliero: 1, mercantile: .8, vascello: 1.1 } as const;
export function artShip(u: Unit, x: number, y: number, s: number, dim: boolean): boolean {
  const kind = shipKind(u), own = imgs.has('navi/' + kind), key = own ? 'navi/' + kind : 'navi/veliero';
  if (!imgs.has(key)) return false;
  // tutte le illustrazioni hanno la stessa tela: la scala dà a ogni nave la sua stazza
  // (finché manca l'illustrazione del suo tipo, si usa il veliero)
  s *= SHIP_SCALE[kind];
  const col = companyColor(u.own) ?? '#1f7368', hasMask = imgs.has(key + '_maschera');
  const im = hasMask ? tinted(key, col)! : get(key)!;
  const face = faceOf(u.id), wy = y + s * .28;
  ctx.save(); if (dim) ctx.globalAlpha = .75;
  shadow(x, wy + s * .02, s * .55, s * .07, .16);
  if (isMoving(u.id)) {
    ctx.strokeStyle = 'rgba(235,245,250,.55)'; ctx.lineWidth = Math.max(1, s * .03); ctx.lineCap = 'round';
    const bx = x - face * s * .6;
    ctx.beginPath(); ctx.moveTo(bx, wy - s * .02); ctx.quadraticCurveTo(bx - face * s * .3, wy - s * .05, bx - face * s * .5, wy - s * .14);
    ctx.moveTo(bx, wy + s * .03); ctx.quadraticCurveTo(bx - face * s * .3, wy + s * .07, bx - face * s * .5, wy + s * .15); ctx.stroke();
  }
  blit(im, x, wy, s * SHIP.w, SHIP.ax, SHIP.ay, face);
  ctx.fillStyle = 'rgba(30,80,100,.35)'; ctx.beginPath(); ctx.ellipse(x, wy + s * .01, s * .62, s * .04, 0, 0, 7); ctx.fill();
  if (!hasMask) pennant(x - face * s * .55, y - s * .3, s, col);
  ctx.restore();
  return true;
}

/** rp = avanzamento dell'animazione di nascita, da 0 a 1 */
export function artColony(o: Colony, x: number, y: number, s: number, rp: number): boolean {
  const pop = colWorkers(o).length, want = pop >= 10 ? 4 : pop >= 6 ? 3 : pop >= 3 ? 2 : 1;
  let key: string | null = null;
  for (let i = want; i >= 1 && !key; i--) if (imgs.has('luoghi/colonia_' + i)) key = 'luoghi/colonia_' + i;
  for (let i = want + 1; i <= 4 && !key; i++) if (imgs.has('luoghi/colonia_' + i)) key = 'luoghi/colonia_' + i;
  if (!key) return false;
  const col = companyColor(o.own) ?? '#1f7368', hasMask = imgs.has(key + '_maschera');
  const im = hasMask ? tinted(key, col)! : get(key)!;
  const by = y + s * .36, sc = rp >= 1 ? 1 : .55 + .45 * ease.outBack(clamp01(rp)), w = s * PLACE.w * sc;
  ctx.save(); ctx.globalAlpha = clamp01(rp * 2.5);
  const back = o.b.palizzata ? get('luoghi/palizzata_retro') : null, front = o.b.palizzata ? get('luoghi/palizzata_fronte') : null;
  if (back) blit(back, x, by, w, PLACE.ax, PLACE.ay);
  blit(im, x, by, w, PLACE.ax, PLACE.ay);
  if (front) blit(front, x, by, w, PLACE.ax, PLACE.ay);
  if (!hasMask) pennant(x + s * .5, y - s * .3, s, col);
  ctx.restore();
  return true;
}

export function artVillage(v: Village, x: number, y: number, s: number): boolean {
  let seed = 0; for (const ch of v.name) seed = seed * 31 + ch.charCodeAt(0);
  const list = [1, 2, 3].map(i => 'luoghi/villaggio_' + i).filter(k => imgs.has(k));
  if (!list.length) return false;
  blit(get(list[Math.abs(seed) % list.length])!, x, y + s * .36, s * PLACE.w, PLACE.ax, PLACE.ay);
  return true;
}
export function artEmporio(x: number, y: number, s: number): boolean {
  const im = get('luoghi/emporio'); if (!im) return false;
  blit(im, x, y + s * .36, s * PLACE.w, PLACE.ax, PLACE.ay);
  return true;
}
export function artRuin(x: number, y: number, s: number): boolean {
  const im = get('luoghi/rovine'); if (!im) return false;
  blit(im, x, y + s * .3, s * RUIN.w, RUIN.ax, RUIN.ay);
  return true;
}
/** Cantiere: lo stadio avanza con p (0–1); il colono che martella usa i fotogrammi, se ci sono. */
export function artSite(u: Unit, x: number, y: number, s: number, p: number, phase: number): { site: boolean; worker: boolean } {
  const stage = p < .34 ? 1 : p < .67 ? 2 : 3;
  let key: string | null = null;
  for (let i = stage; i >= 1 && !key; i--) if (imgs.has('luoghi/cantiere_' + i)) key = 'luoghi/cantiere_' + i;
  if (key) blit(get(key)!, x + s * .15, y + s * .36, s * PLACE.w * .85, PLACE.ax, PLACE.ay);
  // fotogrammi disponibili; se ne manca qualcuno si usa il più vicino, mai il disegno in codice a intermittenza
  const frames = [1, 2, 3, 4].filter(i => imgs.has('personaggi/colono_martella_' + i));
  const want = phase < .45 ? 1 : phase < .7 ? 2 : phase < .8 ? 3 : 4;
  const frame = frames.length ? frames.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a) : 0;
  const wk = frame ? get('personaggi/colono_martella_' + frame) : null;
  const wx = x - s * .42, fy = y + s * .34;
  if (wk) {
    shadow(wx + s * .04, fy + s * .02, s * .28, s * .085);
    blit(wk, wx, fy, s * PERSON.w, PERSON.ax, PERSON.ay, 1);
    return { site: !!key, worker: true };
  }
  // senza fotogrammi: la figura illustrata del colono si china in avanti a ogni colpo
  const pk = variant('personaggi/' + (u.skill ?? 'colono'), u.id) ?? variant('personaggi/colono', u.id);
  const rival = u.own !== 'p' && u.own !== 'n';
  const im = pk ? (rival ? tinted(pk, FACT[u.own].col) : get(pk)) : null;
  if (!im) return { site: !!key, worker: false };
  const lean = reduceMotion ? 0 : phase < .7 ? -.05 * ease.outCubic(phase / .7) : phase < .8 ? -.05 + .19 * ((phase - .7) / .1) : .14 * (1 - (phase - .8) / .2);
  shadow(wx + s * .04, fy + s * .02, s * .28, s * .085);
  ctx.save(); ctx.translate(wx, fy); ctx.rotate(lean); ctx.translate(-wx, -fy);
  blit(im, wx, fy, s * PERSON.w * .95, PERSON.ax, PERSON.ay, 1);
  ctx.restore();
  return { site: !!key, worker: true };
}
