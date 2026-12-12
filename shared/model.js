'use strict';
/**
 * Topologia e estado padrão de uma mesa Behringer X-Air (perfil XR18).
 * Endereços/tipos conforme o protocolo OSC do X-Air (compatível com xair-api).
 * Usado pelo simulador Node (sim/sim.js). O lado navegador tem uma cópia
 * equivalente em webapp/js/model.js.
 */

const CHANNELS = 16;
const BUSES = 6;
const FX = 4;
const DCAS = 4;

function pad2(n) { return String(n).padStart(2, '0'); }

function defaultState() {
  const s = {};
  const set = (addr, type, value) => { s[addr] = { type, value }; };

  for (let c = 1; c <= CHANNELS; c++) {
    const ch = `/ch/${pad2(c)}`;
    set(`${ch}/mix/fader`, 'f', 0.75);
    set(`${ch}/mix/on`, 'i', 1);
    set(`${ch}/mix/pan`, 'f', 0.5);
    set(`${ch}/mix/lr`, 'i', 1);
    set(`${ch}/config/name`, 's', `Canal ${c}`);
    set(`${ch}/config/color`, 'i', (c % 15) + 1);
    set(`${ch}/config/insrc`, 'i', c - 1);
    set(`/headamp/${pad2(c)}/gain`, 'f', 0.3);
    set(`/headamp/${pad2(c)}/phantom`, 'i', 0);
    set(`${ch}/preamp/invert`, 'i', 0);
    set(`${ch}/preamp/hpon`, 'i', 0);
    set(`${ch}/preamp/hpf`, 'f', 0.0);
    set(`${ch}/eq/on`, 'i', 1);
    set(`${ch}/eq/mode`, 'i', 0);
    for (let b = 1; b <= 4; b++) {
      set(`${ch}/eq/${b}/type`, 'i', 2);
      set(`${ch}/eq/${b}/f`, 'f', [0.12, 0.38, 0.62, 0.88][b - 1]);
      set(`${ch}/eq/${b}/g`, 'f', 0.5);
      set(`${ch}/eq/${b}/q`, 'f', 0.5);
    }
    set(`${ch}/gate/on`, 'i', 0);
    set(`${ch}/gate/mode`, 'i', 3);
    set(`${ch}/gate/thr`, 'f', 0.35);
    set(`${ch}/gate/range`, 'f', 0.6);
    set(`${ch}/gate/attack`, 'f', 0.1);
    set(`${ch}/gate/hold`, 'f', 0.5);
    set(`${ch}/gate/release`, 'f', 0.5);
    set(`${ch}/dyn/on`, 'i', 0);
    set(`${ch}/dyn/mode`, 'i', 0);
    set(`${ch}/dyn/det`, 'i', 0);
    set(`${ch}/dyn/env`, 'i', 0);
    set(`${ch}/dyn/auto`, 'i', 0);
    set(`${ch}/dyn/thr`, 'f', 0.5);
    set(`${ch}/dyn/ratio`, 'i', 3);
    set(`${ch}/dyn/knee`, 'f', 0.4);
    set(`${ch}/dyn/mgain`, 'f', 0.0);
    set(`${ch}/dyn/attack`, 'f', 0.2);
    set(`${ch}/dyn/hold`, 'f', 0.5);
    set(`${ch}/dyn/release`, 'f', 0.4);
    set(`${ch}/dyn/mix`, 'f', 1.0);
    for (let n = 1; n <= BUSES + FX; n++) {
      set(`${ch}/mix/${pad2(n)}/level`, 'f', n <= BUSES ? 0.4 : 0.3);
      set(`${ch}/mix/${pad2(n)}/on`, 'i', 1);
      set(`${ch}/mix/${pad2(n)}/tap`, 'i', 4);
    }
  }

  for (let bus = 1; bus <= BUSES; bus++) {
    const b = `/bus/${pad2(bus)}`;
    set(`${b}/mix/fader`, 'f', 0.75);
    set(`${b}/mix/on`, 'i', 1);
    set(`${b}/config/name`, 's', `Monitor ${bus}`);
    set(`${b}/config/color`, 'i', (bus % 15) + 1);
  }

  for (let f = 1; f <= FX; f++) {
    const fx = `/fxsend/${pad2(f)}`;
    set(`${fx}/mix/fader`, 'f', 0.6);
    set(`${fx}/mix/on`, 'i', 1);
    set(`${fx}/config/name`, 's', ['Hall', 'Room', 'Delay', 'Chorus'][f - 1] || `FX ${f}`);
    set(`/fx/${f}/type`, 'i', [0, 1, 2, 3][f - 1] || 0);
  }

  for (let d = 1; d <= DCAS; d++) {
    set(`/dca/${d}/on`, 'i', 1);
    set(`/dca/${d}/fader`, 'f', 0.75);
    set(`/dca/${d}/config/name`, 's', ['Bateria', 'Banda', 'Vozes', 'Efeitos'][d - 1] || `DCA ${d}`);
    set(`/dca/${d}/config/color`, 'i', (d % 15) + 1);
  }

  set('/lr/mix/fader', 'f', 0.75);
  set('/lr/mix/on', 'i', 1);
  set('/lr/config/name', 's', 'Main LR');

  for (let i = 1; i < CHANNELS; i += 2) set(`/config/chlink/${i}-${i + 1}`, 'i', 0);
  for (let i = 1; i < BUSES; i += 2) set(`/config/buslink/${i}-${i + 1}`, 'i', 0);
  set('/config/linkcfg/eq', 'i', 0);
  set('/config/linkcfg/dyn', 'i', 0);
  set('/config/linkcfg/fdrmute', 'i', 0);
  set('/config/solo/level', 'f', 0.75);
  set('/config/solo/source', 'i', 0);
  set('/config/solo/dim', 'i', 0);
  set('/config/solo/mono', 'i', 0);

  return s;
}

module.exports = { CHANNELS, BUSES, FX, DCAS, pad2, defaultState };
