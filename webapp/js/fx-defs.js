// fx-defs.js — tipos de efeito da X-Air (/fx/N/type, 0..60) e nomes dos parâmetros
// (/fx/N/par/01..). Os valores na mesa são 0..1; aqui só damos nome e unidade.

export const FX_TYPES = [
  'Hall Reverb', 'Ambience', 'Rich Plate', 'Room Reverb', 'Chamber Reverb', 'Plate Reverb',
  'Vintage Reverb', 'Vintage Room', 'Gated Reverb', 'Reverse Reverb', 'Stereo Delay', '3-Tap Delay',
  '4-Tap Delay', 'Stereo Chorus', 'Stereo Flanger', 'Stereo Phaser', 'Dimensional Chorus', 'Mood Filter',
  'Rotary Speaker', 'Tremolo/Panner', 'Sub Octaver', 'Delay/Chamber', 'Chorus/Chamber', 'Flanger/Chamber',
  'Delay/Chorus', 'Delay/Flanger', 'Modulation Delay', 'Dual GEQ', 'Stereo GEQ', 'Dual TruEQ',
  'Stereo TruEQ', 'Dual De-Esser', 'Stereo De-Esser', 'Stereo Xtec EQ1', 'Dual Xtec EQ1', 'Stereo Xtec EQ5',
  'Dual Xtec EQ5', 'Wave Designer', 'Precision Limiter', 'Stereo Combinator', 'Dual Combinator', 'Stereo Fair Comp',
  'M/S Fair Comp', 'Dual Fair Comp', 'Stereo Leisure Comp', 'Dual Leisure Comp', 'Stereo Ultimo Comp', 'Dual Ultimo Comp',
  'Dual Enhancer', 'Stereo Enhancer', 'Dual Exciter', 'Stereo Exciter', 'Stereo Imager', 'Edison EX1',
  'Sound Maxer', 'Dual Guitar Amp', 'Stereo Guitar Amp', 'Dual Tube Stage', 'Stereo Tube Stage', 'Dual Pitch',
  'Stereo Pitch',
];

const pct = (v) => Math.round(v * 100) + '%';
const lin = (a, b, u, d = 0) => (v) => (a + (b - a) * v).toFixed(d) + u;
const log = (a, b, u, d = 0) => (v) => { const x = a * Math.pow(b / a, v); return (x >= 1000 && u === ' Hz' ? (x / 1000).toFixed(1) + ' kHz' : x.toFixed(d) + u); };

// Reverbs da família Hall/Room/Plate: os 8 primeiros parâmetros têm o mesmo papel.
// shortcut: unidades exatas só do Hall e do tempo do Stereo Delay; os demais mostram %,
// conferir na mesa real antes de pôr unidade em cada tipo.
const REV = [['PRE DELAY', lin(0, 200, ' ms')], ['DECAY', pct], ['SIZE', pct], ['DAMPING', pct],
  ['DIFFUSE', pct], ['LEVEL', pct], ['LO CUT', pct], ['HI CUT', pct]];
const HALL = [['PRE DELAY', lin(0, 200, ' ms')], ['DECAY', log(0.2, 5, ' s', 1)], ['SIZE', lin(2, 100, '')],
  ['DAMPING', log(1000, 20000, ' Hz')], ['DIFFUSE', lin(1, 30, '')], ['LEVEL', lin(-12, 12, ' dB')],
  ['LO CUT', log(10, 500, ' Hz')], ['HI CUT', log(200, 20000, ' Hz')], ['BASS MULTI', log(0.5, 2, 'x', 2)],
  ['SPIN', lin(0, 100, '')], ['SHAPE', lin(0, 250, '')]];
const DLY = [['MIX', pct], ['TIME', lin(1, 3000, ' ms')], ['MODE', pct], ['FACTOR L', pct], ['FACTOR R', pct],
  ['OFFSET L/R', pct], ['LO CUT', pct], ['HI CUT', pct], ['FEED LO CUT', pct], ['FEED L', pct], ['FEED R', pct], ['FEED HI CUT', pct]];
const CRS = [['SPEED', log(0.05, 5, ' Hz', 2)], ['WAVE', pct], ['DEPTH L', pct], ['DEPTH R', pct], ['DELAY L', pct],
  ['DELAY R', pct], ['MIX', pct], ['LO CUT', pct], ['HI CUT', pct], ['PHASE', pct]];

