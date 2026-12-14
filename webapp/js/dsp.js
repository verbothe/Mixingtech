// dsp.js — matemática leve para DESENHAR curvas de EQ e moldar o RTA.
// Não é DSP de áudio real; é aproximação visual fiel o bastante para a tela.

import { eqFreqHz, eqGainDb, eqQ, hpfHz } from './maps.js';
export { hpfHz };

/** Ganho (dB) de um filtro "bell/peaking" em uma frequência. */
function bellDb(freqHz, centerHz, gainDb, q) {
  // largura (em oitavas) inversamente proporcional ao Q
  const width = 1 / Math.max(0.3, q);
  const x = Math.log2(freqHz / centerHz) / width;
  return gainDb * Math.exp(-(x * x) / 2);
}

/** Corte de graves/agudos 12 dB/oitava (2ª ordem): 0 dB longe do corte, -3 dB no corte. */
function cutDb(freqHz, cutoffHz, high) {
  const r = high ? freqHz / cutoffHz : cutoffHz / freqHz;
  return Math.max(-40, -10 * Math.log10(1 + r * r * r * r));
}
const sig = (x) => 1 / (1 + Math.exp(-x));

/** Tipos de banda da X-Air: 0 Lo-Cut, 1 Lo-Shelf, 2 PEQ, 3 VEQ, 4 Hi-Shelf, 5 Hi-Cut. */
export const EQ_TYPES = ['Lo-Cut', 'Lo-Shelf', 'PEQ', 'VEQ', 'Hi-Shelf', 'Hi-Cut'];
export const isCutType = (t) => t === 0 || t === 5;

/** Ganho (dB) de UMA banda numa frequência, conforme o tipo. */
export function bandDb(band, freqHz) {
  const fc = eqFreqHz(band.f), g = eqGainDb(band.g), t = Math.round(band.type == null ? 2 : band.type);
  const oct = Math.log2(freqHz / fc);
  switch (t) {
    case 0: return cutDb(freqHz, fc, false);
    case 5: return cutDb(freqHz, fc, true);
    case 1: return g * (1 - sig(oct * 3));
    case 4: return g * sig(oct * 3);
    case 3: return bellDb(freqHz, fc, g, eqQ(band.q) * (1 + Math.abs(g) / 15)); // VEQ: estreita quanto mais ganho
    default: return bellDb(freqHz, fc, g, eqQ(band.q));
  }
}

/**
 * Curva de EQ total (dB) de um canal numa dada frequência.
 * @param {object} ch  objeto com bandas {f,g,q,type} (0..1), eqOn, hpOn, hpf
 */
export function channelEqDb(ch, freqHz) {
  let db = 0;
  if (ch.eqOn) for (const band of ch.bands) db += bandDb(band, freqHz);
  if (ch.hpOn) db += cutDb(freqHz, hpfHz(ch.hpf), false); // o low cut é do pré-amp: vale com o EQ desligado
  return db;
}

/** Gera as frequências (Hz) de N bandas log entre 20 e 20000. */
export function bandFreqs(n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(eqFreqHz(i / (n - 1)));
  return out;
}

/**
 * Espectro-base "musical" sintético e animado (0..1 por banda), para o RTA
 * no modo offline. Decaimento tipo pink noise + conteúdo que se mexe no tempo.
 */
export function baseSpectrum(freqs, t) {
  return freqs.map((hz, i) => {
    const pink = 1 - Math.min(1, Math.log10(hz / 20) / 3) * 0.55; // cai com a freq
    const wobble =
      0.5 + 0.5 * Math.sin(t * 1.7 + i * 0.5) * Math.sin(t * 0.6 + i * 0.13);
    const bump = // "conteúdo" em graves e médios
      0.6 * Math.exp(-Math.pow(Math.log2(hz / 90), 2) / 2) +
      0.4 * Math.exp(-Math.pow(Math.log2(hz / 2500), 2) / 3);
    return Math.max(0.02, Math.min(1, (0.35 * pink + 0.45 * bump) * (0.6 + 0.4 * wobble)));
  });
}
