// Il manuale illustrato: capitoli con le illustrazioni del gioco. Numeri, costi e soglie vengono
// dalle tabelle del motore, così il manuale resta giusto quando le regole cambiano.
import {
  GOAL, GROW, GOODS, GN, BASEP, TERR, BLD, BUILDING_KEYS, SKILL, SHIPS, SHIP_KEYS, DIFF, MOODS, FACT, RIVALS,
  HORSES_PER_RIDER, REPAIR_TURNS, type SkillKey, type BuildingKey, type TerrainKey, type Good,
} from '../engine/data';
import { STUDY_TURNS } from '../engine/school';
import { TEACH_TURNS, DRAIN_TURNS } from '../engine/missions';
import { PEACE_COST } from '../engine/combat';
import {
  TAX_EVERY, TAX_STEP, TAX_MAX, TEN_INSPECT, TEN_RECRUIT, TEN_SEIZE, RECRUIT_BAN, INDEP_AUTO, INDEP_TEN, WAVES, WAVE_EVERY,
} from '../engine/company';
import { artUrl, buildingArt, figureUrl } from '../render/art';
import { esc, skillDesc } from './hud';
import { goodIcon } from './icons';

export const CHAPTERS = [
  ['benvenuti', 'Benvenuti ad Approdi'],
  ['primi', 'Primi passi'],
  ['colonia', 'La colonia'],
  ['mestieri', 'Coloni e mestieri'],
  ['edifici', 'Edifici'],
  ['merci', 'Merci e commercio'],
  ['terre', 'Terre ed esplorazione'],
  ['scuola', 'Scuola, Collegio, Accademia'],
  ['navi', 'Navi e porti'],
  ['nativi', 'Il Popolo delle Maree'],
  ['difesa', 'Difesa e guerra'],
  ['compagnia', 'La Compagnia delle Rotte'],
  ['autogoverno', 'L’autogoverno'],
  ['comandi', 'Comandi'],
] as const;
export type Chapter = typeof CHAPTERS[number][0];

