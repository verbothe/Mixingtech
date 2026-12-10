// dsp.js — matemática leve para DESENHAR curvas de EQ e moldar o RTA.
// Não é DSP de áudio real; é aproximação visual fiel o bastante para a tela.

import { eqFreqHz, eqGainDb, eqQ } from './maps.js';

/** Ganho (dB) de um filtro "bell/peaking" em uma frequência. */
function bellDb(freqHz, centerHz, gainDb, q) {
  // largura (em oitavas) inversamente proporcional ao Q
  const width = 1 / Math.max(0.3, q);
  const x = Math.log2(freqHz / centerHz) / width;
  return gainDb * Math.exp(-(x * x) / 2);
}

/** Ganho (dB) de um high-pass ~12 dB/oitava abaixo do corte. */
function hpfDb(freqHz, cutoffHz) {
  if (freqHz >= cutoffHz) return 0;
  return Math.max(-36, 12 * Math.log2(freqHz / cutoffHz));
}

/**
 * Curva de EQ total (dB) de um canal numa dada frequência.
 * @param {object} ch  objeto com bandas {f,g,q} (0..1), eqOn, hpOn, hpf
 */
export function channelEqDb(ch, freqHz) {
  if (!ch.eqOn) return 0;
  let db = 0;
  for (const band of ch.bands) {
    db += bellDb(freqHz, eqFreqHz(band.f), eqGainDb(band.g), eqQ(band.q));
  }
  if (ch.hpOn) {
    // hpf 0..1 -> 20..400 Hz aprox.
    const cut = 20 * Math.pow(20, ch.hpf);
    db += hpfDb(freqHz, cut);
  }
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
