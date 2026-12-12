// maps.js — conversões entre o valor normalizado 0..1 da mesa e unidades reais.
// As leis de fader/EQ seguem o padrão documentado do Behringer X32/X-Air.
// Confirmadas contra a mesa real na fase de validação.

/** Fader (0..1) -> dB. Lei por partes do X32/X-Air. */
export function faderToDb(f) {
  if (f <= 0) return -Infinity;
  if (f >= 0.5) return f * 40 - 30;        // 0.5..1.0  ->  -10..+10 dB
  if (f >= 0.25) return f * 80 - 50;       // 0.25..0.5 ->  -30..-10 dB
  if (f >= 0.0625) return f * 160 - 70;    // ..0.25    ->  -60..-30 dB
  return f * 480 - 90;                      // ..0.0625  ->  -90..-60 dB
}

/** dB -> fader (0..1), inverso de faderToDb. */
export function dbToFader(db) {
  if (db <= -90) return 0;
  if (db >= 10) return 1;
  if (db >= -10) return (db + 30) / 40;
  if (db >= -30) return (db + 50) / 80;
  if (db >= -60) return (db + 70) / 160;
  return (db + 90) / 480;
}

/** Formata dB para exibição. */
export function fmtDb(f) {
  const db = faderToDb(f);
  if (db === -Infinity) return '-∞';
  return (db >= 0 ? '+' : '') + db.toFixed(1);
}

/** Frequência de EQ (0..1) -> Hz, log de 20 Hz a 20 kHz. */
export function eqFreqHz(f) { return 20 * Math.pow(1000, f); }
export function hzToEqFreq(hz) { return Math.log(hz / 20) / Math.log(1000); }
export function fmtHz(f) {
  const hz = eqFreqHz(f);
  return hz >= 1000 ? (hz / 1000).toFixed(hz >= 10000 ? 0 : 1) + 'k' : Math.round(hz) + '';
}

/** Ganho de EQ (0..1) -> dB, faixa -15..+15. */
export function eqGainDb(g) { return (g - 0.5) * 30; }
export function dbToEqGain(db) { return db / 30 + 0.5; }

/** Q de EQ (0..1) -> valor, faixa ~10 (estreito) a 0.3 (largo). */
export function eqQ(q) { return 10 * Math.pow(0.3 / 10, q); }

/** Pan (0..1) -> L100..R100. */
export function fmtPan(p) {
  const v = Math.round((p - 0.5) * 200);
  if (v === 0) return 'C';
  return (v < 0 ? 'L' : 'R') + Math.abs(v);
}

/** Pico em 0..1 -> dB para o medidor. */
export function meterDb(v) {
  if (v <= 0) return -90;
  return 20 * Math.log10(v);
}

/* =============================================================== *
 *  Conversões exatas do X-Air (iguais à biblioteca xair-api).
 *  lin: linear entre min..max;  log: logarítmica entre min..max.
 *  *Get: normalizado(0..1) -> unidade real;  *Set: unidade -> 0..1.
 * =============================================================== */
export const linGet = (min, max, v) => min + (max - min) * v;
export const linSet = (min, max, v) => (v - min) / (max - min);
export const logGet = (min, max, v) => min * Math.exp(Math.log(max / min) * v);
export const logSet = (min, max, v) => Math.log(v / min) / Math.log(max / min);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* ---- Pré-amp ---- */
// Ganho do head-amp: -12..+60 dB (linear)
export const gainDb = (v) => linGet(-12, 60, v);
export const dbToGain = (db) => clamp01(linSet(-12, 60, db));
export const fmtGain = (v) => { const d = gainDb(v); return (d >= 0 ? '+' : '') + d.toFixed(1); };
// Low-cut: 20..400 Hz (log)
export const hpfHz = (v) => logGet(20, 400, v);
export const hzToHpf = (hz) => clamp01(logSet(20, 400, hz));
export const fmtHpf = (v) => Math.round(hpfHz(v)) + ' Hz';

/* ---- Gate ---- */
export const gateThrDb = (v) => linGet(-80, 0, v);
export const fmtGateThr = (v) => gateThrDb(v).toFixed(0) + ' dB';
export const gateRangeDb = (v) => linGet(3, 60, v);
export const fmtGateRange = (v) => gateRangeDb(v).toFixed(0) + ' dB';
export const msLin = (v) => linGet(0, 120, v);              // attack 0..120 ms
export const fmtAtk = (v) => msLin(v).toFixed(0) + ' ms';
export const holdMs = (v) => logGet(0.02, 2000, v);         // hold 0.02..2000 ms
export const fmtHold = (v) => { const m = holdMs(v); return (m < 100 ? m.toFixed(m < 10 ? 1 : 0) : Math.round(m)) + ' ms'; };
export const relMs = (v) => logGet(5, 4000, v);            // release 5..4000 ms
export const fmtRel = (v) => Math.round(relMs(v)) + ' ms';

/* ---- Compressor / dinâmica ---- */
export const compThrDb = (v) => linGet(-60, 0, v);
export const fmtCompThr = (v) => compThrDb(v).toFixed(0) + ' dB';
export const RATIOS = [1.1, 1.3, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 7.0, 10, 20, 100];
export const fmtRatio = (i) => { const r = RATIOS[Math.max(0, Math.min(RATIOS.length - 1, Math.round(i)))]; return (Number.isInteger(r) ? r : r.toFixed(1)) + ':1'; };
export const mgainDb = (v) => linGet(0, 24, v);
export const fmtMgain = (v) => '+' + mgainDb(v).toFixed(1);
export const mixPct = (v) => linGet(0, 100, v);
export const fmtMix = (v) => Math.round(mixPct(v)) + '%';
export const kneeIdx = (v) => Math.round(linGet(0, 5, v));
export const kneeToNorm = (k) => clamp01(linSet(0, 5, k));
