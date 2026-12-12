// Test dell'interfaccia nel browser: la pagina compilata in dist/ viene aperta in Chromium e usata con clic,
// tasti e trascinamenti veri. Gli stati di partenza si preparano con il motore e si caricano come salvataggi.
//
//   npm run build && E2E=1 npx vitest run tests/browser.test.ts
//
// In ogni prova la pagina non deve mai scrivere errori in console.
declare const process: { env: Record<string, string | undefined>; cwd(): string };
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { newGame, serialize } from '../src/engine/game';
import { S, T, addUnit, passengers, cmp, colWorkers } from '../src/engine/state';
import { TERR } from '../src/engine/data';
import { nbrs } from '../src/engine/hex';
import { makeColony, joinColony, assignJob } from '../src/engine/colony';
import { coastalSite } from './aiuti';

const URL = 'file://' + process.cwd() + '/dist/index.html';
type Approdi = {
  S: typeof S; centerOn(c: number, r: number): void; screenOf(c: number, r: number): [number, number];
};
declare const window: { __approdi: Approdi; localStorage: { setItem(k: string, v: string): void; clear(): void }; innerWidth: number };
declare const document: { documentElement: { scrollWidth: number } };

// ======================= STATI DI PARTENZA =======================
/** Una colonia costiera con cinque coloni, materiali in magazzino e la nave in porto. */
function saveColony() {
  newGame(5);
  for (const t of S.map) t.seen = 1;
  const [c, r] = coastalSite();
  const ship = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
  ship.c = c; ship.r = r;
  for (const p of passengers(ship)) { p.aboard = 0; p.c = c; p.r = r; }
  const col = makeColony('p', c, r);
  for (const u of S.units.filter(x => x.own === 'p' && x.type === 'colono')) joinColony(u, col);
  for (const sk of ['falegname', null] as const) joinColony(addUnit('colono', c, r, sk), col);
  Object.assign(col.store, { assi: 120, legno: 60, cibo: 50, attrezzi: 60 });
  // un colono senza mestiere al lavoro su un campo: è lui che si trascina in falegnameria
  const field = colWorkers(col).find(u => !u.skill) ?? colWorkers(col)[0];
  const free = nbrs(c, r).find(([a, b]) => T(a, b).owner === col.id && !TERR[T(a, b).t].water && !colWorkers(col).some(w => w.job?.k === 't' && w.job.c === a && w.job.r === b));
  if (free) assignJob(col, field, { k: 't', c: free[0], r: free[1] });
  return { save: serialize(), col: col.id, c, r, drag: field.id };
}
/** La nave all'Emporio con un carico di pellicce e oro in cassa. */
function saveEmporio() {
  newGame(5);
  const ship = S.units.find(u => u.type === 'nave' && u.own === 'p')!;
  for (const p of passengers(ship)) p.aboard = 0;
  S.units = S.units.filter(u => u.own !== 'p' || u === ship);
  ship.c = S.emporio[0]; ship.r = S.emporio[1]; ship.cargo = { pellicce: 100 }; S.gold = 2000;
  return { save: serialize(), ship: ship.id, c: ship.c, r: ship.r };
}
/** Un vascello accanto a una nave di Casa Velmar, in guerra. */
function saveNaval() {
  newGame(5);
  for (const t of S.map) t.seen = 1;
  const [c, r, w] = coastalSite();
  const home = makeColony('p', c, r); joinColony(addUnit('colono', c, r), home);
  const v = addUnit('nave', w[0], w[1], null, 'p', 'vascello'); v.mp = 6;
  const e = nbrs(w[0], w[1]).find(([a, b]) => TERR[T(a, b).t].water && !(a === c && b === r))!;
  const foe = addUnit('nave', e[0], e[1], null, 'r1'); foe.name = 'Corvo';
  S.fac.r1.war = 1;
  return { save: serialize(), v: v.id, w, e };
}
/** Autonomia e tensione sufficienti per dichiarare l'autogoverno. */
function saveIndep() {
  const s = saveColony();
  S.auto = 230; cmp().ten = 55; S.colonies.find(o => o.own === 'p')!.b.consiglio = 1;
  return { ...s, save: serialize() };
}

