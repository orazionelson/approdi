// Prepara le immagini per il gioco: toglie lo sfondo uniforme (per esempio il bianco dei JPEG di Gemini),
// ritaglia, scala e posa ogni soggetto sul suo punto di appoggio, come chiede la scheda tecnica degli sprite.
//
// Uso: metti le immagini originali in art/originali/ con il nome dello sprite (es. agricoltore.jpg, veliero.jpeg),
// poi lancia `npm run sprite`. Gli sprite pronti (WebP con trasparenza) finiscono in art/personaggi, art/navi,
// art/luoghi, e art/anteprima.png mostra il risultato su fondo scuro, con il punto di appoggio segnato in rosso.
// Gli originali restano nel progetto: quando lo strumento migliora, basta rilanciarlo per rigenerare tutto.
import sharp from 'sharp';
import { readdirSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, parse } from 'node:path';

const IN = process.argv[2] || 'art/originali';
const OUT = process.argv[3] || 'art';

const PEOPLE = ['maestro_ascia', 'mastro_fabbro', 'pilota', 'capitano', 'agronomo', 'veterano', 'missionario', 'esploratore', 'cavaliere', 'cavaliere_armato', 'colono', 'agricoltore', 'pescatore', 'boscaiolo', 'minatore', 'raccoglitore', 'falegname', 'fabbro', 'tessitore', 'oratore', 'milizia', 'guerriero'];
const BUILDINGS = ['falegnameria', 'fucina', 'tessitoria', 'consiglio', 'palizzata_edificio', 'magazzino', 'molo', 'porto', 'cantiere_navale', 'scuderia', 'officine', 'scuola', 'collegio', 'accademia'];
const PLACES = ['palizzata', 'colonia_1', 'colonia_2', 'colonia_3', 'colonia_4', 'palizzata_retro', 'palizzata_fronte', 'cantiere_1', 'cantiere_2', 'cantiere_3', 'villaggio_1', 'villaggio_2', 'villaggio_3', 'emporio'];

// Tele della scheda tecnica (già a doppia definizione rispetto a come appaiono sullo schermo).
// fit: quanto deve misurare il soggetto; anchor: dove va il punto di appoggio.
const KINDS = {
  person: { dir: 'personaggi', W: 256, H: 256, fitH: 200, maxW: 240, ax: 128, ay: 236 },
  ship: { dir: 'navi', W: 512, H: 384, fitW: 400, maxH: 288, ax: 256, ay: 300 },
  // luoghi: il fondo dello spiazzo va a circa l'83% dell'altezza, così il suo centro cade sul punto di appoggio (75%)
  place: { dir: 'luoghi', W: 512, H: 384, fitW: 410, maxH: 305, ax: 256, ay: 318 },
  // edifici: piccole illustrazioni per i pannelli della colonia
  building: { dir: 'edifici', W: 256, H: 192, fitW: 228, maxH: 172, ax: 128, ay: 180 },
  ruin: { dir: 'luoghi', W: 384, H: 288, fitW: 300, maxH: 228, ax: 192, ay: 239 },
  // segni sulla mappa (il pesce della pescosità): piccoli, il soggetto riempie la tela
  mark: { dir: 'luoghi', W: 128, H: 128, fitW: 124, maxH: 124, ax: 64, ay: 126 },
};

