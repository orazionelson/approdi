// Tipi dello stato di gioco e funzioni di accesso di base.
import { W, H, BASEP, FACT, SKILL, SHIPS, STUDY_ONLY, NAVIGATORS, NAV_MP } from './data';
import type { Good, GoodMap, TerrainKey, ResKey, SkillKey, BuildingKey, Owner, Rival, Company, ShipKind } from './data';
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
  /** tipo di nave (assente = veliero, la nave dei salvataggi più vecchi) */
  ship?: ShipKind;
  /** nave danneggiata: turni di riparazione che mancano, ferma in porto */
  dmg?: number;
}
export interface Colony {
  id: number; own: Owner; orig: Owner; name: string; c: number; r: number;
  store: Record<Good, number>; b: Partial<Record<BuildingKey, 1>>; founded: number; full?: GoodMap;
  /** cantiere navale: nave in costruzione e turni che mancano al varo */
  yard?: { k: ShipKind; left: number } | null;
}
export interface Village { c: number; r: number; name: string; visited: number; skill: SkillKey; ten: Record<Company, number>; raider: number; taught?: number; mission?: number; missionBy?: Company }
export interface Faction { gold: number; auto: number; rel: number; war: number }
/**
 * Rapporti con la Compagnia delle Rotte. dep = dipendenza dagli acquisti (punti di ricarico in più);
 * ten = tensione 0–100; offer = aumento della decima in attesa di risposta;
 * noRecruit = turno fino al quale le reclute sono sospese; seize = la prossima vendita verrà in parte sequestrata.
 */
export interface CompanyRel { dep: number; ten: number; offer?: { tax: number; turn: number } | null; noRecruit?: number; seize?: number }
export interface LogEntry { t: number; m: string; c?: number; r?: number }
export interface GameState {
  v: number; seed: number; turn: number; gold: number; auto: number; taxBase: number;
  map: Tile[]; villages: Village[]; emporio: Pt; colonies: Colony[]; units: Unit[];
  market: Record<Good, number>; nextId: number; log: LogEntry[]; nameIdx: number; recruits: number;
  won: number; over: number; fac: Record<Rival, Faction>;
  /** difficoltà: 0 facile, 1 normale, 2 difficile */
  diff?: number;
  /** rapporti con la Compagnia (assenti nei salvataggi più vecchi) */
  cmp?: CompanyRel;
  /** autogoverno dichiarato: turno, ondate già partite e totali, prossima partenza */
  indep?: { since: number; sent: number; waves: number; next: number } | null;
}

export let S: GameState = null as unknown as GameState;
export function setState(s: GameState) { S = s; }
/** Caselle sorvegliate ora dal giocatore (1) */
export const vis = new Uint8Array(W * H);

export const T = (c: number, r: number) => S.map[idx(c, r)];
export const U = (id: number) => S.units.find(u => u.id === id);
export const C = (id: number) => S.colonies.find(c => c.id === id);
export const shipKind = (u: Unit): ShipKind => u.ship ?? 'veliero';
export const shipDef = (u: Unit) => SHIPS[shipKind(u)];
export const holdsOf = (u: Unit) => shipDef(u).holds;
/** Il pilota o il capitano a bordo di questa nave, se c'è. */
export const navigatorOf = (s: Unit) => S.units.find(p => p.aboard === s.id && !!p.skill && NAVIGATORS.includes(p.skill));
export const captainOf = (s: Unit) => S.units.find(p => p.aboard === s.id && p.skill === 'capitano');
export const maxMP = (u: Unit) => u.type === 'nave' ? (u.dmg ? 0 : shipDef(u).mp + (navigatorOf(u) ? NAV_MP : 0)) : 3 + (u.mounted ? 1 : 0) + (u.skill === 'esploratore' ? 1 : 0);
export const colonyAt = (c: number, r: number) => S.colonies.find(o => o.c === c && o.r === r);
export const villageAt = (c: number, r: number) => S.villages.find(v => v.c === c && v.r === r);
export const isEmporio = (c: number, r: number) => S.emporio[0] === c && S.emporio[1] === r;
export const mapUnitsAt = (c: number, r: number) => S.units.filter(u => u.c === c && u.r === r && !u.inColony && !u.aboard && !u.mission);
export const myUnitsAt = (c: number, r: number) => mapUnitsAt(c, r).filter(u => u.own === 'p');
export const passengers = (s: Unit) => S.units.filter(u => u.aboard === s.id);
export const colWorkers = (col: Colony) => S.units.filter(u => u.inColony === col.id);
export const shipAt = (c: number, r: number) => mapUnitsAt(c, r).find(u => u.type === 'nave');

