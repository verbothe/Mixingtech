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
