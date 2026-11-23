// Suoni a 8 bit sintetizzati in tempo reale con Web Audio: nessun file da scaricare.
// Effetti con onde quadre, triangolari e rumore, come le vecchie console; musica scritta come una partitura.

type Wave = 'pulse25' | 'pulse12' | 'square' | 'triangle' | 'sine' | 'noise';

let ac: AudioContext | null = null;
let master: GainNode, musicBus: GainNode, sfxBus: GainNode, noiseBuf: AudioBuffer;
const waves: Partial<Record<Wave, PeriodicWave>> = {};

export const audio = { music: true, sfx: true };
try {
  const saved = JSON.parse(localStorage.getItem('approdi.audio') || 'null');
  if (saved) { audio.music = !!saved.music; audio.sfx = !!saved.sfx; }
} catch { /* nessuna memoria disponibile */ }
function saveSettings() { try { localStorage.setItem('approdi.audio', JSON.stringify(audio)); } catch { /* ignora */ } }

const MUSIC_VOL = .14, SFX_VOL = .42;

function init() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ac = new AC();
  master = ac.createGain(); master.gain.value = 1.25; master.connect(ac.destination);
  musicBus = ac.createGain(); musicBus.gain.value = audio.music ? MUSIC_VOL : 0; musicBus.connect(master);
  sfxBus = ac.createGain(); sfxBus.gain.value = audio.sfx ? SFX_VOL : 0; sfxBus.connect(master);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // onde a impulso con ciclo utile del 25% e del 12,5%: il suono tipico dei chip sonori a 8 bit
  for (const [k, duty] of [['pulse25', .25], ['pulse12', .125]] as const) {
    const n = 40, re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 1; i < n; i++) re[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * duty);
    waves[k] = ac.createPeriodicWave(re, im);
  }
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else ac.resume(); });
}

/** I browser permettono l'audio solo dopo un gesto: si chiama al primo tocco o tasto. */
export function unlockAudio() {
  if (!ac) init();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume();
  if (audio.music) startMusic();
}
export function setMusic(on: boolean) {
  audio.music = on; saveSettings();
  if (!ac) return;
  musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ac.currentTime, .1);
  if (on) startMusic(); else setTimeout(stopMusic, 400);
}
export function setSfx(on: boolean) {
  audio.sfx = on; saveSettings();
  if (ac) sfxBus.gain.setTargetAtTime(on ? SFX_VOL : 0, ac.currentTime, .05);
}

interface VoiceOpts { vol?: number; slide?: number; filter?: number; q?: number; attack?: number; bus?: GainNode }
function voice(wave: Wave, freq: number, t: number, dur: number, o: VoiceOpts = {}) {
  if (!ac) return;
  const g = ac.createGain(), vol = o.vol ?? .3, a = o.attack ?? .004;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.linearRampToValueAtTime(vol * .6, t + Math.max(a, dur * .5));
  g.gain.linearRampToValueAtTime(0, t + dur);
  g.connect(o.bus ?? sfxBus);
  let src: AudioScheduledSourceNode;
  if (wave === 'noise') {
    const b = ac.createBufferSource(); b.buffer = noiseBuf; b.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = o.q ?? .8;
    if (o.slide) f.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    b.connect(f); f.connect(g); src = b;
  } else {
    const osc = ac.createOscillator();
    if (wave === 'pulse25' || wave === 'pulse12') osc.setPeriodicWave(waves[wave]!); else osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    if (o.filter) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.filter; osc.connect(f); f.connect(g); }
    else osc.connect(g);
    src = osc;
  }
  src.start(t); src.stop(t + dur + .03);
}
const NOTES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** Da nome di nota ("A4", "F#5", "Bb3") a numero MIDI. */
export function midi(n: string) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
  if (!m) throw new Error('nota non valida: ' + n);
  return 12 * (+m[3] + 1) + NOTES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const nf = (n: string) => hz(midi(n));

