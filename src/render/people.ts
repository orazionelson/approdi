// Personaggi e navi: ogni mestiere ha abiti, cappello e attrezzo propri;
// carnagione e capelli cambiano da persona a persona.
import type { SkillKey } from '../engine/data';

let ctx: CanvasRenderingContext2D;
export function setPeopleCtx(c: CanvasRenderingContext2D) { ctx = c; }

const SKIN = ['#f1cba4', '#e3b48b', '#cf9a6c', '#b07a4f', '#8d5b38'];
const HAIR = ['#2a1d14', '#4a2f1d', '#7a5230', '#a8804f', '#161616', '#8f8a84'];
const PLAIN = ['#7d6a52', '#6b7a5a', '#8a6a4a', '#5f6f7f', '#7a5f6a'];
const pickH = <T,>(a: T[], id: number, salt: number) => a[Math.abs((id * 2654435761 + salt * 40503) | 0) % a.length];

function mix(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = n >> 8 & 255, b = n & 255;
  const f = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round(r + (f - r) * p); g = Math.round(g + (f - g) * p); b = Math.round(b + (f - b) * p);
  return `rgb(${r},${g},${b})`;
}
const line = (x1: number, y1: number, x2: number, y2: number, w: number, col: string) => {
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
};
const disc = (x: number, y: number, r: number, col: string) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };

type Look = {
  tunic: string; trousers: string; hat: 'cap' | 'straw' | 'beanie' | 'helmet' | 'scarf' | 'band' | 'top' | 'tricorn' | 'feather' | 'none';
  hatCol: string; tool: 'fork' | 'rod' | 'axe' | 'pick' | 'basket' | 'saw' | 'hammer' | 'spool' | 'scroll' | 'musket' | 'spear' | 'sack' | 'none';
  apron?: string; belt?: string; bare?: boolean;
};
const SKILL_LOOK: Record<SkillKey, Omit<Look, 'trousers'>> = {
  agricoltore: { tunic: '#b8963f', hat: 'straw', hatCol: '#e0bd62', tool: 'fork' },
  pescatore: { tunic: '#3e6e8e', hat: 'beanie', hatCol: '#22384a', tool: 'rod' },
  boscaiolo: { tunic: '#8e3b2c', hat: 'cap', hatCol: '#3b2a1e', tool: 'axe' },
  minatore: { tunic: '#6c737a', hat: 'helmet', hatCol: '#9a8a5a', tool: 'pick' },
  raccoglitore: { tunic: '#8a9460', hat: 'scarf', hatCol: '#c9b27a', tool: 'basket' },
  falegname: { tunic: '#8a6a44', hat: 'cap', hatCol: '#5a4530', tool: 'saw', apron: '#d9c49a' },
  fabbro: { tunic: '#4c4f52', hat: 'band', hatCol: '#7a2f22', tool: 'hammer', apron: '#5a3b22' },
  tessitore: { tunic: '#8a4a72', hat: 'scarf', hatCol: '#d6a0c0', tool: 'spool' },
  oratore: { tunic: '#1f4f49', hat: 'top', hatCol: '#1b1b1b', tool: 'scroll', belt: '#c9a84a' },
  esploratore: { tunic: '#7a6a44', hat: 'cap', hatCol: '#5a4028', tool: 'none', belt: '#3b2a1a' },
  agronomo: { tunic: '#7a8a2c', hat: 'straw', hatCol: '#d9b25a', tool: 'fork', apron: '#c9b27a' },
  veterano: { tunic: '#2d3f5c', hat: 'tricorn', hatCol: '#1d1d1d', tool: 'none', belt: '#e6dcc4' },
  missionario: { tunic: '#4a3a2c', hat: 'top', hatCol: '#2a2119', tool: 'scroll', belt: '#c9b27a' },
  maestro_ascia: { tunic: '#6e4a2a', hat: 'feather', hatCol: '#3b2a1e', tool: 'axe', apron: '#e0caa0', belt: '#3b2a1a' },
  mastro_fabbro: { tunic: '#2f3438', hat: 'band', hatCol: '#a8762a', tool: 'hammer', apron: '#3e2a18', belt: '#c9a84a' },
  pilota: { tunic: '#2f6f8f', hat: 'beanie', hatCol: '#1d2f3a', tool: 'scroll', belt: '#3b2a1a' },
  capitano: { tunic: '#1c3550', hat: 'tricorn', hatCol: '#151515', tool: 'scroll', belt: '#c9a84a' },
};

