// Tipi dello stato di gioco e funzioni di accesso di base.
import { W, H, HOLDS, BASEP, FACT, SKILL } from './data';
import type { Good, GoodMap, TerrainKey, ResKey, SkillKey, BuildingKey, Owner, Rival, Company } from './data';
import { idx, inb, dist, type Pt } from './hex';
import { emit } from './events';

export interface Tile { t: TerrainKey; res: ResKey | null; seen: number; ruin: number; owner: number; f?: number; treasure?: number; searched?: number }
export type Job = { k: 't'; c: number; r: number; g: Good } | { k: 'b'; b: BuildingKey };
export type UnitType = 'colono' | 'nave' | 'guerriero';
export interface Unit {
  id: number; type: UnitType; own: Owner; c: number; r: number; skill: SkillKey | null; mp: number;
  /** id della nave su cui viaggia; -1 = in viaggio fuori mappa (sbarco dell'IA) */
  aboard: number;
  inColony: number; job: Job | null; path: Pt[] | null; sentry: number; armed: number;
  cargo?: GoodMap; name?: string;
  settler?: Pt | null; raid?: number; voyage?: { col: number; eta: number } | null;
  target?: number; home?: string;
  /** cantiere: il colono sta fondando una colonia, pronta al turno successivo */
  task?: { k: 'found'; since: number } | null;
  /** nave dell'IA: colonia di destinazione; stuck = non raggiunge l'Emporio */
  dest?: number; stuck?: number; wait?: number;
  /** in sella: più movimento e vista, veste da esploratore */
  mounted?: number;
  /** esperto che insegna in un villaggio: fuori dalla mappa fino al turno indicato */
  mission?: { v: string; until: number } | null;
  /** studente: mestiere che sta imparando e turni che mancano */
  course?: { to: SkillKey; left: number } | null;
  /** bonifica di una palude in corso: turni che mancano */
  drain?: number | null;
}
export interface Colony {
  id: number; own: Owner; orig: Owner; name: string; c: number; r: number;
  store: Record<Good, number>; b: Partial<Record<BuildingKey, 1>>; founded: number; full?: GoodMap;
}
export interface Village { c: number; r: number; name: string; visited: number; skill: SkillKey; ten: Record<Company, number>; raider: number; taught?: number; mission?: number; missionBy?: Company }
export interface Faction { gold: number; auto: number; rel: number; war: number }
export interface LogEntry { t: number; m: string; c?: number; r?: number }
export interface GameState {
  v: number; seed: number; turn: number; gold: number; auto: number; taxBase: number;
  map: Tile[]; villages: Village[]; emporio: Pt; colonies: Colony[]; units: Unit[];
  market: Record<Good, number>; nextId: number; log: LogEntry[]; nameIdx: number; recruits: number;
  won: number; over: number; fac: Record<Rival, Faction>;
  /** difficoltà: 0 facile, 1 normale, 2 difficile */
  diff?: number;
}

export let S: GameState = null as unknown as GameState;
export function setState(s: GameState) { S = s; }
/** Caselle sorvegliate ora dal giocatore (1) */
export const vis = new Uint8Array(W * H);

export const T = (c: number, r: number) => S.map[idx(c, r)];
export const U = (id: number) => S.units.find(u => u.id === id);
export const C = (id: number) => S.colonies.find(c => c.id === id);
export const maxMP = (u: Unit) => u.type === 'nave' ? 6 : 3 + (u.mounted ? 1 : 0) + (u.skill === 'esploratore' ? 1 : 0);
export const colonyAt = (c: number, r: number) => S.colonies.find(o => o.c === c && o.r === r);
export const villageAt = (c: number, r: number) => S.villages.find(v => v.c === c && v.r === r);
export const isEmporio = (c: number, r: number) => S.emporio[0] === c && S.emporio[1] === r;
export const mapUnitsAt = (c: number, r: number) => S.units.filter(u => u.c === c && u.r === r && !u.inColony && !u.aboard && !u.mission);
export const myUnitsAt = (c: number, r: number) => mapUnitsAt(c, r).filter(u => u.own === 'p');
export const passengers = (s: Unit) => S.units.filter(u => u.aboard === s.id);
export const colWorkers = (col: Colony) => S.units.filter(u => u.inColony === col.id);
export const shipAt = (c: number, r: number) => mapUnitsAt(c, r).find(u => u.type === 'nave');

