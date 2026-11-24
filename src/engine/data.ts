// Costanti e tabelle di gioco. Nessuna dipendenza dal browser.

export const W = 46, H = 32;
export const GOAL = 400, GROW = 120, HOLDS = 4;

export const GOODS = ['cibo', 'legno', 'minerale', 'fibra', 'assi', 'attrezzi', 'tessuti', 'cavalli', 'pellicce'] as const;
export type Good = typeof GOODS[number];
export type GoodMap = Partial<Record<Good, number>>;

export const GN: Record<Good, string> = { cibo: 'Cibo', legno: 'Legname', minerale: 'Minerale', fibra: 'Fibra', assi: 'Assi', attrezzi: 'Attrezzi', tessuti: 'Tessuti', cavalli: 'Cavalli', pellicce: 'Pellicce' };
export const GC: Record<Good, string> = { cibo: '#d9a92c', legno: '#8a5a33', minerale: '#7f8a96', fibra: '#d8d0b0', assi: '#c4874a', attrezzi: '#44515c', tessuti: '#a8456b', cavalli: '#9a6b3f', pellicce: '#6e4a32' };
/** Prezzo base all'Emporio, in oro per 100 unità. */
export const BASEP: Record<Good, number> = { cibo: 60, legno: 70, minerale: 120, fibra: 140, assi: 240, attrezzi: 300, tessuti: 520, cavalli: 220, pellicce: 380 };

export type TerrainKey = 'oceano' | 'mare' | 'prateria' | 'brughiera' | 'foresta' | 'palude' | 'colline' | 'montagna' | 'deserto' | 'emporio';
export interface TerrainDef { n: string; water?: boolean; cost?: number; y: GoodMap; col: string }
export const TERR: Record<TerrainKey, TerrainDef> = {
  oceano: { n: 'Mare aperto', water: true, y: { cibo: 1 }, col: '#1d4a66' },
  mare: { n: 'Acque costiere', water: true, y: { cibo: 2 }, col: '#2c6e8c' },
  prateria: { n: 'Prateria', cost: 1, y: { cibo: 3, fibra: 2 }, col: '#9db85b' },
  brughiera: { n: 'Brughiera', cost: 1, y: { cibo: 2, fibra: 1, minerale: 1 }, col: '#bba96c' },
  foresta: { n: 'Foresta', cost: 2, y: { legno: 3, cibo: 1 }, col: '#5b8843' },
  palude: { n: 'Palude', cost: 2, y: { cibo: 1, fibra: 1 }, col: '#6c8c72' },
  colline: { n: 'Colline', cost: 2, y: { minerale: 3, cibo: 1 }, col: '#a8955e' },
  montagna: { n: 'Montagne', cost: 3, y: { minerale: 4 }, col: '#8b867b' },
  deserto: { n: 'Deserto', cost: 2, y: {}, col: '#d9c08a' },
  emporio: { n: 'Emporio della Compagnia', cost: 1, y: {}, col: '#cdb486' },
};

export type ResKey = 'pesce' | 'selvaggina' | 'vena' | 'cotone';
export const RES: Record<ResKey, { n: string; g: Good; a: number; col: string }> = {
  pesce: { n: 'Banco di pesci', g: 'cibo', a: 3, col: '#cfe8f2' },
  selvaggina: { n: 'Selvaggina', g: 'cibo', a: 2, col: '#d9a92c' },
  vena: { n: 'Vena ricca', g: 'minerale', a: 3, col: '#e9d27a' },
  cotone: { n: 'Cotone selvatico', g: 'fibra', a: 3, col: '#ffffff' },
};