export interface PersonOpts {
  id: number; skill: SkillKey | null; armed: boolean; warrior: boolean;
  faction: string | null; base: string; face: number; walk: number | null; hammer?: number | null; dim?: boolean;
}
/** Disegna una persona con i piedi in (x, y + .33k). k è la scala (circa il lato dell'esagono). */
export function drawPerson(x: number, y: number, k: number, o: PersonOpts) {
  let look: Look;
  const skin = o.warrior ? pickH(['#b5794e', '#9c6a44', '#c88a5a'], o.id, 1) : pickH(SKIN, o.id, 1);
  const hair = pickH(HAIR, o.id, 2);
  if (o.warrior) look = { tunic: skin, trousers: '#6b4a2e', hat: 'feather', hatCol: '#c4523b', tool: 'spear', bare: true };
  else if (o.armed) look = { tunic: o.faction ?? '#2d5560', trousers: '#e6dcc4', hat: 'tricorn', hatCol: '#1d1d1d', tool: 'musket', belt: '#f0ead8' };
  else if (o.skill) look = { ...SKILL_LOOK[o.skill], trousers: pickH(['#4a3a2c', '#3b3f45', '#5a4a36'], o.id, 3) };
  else look = { tunic: pickH(PLAIN, o.id, 4), trousers: '#4a3a2c', hat: pickH(['cap', 'none', 'straw'] as const, o.id, 5), hatCol: pickH(['#3b2a1e', '#5a4a3a', '#d4b46a'], o.id, 6), tool: 'sack' };
  // le persone delle compagnie rivali vestono i colori della loro casa
  if (o.faction && !o.warrior && !o.armed) look.tunic = o.faction;
  if (o.hammer != null) look.tool = 'none';

  const tall = .94 + (Math.abs((o.id * 7919) | 0) % 9) / 100;
  ctx.save();
  if (o.dim) ctx.globalAlpha = .72;
  // ombra e base della fazione (non specchiate)
  ctx.fillStyle = 'rgba(0,0,0,.36)'; ctx.beginPath(); ctx.ellipse(x + k * .04, y + k * .36, k * .3, k * .1, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = o.base; ctx.lineWidth = Math.max(1.5, k * .06); ctx.beginPath(); ctx.ellipse(x, y + k * .33, k * .27, k * .09, 0, 0, 7); ctx.stroke();
  ctx.translate(x, y + k * .33); ctx.scale(o.face * k * tall, k * tall); ctx.translate(0, -.33);
  const lw = (w: number) => Math.max(1 / k, w);
  const ink = '#1d1813';
  // attrezzi portati sulla schiena (dietro al corpo)
  if (look.tool === 'basket') {
    ctx.fillStyle = '#a87a3e'; ctx.strokeStyle = '#5a3d1c'; ctx.lineWidth = lw(.02);
    ctx.beginPath(); ctx.ellipse(-.17, -.1, .1, .14, -.15, 0, 7); ctx.fill(); ctx.stroke();
    for (let i = -2; i <= 2; i++) line(-.25, -.1 + i * .045, -.09, -.1 + i * .045, lw(.012), '#7a5428');
    disc(-.2, -.22, .03, '#5a8a3a'); disc(-.14, -.24, .03, '#c4523b');
  }
  if (look.tool === 'sack') { ctx.fillStyle = '#b9a27a'; ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = lw(.02); ctx.beginPath(); ctx.ellipse(-.16, -.06, .09, .12, .2, 0, 7); ctx.fill(); ctx.stroke(); }
  if (look.tool === 'musket') { line(-.12, .1, .14, -.55, lw(.045), '#5a3a1e'); line(.1, -.44, .16, -.6, lw(.025), '#a9b2b8'); }
  // gambe (in cammino si alternano)
  const sw = o.walk != null ? Math.sin(o.walk) * .08 : 0;
  line(-.06, .08, -.08 + sw, .31, lw(.075), look.bare ? skin : look.trousers);
  line(.06, .08, .08 - sw, .31, lw(.075), look.bare ? skin : look.trousers);
  disc(-.08 + sw + .02, .315, .035, '#2a2119'); disc(.08 - sw + .02, .315, .035, '#2a2119');
  // corpo
  const g = ctx.createLinearGradient(-.2, 0, .2, 0);
  g.addColorStop(0, mix(look.tunic.startsWith('#') ? look.tunic : '#7d6a52', .22)); g.addColorStop(1, mix(look.tunic.startsWith('#') ? look.tunic : '#7d6a52', -.32));
  ctx.fillStyle = g; ctx.strokeStyle = ink; ctx.lineWidth = lw(.03);
  ctx.beginPath(); ctx.moveTo(-.12, -.2); ctx.lineTo(.12, -.2); ctx.lineTo(.17, .11); ctx.lineTo(-.17, .11); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (look.bare) { // perizoma e pitture
    ctx.fillStyle = '#7a5230'; ctx.fillRect(-.15, .03, .3, .09);
    line(-.07, -.12, .07, -.12, lw(.018), '#e9e2cf'); line(-.06, -.07, .06, -.07, lw(.018), '#c4523b');
  }
  if (look.apron) { ctx.fillStyle = look.apron; ctx.beginPath(); ctx.moveTo(-.08, -.12); ctx.lineTo(.09, -.12); ctx.lineTo(.12, .11); ctx.lineTo(-.11, .11); ctx.closePath(); ctx.fill(); }
  if (look.belt) {
    if (o.armed) { line(-.11, -.19, .13, .08, lw(.03), look.belt); line(.11, -.19, -.13, .08, lw(.03), look.belt); }
    else line(-.15, .02, .15, .02, lw(.03), look.belt);
  }
  // testa
  disc(0, -.31, .095, skin); ctx.strokeStyle = ink; ctx.lineWidth = lw(.025); ctx.beginPath(); ctx.arc(0, -.31, .095, 0, 7); ctx.stroke();
  if (look.hat === 'none' || look.hat === 'band' || look.hat === 'feather') { ctx.fillStyle = hair; ctx.beginPath(); ctx.arc(0, -.33, .097, Math.PI * 1.05, Math.PI * 1.95); ctx.fill(); }
  disc(.05, -.315, .012, ink); // occhio, rivolto nella direzione di marcia
  if (!o.warrior && (o.id % 3 === 0) && !o.armed) { ctx.fillStyle = hair; ctx.beginPath(); ctx.arc(.01, -.27, .06, .1 * Math.PI, .9 * Math.PI); ctx.fill(); } // barba
  // cappello
  ctx.fillStyle = look.hatCol; ctx.strokeStyle = ink; ctx.lineWidth = lw(.02);
  switch (look.hat) {
    case 'straw': ctx.beginPath(); ctx.ellipse(0, -.37, .2, .045, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, -.38, .085, Math.PI, 0); ctx.fill(); ctx.stroke(); line(-.08, -.39, .08, -.39, lw(.015), '#8a3a2a'); break;
    case 'cap': ctx.beginPath(); ctx.arc(0, -.36, .095, Math.PI, 0); ctx.fill(); line(0, -.37, .15, -.36, lw(.03), look.hatCol); break;
    case 'beanie': ctx.beginPath(); ctx.arc(0, -.35, .1, Math.PI, 0); ctx.lineTo(.1, -.33); ctx.lineTo(-.1, -.33); ctx.fill(); disc(0, -.46, .03, look.hatCol); break;
    case 'helmet': ctx.beginPath(); ctx.arc(0, -.35, .105, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); disc(.06, -.4, .028, '#ffd65a'); break;
    case 'scarf': ctx.beginPath(); ctx.arc(0, -.33, .105, Math.PI * .95, Math.PI * 2.05); ctx.fill(); line(-.09, -.3, -.15, -.22, lw(.03), look.hatCol); break;
    case 'band': line(-.095, -.35, .095, -.35, lw(.035), look.hatCol); break;
    case 'top': ctx.fillRect(-.075, -.56, .15, .18); ctx.beginPath(); ctx.ellipse(0, -.38, .14, .035, 0, 0, 7); ctx.fill(); line(-.075, -.41, .075, -.41, lw(.02), '#8a1f2a'); break;
    case 'tricorn': ctx.beginPath(); ctx.moveTo(-.17, -.37); ctx.quadraticCurveTo(0, -.5, .17, -.37); ctx.quadraticCurveTo(0, -.41, -.17, -.37); ctx.fill(); ctx.beginPath(); ctx.arc(0, -.39, .08, Math.PI, 0); ctx.fill(); break;
    case 'feather': line(-.095, -.35, .095, -.35, lw(.03), '#e9d27a'); ctx.fillStyle = '#c4523b'; ctx.beginPath(); ctx.ellipse(-.04, -.5, .03, .11, -.25, 0, 7); ctx.fill(); ctx.fillStyle = '#2a2119'; ctx.beginPath(); ctx.ellipse(.02, -.49, .025, .09, .2, 0, 7); ctx.fill(); break;
  }
  // braccio anteriore e attrezzo in mano
  const hx = .17, hy = -.02;
  if (o.hammer != null) {
    const a = o.hammer, sx0 = .08, sy0 = -.15, ex = sx0 + Math.cos(a) * .26, ey = sy0 + Math.sin(a) * .26;
    line(sx0, sy0, ex, ey, lw(.065), mix(look.tunic.startsWith('#') ? look.tunic : '#7d6a52', -.15));
    const tx = ex + Math.cos(a) * .15, ty = ey + Math.sin(a) * .15;
    line(ex, ey, tx, ty, lw(.035), '#6b4a2b');
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(a + Math.PI / 2); ctx.fillStyle = '#5d646a'; ctx.fillRect(-.075, -.035, .15, .07); ctx.restore();
  } else if (look.tool !== 'musket' && look.tool !== 'basket' && look.tool !== 'sack') {
    line(.09, -.15, hx, hy, lw(.06), look.bare ? skin : mix(look.tunic.startsWith('#') ? look.tunic : '#7d6a52', -.15));
    switch (look.tool) {
      case 'fork': line(hx - .02, .3, hx + .05, -.5, lw(.03), '#7a5530'); for (const dx of [-.04, 0, .04]) line(hx + .05 + dx, -.5, hx + .05 + dx, -.6, lw(.018), '#9aa2a8'); line(hx + .01, -.5, hx + .09, -.5, lw(.018), '#9aa2a8'); break;
      case 'rod': ctx.strokeStyle = '#7a5530'; ctx.lineWidth = lw(.025); ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(hx + .2, -.4, hx + .38, -.48); ctx.stroke(); line(hx + .38, -.48, hx + .38, -.1, lw(.008), '#dfe6ea'); disc(hx + .38, -.08, .02, '#c4523b'); break;
      case 'axe': line(hx, hy + .1, hx + .08, -.38, lw(.035), '#7a5530'); ctx.fillStyle = '#9aa2a8'; ctx.beginPath(); ctx.moveTo(hx + .07, -.32); ctx.quadraticCurveTo(hx + .2, -.36, hx + .17, -.22); ctx.lineTo(hx + .08, -.28); ctx.closePath(); ctx.fill(); break;
      case 'pick': line(hx, hy + .1, hx + .06, -.4, lw(.035), '#7a5530'); ctx.strokeStyle = '#8a9298'; ctx.lineWidth = lw(.035); ctx.beginPath(); ctx.moveTo(hx - .1, -.33); ctx.quadraticCurveTo(hx + .06, -.46, hx + .2, -.33); ctx.stroke(); break;
      case 'saw': ctx.fillStyle = '#b8c0c6'; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + .3, hy + .05); ctx.lineTo(hx + .3, hy + .12); ctx.lineTo(hx, hy + .08); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#7a5530'; ctx.fillRect(hx - .06, hy - .01, .07, .1); break;
      case 'hammer': line(hx, hy, hx + .02, hy + .22, lw(.035), '#7a5530'); ctx.fillStyle = '#5d646a'; ctx.fillRect(hx - .06, hy + .18, .14, .08); break;
      case 'spool': disc(hx, hy + .02, .06, '#d6a0c0'); line(hx - .06, hy + .02, hx + .06, hy + .02, lw(.02), '#8a4a72'); ctx.strokeStyle = '#d6a0c0'; ctx.lineWidth = lw(.01); ctx.beginPath(); ctx.moveTo(hx, hy + .08); ctx.quadraticCurveTo(hx + .1, hy + .25, hx + .02, hy + .32); ctx.stroke(); break;
      case 'scroll': ctx.fillStyle = '#efe4c4'; ctx.fillRect(hx - .02, hy - .1, .07, .2); line(hx - .03, hy - .1, hx + .06, hy - .1, lw(.025), '#a8885a'); line(hx - .03, hy + .1, hx + .06, hy + .1, lw(.025), '#a8885a'); break;
      case 'spear': line(hx - .02, .32, hx + .05, -.62, lw(.03), '#6b4a2b'); ctx.fillStyle = '#8a8a84'; ctx.beginPath(); ctx.moveTo(hx + .05, -.74); ctx.lineTo(hx + .09, -.6); ctx.lineTo(hx + .01, -.6); ctx.closePath(); ctx.fill(); line(hx + .02, -.6, hx - .03, -.55, lw(.02), '#c4523b'); break;
    }
    disc(hx, hy, .03, skin);
  } else {
    line(.09, -.15, .1, .02, lw(.06), look.bare ? skin : mix(look.tunic.startsWith('#') ? look.tunic : '#7d6a52', -.15));
    disc(.1, .03, .03, skin);
  }
  ctx.restore();
}