export function unitName(u: Unit) {
  if (u.type === 'nave') return 'Nave ' + u.name;
  if (u.type === 'guerriero') return 'Guerrieri delle Maree';
  const sk = u.skill ? SKILL[u.skill].n : '';
  let n = u.armed ? 'Milizia' + (sk ? ' (' + sk.toLowerCase() + ')' : '') : (sk ? sk + ' esperto' : 'Colono');
  if (u.mounted) n += ' a cavallo';
  return u.own && u.own !== 'p' ? n + ' di ' + FACT[u.own].n : n;
}
export function holdsUsed(s: Unit) {
  let n = passengers(s).length;
  for (const g in s.cargo) n += Math.ceil((s.cargo[g as Good] || 0) / 100);
  return n;
}
export function roomFor(s: Unit, g: Good) {
  const cur = s.cargo?.[g] || 0;
  return (Math.ceil(cur / 100) * 100 - cur) + (HOLDS - holdsUsed(s)) * 100;
}
export const effTax = () => Math.max(0, S.taxBase - 5 * Math.floor(S.auto / 100));
export const sellP = (g: Good) => Math.max(5, Math.round(S.market[g]));
export const buyP = (g: Good) => Math.round(S.market[g] * 1.3) + 10;
export const colonistPrice = () => 300 + 40 * S.recruits;
export const expertPrice = () => 600 + 40 * S.recruits;
export const basePrice = (g: Good) => BASEP[g];

export function addUnit(type: UnitType, c: number, r: number, skill: SkillKey | null = null, own: Owner = 'p'): Unit {
  const u: Unit = { id: S.nextId++, type, own, c, r, skill, mp: 0, aboard: 0, inColony: 0, job: null, path: null, sentry: 0, armed: 0 };
  if (type === 'nave') { u.cargo = {}; u.name = 'Gabbiano'; }
  S.units.push(u);
  return u;
}
export function killUnit(u: Unit) {
  const i = S.units.indexOf(u);
  if (i >= 0) S.units.splice(i, 1);
  for (const v of S.villages) if (v.raider === u.id) v.raider = 0;
}
export function log(m: string, c?: number, r?: number) {
  S.log.push({ t: S.turn, m, c, r });
  if (S.log.length > 80) S.log.shift();
  emit({ type: 'log', msg: m, c, r });
}
export function revealRadius(c: number, r: number, rad: number) {
  for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad - 1; dc <= rad + 1; dc++) {
    const a = c + dc, b = r + dr;
    if (inb(a, b) && dist(c, r, a, b) <= rad) S.map[idx(a, b)].seen = 1;
  }
}
export function updateVis() {
  vis.fill(0);
  const mark = (c: number, r: number, rad: number) => {
    for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad - 1; dc <= rad + 1; dc++) {
      const a = c + dc, b = r + dr;
      if (inb(a, b) && dist(c, r, a, b) <= rad) { vis[idx(a, b)] = 1; S.map[idx(a, b)].seen = 1; }
    }
  };
  for (const u of S.units) { if (u.inColony || u.aboard || u.mission || u.own !== 'p') continue; mark(u.c, u.r, u.type === 'nave' || u.mounted || u.skill === 'esploratore' ? 2 : 1); }
  for (const o of S.colonies) if (o.own === 'p') mark(o.c, o.r, 2);
  mark(S.emporio[0], S.emporio[1], 1);
}
export const isVisible = (c: number, r: number) => inb(c, r) && vis[idx(c, r)] === 1;
export { H };