// Maschere di colore generate in automatico: i pixel con questa tinta prenderanno il colore della fazione.
// hue in gradi (0–360); sat minima o satMax massima, val minima, tra 0 e 1. Vale anche per le varianti (milizia_2…).
const AUTO_MASK = {
  milizia: { hue: [195, 255], sat: .15, val: .08, what: 'la giubba blu' },
  cavaliere_armato: { hue: [195, 255], sat: .15, val: .08, what: 'la giubba blu' },
  // bandiere bianche: chiare, poco sature, nella parte alta del soggetto (top = frazione dell'altezza)
  veliero: { satMax: .16, val: .55, top: .16, blob: true, what: 'la bandiera' },
  mercantile: { satMax: .16, val: .55, top: .16, blob: true, what: 'la bandiera' },
  vascello: { satMax: .16, val: .55, top: .16, blob: true, what: 'la bandiera' },
  colonia_1: { satMax: .16, val: .55, top: .22, blob: true, what: 'la bandiera' },
};
// Le colonie crescono con lo stadio: l'avamposto occupa meno spazio della cittadina.
const SIZE = { colonia_1: .8, colonia_2: .88, colonia_3: .95, colonia_4: 1, palizzata: 1.08 };
function hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
function autoMask(rgba, spec, w, b) {
  const m = Buffer.alloc(rgba.length);
  let n = 0;
  const yMax = spec.top ? b.y0 + b.h * spec.top : Infinity;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 8) continue;
    if ((i / 4 / w | 0) > yMax) continue;
    const [hh, ss, vv] = hsv(rgba[i], rgba[i + 1], rgba[i + 2]);
    const okHue = spec.hue ? hh >= spec.hue[0] && hh <= spec.hue[1] : true;
    const okSat = spec.satMax != null ? ss <= spec.satMax : ss >= spec.sat;
    if (okHue && okSat && vv >= spec.val) { m[i] = m[i + 1] = m[i + 2] = 255; m[i + 3] = rgba[i + 3]; n++; }
  }
  // blob: tiene solo la macchia principale (la bandiera) e scarta i riflessi sparsi su corde e legno
  if (spec.blob && n) {
    const h = rgba.length / 4 / w, lab = new Int32Array(w * h).fill(-1), sizes = [];
    for (let p0 = 0; p0 < w * h; p0++) {
      if (lab[p0] >= 0 || !m[p0 * 4 + 3]) continue;
      const id = sizes.length, st = [p0]; lab[p0] = id; let c = 0;
      while (st.length) {
        const p = st.pop(), x = p % w; c++;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
          if (q < 0 || q >= w * h || lab[q] >= 0 || !m[q * 4 + 3]) continue;
          lab[q] = id; st.push(q);
        }
      }
      sizes.push(c);
    }
    // macchia principale, più le macchie vicine (la bandiera divisa da una piega); le lontane (comignoli, corde) no
    const bb = sizes.map(() => [w, h, -1, -1]);
    for (let p = 0; p < w * h; p++) { const l = lab[p]; if (l < 0) continue; const x = p % w, y = p / w | 0, r = bb[l]; if (x < r[0]) r[0] = x; if (y < r[1]) r[1] = y; if (x > r[2]) r[2] = x; if (y > r[3]) r[3] = y; }
    const top = sizes.indexOf(Math.max(...sizes)), B = bb[top], mx = (B[2] - B[0]) * .45 + 2, my = (B[3] - B[1]) * .08 + 2;
    const keep = bb.map(r => r[2] >= B[0] - mx && r[0] <= B[2] + mx && r[3] >= B[1] - my && r[1] <= B[3] + my);
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let l = 0; l < sizes.length; l++) if (keep[l]) { const r = bb[l]; x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[2]); y1 = Math.max(y1, r[3]); }
    y0 = Math.max(y0, B[1] - my); y1 = Math.min(y1, B[3] + my); // non scende verso vele e pennoni
    m.fill(0); n = 0;
    // dentro quel riquadro prende tutta la stoffa chiara e poco satura, anche nelle pieghe in ombra
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = (y * w + x) * 4; if (rgba[i + 3] < 8) continue;
      const [, ss, vv] = hsv(rgba[i], rgba[i + 1], rgba[i + 2]);
      if (ss <= spec.satMax + .06 && vv >= .32) { m[i] = m[i + 1] = m[i + 2] = 255; m[i + 3] = rgba[i + 3]; n++; }
    }
  }
  return { m, n };
}

const clean = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[\s-]+/g, '_');
function classify(name) {
  const base = name.replace(/_maschera$/, '');
  const root = base.replace(/_cammina_\d$/, '').replace(/_martella_\d$/, '').replace(/_\d$/, '');
  if (PEOPLE.includes(root) || /^colono_martella_\d$/.test(base)) return 'person';
  if (['veliero', 'mercantile', 'vascello'].includes(root)) return 'ship';
  if (base === 'rovine' || base === 'tesoro') return 'ruin';
  if (base === 'pesce') return 'mark';
  if (BUILDINGS.includes(base)) return 'building';
  if (PLACES.includes(base) || /^villaggio_\d$/.test(base)) return 'place';
  return null;
}

