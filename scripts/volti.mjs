// Trova la testa di ogni personaggio (art/personaggi/*.webp) e scrive src/render/volti.ts,
// usato dai ritratti tondi per centrare il volto. Va rilanciato dopo `npm run sprite`: `npm run volti`.
// Per ogni sprite: la prima riga piena dall'alto è la cima della testa (o del cappello); nelle righe
// sotto si segue il tratto opaco che contiene la testa, ignorando attrezzi che sporgono di lato.
import sharp from 'sharp';
import { readdirSync, writeFileSync } from 'node:fs';
import { parse } from 'node:path';

const DIR = 'art/personaggi', HEAD = 40, A = 128;
const out = {};
for (const f of readdirSync(DIR).filter(f => /\.(webp|png)$/i.test(f)).sort()) {
  const { data, info } = await sharp(DIR + '/' + f).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, op = (x, y) => data[(y * W + x) * 4 + 3] > A;
  const runs = y => { const r = []; let s = -1; for (let x = 0; x <= W; x++) { const o = x < W && op(x, y); if (o && s < 0) s = x; if (!o && s >= 0) { if (x - s >= 3) r.push([s, x - 1]); s = -1; } } return r; };
  let y0 = 0; while (y0 < H && !runs(y0).length) y0++;
  // cima: il tratto più largo della prima riga; poi si scende seguendo il tratto più vicino al centro precedente
  let c = (([a, b]) => (a + b) / 2)(runs(y0).reduce((m, r) => r[1] - r[0] > m[1] - m[0] ? r : m));
  const cs = [];
  for (let y = y0; y < Math.min(H, y0 + HEAD); y++) {
    const r = runs(y); if (!r.length) continue;
    const best = r.reduce((m, q) => Math.abs((q[0] + q[1]) / 2 - c) < Math.abs((m[0] + m[1]) / 2 - c) ? q : m);
    if (best[1] - best[0] > 70) continue; // spalle o attrezzo di traverso: non è più la testa
    c = (best[0] + best[1]) / 2; cs.push(c);
  }
  cs.sort((a, b) => a - b);
  out['personaggi/' + parse(f).name.toLowerCase()] = [Math.round(cs[cs.length >> 1] ?? W / 2), y0];
}
writeFileSync('src/render/volti.ts', '// File generato da scripts/volti.mjs (npm run volti): non modificarlo a mano.\n'
  + '// Per ogni personaggio: [centro orizzontale della testa, cima della testa] in pixel della tela 256×256.\n'
  + 'export const VOLTI: Record<string, [number, number]> = {\n'
  + Object.entries(out).map(([k, v]) => `  '${k}': [${v[0]}, ${v[1]}],`).join('\n') + '\n};\n');
console.log(out);
