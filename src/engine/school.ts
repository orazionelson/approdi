// Scuola, Collegio e Accademia: i coloni studiano per qualche turno e cambiano mestiere.
import { SKILL } from './data';
import type { SkillKey } from './data';
import { colWorkers, log, unitName, type Colony, type Unit } from './state';

/** Mestieri di base, insegnati dalla Scuola a chi non ne ha uno. */
export const BASIC: SkillKey[] = ['agricoltore', 'pescatore', 'boscaiolo', 'minatore', 'raccoglitore', 'falegname', 'fabbro', 'tessitore'];
export const COURSES: { to: SkillKey; level: 1 | 2 | 3 }[] = [
  ...BASIC.map(to => ({ to, level: 1 as const })),
  { to: 'veterano', level: 2 }, { to: 'esploratore', level: 2 }, { to: 'agronomo', level: 2 },
  { to: 'maestro_ascia', level: 2 }, { to: 'mastro_fabbro', level: 2 }, { to: 'pilota', level: 2 },
  { to: 'oratore', level: 3 }, { to: 'missionario', level: 3 }, { to: 'capitano', level: 3 },
];
export const STUDY_TURNS: Record<1 | 2 | 3, number> = { 1: 4, 2: 6, 3: 8 };
export const LEVEL_NAME: Record<1 | 2 | 3, string> = { 1: 'Scuola', 2: 'Collegio', 3: 'Accademia' };

export const schoolLevel = (col: Colony) => col.b.accademia ? 3 : col.b.collegio ? 2 : col.b.scuola ? 1 : 0;

/** Corsi che questo colono può seguire in questa colonia. */
export function coursesFor(col: Colony, u: Unit) {
  const lvl = schoolLevel(col);
  return COURSES.filter(c => {
    if (c.level > lvl || c.to === u.skill) return false;
    // la Scuola è per chi non ha un mestiere; Collegio e Accademia per chi ne ha già uno di base
    // i corsi da mastro perfezionano il mestiere: solo per chi lo esercita già
    if (c.to === 'agronomo') return u.skill === 'agricoltore';
    if (c.to === 'maestro_ascia') return u.skill === 'falegname';
    if (c.to === 'mastro_fabbro') return u.skill === 'fabbro';
    // la carriera di mare: pescatore → pilota (Collegio) → capitano (Accademia)
    if (c.to === 'pilota') return u.skill === 'pescatore';
    if (c.to === 'capitano') return u.skill === 'pilota';
    return c.level === 1 ? !u.skill : !!u.skill && BASIC.includes(u.skill);
  });
}
export function setCourse(col: Colony, u: Unit, to: SkillKey): string | null {
  const c = coursesFor(col, u).find(x => x.to === to);
  if (!c) return 'Questo corso non è disponibile qui.';
  u.course = { to, left: STUDY_TURNS[c.level] };
  return null;
}
/** Assegna un corso a chi entra a scuola; null se non ce n'è nessuno adatto. */
export function enroll(col: Colony, u: Unit): string | null {
  if (u.course && coursesFor(col, u).some(c => c.to === u.course!.to)) return null;
  const list = coursesFor(col, u);
  if (!list.length) return u.skill ? 'Per un nuovo mestiere a un esperto serve il Collegio.' : 'Nessun corso disponibile.';
  return setCourse(col, u, list[0].to);
}

/** A fine turno gli studenti avanzano; chi finisce cambia mestiere e torna al lavoro. */
export function studyTurn(col: Colony, onDone: (u: Unit) => void) {
  for (const u of colWorkers(col)) {
    if (!u.job || u.job.k !== 'b' || u.job.b !== 'scuola' || !u.course) continue;
    u.course.left--;
    if (u.course.left > 0) continue;
    const from = unitName(u);
    u.skill = u.course.to; u.course = null;
    if (col.own === 'p') log(col.name + ': ' + from.toLowerCase() + ' finisce gli studi ed è ora ' + SKILL[u.skill].n.toLowerCase() + '.', col.c, col.r);
    onDone(u);
  }
}
