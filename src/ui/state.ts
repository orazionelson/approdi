// Stato dell'interfaccia (non salvato): selezione, finestra aperta, anteprima del percorso.
import type { Pt } from '../engine/hex';
import { U, type Unit } from '../engine/state';

export type Selection = { kind: 'unit'; id: number } | { kind: 'colony'; id: number } | { kind: 'tile'; c: number; r: number } | null;
export type ModalKind = 'colony' | 'market' | 'help' | 'intro' | 'new' | 'win' | 'lose' | 'diplo' | 'attack' | null;

export const ui = {
  sel: null as Selection,
  hoverTile: null as Pt | null,
  hoverPath: null as Pt[] | null,
  picked: null as number | null,
  modal: null as ModalKind,
  modalArg: null as number | string | null,
  pending: null as { uid: number; c: number; r: number } | null,
};
export function selUnit(): Unit | null {
  if (!ui.sel || ui.sel.kind !== 'unit') return null;
  const u = U(ui.sel.id);
  return u && u.own === 'p' ? u : null;
}