export type BuildingKey = 'falegnameria' | 'fucina' | 'tessitoria' | 'consiglio' | 'palizzata' | 'magazzino' | 'molo' | 'porto' | 'cantiere_navale' | 'scuderia' | 'officine' | 'scuola' | 'collegio' | 'accademia';
/** masters: per costruirlo servono in colonia un maestro d'ascia e un mastro fabbro */
export interface BuildingDef { n: string; in?: Good; out?: Good; work?: boolean; start?: boolean; cost?: GoodMap; d: string; requires?: BuildingKey; masters?: boolean }
export const BLD: Record<BuildingKey, BuildingDef> = {
  falegnameria: { n: 'Falegnameria', in: 'legno', out: 'assi', work: true, start: true, d: 'Legname → Assi' },
  fucina: { n: 'Fucina', in: 'minerale', out: 'attrezzi', work: true, start: true, d: 'Minerale → Attrezzi' },
  tessitoria: { n: 'Tessitoria', in: 'fibra', out: 'tessuti', work: true, start: true, d: 'Fibra → Tessuti' },
  consiglio: { n: 'Sala del Consiglio', work: true, cost: { assi: 50 }, d: 'Produce Autonomia: 1 fissa + 1 per lavoratore (2 per un oratore)' },
  palizzata: { n: 'Palizzata', cost: { assi: 60 }, d: 'Raddoppia la difesa della colonia' },
  magazzino: { n: 'Magazzino', cost: { assi: 60 }, d: 'Capienza delle merci da 100 a 200' },
  molo: { n: 'Molo', cost: { assi: 40 }, d: 'Permette di pescare: senza molo i tratti di mare non si lavorano' },
  porto: { n: 'Porto', cost: { assi: 80, attrezzi: 40 }, requires: 'molo', masters: true, d: 'Pesca più ricca (+1 cibo da ogni tratto di mare lavorato); qui le navi danneggiate si riparano' },
  cantiere_navale: { n: 'Cantiere navale', cost: { assi: 120, attrezzi: 60 }, requires: 'porto', masters: true, d: 'Vara mercantili e vascelli; ripara le navi come il porto' },
  scuderia: { n: 'Scuderia', cost: { assi: 40 }, d: 'Con almeno 2 cavalli in stalla, i cavalli si moltiplicano usando il cibo in avanzo' },
  officine: { n: 'Officine', cost: { assi: 80, attrezzi: 40 }, d: '+50% su falegnameria, fucina e tessitoria' },
  scuola: { n: 'Scuola', work: true, cost: { assi: 60 }, d: 'Un colono senza mestiere studia 4 turni e diventa esperto in un mestiere di base' },
  collegio: { n: 'Collegio', cost: { assi: 100, attrezzi: 40 }, requires: 'scuola', d: 'Un esperto studia 6 turni e diventa veterano o esploratore; un falegname diventa maestro d’ascia, un fabbro mastro fabbro, un pescatore pilota' },
  accademia: { n: 'Accademia', cost: { assi: 150, attrezzi: 60, tessuti: 40 }, requires: 'collegio', d: 'Un esperto studia 8 turni e diventa oratore o missionario; un pilota diventa capitano' },
};
export const BUILDING_KEYS = Object.keys(BLD) as BuildingKey[];

