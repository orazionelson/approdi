// Icone delle merci, disegnate in SVG nei colori delle merci: sostituiscono il quadratino di colore.
import { GC, type Good } from '../engine/data';

const O = 'rgba(30,20,10,.55)';
const SVG: Record<Good, string> = {
  // sacco di grano con le spighe
  cibo: `<path d="M7 9c-2 2-3 5-3 8 0 3 3 4 8 4s8-1 8-4c0-3-1-6-3-8z" fill="#c89a52" stroke="${O}"/><path d="M8 9h8l-1-2H9z" fill="#a87b3a" stroke="${O}"/><path d="M12 7V2M10 4l2 2 2-2M10 2l2 2 2-2" stroke="${GC.cibo}" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M8 15h8" stroke="rgba(0,0,0,.25)"/>`,
  // due tronchi accatastati
  legno: `<rect x="3" y="12" width="18" height="6" rx="3" fill="${GC.legno}" stroke="${O}"/><rect x="5" y="6" width="15" height="6" rx="3" fill="#9c6a3e" stroke="${O}"/><circle cx="19" cy="15" r="2.4" fill="#d8b48a" stroke="${O}"/><circle cx="18" cy="9" r="2.4" fill="#d8b48a" stroke="${O}"/><circle cx="19" cy="15" r="1" fill="none" stroke="#8a5a33" stroke-width=".8"/><circle cx="18" cy="9" r="1" fill="none" stroke="#8a5a33" stroke-width=".8"/>`,
  // pietre di minerale con una vena d'oro
  minerale: `<path d="M3 18l3-7 5-1 3 4-1 5H4z" fill="${GC.minerale}" stroke="${O}"/><path d="M11 10l5-4 5 4-1 8h-6l1-5z" fill="#99a3ad" stroke="${O}"/><path d="M15 9l2 2M7 14l2 1" stroke="#e9d27a" stroke-width="1.6" stroke-linecap="round"/>`,
  // matassa di fibra legata
  fibra: `<ellipse cx="12" cy="13" rx="8" ry="6" fill="${GC.fibra}" stroke="${O}"/><path d="M6 10c3 2 9 2 12 0M5 13c4 2 10 2 14 0M6 16c3 2 9 2 12 0" stroke="rgba(120,100,60,.55)" fill="none"/><rect x="10.5" y="6.5" width="3" height="13" rx="1" fill="#a8956a" stroke="${O}"/>`,
  // assi accatastate
  assi: `<rect x="2" y="15" width="20" height="4" rx="1" fill="${GC.assi}" stroke="${O}"/><rect x="3" y="10.5" width="18" height="4" rx="1" fill="#d39a5e" stroke="${O}"/><rect x="4" y="6" width="16" height="4" rx="1" fill="${GC.assi}" stroke="${O}"/><path d="M8 17h4M10 12.5h5M7 8h3" stroke="rgba(90,50,20,.4)"/>`,
  // martello e tenaglia incrociati
  attrezzi: `<path d="M5 20L16 7" stroke="#8a5a33" stroke-width="2.6" stroke-linecap="round"/><path d="M13 4l6 6-2 2-6-6z" fill="${GC.attrezzi}" stroke="${O}"/><path d="M19 20L9 9M7 7l3 1M8 6l1 3" stroke="#6c7882" stroke-width="2" stroke-linecap="round"/>`,
  // pezza di stoffa arrotolata
  tessuti: `<path d="M4 8h13v11H4z" fill="${GC.tessuti}" stroke="${O}"/><ellipse cx="17" cy="13.5" rx="3" ry="5.5" fill="#c45f86" stroke="${O}"/><ellipse cx="17" cy="13.5" rx="1" ry="2" fill="#7a2c4b"/><path d="M4 11h13M4 14h13M4 17h13" stroke="rgba(255,220,235,.5)"/>`,
  // ferro di cavallo
  cavalli: `<path d="M6 4c-3 6-3 12 0 16h3c-2-4-2-10 1-14M18 4c3 6 3 12 0 16h-3c2-4 2-10-1-14" fill="#8c949c" stroke="${O}"/><path d="M6 6c2-3 10-3 12 0" stroke="#8c949c" stroke-width="3" fill="none"/><circle cx="6.5" cy="10" r=".8" fill="#2a2a2a"/><circle cx="6.5" cy="14" r=".8" fill="#2a2a2a"/><circle cx="17.5" cy="10" r=".8" fill="#2a2a2a"/><circle cx="17.5" cy="14" r=".8" fill="#2a2a2a"/>`,
  // pelle stesa
  pellicce: `<path d="M12 3c-2 0-3 1-4 2L4 4l1 4-2 3 3 2-1 5 4-1 3 4 3-4 4 1-1-5 3-2-2-3 1-4-4 1c-1-1-2-2-4-2z" fill="${GC.pellicce}" stroke="${O}"/><path d="M12 7v10M9 10l3 1 3-1M9 14l3 1 3-1" stroke="rgba(230,200,160,.45)" fill="none"/>`,
};
/** L'icona di una merce, pronta da mettere in una riga di testo. */
export const goodIcon = (g: Good, cls = '') => `<span class="gi ${cls}" aria-hidden="true"><svg viewBox="0 0 24 24" stroke-width="1.1" stroke-linejoin="round">${SVG[g]}</svg></span>`;