/** Toglie lo sfondo uniforme collegato ai bordi; restituisce l'immagine RGBA e un avviso se lo sfondo non era uniforme. */
function removeBackground(px, w, h, wide, fine, dropShadow, water) {
  const at = (x, y) => (y * w + x) * 4;
  // colore dello sfondo: mediana dei pixel del bordo
  const border = [];
  for (let x = 0; x < w; x += 2) { border.push(at(x, 0), at(x, h - 1)); }
  for (let y = 0; y < h; y += 2) { border.push(at(0, y), at(w - 1, y)); }
  const med = k => { const v = border.map(i => px[i + k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  let bg = [med(0), med(1), med(2)];
  // finta trasparenza: alcuni generatori disegnano la scacchiera grigia e bianca invece di lasciare lo sfondo vuoto
  const lum = i => (px[i] + px[i + 1] + px[i + 2]) / 3, spread = i => Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]);
  const bl = border.map(lum).sort((a, b) => a - b), lo = bl[Math.floor(bl.length * .1)], hi = bl[Math.floor(bl.length * .9)];
  const checker = border.filter(i => spread(i) < 14).length / border.length > .9 && hi - lo > 35;
  const dist = checker
    ? i => Math.max(spread(i), lum(i) < lo - 4 ? lo - 4 - lum(i) : lum(i) > hi + 4 ? lum(i) - hi - 4 : 0)
    : i => Math.max(Math.abs(px[i] - bg[0]), Math.abs(px[i + 1] - bg[1]), Math.abs(px[i + 2] - bg[2]));
  // acqua disegnata attorno a isolotti: azzurro-grigia, si toglie (il mare lo disegna il gioco)
  const isWater = i => water && px[i + 2] >= px[i] + 5 && px[i + 1] >= px[i] - 2 && lum(i) > 55 && lum(i) < 238 && spread(i) < 80;
  const feather = wide;
  if (checker) { wide = false; }
  const notBg = border.filter(i => dist(i) > 24).length / border.length;
  void bg;
  // riempimento dai bordi attraverso i pixel quasi identici allo sfondo
  const HARD = 14, SOFT = 70;
  const state = new Uint8Array(w * h); // 1 = sfondo
  const stack = [];
  const push = (x, y) => { const p = y * w + x; if (!state[p] && (dist(p * 4) <= HARD || isWater(p * 4))) { state[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop(), x = p % w, y = (p / w) | 0;
    if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
  }
  // sacche di sfondo chiuse dentro la figura (tra braccio e fianco, tra canna e lenza):
  // si tolgono se sono piatte come lo sfondo e non minuscole; i bianchi degli abiti sono sfumati e restano
  const MIN_POCKET = fine ? 4 : Math.max(12, Math.round(w * h / 60000)), R = fine ? 3 : 2;
  // nei luoghi lo sfondo visto tra travi e impalcature è un po' ombreggiato: tolleranza più ampia
  const PT = wide ? 26 : HARD, FLAT = wide ? 16 : 9;
  const seen = new Uint8Array(w * h);
  let pockets = 0;
  for (let p0 = 0; p0 < w * h; p0++) {
    if (state[p0] || seen[p0] || dist(p0 * 4) > PT) continue;
    const comp = [p0], st = [p0]; seen[p0] = 1; let flat = 0, light = 0, dark = 0;
    while (st.length) {
      const p = st.pop(), x = p % w, y = (p / w) | 0;
      if (dist(p * 4) <= FLAT) flat++;
      if (checker) { const L = lum(p * 4); if (L > (lo + hi) / 2 + 10) light++; else if (L < (lo + hi) / 2 - 10) dark++; }
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q < 0 || seen[q] || state[q] || dist(q * 4) > PT) continue;
        seen[q] = 1; st.push(q); comp.push(q);
      }
    }
    // con la scacchiera, una sacca è sfondo solo se ne ha il motivo chiaro/scuro: il ferro grigio uniforme resta
    const pattern = !checker || (light > comp.length * .2 && dark > comp.length * .2);
    if (comp.length >= MIN_POCKET && flat / comp.length > .6 && pattern) { for (const p of comp) state[p] = 1; pockets++; }
  }
  const out = Buffer.from(px);
  const unmix = (i, a) => { const b0 = checker ? (lum(i) < (lo + hi) / 2 ? [lo, lo, lo] : [hi, hi, hi]) : bg; for (let k = 0; k < 3; k++) out[i + k] = a > 0.02 ? Math.max(0, Math.min(255, Math.round((px[i + k] - (1 - a) * b0[k]) / a))) : px[i + k]; out[i + 3] = Math.round(a * 255); };
  // luoghi: lo spiazzo di terra sfuma nello sfondo; tutta la sfumatura collegata diventa trasparenza graduale
  if (wide || dropShadow) {
    const WIDE = dropShadow ? 90 : 110, st2 = [];
    for (let p = 0; p < w * h; p++) if (state[p] === 1) st2.push(p);
    while (st2.length) {
      const p = st2.pop(), x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q < 0 || state[q]) continue;
        // solo passaggi graduali: un bordo netto (sfondo → bandiera o tenda chiara) ferma la sfumatura
        const dq = dist(q * 4);
        if (dq <= WIDE && dq - dist(p * 4) <= 9) { state[q] = 2; st2.push(q); }
      }
    }
    for (let p = 0; p < w * h; p++) {
      if (state[p] !== 2) continue;
      const i = p * 4;
      // personaggi: l'ombra a terra disegnata dal generatore (grigia, sfumata) si toglie del tutto; il gioco ha la sua
      if (dropShadow) { const mx = Math.max(px[i], px[i + 1], px[i + 2]), mn = Math.min(px[i], px[i + 1], px[i + 2]); if (mx - mn < 22) { state[p] = 1; continue; } }
      unmix(i, Math.max(0, Math.min(1, (dist(i) - HARD) / (WIDE - HARD))) ** .8);
    }
  }
  for (let p = 0; p < w * h; p++) if (state[p] === 1) out[p * 4 + 3] = 0;
  // bordo morbido: i pixel vicini allo sfondo vengono "separati" dal suo colore
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; if (state[p]) continue;
    let near = false;
    for (let dy = -R; dy <= R && !near; dy++) for (let dx = -R; dx <= R && !near; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && state[ny * w + nx] === 1) near = true;
    }
    if (!near) continue;
    const i = p * 4, d = dist(i);
    if (d >= SOFT) continue;
    unmix(i, Math.max(0, Math.min(1, (d - HARD) / (SOFT - HARD))));
  }
  // scacchiera: i pixel grigi neutri rimasti sul bordo sono residui del motivo, non del soggetto
  if (checker) for (let pass = 0; pass < 3; pass++) {
    const drop = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x, i = p * 4; if (!out[i + 3]) continue;
      if (out[i - 4 + 3] && out[i + 4 + 3] && out[i - w * 4 + 3] && out[i + w * 4 + 3]) continue;
      if (spread(i) < 18 && lum(i) > lo - 30) drop.push(i);
    }
    for (const i of drop) out[i + 3] = 0;
  }
  // luoghi: il bordo dello spiazzo sfuma su qualche pixel, così non resta un contorno chiaro sul terreno
  if (feather) {
    const N = Math.max(6, Math.round(Math.min(w, h) / 55)), d = new Uint16Array(w * h);
    for (let p = 0; p < w * h; p++) d[p] = out[p * 4 + 3] < 40 ? 0 : 999;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w + x; if (!d[p]) continue; let v = d[p]; if (x) v = Math.min(v, d[p - 1] + 1); if (y) v = Math.min(v, d[p - w] + 1); d[p] = v; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const p = y * w + x; if (!d[p]) continue; let v = d[p]; if (x < w - 1) v = Math.min(v, d[p + 1] + 1); if (y < h - 1) v = Math.min(v, d[p + w] + 1); d[p] = v; }
    // solo lo spiazzo, nella parte bassa: pennoni, bandiere e gru in alto restano netti
    let top = h, bot = 0; for (let p = 0; p < w * h; p++) if (out[p * 4 + 3] > 40) { const y = p / w | 0; if (y < top) top = y; if (y > bot) bot = y; }
    const yMin = top + (bot - top) * .45;
    for (let p = 0; p < w * h; p++) if (d[p] && d[p] < N && p / w >= yMin) out[p * 4 + 3] = Math.round(out[p * 4 + 3] * (d[p] / N) ** 1.6);
  }
  return { rgba: out, warn: notBg > .15 ? 'lo sfondo non sembra uniforme: controlla l’anteprima' : null };
}

