// Commercio con l'Emporio della Compagnia.
import { BASEP, GN } from './data';
import type { Good, SkillKey } from './data';
import { addDependence, recruitBanned } from './company';
import { S, cmp, sellP, buyP, effTax, roomFor, holdsUsed, holdsOf, colonistPrice, expertPrice, addUnit, log, unitName, type Unit } from './state';

export function sell(ship: Unit, g: Good, amount: number) {
  const amt = Math.min(amount, ship.cargo?.[g] || 0);
  if (amt <= 0 || S.indep) return;
  let gain = Math.round(amt / 100 * sellP(g) * (1 - effTax() / 100));
  const c = cmp();
  if (c.seize) { const kept = Math.round(gain / 2); c.seize = 0; log('Sequestro della Compagnia: trattenute ' + kept + ' monete sulla vendita.'); gain -= kept; }
  S.gold += gain;
  ship.cargo![g] = (ship.cargo![g] || 0) - amt; if (!ship.cargo![g]) delete ship.cargo![g];
  S.market[g] = Math.max(BASEP[g] * .3, S.market[g] - BASEP[g] * .07 * amt / 100);
  log('Venduti ' + amt + ' ' + GN[g].toLowerCase() + ' per ' + gain + ' monete (decima ' + effTax() + '%).');
}
export function buy(ship: Unit, g: Good, amount: number): string | null {
  if (S.indep) return 'L’Emporio è chiuso: siete in guerra con la Compagnia.';
  const p = buyP(g);
  const amt = Math.min(amount, roomFor(ship, g), Math.floor(S.gold * 100 / p));
  if (amt <= 0) return 'Oro o spazio in stiva insufficiente.';
  const cost = Math.ceil(amt * p / 100);
  S.gold -= cost; ship.cargo![g] = (ship.cargo![g] || 0) + amt;
  S.market[g] = Math.min(BASEP[g] * 2, S.market[g] + BASEP[g] * .05 * amt / 100);
  addDependence(amt / 100 * 4);
  log('Comprati ' + amt + ' ' + GN[g].toLowerCase() + ' per ' + cost + ' monete.');
  return null;
}
export function recruit(ship: Unit, skill: SkillKey | null): string | null {
  const price = skill ? expertPrice() : colonistPrice();
  if (S.indep) return 'L’Emporio è chiuso: siete in guerra con la Compagnia.';
  if (recruitBanned()) return 'La Compagnia ha sospeso le reclute fino al turno ' + cmp().noRecruit + '.';
  if (S.gold < price) return 'Oro insufficiente.';
  if (holdsUsed(ship) >= holdsOf(ship)) return 'Stive piene.';
  S.gold -= price; S.recruits++; addDependence(3);
  const u = addUnit('colono', ship.c, ship.r, skill); u.aboard = ship.id; u.mp = 0;
  log(unitName(u) + ' si imbarca sulla ' + unitName(ship) + ' per ' + price + ' monete.');
  return null;
}
export function recoverMarket() { for (const g in S.market) { const k = g as Good; S.market[k] += (BASEP[k] - S.market[k]) * .06; } }

// ======================= COMMERCIO DELLE COMPAGNIE GUIDATE DAL COMPUTER =======================
type Wallet = { gold: number };
/** Le compagnie rivali non pagano la decima della vostra Compagnia, ma un dazio fisso del 10%. */
export function aiSell(F: Wallet, ship: Unit, g: Good) {
  const amt = ship.cargo?.[g] || 0; if (amt <= 0) return 0;
  const tax = ship.own === 'p' ? effTax() : 10;
  const gain = Math.round(amt / 100 * sellP(g) * (1 - tax / 100));
  F.gold += gain; delete ship.cargo![g];
  S.market[g] = Math.max(BASEP[g] * .3, S.market[g] - BASEP[g] * .07 * amt / 100);
  return gain;
}
export function aiBuy(F: Wallet, ship: Unit, g: Good, amount: number) {
  const p = buyP(g, ship.own), amt = Math.min(amount, roomFor(ship, g), Math.floor(F.gold * 100 / p));
  if (amt < 10) return 0;
  F.gold -= Math.ceil(amt * p / 100); ship.cargo![g] = (ship.cargo![g] || 0) + amt;
  if (ship.own === 'p') addDependence(amt / 100 * 4);
  S.market[g] = Math.min(BASEP[g] * 2, S.market[g] + BASEP[g] * .05 * amt / 100);
  return amt;
}
export const aiRecruitPrice = (f: string) => f === 'p' ? colonistPrice() : 350;
export function aiRecruit(F: Wallet, ship: Unit, skill: SkillKey | null) {
  const price = aiRecruitPrice(ship.own);
  if (F.gold < price || holdsUsed(ship) >= holdsOf(ship) || (ship.own === 'p' && recruitBanned())) return null;
  F.gold -= price; if (ship.own === 'p') { S.recruits++; addDependence(3); }
  const u = addUnit('colono', ship.c, ship.r, skill, ship.own); u.aboard = ship.id; u.mp = 0;
  return u;
}