// ======================= EFFETTI =======================
export type Sfx = 'select' | 'step' | 'sail' | 'hammer' | 'found' | 'build' | 'coin' | 'endTurn' | 'combat' | 'win' | 'lose'
  | 'treasure' | 'error' | 'village' | 'recruit' | 'war' | 'grow' | 'open';
const last: Partial<Record<Sfx, number>> = {};
const MIN_GAP: Partial<Record<Sfx, number>> = { step: .11, sail: .5, hammer: .2, select: .05, coin: .06 };

export function play(name: Sfx, vol = 1) {
  if (!audio.sfx || !ac || ac.state !== 'running') return;
  const t = ac.currentTime + .01;
  if (MIN_GAP[name] && t - (last[name] ?? -9) < MIN_GAP[name]!) return;
  last[name] = t;
  const arp = (notes: string[], step: number, dur: number, wave: Wave = 'pulse25', v = .22) =>
    notes.forEach((n, i) => voice(wave, nf(n), t + i * step, dur, { vol: v * vol }));
  switch (name) {
    case 'select': voice('pulse12', 1320, t, .045, { vol: .14 * vol }); voice('pulse12', 1760, t + .04, .05, { vol: .12 * vol }); break;
    case 'open': arp(['E5', 'A5'], .05, .07, 'pulse12', .14); break;
    case 'step': voice('triangle', 190, t, .06, { vol: .3 * vol, slide: 120 }); voice('noise', 1800, t, .03, { vol: .06 * vol }); break;
    case 'sail': voice('noise', 500, t, .45, { vol: .16 * vol, slide: 1400, q: .5, attack: .08 }); voice('triangle', 98, t, .3, { vol: .12 * vol }); break;
    case 'hammer': voice('noise', 2600, t, .05, { vol: .28 * vol, q: 1.5 }); voice('square', 150, t, .045, { vol: .1 * vol, slide: 90 }); break;
    case 'found': arp(['D5', 'F#5', 'A5', 'D6'], .09, .14, 'pulse25', .2); voice('triangle', nf('D3'), t, .5, { vol: .3 * vol }); voice('pulse12', nf('D6'), t + .36, .35, { vol: .14 * vol }); break;
    case 'build': voice('square', 110, t, .07, { vol: .16 * vol, slide: 70 }); voice('noise', 900, t, .06, { vol: .2 * vol }); arp(['G5', 'C6'], .08, .12, 'pulse25', .16); break;
    case 'coin': voice('pulse25', nf('B5'), t, .06, { vol: .16 * vol }); voice('pulse25', nf('E6'), t + .06, .16, { vol: .15 * vol }); break;
    case 'endTurn': voice('triangle', nf('A4'), t, .35, { vol: .3 * vol }); voice('sine', nf('E6'), t, .5, { vol: .06 * vol }); voice('triangle', nf('D5'), t + .14, .4, { vol: .24 * vol }); break;
    case 'combat':
      voice('noise', 700, t, .32, { vol: .4 * vol, slide: 200, q: .6 }); voice('square', 95, t, .25, { vol: .16 * vol, slide: 45 });
      voice('noise', 3000, t + .12, .08, { vol: .18 * vol }); break;
    case 'win': arp(['C5', 'E5', 'G5', 'C6', 'G5', 'C6', 'E6'], .12, .2, 'pulse25', .2); voice('triangle', nf('C3'), t, 1.2, { vol: .3 * vol }); break;
    case 'lose': arp(['A4', 'G4', 'E4', 'D4', 'A3'], .22, .3, 'pulse25', .18); voice('triangle', nf('D2'), t, 1.3, { vol: .3 * vol }); break;
    case 'treasure': arp(['C6', 'E6', 'G6', 'C7', 'E7'], .055, .12, 'pulse12', .14); break;
    case 'error': voice('square', 120, t, .12, { vol: .1 * vol, slide: 100, filter: 900 }); break;
    case 'village': voice('triangle', nf('D5'), t, .3, { vol: .26 * vol }); voice('triangle', nf('A5'), t + .1, .35, { vol: .2 * vol }); voice('triangle', nf('F5'), t + .2, .4, { vol: .16 * vol }); break;
    case 'recruit': arp(['G5', 'B5', 'D6'], .07, .12, 'pulse25', .17); break;
    case 'war': for (let i = 0; i < 3; i++) { voice('noise', 160, t + i * .22, .2, { vol: .5 * vol, q: .7 }); voice('triangle', 70, t + i * .22, .18, { vol: .35 * vol, slide: 45 }); } break;
    case 'grow': arp(['A5', 'D6'], .07, .12, 'pulse12', .1); break;
  }
}