// ======================= MATTONI =======================
const img = (url: string | null, cls = '', alt = '') => url ? `<img class="${cls}" src="${url}" alt="${esc(alt)}" loading="lazy" draggable="false">` : '';
const costOf = (cost: object | undefined) => cost ? Object.entries(cost).map(([g, a]) => `${a} ${GN[g as Good].toLowerCase()}`).join(', ') : 'nessuno';
/** Una figura con didascalia: illustrazione, titolo, testo. */
function card(url: string | null, title: string, body: string, cls = '') {
  return `<figure class="mcard ${cls}">${url ? `<div class="mimg">${img(url, '', title)}</div>` : ''}<figcaption><b>${title}</b>${body}</figcaption></figure>`;
}
const grid = (cards: string[], cls = '') => `<div class="mgrid ${cls}">${cards.join('')}</div>`;
const note = (t: string) => `<p class="mnote">${t}</p>`;
const table = (head: string[], rows: string[][], cls = '') =>
  `<div class="tablewrap"><table class="mtable ${cls}"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const swatch = (col: string) => `<span class="sw" style="background:${col}"></span>`;
const fig = (kind: string) => figureUrl(kind);

// ======================= CAPITOLI =======================
function benvenuti() {
  return `<div class="mhero">${img(artUrl('luoghi/colonia_4'), 'mhero-img', 'Una colonia cresciuta')}
  <p class="mlead">La Compagnia delle Rotte vi ha portati ai margini di un arcipelago sconosciuto, con una nave e tre coloni. Fondate colonie, fatele crescere, commerciate con l’Emporio, finché potranno governarsi da sole.</p></div>
  <h3>Come si vince</h3>
  ${grid([
    card(buildingArt('consiglio'), 'La Carta d’Autonomia', `<span>Raccogliete <b>${GOAL}</b> punti di autonomia: li produce la Sala del Consiglio di ogni colonia. La Compagnia allora riconosce il vostro governo.</span>`),
    card(artUrl('navi/vascello'), 'L’autogoverno', `<span>Oppure rompete con la Compagnia prima del tempo e respingete la sua spedizione punitiva. Più rischioso, più rapido. Vedi il capitolo «L’autogoverno».</span>`),
    card(artUrl('luoghi/colonia_2'), 'I rivali', `<span>${RIVALS.map(f => `<b style="color:${FACT[f].col}">${FACT[f].n}</b>`).join(' e ')} corrono verso la stessa Carta. Se la ottengono prima di voi, la partita è persa.</span>`),
  ], 'three')}
  <h3>Difficoltà</h3>
  ${table(['Livello', 'Come sono i rivali', 'Oro iniziale'], DIFF.map(d => [`<b>${d.n}</b>`, esc(d.d), String(d.myGold)]))}
  ${note('La difficoltà si sceglie da Menu → Nuova partita. La partita si salva da sola a ogni fine turno, in questo browser.')}`;
}

function primi() {
  const steps: [string | null, string, string][] = [
    [artUrl('navi/veliero'), 'Navigate verso est', 'Tocca la nave, poi una casella di mare: la rotta si calcola da sola, anche su più turni. I numeri gialli indicano in che turno arriverete.'],
    [fig('colono'), 'Sbarcate i coloni', 'Con la nave accanto alla costa, tocca un passeggero e poi una casella di terra vicina.'],
    [artUrl('luoghi/cantiere_2'), 'Aprite il cantiere', 'Con il colono a terra premi «Fonda colonia» (tasto F): lavora un turno e al turno dopo la colonia è pronta. Serve almeno 3 caselle da un’altra colonia.'],
    [artUrl('luoghi/colonia_1'), 'Mettete al lavoro i coloni', 'Apri la colonia e trascina gli altri coloni sui campi o negli edifici. Prima di tutto il cibo, poi legname e assi.'],
    [buildingArt('consiglio'), 'Costruite il Consiglio', 'Con 50 assi la Sala del Consiglio comincia a produrre autonomia: è la strada verso la Carta.'],
    [artUrl('luoghi/emporio'), 'Commerciate', 'Riportate la nave all’Emporio, a ovest: vendete ciò che avanza, comprate attrezzi, reclutate altri coloni.'],
  ];
  return `<p class="mlead">I primi turni decidono il ritmo della partita: una buona baia, cibo in abbondanza e un Consiglio presto.</p>
  <ol class="msteps">${steps.map(([u, t, b], i) => `<li><span class="mstepn">${i + 1}</span>${u ? `<div class="mimg">${img(u, '', t)}</div>` : ''}<div><b>${t}</b><span>${b}</span></div></li>`).join('')}</ol>
  ${note('Consiglio: fondate sulla costa, vicino a prateria e mare pescoso. Una colonia sulla costa può usare la nave come magazzino viaggiante.')}
  <h3>Il Consigliere</h3>
  <p>Quando non sapete che fare, chiedete al Consigliere: il pulsante in alto (o il tasto <kbd>C</kbd>) elenca le mosse più utili in quel momento, dalla più importante, ciascuna con il perché e un pulsante che vi porta dove agire. Il numero rosso sul pulsante conta i consigli urgenti, come una carestia vicina o una colonia indifesa. I primi consigli compaiono anche nel pannello a destra, e selezionando un’unità o una colonia si vedono quelli che la riguardano.</p>`;
}

function colonia() {
  const stages: [string, string][] = [['colonia_1', 'Avamposto · 1–2 coloni'], ['colonia_2', 'Villaggio · 3–5'], ['colonia_3', 'Borgo · 6–9'], ['colonia_4', 'Cittadina · 10 e più']];
  return `<p class="mlead">Tocca una colonia e poi «Gestisci colonia»: si apre la scena, in tre parti.</p>
  ${grid([
    card(fig('agricoltore'), 'Campagna', '<span>Le sei caselle attorno alla colonia. Trascina un colono su un campo: il numero mostra quanto produce. Le caselle di mare si lavorano solo con il molo.</span>'),
    card(artUrl('scena/piazza'), 'Paese', '<span>I lotti degli edifici. Tocca un lotto vuoto per costruire; trascina un colono in una bottega per farlo lavorare (al massimo 3 per edificio).</span>', 'wide'),
    card(buildingArt('magazzino'), 'Banchina', '<span>Il magazzino con le scorte e la nave in porto: con ↑ e ↓ si caricano e scaricano 100 merci alla volta.</span>'),
  ], 'three')}
  <h3>Cibo e crescita</h3>
  <p>Ogni colono mangia <b>2 cibo</b> a turno. Il centro della colonia produce da solo, gli altri coloni lavorano i campi. Con <b>${GROW} cibo</b> in scorta nasce un nuovo colono. Se il cibo finisce, la carestia uccide un colono.</p>
  <p>Il magazzino tiene <b>100</b> unità per merce (200 con il Magazzino): l’eccesso si perde a fine turno. Il cibo arriva fino a ${GROW * 2}.</p>
  <h3>La colonia cresce</h3>
  <div class="mstrip">${stages.map(([k, t]) => `<figure>${img(artUrl('luoghi/' + k), '', t)}<figcaption>${t}</figcaption></figure>`).join('')}</div>
  ${note('«Fine turno» nella scena fa passare il turno senza uscire dalla colonia: le scorte si aggiornano sotto i vostri occhi. «Vista elenco» mostra tutto in tabelle, comoda sui computer.')}`;
}

function mestieri() {
  const group = (title: string, keys: (SkillKey | 'colono')[]) => `<h3>${title}</h3>` + grid(keys.map(k => card(fig(k), k === 'colono' ? 'Colono' : SKILL[k].n, `<span>${k === 'colono' ? 'Senza mestiere: lavora qualsiasi campo o bottega con la resa base. Può imparare un mestiere alla Scuola o in un villaggio' : esc(skillDesc(k))}.</span>`)), 'figs');
  return `<p class="mlead">Un esperto produce il doppio nel suo mestiere. Gli esperti si assoldano all’Emporio, si formano a scuola o imparano dai villaggi.</p>
  ${group('Il colono', ['colono'])}
  ${group('Campi, boschi e mare', ['agricoltore', 'pescatore', 'boscaiolo', 'minatore', 'raccoglitore'])}
  ${group('Botteghe e Consiglio', ['falegname', 'fabbro', 'tessitore', 'oratore'])}
  ${group('Formati al Collegio e all’Accademia', ['veterano', 'esploratore', 'agronomo', 'maestro_ascia', 'mastro_fabbro', 'missionario'])}
  ${group('La carriera di mare', ['pescatore', 'pilota', 'capitano'])}`;
}

function edifici() {
  const order: BuildingKey[] = ['consiglio', 'falegnameria', 'fucina', 'tessitoria', 'magazzino', 'palizzata', 'molo', 'porto', 'cantiere_navale', 'scuderia', 'officine', 'scuola', 'collegio', 'accademia'];
  void BUILDING_KEYS;
  return `<p class="mlead">Ogni colonia nasce con falegnameria, fucina e tessitoria. Gli altri edifici si costruiscono dal loro lotto nella scena, con le merci del magazzino.</p>
  ${grid(order.map(k => {
    const B = BLD[k];
    const req = [B.requires ? 'serve ' + BLD[B.requires].n : '', B.masters ? 'servono un maestro d’ascia e un mastro fabbro in colonia' : ''].filter(Boolean).join(' · ');
    return card(buildingArt(k), B.n, `<span>${esc(B.d)}.</span><small>${B.start ? 'Già presente in ogni colonia' : 'Costo: ' + costOf(B.cost)}${req ? ' · ' + req : ''}${B.work ? ' · fino a 3 lavoratori' : ''}</small>`);
  }), 'blds')}`;
}

function merci() {
  const use: Record<Good, string> = {
    cibo: 'Sfama i coloni; in scorta fa nascere nuovi coloni e moltiplicare i cavalli',
    legno: 'Dai boschi; la falegnameria ne fa assi', minerale: 'Da colline e montagne; la fucina ne fa attrezzi',
    fibra: 'Da prateria e paludi; la tessitoria ne fa tessuti', assi: 'Per costruire edifici e navi',
    attrezzi: 'Armano le milizie (50 a testa), servono a collegio, officine, porto e navi', tessuti: 'La merce più pregiata da vendere; serve all’Accademia',
    cavalli: `In sella con ${HORSES_PER_RIDER} cavalli; con la scuderia si moltiplicano`, pellicce: 'Doni delle missioni e dei villaggi: si vendono bene',
  };
  return `<div class="mhero">${img(artUrl('luoghi/emporio'), 'mhero-img', 'L’Emporio della Compagnia')}
  <p class="mlead">Le materie prime diventano merci lavorate nelle botteghe. Ciò che avanza si vende all’Emporio della Compagnia, a ovest; lì si comprano merci e si assoldano coloni.</p></div>
  ${table(['Merce', 'A cosa serve', 'Prezzo base'], GOODS.map(g => [`${goodIcon(g)}<b>${GN[g]}</b>`, use[g], `<span class="num">${BASEP[g]}</span>`]))}
  ${note('Prezzi per 100 unità. Ogni vendita abbassa il prezzo di quella merce, ogni acquisto lo alza; tra un turno e l’altro i prezzi tornano piano al valore base.')}
  <h3>Decima e ricarico</h3>
  <p>Sulle vendite la Compagnia trattiene la <b>decima</b>, che cresce nel tempo. Sugli acquisti applica un <b>ricarico</b> che sale con i turni e con quanto comprate: ciò che producete nelle colonie non lo paga. Tutti i dettagli nel capitolo «La Compagnia delle Rotte».</p>`;
}

function terre() {
  const keys: TerrainKey[] = ['prateria', 'brughiera', 'foresta', 'colline', 'montagna', 'palude', 'deserto', 'mare', 'oceano'];
  const y = (k: TerrainKey) => Object.entries(TERR[k].y).map(([g, a]) => `${a} ${GN[g as Good].toLowerCase()}`).join(', ') || 'niente';
  return `<p class="mlead">Ogni casella rende merci diverse a chi la lavora; le risorse speciali (◆) rendono di più. Muoversi costa punti di movimento secondo il terreno.</p>
  ${table(['Terreno', 'Rende a un lavoratore', 'Movimento'], keys.map(k => [`${swatch(TERR[k].col)}<b>${TERR[k].n}</b>`, y(k), TERR[k].water ? 'solo navi' : String(TERR[k].cost)]))}
  ${note('Le acque costiere hanno tre gradi di pescosità, segnati dai pesci sulla casella: un pesce, acque povere (1 cibo); due, acque normali (2 cibo); tre, acque pescose (3 cibo). Il mare aperto rende sempre 1 cibo e non ha segni. Il rombo azzurro (◆) è un banco di pesci: +3 cibo in più. Per pescare serve il molo.')}
  ${grid([
    card(artUrl('luoghi/rovine'), 'Rovine', '<span>Un colono che le esplora trova oro, naufraghi che si uniscono a voi, mappe delle terre vicine, o niente.</span>'),
    card(artUrl('luoghi/tesoro'), 'Tesori dimenticati', '<span>Segnati da mappe di villaggi e rovine, o sepolti nel deserto: basta camminarci sopra.</span>'),
    card(fig('esploratore'), 'Esploratori e cavalieri', '<span>Una casella in più a turno, vista più ampia; nelle rovine trovano sempre qualcosa e i villaggi li accolgono come ambasciatori.</span>'),
    card(fig('agronomo'), 'Paludi e deserti', `<span>Le paludi rendono poco, ma un agronomo le bonifica in prateria in ${DRAIN_TURNS} turni. Il deserto non rende nulla, ma chi lo attraversa per primo può trovarvi un tesoro.</span>`),
  ])}`;
}

function scuola() {
  const lv: [BuildingKey, string, string][] = [
    ['scuola', 'Scuola', `Un colono senza mestiere studia ${STUDY_TURNS[1]} turni e diventa esperto in un mestiere di base: agricoltore, pescatore, boscaiolo, minatore, raccoglitore, falegname, fabbro o tessitore.`],
    ['collegio', 'Collegio', `Un esperto studia ${STUDY_TURNS[2]} turni: diventa veterano o esploratore; un agricoltore può diventare agronomo, un falegname maestro d’ascia, un fabbro mastro fabbro, un pescatore pilota.`],
    ['accademia', 'Accademia', `Un esperto studia ${STUDY_TURNS[3]} turni e diventa oratore (raddoppia l’autonomia del Consiglio) o missionario; un pilota diventa capitano.`],
  ];
  return `<p class="mlead">Le colonie formano da sole gli esperti che servono. Si costruisce la Scuola, poi la si amplia in Collegio e Accademia.</p>
  ${grid(lv.map(([k, t, b]) => card(buildingArt(k), t, `<span>${b}</span><small>Costo: ${costOf(BLD[k].cost)}</small>`)), 'three')}
  <h3>Come si studia</h3>
  <p>Trascina un colono nella Scuola: sceglie il corso più adatto, e toccando la Scuola si può cambiare. Il numero sulla figura indica i turni che mancano. Finiti gli studi, il colono torna al lavoro con il nuovo mestiere.</p>
  ${grid([card(fig('veterano'), 'Veterano', '<span>Combatte meglio: forza 3, a cavallo 4.</span>'), card(fig('maestro_ascia'), 'Maestro d’ascia', '<span>Con il mastro fabbro apre la strada a porto e cantiere navale.</span>'), card(fig('missionario'), 'Missionario', '<span>Fonda una missione in un villaggio: rapporti distesi e doni.</span>'), card(fig('oratore'), 'Oratore', '<span>Nel Consiglio vale doppio e rende più persuasive le rimostranze alla Compagnia.</span>')], 'figs')}`;
}

function navi() {
  return `<p class="mlead">Il veliero della Compagnia è la vostra unica nave all’inizio. Con un porto e un cantiere navale se ne varano altre.</p>
  ${grid(SHIP_KEYS.map(k => {
    const D = SHIPS[k];
    return card(artUrl('navi/' + k), D.n, `<span>${esc(D.d)}.</span><small>${D.holds} stive${D.goods ? '' : ' (solo milizie)'} · movimento ${D.mp}${D.atk ? ' · attacco ' + D.atk : ''} · difesa ${D.def}${D.cost ? ' · costo ' + costOf(D.cost) + ' · ' + D.turns + ' turni' : ' · nave di partenza'}</small>`);
  }), 'three ships')}
  <h3>Dal molo al cantiere</h3>
  ${grid([
    card(buildingArt('molo'), 'Molo', `<span>Permette di pescare. Costo ${costOf(BLD.molo.cost)}.</span>`),
    card(buildingArt('porto'), 'Porto', `<span>+1 cibo da ogni tratto di mare lavorato, e qui le navi si riparano. Costo ${costOf(BLD.porto.cost)}.</span>`),
    card(buildingArt('cantiere_navale'), 'Cantiere navale', `<span>Si imposta una nave sullo scalo: avanza solo con un maestro d’ascia al lavoro in colonia. Costo ${costOf(BLD.cantiere_navale.cost)}.</span>`),
  ], 'three')}
  ${note('Porto e cantiere richiedono in colonia un maestro d’ascia e un mastro fabbro. Cantiere e vascello costano più di 100 assi: serve il Magazzino.')}
  <h3>Pilota e capitano</h3>
  ${grid([
    card(fig('pescatore'), 'Pescatore', '<span>Il primo gradino: pesca il doppio, con il molo.</span>'),
    card(fig('pilota'), 'Pilota', `<span>Al Collegio, dal pescatore (${STUDY_TURNS[2]} turni). A bordo dà alla nave +2 movimento e più vista; in colonia pesca come un pescatore esperto.</span>`),
    card(fig('capitano'), 'Capitano', `<span>All’Accademia, dal pilota (${STUDY_TURNS[3]} turni). Come il pilota, e in più +1 in attacco e in difesa; sconfitta, la sua nave non affonda ma si ritira a riparare.</span>`),
  ], 'figs')}
  ${note('Pilota e capitano occupano una stiva, come un passeggero, e possono salire anche sul vascello.')}
  <h3>Battaglie in mare</h3>
  <p>Con il vascello si tocca una nave nemica, o una colonia nemica sulla costa, per attaccarla. Una nave sconfitta perde il carico e ripara per ${REPAIR_TURNS} turni nel porto più vicino; senza porti affonda (il veliero ripara all’Emporio). Il bombardamento abbatte la palizzata, poi edifici o merci, ma una colonia si conquista solo con le milizie, che dal vascello possono attaccare direttamente la costa.</p>`;
}

function nativi() {
  return `<p class="mlead">Il Popolo delle Maree abita l’arcipelago da sempre. I suoi villaggi sono una risorsa preziosa, o un pericolo.</p>
  <div class="mstrip">${[1, 2, 3].map(i => `<figure>${img(artUrl('luoghi/villaggio_' + i), '', 'Villaggio')}</figure>`).join('')}</div>
  <h3>Visite, doni e mestieri</h3>
  <p>Alla prima visita un villaggio offre doni, racconta le terre vicine o insegna un mestiere a un colono che non ne ha. Un esperto che vi entra resta ${TEACH_TURNS} turni a insegnare il suo mestiere: poi torna, la tensione cala e il villaggio vi ringrazia.</p>
  <h3>Tensione</h3>
  ${table(['Tensione', 'Umore', ''], MOODS.map(([t, n], i) => [`fino a ${t > 100 ? 100 : t - 1}`, `<b>${n}</b>`, i === 2 ? 'i guerrieri cominciano a razziare' : i === 3 ? 'razzie frequenti' : '']))}
  <p>Ogni colonia vicina a un villaggio ne aumenta la tensione, così come le milizie armate che gli passano accanto. Oltre «Irritati» i guerrieri marciano sulla colonia più vicina: rubano merci od oro, o incendiano un edificio.</p>
  ${grid([
    card(fig('guerriero'), 'Guerrieri delle Maree', '<span>Forza 2. Un villaggio si difende con forza 2, di più su colline, foreste e montagne.</span>'),
    card(fig('missionario'), 'Missione', '<span>Il missionario che entra in un villaggio vi fonda una missione: la tensione resta bassa e arrivano doni.</span>'),
    card(artUrl('luoghi/tesoro'), 'Doni', '<span>Dal pannello Diplomazia, 100 monete abbassano la tensione di un villaggio di 25.</span>'),
  ], 'three')}`;
}

function difesa() {
  return `<p class="mlead">Un colono fuori dalle mura si arma con 50 attrezzi della colonia e diventa milizia. Le milizie difendono la colonia in cui si trovano e possono attaccare.</p>
  ${grid([
    card(fig('milizia'), 'Milizia', '<span>Forza 2.</span>'),
    card(figureUrl('cavaliere_armato'), 'Milizia a cavallo', `<span>Forza 3 e una casella in più a turno. Servono ${HORSES_PER_RIDER} cavalli.</span>`),
    card(fig('veterano'), 'Veterano armato', '<span>Forza 3, a cavallo 4.</span>'),
    card(buildingArt('palizzata'), 'Palizzata', `<span>Raddoppia la difesa della colonia. Costo ${costOf(BLD.palizzata.cost)}.</span>`),
  ], 'figs')}
  <h3>Come si calcola uno scontro</h3>
  <p>La probabilità di vincere è la forza di chi attacca divisa per la somma delle due forze. In una colonia difende il migliore dei suoi soldati, con un quarto in più; la palizzata raddoppia. Senza soldati una colonia resiste con forza 1 (1,5 se ha almeno 6 coloni). Colline, foreste e paludi danno +50% a chi difende, le montagne +100%.</p>
  <p>Chi perde un attacco perde le armi. Una colonia senza difensori sconfitta passa al vincitore, con tutti i suoi coloni.</p>
  <h3>Rivali</h3>
  <p>Fondare colonie vicino a quelle rivali peggiora i rapporti, fino alla guerra: allora mandano milizie contro le colonie più vicine. Dal pannello Diplomazia potete dichiarare guerra o comprare la pace per ${PEACE_COST} monete.</p>`;
}

function compagnia() {
  return `<p class="mlead">La Compagnia delle Rotte vi ha portati fin qui e non lo dimentica. Più le colonie crescono, più vuole guadagnarci.</p>
  ${grid([
    card(artUrl('luoghi/emporio'), 'La decima', `<span>Una parte di ogni vendita all’Emporio. Ogni ${TAX_EVERY} turni la Compagnia propone di alzarla di ${TAX_STEP} punti, fino a ${TAX_MAX}%. Ogni 100 punti di autonomia la decima cala del 5%.</span>`),
    card(artUrl('navi/veliero'), 'Il ricarico', '<span>Quanto costano in più gli acquisti all’Emporio: cresce con i turni, con quanto comprate (la dipendenza, che poi cala piano) e con la tensione.</span>'),
    card(buildingArt('consiglio'), 'Rimostranze', '<span>A ogni proposta potete accettare (la tensione cala di 5) o presentare una rimostranza dal Consiglio: la decima resta com’è, ma la tensione sale. Ogni oratore nel Consiglio la rende più persuasiva.</span>'),
  ], 'three')}
  <h3>Tensione e ritorsioni</h3>
  ${table(['Tensione', 'Che cosa può succedere'], [
    [`da ${TEN_INSPECT}`, 'Ispezioni: una multa di 50 monete più il 15% dell’oro'],
    [`da ${TEN_RECRUIT}`, `Reclute sospese all’Emporio per ${RECRUIT_BAN} turni`],
    [`da ${TEN_SEIZE}`, 'Sequestro di metà del ricavato alla vendita successiva'],
  ])}
  <p>La tensione cala da sola, piano, e con un tributo dal pannello Diplomazia (−20). Lo stato dei rapporti, il ricarico e le sanzioni in corso sono sempre lì, nella sezione «La Compagnia delle Rotte».</p>`;
}

function autogoverno() {
  return `<div class="mhero">${img(artUrl('navi/vascello'), 'mhero-img', 'Un vascello della Compagnia')}
  <p class="mlead">Quando la Compagnia chiede troppo, le colonie possono smettere di obbedire. È una guerra: va preparata.</p></div>
  <h3>Quando si può</h3>
  <p>Con almeno <b>${INDEP_AUTO}</b> di autonomia, tensione con la Compagnia almeno <b>${INDEP_TEN}</b> e una Sala del Consiglio, dal pannello Diplomazia si dichiara l’autogoverno.</p>
  <h3>Che cosa cambia</h3>
  <ul class="mlist"><li>L’Emporio chiude: niente vendite, acquisti né reclute, e niente più decima.</li>
  <li>La Carta d’Autonomia non si ottiene più: la vittoria passa per le armi.</li>
  <li>La Compagnia manda ${WAVES.map((w, i) => `${w} ondate a ${DIFF[i].n}`).join(', ')}, una ogni ${WAVE_EVERY} turni circa, contro la vostra colonia più popolosa.</li></ul>
  ${grid([
    card(figureUrl('milizia'), 'Fanteria della Compagnia', '<span>Veterani: forza 3. Sbarcano accanto alla colonia e attaccano subito.</span>'),
    card(figureUrl('cavaliere_armato'), 'Dragoni', '<span>Dalla seconda ondata, veterani a cavallo: forza 4.</span>'),
    card(artUrl('navi/vascello'), 'Vascelli', '<span>Bombardano le coste e affondano le vostre navi.</span>'),
  ], 'three')}
  <h3>Come si vince, come si perde</h3>
  <p>Si vince quando l’ultima ondata è partita, non resta un soldato della Compagnia a terra e avete ripreso le colonie che vi ha tolto: i vascelli superstiti si ritirano. Si perde se cadono tutte le colonie, o se un rivale ottiene la Carta prima.</p>
  ${note('Preparatevi: palizzate e almeno due milizie, meglio veterani, in ogni colonia della costa; attrezzi di riserva per riarmare chi perde le armi; un vascello per affrontare quelli della Compagnia.')}`;
}

function comandi() {
  return `<p class="mlead">Si gioca con il mouse, con il tocco o con la tastiera.</p>
  ${table(['Tasto', 'Azione'], [
    ['<kbd>Invio</kbd>', 'Fine turno'], ['<kbd>N</kbd>', 'Prossima unità che può muovere'], ['<kbd>F</kbd>', 'Fonda una colonia'],
    ['<kbd>S</kbd>', 'Riposa: l’unità salta il turno'], ['<kbd>C</kbd>', 'Il Consigliere: le mosse utili adesso'], ['<kbd>D</kbd>', 'Diplomazia'], ['<kbd>+</kbd> <kbd>−</kbd>', 'Zoom'], ['<kbd>Esc</kbd>', 'Chiudi la finestra o deseleziona'],
  ])}
  <h3>Mappa</h3>
  <p>Tocca un’unità per selezionarla, poi una casella per mandarla lì. Trascina per spostare la carta; pizzica, usa la rotella o i pulsanti <b>+</b> e <b>−</b> in basso a destra per lo zoom. I messaggi del registro con una posizione si toccano per andare sul posto.</p>
  <h3>Colonia</h3>
  <p>Trascina i coloni sui campi, negli edifici, sulla nave o «fuori dalle mura». In alternativa: tocca il colono, poi la destinazione.</p>
  <h3>Impostazioni</h3>
  <p>Dal Menu: salva e carica, nuova partita, musica ed effetti sonori, mare animato. La partita si salva da sola a ogni turno, solo in questo browser.</p>`;
}

const BODY: Record<Chapter, () => string> = { benvenuti, primi, colonia, mestieri, edifici, merci, terre, scuola, navi, nativi, difesa, compagnia, autogoverno, comandi };

/** Il manuale completo, aperto al capitolo dato. */
export function manualHTML(ch: Chapter) {
  const i = Math.max(0, CHAPTERS.findIndex(c => c[0] === ch)), cur = CHAPTERS[i];
  const prev = CHAPTERS[i - 1], next = CHAPTERS[i + 1];
  return `<div class="dlg manual" role="document">
  <header><h1>Manuale di Approdi</h1><span class="spacer" style="flex:1"></span><button class="btn" data-act="close">Chiudi <kbd>Esc</kbd></button></header>
  <div class="mwrap"><nav class="mnav" aria-label="Capitoli">${CHAPTERS.map(([k, t], n) => `<button class="${k === cur[0] ? 'on' : ''}" data-act="man" data-p="${k}" ${k === cur[0] ? 'aria-current="page"' : ''}><span class="num">${n + 1}</span>${t}</button>`).join('')}</nav>
  <article class="mbody"><h2>${cur[1]}</h2>${BODY[cur[0]]()}
  <footer class="mfoot">${prev ? `<button class="btn" data-act="man" data-p="${prev[0]}">← ${prev[1]}</button>` : '<span></span>'}${next ? `<button class="btn primary" data-act="man" data-p="${next[0]}">${next[1]} →</button>` : ''}</footer></article></div></div>`;
}
