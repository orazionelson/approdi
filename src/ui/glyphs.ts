// Piccole icone a tratto per barre, pulsanti e menu: prendono il colore del testo (currentColor).
const G: Record<string, string> = {
  // rosa dei venti
  rosa: '<circle cx="12" cy="12" r="9.5" stroke-width="1.2"/><path d="M12 2.5l2.2 7.3L21.5 12l-7.3 2.2L12 21.5l-2.2-7.3L2.5 12l7.3-2.2z" fill="currentColor" fill-opacity=".18"/><path d="M12 2.5v19M2.5 12h19" stroke-width=".8"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
  clessidra: '<path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/><path d="M9.5 18.5h5l-2.5-3z" fill="currentColor" fill-opacity=".35" stroke="none"/>',
  moneta: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="6" stroke-width=".9"/><path d="M12 8.5v7M10 10.2c0-1 1-1.5 2-1.5s2 .6 2 1.4c0 2-4 1.2-4 3.2 0 .9 1 1.5 2 1.5s2-.5 2-1.5"/>',
  sigillo: '<path d="M6 3h9l3 3v15H6z"/><path d="M9 8h6M9 11h6M9 14h3"/><circle cx="15.5" cy="17" r="2.6" fill="currentColor" fill-opacity=".3"/>',
  bilancia: '<path d="M12 4v16M7 20h10M5 7h14M12 4l-1 3h2z"/><path d="M5 7l-2.5 6h5zM19 7l-2.5 6h5z"/><path d="M2.5 13a2.5 1.4 0 0 0 5 0M16.5 13a2.5 1.4 0 0 0 5 0"/>',
  cartellino: '<path d="M3 12.5l8.5-8.5H20v8.5L11.5 21z"/><circle cx="16.3" cy="7.7" r="1.4"/>',
  bandiera: '<path d="M5 21V3M5 4h11l-2 4 2 4H5"/>',
  spade: '<path d="M4 4l10 10M20 4L10 14M6.5 15.5l2 2M17.5 15.5l-2 2M4 20l3-3M20 20l-3-3"/>',
  avanti: '<path d="M5 12h12M13 7l5 5-5 5"/><circle cx="5" cy="12" r="1.6" fill="currentColor"/>',
  timone: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.8"/><path d="M12 2v6.2M12 15.8V22M2 12h6.2M15.8 12H22M4.9 4.9l4.4 4.4M14.7 14.7l4.4 4.4M19.1 4.9l-4.4 4.4M9.3 14.7l-4.4 4.4"/>',
  lanterna: '<path d="M9 5h6l1 3v9l-1 3H9l-1-3V8z"/><path d="M10 2h4M12 2v3M8 8h8M8 17h8"/><path d="M12 10.5c1.3 1.2 1.3 3 0 4-1.3-1-1.3-2.8 0-4z" fill="currentColor" fill-opacity=".45"/>',
  pergamena: '<path d="M7 4h11a2 2 0 0 1 0 4h-1v10a2 2 0 0 1-2 2H6a2 2 0 0 1 0-4h1z"/><path d="M10 9h4M10 12h4"/><circle cx="12.5" cy="16" r="1.6" fill="currentColor" fill-opacity=".4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  libro: '<path d="M12 6c-2-1.5-5-2-8-1.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5C17 4 14 4.5 12 6z"/><path d="M12 6v14.5"/>',
  forziere: '<path d="M3 10a9 5 0 0 1 18 0v10H3z"/><path d="M3 12h18M11 12v3h2v-3"/>',
  nota: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  campana: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  onde: '<path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  carta: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  libroAperto: '<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>',
};
/** Un'icona a tratto, alta quanto il testo. */
export const glyph = (name: keyof typeof G | string, cls = '') =>
  `<svg class="gl ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[name] ?? ''}</svg>`;
