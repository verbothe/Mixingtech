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
