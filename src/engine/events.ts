// Il motore comunica con grafica e interfaccia solo tramite eventi.
import type { Owner } from './data';
import type { Pt } from './hex';

export type GameEvent =
  | { type: 'log'; msg: string; c?: number; r?: number }
  | { type: 'moved'; id: number; from: Pt; to: Pt }
  | { type: 'foundingStarted'; id: number; c: number; r: number; own: Owner }
  | { type: 'colonyFounded'; colonyId: number; own: Owner }
  | { type: 'attackPrompt'; unitId: number; c: number; r: number }
  | { type: 'combat'; c: number; r: number; win: boolean; attacker: Owner; defender: Owner; aid: number; from: Pt; kind: 'battle' | 'raid' | 'capture' | 'village' | 'naval' | 'bombard' }
  | { type: 'grow'; colonyId: number; pop: number }
  | { type: 'launched'; id: number; colonyId: number }
  | { type: 'blocked'; id: number }
  | { type: 'treasureMap'; c: number; r: number }
  | { type: 'taxOffer'; tax: number }
  | { type: 'gameOver'; result: 'win' | 'lose'; by?: Owner | ''; how?: 'charter' | 'indep' };

type Listener = (e: GameEvent) => void;
const listeners: Listener[] = [];
export function on(fn: Listener) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; }
export function emit(e: GameEvent) { for (const f of listeners) f(e); }