function bbox(rgba, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rgba[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
/** Per i personaggi il punto di appoggio è il centro dei piedi, non il centro dell'immagine (gli attrezzi sporgono). */
function feetX(rgba, w, b) {
  let sum = 0, n = 0;
  for (let y = b.y1 - Math.max(2, Math.round(b.h * .06)); y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (rgba[(y * w + x) * 4 + 3] > 120) { sum += x; n++; }
  return n ? sum / n : (b.x0 + b.x1) / 2;
}

/**
 * Palizzata: da un recinto completo ricava la metà dietro (disegnata prima delle case) e quella davanti (dopo).
 * Per ogni colonna i pali sono le file di pixel scuri: quella in alto è la parete di fondo, quella in basso la
 * parete davanti; il terreno chiaro (dentro e fuori) viene scartato.
 */
function splitPalisade(px, w, h) {
  const lum = i => (px[i] + px[i + 1] + px[i + 2]) / 3;
  const wall = (x, y) => lum((y * w + x) * 4) < 124;
  const GAP = Math.round(h * .012);
  // 1. file scure per colonna (pali), unendo i piccoli spazi tra un palo e l'altro
  const runs = [];
  for (let x = 0; x < w; x++) {
    const rs = []; let y = 0;
    while (y < h) {
      if (!wall(x, y)) { y++; continue; }
      let y0 = y, y1 = y, gap = 0;
      for (y = y + 1; y < h; y++) { if (wall(x, y)) { y1 = y; gap = 0; } else if (++gap > GAP) break; }
      rs.push([y0, y1]);
    }
    runs.push(rs.filter(([a, b]) => b - a > h * .05));
  }
  const inRun = new Uint8Array(w * h);
  runs.forEach((rs, x) => { for (const [y0, y1] of rs) for (let y = y0; y <= y1; y++) inRun[y * w + x] = 1; });
  // 2. ovale della base e altezza dei pali, misurati sulle colonne centrali dove si vedono entrambe le pareti
  const cols = runs.map((r, x) => r.length ? x : -1).filter(x => x >= 0);
  const xmin = cols[0], xmax = cols[cols.length - 1], cx = (xmin + xmax) / 2, a = (xmax - xmin) / 2;
  const med = v => v.sort((p, q) => p - q)[v.length >> 1], pct = (v, k) => v.sort((p, q) => p - q)[Math.floor(v.length * k)];
  const yb = [], yf = [], hb = [], hf = [];
  for (let x = Math.round(cx - a * .3); x <= cx + a * .3; x++) {
    const r = runs[x]; if (!r || r.length < 2) continue;
    yb.push(r[0][1]); yf.push(r[r.length - 1][1]); hb.push(r[0][1] - r[0][0]); hf.push(r[r.length - 1][1] - r[r.length - 1][0]);
  }
  if (!yb.length) throw new Error('palizzata: non trovo le due pareti del recinto');
  const yB = med(yb), yF = med(yf), cy = (yB + yF) / 2, bb = (yF - yB) / 2;
  const HB = pct(hb, .8) * 1.1, HF = pct(hf, .8) * 1.1;
  // 3. ogni pixel scuro appartiene alla parete davanti se sta sopra la base anteriore entro l'altezza dei pali,
  //    altrimenti a quella di fondo; il terreno fuori da queste fasce si scarta
  const back = Buffer.alloc(px.length), front = Buffer.alloc(px.length);
  for (let x = Math.max(0, Math.floor(xmin - 4)); x <= Math.min(w - 1, xmax + 4); x++) {
    const t = (x - cx) / (a * 1.02), e = bb * Math.sqrt(Math.max(0, 1 - t * t));
    const f = cy + e, k = cy - e;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4, L = lum(i);
      if (L >= 130 || !inRun[y * w + x]) continue;
      const alpha = L < 108 ? 255 : Math.round(255 * (130 - L) / 22);
      const buf = y <= f && y >= f - HF ? front : y <= k + 2 && y >= k - HB ? back : null;
      if (!buf) continue;
      buf[i] = px[i]; buf[i + 1] = px[i + 1]; buf[i + 2] = px[i + 2]; buf[i + 3] = alpha;
    }
  }
  return { back, front };
}

async function prepare(file, name, kind, shared) {
  const K = KINDS[kind];
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  let rgba = data, warn = [];
  const opaque = (() => { for (let i = 3; i < data.length; i += 4 * 97) if (data[i] < 250) return false; return true; })();
  const isMask = name.endsWith('_maschera');
  if (isMask && opaque) {
    // maschera in JPEG: bianco = tinta, nero = niente → la luminosità diventa trasparenza
    rgba = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i += 4) { const l = (data[i] + data[i + 1] + data[i + 2]) / 3; rgba[i] = rgba[i + 1] = rgba[i + 2] = 255; rgba[i + 3] = l > 128 ? 255 : 0; }
  }
  let split = null;
  if (name === 'palizzata') {
    split = splitPalisade(data, w, h);
    rgba = Buffer.alloc(data.length);
    for (let i = 3; i < data.length; i += 4) rgba[i] = Math.max(split.back[i], split.front[i]);
  } else if (opaque && !isMask) {
    const r = removeBackground(data, w, h, kind === 'place' || kind === 'ruin' || kind === 'building', kind === 'ship', kind === 'person', name === 'emporio' || name === 'rovine'); rgba = r.rgba; if (r.warn) warn.push(r.warn);
  }
  const b = shared?.bbox ?? bbox(rgba, w, h);
  if (!b) throw new Error('immagine vuota dopo aver tolto lo sfondo');
  if (b.x0 <= 1 || b.y0 <= 1 || b.x1 >= w - 2 || b.y1 >= h - 2) warn.push('il soggetto tocca il bordo: potrebbe essere tagliato');
  // scala
  // nave: la parte sotto la linea di galleggiamento (chiglia, timone) sfuma come se fosse immersa
  let anchorRow = b.y1;
  if (kind === 'ship' && !isMask) {
    anchorRow = b.y1 - Math.round(b.h * .09);
    if (rgba === data) rgba = Buffer.from(data);
    for (let y = anchorRow + 1; y <= b.y1; y++) {
      const f = .55 - .4 * (y - anchorRow) / (b.y1 - anchorRow);
      for (let x = b.x0; x <= b.x1; x++) { const i = (y * w + x) * 4 + 3; rgba[i] = Math.round(rgba[i] * f); }
    }
  }
  if (shared?.anchorRow != null) anchorRow = shared.anchorRow;
  let scale = shared?.scale;
  if (!scale) {
    const k = SIZE[name] ?? 1;
    if (K.fitH) scale = Math.min(K.fitH / b.h, K.maxW / b.w) * k;
    else scale = Math.min(K.fitW / b.w, K.maxH / b.h) * k;
  }
  const ax = shared?.ax ?? (kind === 'person' ? feetX(rgba, w, b) : (b.x0 + b.x1) / 2);
  const dir = join(OUT, K.dir); mkdirSync(dir, { recursive: true });
  const place = async (buf, outName) => {
    const sw = Math.max(1, Math.round(b.w * scale)), sh = Math.max(1, Math.round(b.h * scale));
    const piece = await sharp(buf, { raw: { width: w, height: h, channels: 4 } })
      .extract({ left: b.x0, top: b.y0, width: b.w, height: b.h })
      .resize(sw, sh, { kernel: 'lanczos3' }).png().toBuffer();
    let left = Math.round(K.ax - (ax - b.x0) * scale), top = Math.round(K.ay - (anchorRow - b.y0 + 1) * scale);
    // il soggetto deve restare nella tela
    const cl = Math.max(0, -left), ct = Math.max(0, -top), cr = Math.max(0, left + sw - K.W), cb = Math.max(0, top + sh - K.H);
    let input = piece;
    if (cl || ct || cr || cb) {
      if (!outName.endsWith('_maschera')) warn.push('esce dalla tela di ' + Math.max(cl, ct, cr, cb) + ' px: tagliato');
      input = await sharp(piece).extract({ left: cl, top: ct, width: sw - cl - cr, height: sh - ct - cb }).toBuffer();
      left += cl; top += ct;
    }
    const f = join(dir, outName + '.webp');
    for (const old of ['.png', '.webp']) { try { rmSync(join(dir, outName + old)); } catch { /* non c'era */ } }
    await sharp({ create: { width: K.W, height: K.H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input, left, top }]).webp({ quality: 88, alphaQuality: 95, effort: 6, smartSubsample: true }).toFile(f);
    return f;
  };
  if (split) {
    await place(split.back, 'palizzata_retro');
    const outFile = await place(split.front, 'palizzata_fronte');
    return { outFile, kind, warn, scale, bbox: b, ax, anchorRow };
  }
  const outFile = await place(rgba, name);
  const spec = AUTO_MASK[name] ?? AUTO_MASK[name.replace(/_cammina_\d$/, '').replace(/_\d$/, '')];
  if (spec && !isMask) {
    const { m, n } = autoMask(rgba, spec, w, b);
    if (n > 60) { await place(m, name + '_maschera'); warn.push('maschera automatica creata per ' + spec.what); }
    else warn.push('maschera automatica: nessun pixel di ' + spec.what + ' trovato');
  }
  return { outFile, kind, warn, scale, bbox: b, ax, anchorRow };
}

async function contactSheet(results) {
  const cell = 256, cols = 6, rows = Math.ceil(results.length / cols);
  const comps = [];
  for (const [i, r] of results.entries()) {
    const K = KINDS[r.kind], s = cell / Math.max(K.W, K.H);
    const img = await sharp(r.outFile).resize(Math.round(K.W * s), Math.round(K.H * s)).toBuffer();
    const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 20);
    comps.push({ input: img, left: x, top: y });
    const mx = Math.round(x + K.ax * s), my = Math.round(y + K.ay * s);
    const svg = `<svg width="${cell}" height="${cell + 20}" xmlns="http://www.w3.org/2000/svg"><rect x="0.5" y="0.5" width="${Math.round(K.W * s) - 1}" height="${Math.round(K.H * s) - 1}" fill="none" stroke="#3a4a50"/><text x="4" y="${cell + 14}" font-family="sans-serif" font-size="12" fill="#cfd8d6">${parse(r.outFile).name}</text></svg>`;
    comps.push({ input: Buffer.from(svg), left: x, top: y });
    const cross = `<svg width="13" height="13" xmlns="http://www.w3.org/2000/svg"><path d="M6.5 0V13M0 6.5H13" stroke="red" stroke-width="2"/></svg>`;
    comps.push({ input: Buffer.from(cross), left: Math.max(0, mx - 6), top: Math.max(0, my - 6) });
  }
  const file = join(OUT, 'anteprima.png');
  await sharp({ create: { width: cols * cell, height: rows * (cell + 20), channels: 4, background: { r: 30, g: 46, b: 40, alpha: 1 } } }).composite(comps).png().toFile(file);
  return file;
}