export type SkillKey = 'agricoltore' | 'pescatore' | 'boscaiolo' | 'minatore' | 'raccoglitore' | 'falegname' | 'fabbro' | 'tessitore' | 'oratore' | 'esploratore' | 'veterano' | 'missionario' | 'agronomo' | 'maestro_ascia' | 'mastro_fabbro' | 'pilota' | 'capitano';
export interface SkillDef { n: string; g?: Good; b?: BuildingKey; land?: boolean; water?: boolean; col: string }
export const SKILL: Record<SkillKey, SkillDef> = {
  agricoltore: { n: 'Agricoltore', g: 'cibo', land: true, col: '#d9a92c' },
  pescatore: { n: 'Pescatore', g: 'cibo', water: true, col: '#3b8fb3' },
  boscaiolo: { n: 'Boscaiolo', g: 'legno', col: '#8a5a33' },
  minatore: { n: 'Minatore', g: 'minerale', col: '#6f7b87' },
  raccoglitore: { n: 'Raccoglitore', g: 'fibra', col: '#b9ae84' },
  falegname: { n: 'Falegname', b: 'falegnameria', col: '#c4874a' },
  fabbro: { n: 'Fabbro', b: 'fucina', col: '#3b4650' },
  tessitore: { n: 'Tessitore', b: 'tessitoria', col: '#a8456b' },
  oratore: { n: 'Oratore', b: 'consiglio', col: '#1f7368' },
  esploratore: { n: 'Esploratore', col: '#6b7f3a' },
  veterano: { n: 'Veterano', col: '#2d3f5c' },
  missionario: { n: 'Missionario', col: '#5b4a3a' },
  agronomo: { n: 'Agronomo', g: 'cibo', land: true, col: '#7a8a2c' },
  maestro_ascia: { n: 'Maestro d’ascia', b: 'falegnameria', col: '#9a5f2c' },
  mastro_fabbro: { n: 'Mastro fabbro', b: 'fucina', col: '#24303a' },
  // carriera di mare: il pilota pesca come un pescatore esperto; il capitano comanda una nave
  pilota: { n: 'Pilota', g: 'cibo', water: true, col: '#2f6f8f' },
  capitano: { n: 'Capitano', col: '#1c3550' },
};
/** I mastri si formano solo al Collegio: non si assoldano all'Emporio e non si incontrano tra i naufraghi.
 * L'elenco serve anche al porto e al cantiere, che vogliono entrambi i mastri. */
export const MASTERS: SkillKey[] = ['maestro_ascia', 'mastro_fabbro'];
/** Cavalli che servono per montare in sella, e che tornano nella stalla quando si smonta. */
export const HORSES_PER_RIDER = 25;
export const SKILL_KEYS = Object.keys(SKILL) as SkillKey[];
/** Mestieri che si possono assoldare all'Emporio o trovare per caso. */
/** Mestieri che si ottengono solo studiando: i mastri e la carriera di mare. */
export const STUDY_ONLY: SkillKey[] = [...MASTERS, 'pilota', 'capitano'];
export const HIRE_KEYS = SKILL_KEYS.filter(k => !STUDY_ONLY.includes(k));
/** A bordo, pilota e capitano guidano la nave: più movimento e vista. */
export const NAVIGATORS: SkillKey[] = ['pilota', 'capitano'];
export const NAV_MP = 2;

/**
 * Navi. holds = stive; goods = trasporta merci; emporio = può andare all'Emporio della Compagnia;
 * atk/def = forza in battaglia (0 = non attacca); cost e turns = varo nel cantiere navale.
 */
export type ShipKind = 'veliero' | 'mercantile' | 'vascello';
export interface ShipDef { n: string; holds: number; mp: number; goods: boolean; emporio: boolean; atk: number; def: number; cost?: GoodMap; turns?: number; names: string[]; d: string }
export const SHIPS: Record<ShipKind, ShipDef> = {
  veliero: { n: 'Veliero', holds: 4, mp: 6, goods: true, emporio: true, atk: 0, def: 1, names: ['Gabbiano'], d: 'Attraversa l’oceano fino all’Emporio della Compagnia' },
  mercantile: { n: 'Mercantile', holds: 2, mp: 7, goods: true, emporio: false, atk: 0, def: 1, cost: { assi: 100, attrezzi: 30 }, turns: 3,
    names: ['Rondine', 'Alcione', 'Tortora', 'Allodola', 'Fringuello', 'Cinciallegra', 'Pettirosso'], d: 'Piccola e veloce: porta merci e coloni da una colonia all’altra e li sbarca su qualunque costa. Non va all’Emporio' },
  vascello: { n: 'Vascello', holds: 2, mp: 6, goods: false, emporio: false, atk: 4, def: 3, cost: { assi: 160, attrezzi: 100 }, turns: 5,
    names: ['Ardito', 'Tenace', 'Fulmine', 'Sentinella', 'Impavido', 'Saetta', 'Audace'], d: 'Nave da guerra: trasporta milizie, attacca navi nemiche e bombarda le colonie sulla costa' },
};
export const SHIP_KEYS = Object.keys(SHIPS) as ShipKind[];
/** Turni di riparazione di una nave sconfitta. */
export const REPAIR_TURNS = 4;

