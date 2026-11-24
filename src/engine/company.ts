// La Compagnia delle Rotte: decima, ricarico sugli acquisti, tensione e ritorsioni.
import { S, cmp, effTax, log } from './state';
import { emit } from './events';

export const TAX_EVERY = 12, TAX_STEP = 3, TAX_MAX = 35;
/** Soglie di tensione: ispezioni, reclute sospese, sequestri. */
export const TEN_INSPECT = 40, TEN_RECRUIT = 55, TEN_SEIZE = 75;
export const tributeCost = () => 150 + 10 * Math.floor(S.turn / 10);
export const RECRUIT_BAN = 8;

export const tenLabel = (t: number) => t < 20 ? 'distesi' : t < TEN_INSPECT ? 'freddi' : t < TEN_RECRUIT ? 'tesi' : t < TEN_SEIZE ? 'ostili' : 'di rottura';
/** Le rimostranze si presentano dal Consiglio: ogni oratore le rende più persuasive. */
const oratori = () => S.units.filter(u => u.own === 'p' && u.inColony && u.skill === 'oratore' && u.job?.k === 'b' && u.job.b === 'consiglio').length;
export const canProtest = () => S.colonies.some(o => o.own === 'p' && o.b.consiglio);
export const protestCost = () => Math.max(6, 15 - 3 * oratori());

/** Dopo ogni acquisto all'Emporio la dipendenza cresce. */
export function addDependence(amount: number) { const c = cmp(); c.dep = Math.min(60, c.dep + amount); }

export function acceptTax() {
  const c = cmp(); if (!c.offer) return;
  S.taxBase = c.offer.tax; c.offer = null;
  c.ten = Math.max(0, c.ten - 5);
  log('Accettate le nuove condizioni: la decima sale al ' + effTax() + '%. La Compagnia apprezza.');
}
export function protestTax(): string | null {
  const c = cmp(); if (!c.offer) return null;
  if (!canProtest()) return 'Serve una Sala del Consiglio per presentare una rimostranza.';
  const add = protestCost();
  c.offer = null; c.ten = Math.min(100, c.ten + add);
  log('Il Consiglio presenta una rimostranza: la decima resta al ' + effTax() + '%. Alla Compagnia non piace (tensione +' + add + ').');
  return null;
}
export function payTribute(): string | null {
  const c = cmp(), cost = tributeCost();
  if (c.ten <= 0) return null;
  if (S.gold < cost) return 'Servono ' + cost + ' monete.';
  S.gold -= cost; c.ten = Math.max(0, c.ten - 20);
  log('Un tributo di ' + cost + ' monete alla Compagnia distende i rapporti.');
  return null;
}
export const recruitBanned = () => (cmp().noRecruit || 0) > S.turn;

/** A fine turno: proposta della decima, dipendenza che cala, tensione e ritorsioni. */
export function companyTurn() {
  const c = cmp();
  // una proposta lasciata senza risposta vale come accettata
  if (c.offer && S.turn > c.offer.turn) acceptTax();
  if (S.turn % TAX_EVERY === 0 && S.taxBase < TAX_MAX) {
    c.offer = { tax: Math.min(TAX_MAX, S.taxBase + TAX_STEP), turn: S.turn };
    log('La Compagnia propone di alzare la decima sulle vendite al ' + Math.max(0, c.offer.tax - 5 * Math.floor(S.auto / 100)) + '%.');
    emit({ type: 'taxOffer', tax: c.offer.tax });
  }
  c.dep = Math.max(0, c.dep * .97 - .2);
  c.ten = Math.max(0, c.ten - .25);
  if (c.ten < TEN_INSPECT || Math.random() >= (c.ten - 35) / 250) return;
  // ritorsioni: più la tensione è alta, più pesano
  if (c.ten >= TEN_SEIZE && !c.seize) {
    c.seize = 1;
    log('La Compagnia ordina il sequestro: alla prossima vendita all’Emporio metà del ricavato sarà trattenuta.');
  } else if (c.ten >= TEN_RECRUIT && !recruitBanned()) {
    c.noRecruit = S.turn + RECRUIT_BAN;
    log('La Compagnia sospende le reclute per le vostre colonie per ' + RECRUIT_BAN + ' turni.');
  } else {
    const fine = Math.min(S.gold, 50 + Math.round(S.gold * .15));
    if (fine > 0) { S.gold -= fine; log('Un’ispezione della Compagnia trova irregolarità nei registri: multa di ' + fine + ' monete.'); }
  }
}