const BY_TYPE = { 0: HALL, 1: REV, 2: REV, 3: REV, 4: REV, 5: REV, 10: DLY, 13: CRS };

/** Lista de [rótulo, formatador] dos parâmetros do tipo; genérico (%) quando não conhecemos os nomes. */
export function fxParams(type) {
  return BY_TYPE[type] || Array.from({ length: 12 }, (_, i) => [`PARÂM. ${i + 1}`, pct]);
}

/** É um delay estéreo? (o Tap Tempo ajusta o TIME = /par/02, 1..3000 ms). */
export const isDelayType = (t) => t === 10;
export const delayTimeValue = (ms) => Math.max(0, Math.min(1, (ms - 1) / 2999));

// ---- conversões do Hall (unidades reais) usadas pelos presets e pelo gráfico ----
const inv = {
  lin: (a, b, x) => Math.max(0, Math.min(1, (x - a) / (b - a))),
  log: (a, b, x) => Math.max(0, Math.min(1, Math.log(x / a) / Math.log(b / a))),
};
/** Tempo de decaimento em segundos de um Hall (par 02: 0.2..5 s, log). */
export const hallDecayS = (v) => 0.2 * Math.pow(25, v);
export const isReverbType = (t) => t >= 0 && t <= 9;

const hall = ({ pre, decay, size, damp, diff = 18, level = 0, lo = 80, hi = 9000, bass = 1, spin = 30, shape = 120 }) => [
  inv.lin(0, 200, pre), inv.log(0.2, 5, decay), inv.lin(2, 100, size), inv.log(1000, 20000, damp), inv.lin(1, 30, diff),
  inv.lin(-12, 12, level), inv.log(10, 500, lo), inv.log(200, 20000, hi), inv.log(0.5, 2, bass), inv.lin(0, 100, spin), inv.lin(0, 250, shape),
];

/** Presets do MixingTech: tipo da X-Air + parâmetros (0..1) a partir do /par/01.
 *  shortcut: fora do Hall e do TIME do delay os valores são relativos (0..1), conferir na mesa real. */
export const FX_PRESETS = [
  { name: 'Hall de igreja (voz)', type: 0, par: hall({ pre: 30, decay: 2.4, size: 70, damp: 7000 }) },
  { name: 'Hall curto', type: 0, par: hall({ pre: 15, decay: 1.2, size: 40, damp: 9000 }) },
  { name: 'Hall grande (coral)', type: 0, par: hall({ pre: 45, decay: 3.6, size: 95, damp: 6000, hi: 7000 }) },
  { name: 'Hall brilhante', type: 0, par: hall({ pre: 20, decay: 1.8, size: 60, damp: 14000, hi: 14000 }) },
  { name: 'Room de bateria', type: 3, par: [0.05, 0.25, 0.35, 0.6, 0.5, 0.5, 0.3, 0.75] },
  { name: 'Ambiência sutil', type: 1, par: [0.05, 0.2, 0.3, 0.6, 0.5, 0.5, 0.3, 0.7] },
  { name: 'Plate de voz', type: 5, par: [0.12, 0.45, 0.5, 0.65, 0.6, 0.5, 0.35, 0.8] },
  { name: 'Rich Plate (solo)', type: 2, par: [0.1, 0.55, 0.6, 0.7, 0.6, 0.5, 0.35, 0.8] },
  { name: 'Chamber', type: 4, par: [0.08, 0.4, 0.5, 0.55, 0.55, 0.5, 0.3, 0.7] },
  { name: 'Delay 1/4 a 120 BPM', type: 10, par: [0.3, delayTimeValue(500), 0, 0.5, 0.5, 0.5, 0.3, 0.7, 0.3, 0.35, 0.35, 0.7] },
  { name: 'Slap (eco curto)', type: 10, par: [0.25, delayTimeValue(110), 0, 0.5, 0.5, 0.5, 0.3, 0.7, 0.3, 0.1, 0.1, 0.7] },
  { name: 'Chorus suave', type: 13, par: [0.25, 0.5, 0.35, 0.35, 0.3, 0.32, 0.4, 0.2, 0.9, 0.5] },
];
