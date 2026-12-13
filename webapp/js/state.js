// state.js — espelho reativo do estado da mesa, observável pela interface.

import { pad2 } from './model.js';

export class MixerState {
  constructor() {
    this.values = {};                 // address -> valor simples
    this._subs = new Map();           // address -> Set(cb)
    this._anySubs = new Set();        // cb(address, value)
  }

  /** Aplica uma atualização OSC vinda da fonte. */
  applyOsc({ address, args }) {
    if (!args || !args.length) return;
    let v = args[0];
    if (v && typeof v === 'object') v = ('f' in v) ? v.f : ('i' in v) ? v.i : v.s;
    const changed = this.values[address] !== v;
    this.values[address] = v;
    if (changed || true) this._notify(address, v);
  }

  get(address, def = 0) { return address in this.values ? this.values[address] : def; }

  /** Assina mudanças de um endereço específico. Devolve função de cancelar. */
  subscribe(address, cb) {
    if (!this._subs.has(address)) this._subs.set(address, new Set());
    this._subs.get(address).add(cb);
    return () => this._subs.get(address).delete(cb);
  }

  /** Assina qualquer mudança. */
  subscribeAny(cb) { this._anySubs.add(cb); return () => this._anySubs.delete(cb); }

  _notify(address, value) {
    const set = this._subs.get(address);
    if (set) for (const cb of set) cb(value, address);
    for (const cb of this._anySubs) cb(address, value);
  }

  // ---- Visões estruturadas ------------------------------------------------
  channel(c) {
    const ch = `/ch/${pad2(c)}`;
    const g = (suffix, def) => this.get(`${ch}${suffix}`, def);
    const bands = [];
    for (let b = 1; b <= 4; b++) {
      bands.push({
        f: g(`/eq/${b}/f`, 0.5), g: g(`/eq/${b}/g`, 0.5),
        q: g(`/eq/${b}/q`, 0.5), type: g(`/eq/${b}/type`, 3),
      });
    }
    return {
      index: c, prefix: ch,
      fader: g('/mix/fader', 0.75), on: g('/mix/on', 1), pan: g('/mix/pan', 0.5),
      name: g('/config/name', `Canal ${c}`), color: g('/config/color', 1),
      eqOn: !!g('/eq/on', 1), hpOn: !!g('/preamp/hpon', 0), hpf: g('/preamp/hpf', 0),
      bands,
      gateOn: !!g('/gate/on', 0), gateThr: g('/gate/thr', 0.3),
      dynOn: !!g('/dyn/on', 0), dynThr: g('/dyn/thr', 0.6), dynRatio: g('/dyn/ratio', 3),
    };
  }

  /** Objeto de EQ genérico (canal ou master) para desenhar a curva.
   *  prefix ex.: '/ch/01' ou '/lr'; nBands 4 ou 6; hasHp = tem low-cut do pré-amp. */
  eqOf(prefix, nBands, hasHp) {
    const g = (suffix, def) => this.get(`${prefix}${suffix}`, def);
    const bands = [];
    for (let b = 1; b <= nBands; b++) {
      bands.push({
        f: g(`/eq/${b}/f`, 0.5), g: g(`/eq/${b}/g`, 0.5),
        q: g(`/eq/${b}/q`, 0.5), type: g(`/eq/${b}/type`, 2),
      });
    }
    return {
      eqOn: !!g('/eq/on', 1),
      hpOn: hasHp ? !!g('/preamp/hpon', 0) : false,
      hpf: hasHp ? g('/preamp/hpf', 0) : 0,
      bands,
    };
  }

  bus(b) {
    const bus = `/bus/${pad2(b)}`;
    return {
      index: b, prefix: bus,
      fader: this.get(`${bus}/mix/fader`, 0.75), on: this.get(`${bus}/mix/on`, 1),
      name: this.get(`${bus}/config/name`, `Monitor ${b}`), color: this.get(`${bus}/config/color`, 1),
    };
  }

  /** Nível de send do canal c para o bus b (0..1). */
  send(c, b) { return this.get(`/ch/${pad2(c)}/mix/${pad2(b)}/level`, 0.4); }
}