// ======================= MUSICA =======================
// Tema in re dorico, passo di crome a 92 battiti al minuto. "_" prolunga la nota, "." è pausa.
const BPM = 92, STEP = 60 / BPM / 2;
const LEAD = [
  'D4 _ F4 G4 A4 _ A4 _', 'G4 F4 E4 _ D4 _ . .', 'C4 _ E4 F4 G4 _ G4 _', 'F4 E4 D4 _ C4 _ . .',
  'D4 _ F4 G4 A4 _ C5 _', 'B4 A4 G4 _ A4 _ . .', 'G4 F4 E4 _ F4 G4 A4 _', 'G4 E4 D4 _ D4 _ . .',
  'A4 _ A4 B4 C5 _ A4 _', 'G4 _ E4 F4 G4 _ . .', 'F4 _ F4 G4 A4 _ F4 _', 'E4 _ C4 D4 E4 _ . .',
  'D4 _ F4 A4 D5 _ C5 _', 'B4 A4 G4 F4 E4 _ . .', 'F4 G4 A4 _ G4 F4 E4 _', 'D4 _ _ _ . . . .',
].join(' ').split(' ');
// fondamentale del basso per battuta
const ROOTS = ['D2', 'A2', 'C3', 'C3', 'D2', 'G2', 'C3', 'D2', 'A2', 'E2', 'F2', 'C3', 'D2', 'G2', 'F2', 'D2'];
const LEN = LEAD.length;
interface NoteEv { len: number; m: number }
const leadEv: (NoteEv | null)[] = LEAD.map((tok, i) => {
  if (tok === '_' || tok === '.') return null;
  let len = 1; while (LEAD[(i + len) % LEN] === '_') len++;
  return { len, m: midi(tok) };
});

let timer = 0, step = 0, nextT = 0;
function scheduleStep(s: number, t: number) {
  const bar = Math.floor(s / 8), beat = s % 8, partB = bar >= 8;
  const ev = leadEv[s];
  if (ev) {
    voice('pulse25', hz(ev.m + 12), t, ev.len * STEP * .92, { vol: .2, bus: musicBus });
    // eco leggera un'ottava sotto, nella seconda parte
    if (partB) voice('pulse12', hz(ev.m), t + STEP * .5, ev.len * STEP * .7, { vol: .07, bus: musicBus });
  }
  const root = midi(ROOTS[bar]);
  const bassPattern = [0, null, 7, null, 12, null, 7, null] as const;
  const bp = bassPattern[beat];
  if (bp !== null) voice('triangle', hz(root + bp), t, STEP * 1.8, { vol: .5, bus: musicBus });
  // percussioni leggere: cassa sui tempi forti, charleston sui controtempi
  if (beat === 0 || beat === 4) voice('triangle', 110, t, .09, { vol: .45, slide: 45, bus: musicBus });
  if (beat % 2 === 1) voice('noise', 6500, t, .03, { vol: partB ? .09 : .05, q: 1.2, bus: musicBus });
  if (partB && beat === 4) voice('noise', 1800, t, .08, { vol: .12, q: .8, bus: musicBus });
}
function tick() {
  if (!ac) return;
  while (nextT < ac.currentTime + .3) { scheduleStep(step, nextT); nextT += STEP; step = (step + 1) % LEN; }
  timer = window.setTimeout(tick, 80);
}
function startMusic() {
  if (!ac || timer) return;
  nextT = ac.currentTime + .15; step = 0; tick();
}
function stopMusic() { if (audio.music) return; clearTimeout(timer); timer = 0; }