export function unitName(u: Unit) {
  if (u.type === 'nave') return (u.ship ? SHIPS[u.ship].n : 'Nave') + ' ' + u.name + (u.own && u.own !== 'p' ? ' di ' + FACT[u.own].n : '');
  if (u.type === 'guerriero') return 'Guerrieri delle Maree';
  if (u.own === 'c' && u.type === 'colono') return u.mounted ? 'Dragoni della Compagnia' : 'Fanteria della Compagnia';
  const sk = u.skill ? SKILL[u.skill].n : '';
  let n = u.armed ? 'Milizia' + (sk ? ' (' + sk.toLowerCase() + ')' : '') : (sk ? (STUDY_ONLY.includes(u.skill!) ? sk : sk + ' esperto') : 'Colono');
  if (u.mounted) n += ' a cavallo';
  return u.own && u.own !== 'p' ? n + ' di ' + FACT[u.own].n : n;
}
/** Perché questo colono non può salire su questa nave, o null se può. */
export function boardBlock(u: Unit, s: Unit): string | null {
  if (s.dmg) return 'La nave è in riparazione.';
  if (holdsUsed(s) >= holdsOf(s) && u.aboard !== s.id) return 'La nave è piena.';
  if (shipKind(s) === 'vascello' && !u.armed && !(u.skill && NAVIGATORS.includes(u.skill))) return 'Il vascello imbarca solo milizie, un pilota o un capitano.';
  return null;
}
export function holdsUsed(s: Unit) {
  let n = passengers(s).length;
  for (const g in s.cargo) n += Math.ceil((s.cargo[g as Good] || 0) / 100);
  return n;
}
export function roomFor(s: Unit, g: Good) {
  if (!shipDef(s).goods) return 0;
  const cur = s.cargo?.[g] || 0;
  return (Math.ceil(cur / 100) * 100 - cur) + (holdsOf(s) - holdsUsed(s)) * 100;
}
export const effTax = () => Math.max(0, S.taxBase - 5 * Math.floor(S.auto / 100));
export const sellP = (g: Good) => Math.max(5, Math.round(S.market[g]));
/** Rapporti con la Compagnia, creati al primo uso nei salvataggi vecchi. */
export const cmp = (): CompanyRel => S.cmp ?? (S.cmp = { dep: 0, ten: 0 });
/** Parti del ricarico della Compagnia sugli acquisti, in punti percentuali. */
export function markupParts(who: Owner = 'p') {
  const time = Math.min(70, Math.round(Math.floor(S.turn / 10) * 3.5));
  if (who !== 'p') return { base: 30, time, dep: 0, ten: 0 };
  const c = cmp();
  return { base: 30, time, dep: Math.round(c.dep), ten: Math.round(c.ten / 4) };
}
/** Ricarico sugli acquisti: cresce col passare dei turni, con la dipendenza dagli acquisti e con la tensione. */
export const markup = (who: Owner = 'p') => { const m = markupParts(who); return m.base + m.time + m.dep + m.ten; };
export const buyP = (g: Good, who: Owner = 'p') => Math.round(S.market[g] * (1 + markup(who) / 100)) + 10;
export const colonistPrice = () => 300 + 40 * S.recruits;
export const expertPrice = () => 600 + 40 * S.recruits;
export const basePrice = (g: Good) => BASEP[g];

export function addUnit(type: UnitType, c: number, r: number, skill: SkillKey | null = null, own: Owner = 'p', ship?: ShipKind): Unit {
  const u: Unit = { id: S.nextId++, type, own, c, r, skill, mp: 0, aboard: 0, inColony: 0, job: null, path: null, sentry: 0, armed: 0 };
  if (type === 'nave') {
    u.cargo = {}; u.name = 'Gabbiano';
    if (ship && ship !== 'veliero') {
      u.ship = ship;
      // nomi in ordine, senza ripetere quelli già in mare
      const names = SHIPS[ship].names, used = new Set(S.units.filter(x => x.ship === ship).map(x => x.name));
      u.name = names.find(n => !used.has(n)) ?? names[S.nextId % names.length] + ' II';
    }
  }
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
  for (const u of S.units) { if (u.inColony || u.aboard || u.mission || u.own !== 'p') continue; mark(u.c, u.r, u.type === 'nave' ? (navigatorOf(u) ? 3 : 2) : u.mounted || u.skill === 'esploratore' ? 2 : 1); }
  for (const o of S.colonies) if (o.own === 'p') mark(o.c, o.r, 2);
  mark(S.emporio[0], S.emporio[1], 1);
}
export const isVisible = (c: number, r: number) => inb(c, r) && vis[idx(c, r)] === 1;
export { H };