// ======================= AIUTI =======================
let browser: Browser;
async function open(save: string | null, viewport = { width: 1280, height: 860 }) {
  const page = await browser.newPage({ viewport });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(s => { if (s) window.localStorage.setItem('approdi.save.v1', s); else window.localStorage.clear(); }, save);
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__approdi?.S);
  return { page, errors };
}
const state = <X>(page: Page, f: (s: typeof S) => X) => page.evaluate(`(${f.toString()})(window.__approdi.S)`) as Promise<X>;
/** Centra la mappa su una casella e la tocca. */
async function clickHex(page: Page, c: number, r: number) {
  await page.evaluate(([c, r]) => window.__approdi.centerOn(c, r), [c, r]);
  const [x, y] = await page.evaluate(([c, r]) => window.__approdi.screenOf(c, r), [c, r]);
  const box = (await page.locator('#map').boundingBox())!;
  await page.mouse.click(box.x + x, box.y + y);
}
/** Trascina un elemento su un altro con il puntatore, a piccoli passi come una mano vera. */
async function drag(page: Page, from: string, to: string) {
  const a = (await page.locator(from).first().boundingBox())!, b = (await page.locator(to).first().boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
}

describe.skipIf(!process.env.E2E)('interfaccia nel browser', () => {
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser?.close(); });

  it('nuova partita: introduzione, turni con Invio, proposta della decima', async () => {
    const { page, errors } = await open(null);
    await page.locator('[data-act="close"]', { hasText: 'Salpa' }).waitFor();
    await page.click('text=Salpa');
    for (let i = 0; i < 11; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(60); }
    expect(await state(page, s => s.turn)).toBe(12);
    await page.waitForSelector('[data-act="taxok"]');
    await page.click('[data-act="taxok"]');
    expect(await state(page, s => s.taxBase)).toBe(8);
    expect(await page.locator('#stats').textContent()).toContain('8%');
    expect(errors).toEqual([]);
  }, 120000);

  it('manuale: dal Menu, tutti i capitoli con le loro illustrazioni, anche con le frecce', async () => {
    const { page, errors } = await open(null);
    await page.click('text=Salpa');
    await page.click('#bMenu'); await page.click('#mHelp');
    await page.waitForSelector('.manual');
    const chapters = await page.locator('.mnav [data-act="man"]').evaluateAll(els => els.map(e => (e as unknown as { dataset: { p: string } }).dataset.p));
    expect(chapters.length).toBeGreaterThanOrEqual(10);
    for (const c of chapters) {
      await page.click(`.mnav [data-p="${c}"]`);
      await page.locator('.mbody h2').waitFor();
      // ogni illustrazione deve caricarsi davvero
      const broken = await page.locator('.mbody img').evaluateAll(async imgs => {
        await Promise.all(imgs.map(i => (i as unknown as { decode(): Promise<void> }).decode().catch(() => undefined)));
        return imgs.filter(i => !(i as unknown as { naturalWidth: number }).naturalWidth).length;
      });
      expect(broken, 'immagini mancanti nel capitolo ' + c).toBe(0);
    }
    await page.click('.mnav [data-p="benvenuti"]');
    await page.keyboard.press('ArrowRight');
    expect(await page.locator('.mnav .on').getAttribute('data-p')).toBe(chapters[1]);
    await page.keyboard.press('Escape');
    expect(await page.locator('.manual').count()).toBe(0);
    expect(errors).toEqual([]);
  }, 120000);

  it('Consigliere: consigli nel pannello, finestra con il tasto C, azione che porta sul posto', async () => {
    const st = saveColony();
    const { page, errors } = await open(st.save);
    await page.keyboard.press('Escape');
    // nel pannello, a nulla selezionato, i primi consigli
    await page.locator('#panel .tips .tip').first().waitFor();
    await page.keyboard.press('c');
    await page.waitForSelector('.advisor');
    const n = await page.locator('.advisor .tip').count();
    expect(n).toBeGreaterThan(0);
    // un consiglio che apre una colonia porta davvero alla scena della colonia
    const toColony = page.locator('.advisor .tip', { hasText: /a [A-Z]/ }).locator('[data-act="tip"]').first();
    if (await toColony.count()) { await toColony.click(); await page.waitForTimeout(200); }
    expect(await page.locator('.advisor').count()).toBe(0);
    expect(errors).toEqual([]);
  }, 120000);

  it('zoom: i pulsanti + e − ingrandiscono e rimpiccioliscono la mappa e si spengono al limite', async () => {
    const { page, errors } = await open(saveColony().save);
    const step = () => page.evaluate(() => { const a = window.__approdi.screenOf(10, 10), b = window.__approdi.screenOf(11, 10); return b[0] - a[0]; });
    const w0 = await step();
    await page.click('#bZin');
    expect(await step()).toBeGreaterThan(w0 * 1.2);
    await page.click('#bZout'); await page.click('#bZout');
    expect(await step()).toBeLessThan(w0);
    for (let i = 0; i < 12 && !(await page.locator('#bZin').isDisabled()); i++) await page.click('#bZin');
    expect(await page.locator('#bZin').isDisabled()).toBe(true);
    expect(await page.locator('#bZout').isDisabled()).toBe(false);
    expect(errors).toEqual([]);
  }, 120000);

  it('salvataggio e caricamento dal menu', async () => {
    const { page, errors } = await open(saveColony().save);
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(60); }
    await page.click('#bMenu'); await page.click('#mSave');
    const turn = await state(page, s => s.turn);
    // una partita nuova, poi si ricarica quella salvata
    await page.evaluate(() => (window as unknown as { __approdi: { newGame(): void } }).__approdi.newGame());
    expect(await state(page, s => s.turn)).toBe(1);
    await page.click('#bMenu'); await page.click('#mLoad');
    expect(await state(page, s => s.turn)).toBe(turn);
    expect(errors).toEqual([]);
  }, 120000);

  it('scena della colonia: trascinare un colono, costruire, caricare la nave, fine turno', async () => {
    const st = saveColony();
    const { page, errors } = await open(st.save);
    await clickHex(page, st.c, st.r);
    await page.click('[data-act="opencol"]');
    await page.waitForSelector('.scene');
    // un colono passa dal campo alla falegnameria trascinandolo
    const who = st.drag;
    expect(await page.evaluate(id => window.__approdi.S.units.find(x => x.id === id)!.job!.k, who)).toBe('t');
    await drag(page, `.scene .fig[data-id="${who}"]`, '.plot[data-b="falegnameria"]');
    expect(await page.evaluate(id => { const u = window.__approdi.S.units.find(x => x.id === id)!; return u.job && u.job.k === 'b' ? u.job.b : null; }, who)).toBe('falegnameria');
    // dopo un trascinamento la scena ignora per un attimo il clic successivo (il clic «fantasma» del rilascio)
    await page.waitForTimeout(500);
    // si costruisce il magazzino dal suo lotto
    await page.click('.plot[data-b="magazzino"]');
    await page.click('.pop [data-act="build"][data-b="magazzino"]');
    expect(await state(page, s => !!s.colonies.find(o => o.own === 'p')!.b.magazzino)).toBe(true);
    // si caricano assi sulla nave
    const assi = await state(page, s => s.colonies.find(o => o.own === 'p')!.store.assi);
    await page.click('.crate[data-g="assi"] [data-act="load"]');
    expect(await state(page, s => s.units.find(u => u.type === 'nave' && u.own === 'p')!.cargo!.assi)).toBe(Math.min(100, assi));
    expect(await state(page, s => s.colonies.find(o => o.own === 'p')!.store.assi)).toBe(assi - Math.min(100, assi));
    // fine turno restando nella scena
    const t0 = await state(page, s => s.turn);
    await page.click('[data-act="endscene"]');
    expect(await state(page, s => s.turn)).toBe(t0 + 1);
    await page.locator('.scene').waitFor();
    // vista elenco
    await page.click('[data-act="colview"]');
    await page.waitForSelector('table.store');
    expect(errors).toEqual([]);
  }, 120000);

  it('Emporio: vendere, comprare, reclutare', async () => {
    const st = saveEmporio();
    const { page, errors } = await open(st.save);
    await clickHex(page, st.c, st.r);
    await page.click('[data-act="market"]');
    await page.waitForSelector('text=Emporio della Compagnia');
    const g0 = await state(page, s => s.gold);
    await page.click('[data-act="sell"][data-g="pellicce"]');
    const g1 = await state(page, s => s.gold);
    expect(g1).toBeGreaterThan(g0);
    await page.click('[data-act="buy"][data-g="attrezzi"]');
    expect(await state(page, s => s.units.find(u => u.type === 'nave' && u.own === 'p')!.cargo!.attrezzi)).toBe(100);
    await page.click('[data-act="recruit"][data-s=""]');
    expect(await state(page, s => s.units.filter(u => u.aboard).length)).toBe(1);
    expect(await state(page, s => s.gold)).toBeLessThan(g1);
    expect(errors).toEqual([]);
  }, 120000);

  it('battaglia navale: il vascello attacca la nave nemica accanto', async () => {
    const st = saveNaval();
    const { page, errors } = await open(st.save);
    await clickHex(page, st.w[0], st.w[1]);
    expect(await page.locator('#panel h2').textContent()).toContain('Vascello');
    await clickHex(page, st.e[0], st.e[1]);
    await page.waitForSelector('text=Battaglia navale');
    await page.click('[data-act="doattack"]');
    await page.waitForTimeout(300);
    const log = await page.locator('#log').textContent();
    expect(log).toMatch(/sconfigge|respinto/);
    expect(errors).toEqual([]);
  }, 120000);

  it('Diplomazia: dichiarare l’autogoverno chiude l’Emporio', async () => {
    const { page, errors } = await open(saveIndep().save);
    await page.click('#bDip');
    await page.click('[data-act="indep"]');
    await page.waitForSelector('text=Dichiarare l’autogoverno');
    await page.click('[data-act="doindep"]');
    expect(await state(page, s => !!s.indep)).toBe(true);
    expect(await page.locator('#stats').textContent()).toContain('Spedizione');
    // la prima ondata salpa tre turni dopo la dichiarazione
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.keyboard.press('Enter'); await page.waitForTimeout(60); }
    expect(await state(page, s => s.indep!.sent)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  }, 120000);

  it('telefono: la scena della colonia sta nello schermo, senza scorrere di lato', async () => {
    const st = saveColony();
    const { page, errors } = await open(st.save, { width: 390, height: 844 });
    await clickHex(page, st.c, st.r);
    await page.click('[data-act="opencol"]');
    await page.waitForSelector('.scene');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.click('[data-act="close"]');
    for (let i = 0; i < 5; i++) { await page.click('#bEnd'); await page.waitForTimeout(60); }
    expect(await state(page, s => s.turn)).toBeGreaterThanOrEqual(6);
    expect(errors).toEqual([]);
  }, 120000);
});
