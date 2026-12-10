'use strict';
/**
 * Topologia e estado padrão de uma mesa Behringer X-Air (perfil XR18).
 *
 * A mesa é, na prática, um dicionário de "endereço OSC -> valor tipado".
 * Aqui montamos o conjunto de endereços que a interface usa, com seus
 * tipos ('f' float, 'i' int, 's' string) e valores padrão.
 *
 * Usado pelo simulador Node (sim/sim.js) para responder a consultas e aplicar
 * escritas de forma fiel ao comportamento do X-Air.
 *
 * Observação: valores de fader/EQ no X-Air são normalizados 0..1 (a conversão
 * para dB/Hz é feita na interface). 0.75 no fader ~ 0 dB; 0.5 no ganho de EQ
 * ~ 0 dB (centro). Os mapeamentos exatos são confirmados na mesa real.
 */

const CHANNELS = 16; // XR18: 16 canais de entrada
const BUSES = 6; // 6 buses (usados como monitores/auxiliares)
const FX = 4; // 4 efeitos internos

/** pad numérico: 1 -> "01" */
function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Gera o mapa padrão de parâmetros: { address: { type, value } }.
 */
function defaultState() {
  const s = {};
  const set = (addr, type, value) => { s[addr] = { type, value }; };

  // ---- Canais de entrada -------------------------------------------------
  for (let c = 1; c <= CHANNELS; c++) {
    const ch = `/ch/${pad2(c)}`;
    set(`${ch}/mix/fader`, 'f', 0.75);
    set(`${ch}/mix/on`, 'i', 1); // 1 = ligado (não mutado)
    set(`${ch}/mix/pan`, 'f', 0.5); // centro
    set(`${ch}/config/name`, 's', `Canal ${c}`);
    set(`${ch}/config/color`, 'i', (c % 15) + 1);

    // Pré-amp / low-cut
    set(`${ch}/preamp/hpon`, 'i', 0);
    set(`${ch}/preamp/hpf`, 'f', 0.0); // ~20 Hz

    // EQ paramétrico de 4 bandas
    set(`${ch}/eq/on`, 'i', 1);
    for (let b = 1; b <= 4; b++) {
      set(`${ch}/eq/${b}/type`, 'i', b === 1 ? 2 : b === 4 ? 2 : 3); // LC/PEQ/HC aprox.
      set(`${ch}/eq/${b}/f`, 'f', [0.12, 0.38, 0.62, 0.88][b - 1]); // freq espalhadas
      set(`${ch}/eq/${b}/g`, 'f', 0.5); // ganho 0 dB (centro)
      set(`${ch}/eq/${b}/q`, 'f', 0.5);
    }

    // Gate
    set(`${ch}/gate/on`, 'i', 0);
    set(`${ch}/gate/thr`, 'f', 0.3);
    set(`${ch}/gate/range`, 'f', 0.5);
    set(`${ch}/gate/attack`, 'f', 0.2);
    set(`${ch}/gate/release`, 'f', 0.4);

    // Compressor / dinâmica
    set(`${ch}/dyn/on`, 'i', 0);
    set(`${ch}/dyn/thr`, 'f', 0.6);
    set(`${ch}/dyn/ratio`, 'i', 3);
    set(`${ch}/dyn/attack`, 'f', 0.2);
    set(`${ch}/dyn/release`, 'f', 0.4);

    // Sends para os buses (monitores)
    for (let bus = 1; bus <= BUSES; bus++) {
      set(`${ch}/mix/${pad2(bus)}/level`, 'f', 0.4);
      set(`${ch}/mix/${pad2(bus)}/on`, 'i', 1);
    }
  }

  // ---- Buses (monitores) -------------------------------------------------
  for (let bus = 1; bus <= BUSES; bus++) {
    const b = `/bus/${pad2(bus)}`;
    set(`${b}/mix/fader`, 'f', 0.75);
    set(`${b}/mix/on`, 'i', 1);
    set(`${b}/config/name`, 's', `Monitor ${bus}`);
    set(`${b}/config/color`, 'i', (bus % 15) + 1);
  }

  // ---- Main LR -----------------------------------------------------------
  set('/lr/mix/fader', 'f', 0.75);
  set('/lr/mix/on', 'i', 1);
  set('/lr/config/name', 's', 'Main LR');

  return s;
}

module.exports = { CHANNELS, BUSES, FX, pad2, defaultState };