if (!existsSync(IN)) { console.log(`Nessuna cartella ${IN}: crea la cartella e mettici le immagini da preparare.`); process.exit(0); }
const files = readdirSync(IN).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).sort();
if (!files.length) { console.log(`Nessuna immagine in ${IN}.`); process.exit(0); }
const results = [], shared = new Map();
// prima le immagini principali, poi maschere e fotogrammi, che riusano le misure della loro immagine principale
const order = files.map(f => ({ f, name: clean(parse(f).name) })).sort((a, b) => (/_maschera$|_cammina_\d$|_martella_[2-9]$/.test(a.name) ? 1 : 0) - (/_maschera$|_cammina_\d$|_martella_[2-9]$/.test(b.name) ? 1 : 0));
for (const { f, name } of order) {
  const kind = classify(name);
  if (!kind) { console.log(`✗ ${f}: nome non riconosciuto (vedi art/LEGGIMI.md)`); continue; }
  const parent = name.endsWith('_maschera') ? name.replace(/_maschera$/, '')
    : /_cammina_\d$/.test(name) ? name.replace(/_cammina_\d$/, '')
      : /^colono_martella_[2-9]$/.test(name) ? 'colono_martella_1' : null;
  try {
    const sh = parent && shared.get(parent);
    // maschere: stesse misure dell'immagine; fotogrammi: stessa scala, piedi riallineati
    const r = await prepare(join(IN, f), name, kind, sh ? (name.endsWith('_maschera') ? sh : { scale: sh.scale }) : null);
    shared.set(name, { bbox: r.bbox, scale: r.scale, ax: r.ax, anchorRow: r.anchorRow });
    results.push(r);
    console.log(`✓ ${f} → ${r.outFile}${r.warn.length ? '  ⚠ ' + r.warn.join('; ') : ''}`);
  } catch (e) { console.log(`✗ ${f}: ${e.message}`); }
}
if (results.length) console.log('Anteprima: ' + await contactSheet(results));