export interface ShipOpts { id: number; flag: string; face: number; moving: boolean; t: number; dim?: boolean; name?: string; kind?: 'veliero' | 'mercantile' | 'vascello' }
/** Veliero a due alberi; la scia compare solo quando naviga. */
export function drawShip(x: number, y: number, k: number, o: ShipOpts) {
  ctx.save();
  if (o.dim) ctx.globalAlpha = .75;
  // ombra sull'acqua
  ctx.fillStyle = 'rgba(5,20,30,.35)'; ctx.beginPath(); ctx.ellipse(x, y + k * .3, k * .62, k * .12, 0, 0, 7); ctx.fill();
  ctx.translate(x, y); ctx.scale(o.face * k, k);
  const lw = (w: number) => Math.max(1 / k, w);
  if (o.moving) { // scia
    ctx.strokeStyle = 'rgba(235,245,250,.55)'; ctx.lineWidth = lw(.03); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-.55, .22); ctx.quadraticCurveTo(-.85, .2, -1.05, .1); ctx.moveTo(-.55, .26); ctx.quadraticCurveTo(-.85, .32, -1.05, .38); ctx.stroke();
  }
  // scafo
  const hg = ctx.createLinearGradient(0, -.05, 0, .3);
  hg.addColorStop(0, '#7b4a28'); hg.addColorStop(1, '#3e2414');
  ctx.fillStyle = hg; ctx.strokeStyle = '#21140b'; ctx.lineWidth = lw(.03);
  ctx.beginPath(); ctx.moveTo(-.58, -.1); ctx.lineTo(-.36, -.08); ctx.lineTo(.42, -.04); ctx.quadraticCurveTo(.6, -.05, .68, -.14);
  ctx.quadraticCurveTo(.55, .2, .38, .27); ctx.lineTo(-.42, .27); ctx.quadraticCurveTo(-.56, .18, -.58, -.1); ctx.closePath(); ctx.fill(); ctx.stroke();
  // castello di poppa
  ctx.fillStyle = '#6a3e21'; ctx.fillRect(-.58, -.2, .26, .12); ctx.strokeRect(-.58, -.2, .26, .12);
  disc(-.5, -.14, .018, '#f4c75a'); disc(-.42, -.14, .018, '#f4c75a');
  // fasce del fasciame e bordo
  ctx.strokeStyle = '#a8774a'; ctx.lineWidth = lw(.022); ctx.beginPath(); ctx.moveTo(-.55, .0); ctx.lineTo(.58, .0); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.moveTo(-.5, .12); ctx.lineTo(.47, .12); ctx.stroke();
  if (o.kind === 'vascello') {
    // fascia dipinta e batteria di cannoni
    ctx.fillStyle = '#7a1f1a'; ctx.fillRect(-.5, .03, 1.02, .07);
    for (let px = -.42; px < .48; px += .12) disc(px, .065, .024, '#120c08');
  } else for (const px of [-.2, .02, .24]) disc(px, .06, .022, '#1c120a');
  // bompresso
  line(.6, -.1, .9, -.28, lw(.025), '#4a2f1a');
  // alberi e vele
  const sail = (mx: number, top: number, w: number, h: number, y0: number) => {
    const sg = ctx.createLinearGradient(mx - w / 2, 0, mx + w / 2, 0);
    sg.addColorStop(0, '#fbf6ea'); sg.addColorStop(1, '#d9cfb8');
    ctx.fillStyle = sg; ctx.strokeStyle = '#6b5a44'; ctx.lineWidth = lw(.015);
    ctx.beginPath(); ctx.moveTo(mx - w / 2, y0); ctx.quadraticCurveTo(mx, y0 - .02, mx + w / 2, y0);
    ctx.quadraticCurveTo(mx + w / 2 + .06, y0 + h / 2, mx + w / 2, y0 + h); ctx.quadraticCurveTo(mx, y0 + h + .05, mx - w / 2, y0 + h);
    ctx.quadraticCurveTo(mx - w / 2 + .06, y0 + h / 2, mx - w / 2, y0); ctx.closePath(); ctx.fill(); ctx.stroke();
    line(mx - w / 2 - .02, y0, mx + w / 2 + .02, y0, lw(.02), '#4a2f1a');
  };
  const masts: (readonly [number, number])[] = o.kind === 'mercantile' ? [[.05, -.8]] : [[-.12, -.95], [.25, -.85]];
  for (const [mx, top] of masts) {
    line(mx, -.06, mx, top, lw(.035), '#4a2f1a');
    sail(mx, top, .34, .3, top + .12 > -.7 ? -.66 : -.72);
    sail(mx, top, .26, .18, top + .08);
  }
  // fiocco
  ctx.fillStyle = '#efe7d4'; ctx.strokeStyle = '#6b5a44'; ctx.lineWidth = lw(.015);
  ctx.beginPath(); ctx.moveTo(.27, -.8); ctx.lineTo(.86, -.27); ctx.lineTo(.3, -.2); ctx.closePath(); ctx.fill(); ctx.stroke();
  // bandiera della fazione
  line(-.12, -.95, -.12, -1.08, lw(.02), '#4a2f1a');
  ctx.fillStyle = o.flag; ctx.beginPath(); ctx.moveTo(-.12, -1.08); ctx.lineTo(.12, -1.04); ctx.lineTo(-.12, -.99); ctx.closePath(); ctx.fill();
  ctx.restore();
}