export const COLONY_NAMES = ['Primo Approdo', 'Porto Ventoso', 'Cala Grigia', 'Lunafonda', 'Capo Mirto', 'Valsorgente', 'Rocca Salsa', 'Brezzamarina', 'Sette Pini', 'Punta Ambra', 'Riva Lenta', 'Fondoscuro', 'Altopiano', 'Ultima Luce'];
export const VILLAGE_NAMES = ['Aru', 'Tesse', 'Moharen', 'Ilu', 'Kavet', 'Nunsa', 'Orrè', 'Saluan', 'Teyo', 'Wakami', 'Ebrin', 'Qolo'];

/** c = la Compagnia delle Rotte, che scende in campo quando dichiarate l'autogoverno */
export type Owner = 'p' | 'r1' | 'r2' | 'n' | 'c';
export type Rival = 'r1' | 'r2';
export type Company = 'p' | Rival;
export const FACT: Record<Owner, { n: string; col: string; names?: string[] }> = {
  p: { n: 'La vostra Compagnia', col: '#1f7368' },
  r1: { n: 'Casa Velmar', col: '#b8432f', names: ['Velmar Nuova', 'Forte Corvo', 'San Rimo', 'Torre Alta', 'Velmar Bassa', 'Pietrafitta', 'Corvara'] },
  r2: { n: 'Lega di Ostro', col: '#6b4fa3', names: ['Ostrabianca', 'Porto Lince', 'Vallombra', 'Capo Sale', 'Ostro Vecchia', 'Gelsomina', 'Lincetta'] },
  n: { n: 'Popolo delle Maree', col: '#8a5a33' },
  c: { n: 'Compagnia delle Rotte', col: '#c9a227', names: ['Presidio della Compagnia', 'Forte della Compagnia', 'Dogana Reale'] },
};
export const RIVALS: Rival[] = ['r1', 'r2'];
export const isRival = (o: string): o is Rival => o === 'r1' || o === 'r2';
/**
 * Livelli di difficoltà: aiuti alle compagnie rivali.
 * food = cibo in più per colonia rivale a turno · auto = moltiplicatore dell'autonomia rivale
 * rel = quanto peggiorano i rapporti a turno se avete colonie vicine · gold = oro iniziale dei rivali
 * buyAssi = i rivali comprano assi per costruire il Consiglio · warAt = sotto questi rapporti un rivale dichiara guerra (0 = mai)
 * navy = materiali che la casa madre manda ogni turno alla colonia principale rivale: per il Collegio (dopo la Scuola) e poi,
 *   con i due mastri, per porto, cantiere e vascelli (0 = nessun aiuto e niente flotta da guerra)
 */
export const DIFF = [
  { n: 'Facile', d: 'Rivali più lenti e pacifici, più oro all’inizio', food: 0, auto: .5, rel: .3, gold: 150, buyAssi: false, myGold: 450, warAt: 0, navy: 0 },
  { n: 'Normale', d: 'La sfida pensata per il gioco', food: 1, auto: .66, rel: .35, gold: 200, buyAssi: true, myGold: 300, warAt: 6, navy: 1 },
  { n: 'Difficile', d: 'Rivali più rapidi, ricchi e suscettibili', food: 2, auto: .64, rel: .5, gold: 350, buyAssi: true, myGold: 300, warAt: 18, navy: 1.6 },
] as const;
export const COMPANIES: Company[] = ['p', 'r1', 'r2'];

export const MOODS: [number, string, string][] = [[30, 'Sereni', 'pos'], [60, 'Inquieti', ''], [85, 'Irritati', 'warn'], [101, 'Ostili', 'neg']];
export const mood = (t: number) => MOODS.find(m => t < m[0]) ?? MOODS[3];
