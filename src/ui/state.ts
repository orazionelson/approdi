// Stato dell'interfaccia (non salvato): selezione, finestra aperta, anteprima del percorso.
import type { Pt } from '../engine/hex';
import { S, U, type Unit, type Colony } from '../engine/state';

export type Selection = { kind: 'unit'; id: number } | { kind: 'colony'; id: number } | { kind: 'tile'; c: number; r: number } | null;
export type ModalKind = 'colony' | 'market' | 'help' | 'intro' | 'new' | 'win' | 'lose' | 'diplo' | 'attack' | 'tax' | 'indep' | 'manual' | 'advisor' | null;

export const ui = {
  sel: null as Selection,
  hoverTile: null as Pt | null,
  hoverPath: null as Pt[] | null,
  picked: null as number | null,
  modal: null as ModalKind,
  modalArg: null as number | string | null,
  pending: null as { uid: number; c: number; r: number } | null,
  /** lotto aperto nella scena della colonia */
  plot: null as import('../engine/data').BuildingKey | null,
  /** capitolo aperto nel manuale */
  manualPage: (() => { try { return localStorage.getItem('approdi.manuale') || 'benvenuti'; } catch { return 'benvenuti'; } })() as import('./manual').Chapter,
  /** nave scelta in porto per caricare e scaricare */
  dockShip: null as number | null,
  /** scena illustrata o vista elenco */
  colonyView: (() => { try { return localStorage.getItem('approdi.colonyView') === 'elenco' ? 'elenco' : 'scena'; } catch { return 'scena'; } })() as 'scena' | 'elenco',
};
/** Le vostre navi in porto in questa colonia. */
export const portShips = (col: Colony) => S.units.filter(u => u.type === 'nave' && u.own === 'p' && u.c === col.c && u.r === col.r && !u.inColony);
/** La nave in porto su cui si carica: quella scelta, o la prima. */
export function portShip(col: Colony): Unit | undefined {
  const l = portShips(col);
  return l.find(u => u.id === ui.dockShip) ?? l[0];
}
export function selUnit(): Unit | null {
  if (!ui.sel || ui.sel.kind !== 'unit') return null;
  const u = U(ui.sel.id);
  return u && u.own === 'p' ? u : null;
}
