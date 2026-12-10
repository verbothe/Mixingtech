// mixer-sim.js — simulador de mesa X-Air RODANDO NO NAVEGADOR (modo offline).
// Permite usar e demonstrar todo o app (mixer, EQ, RTA, meters, Meu Fone) sem
// hardware e sem ponte — ideal para hospedar no GitHub Pages.

import { defaultState, DEMO_NAMES, CHANNELS, pad2 } from './model.js';
import { bandFreqs, baseSpectrum } from './dsp.js';

const RTA_BANDS = 60;

export class MixerSim {
  constructor() {
    this.state = defaultState();
    // aplica nomes de demonstração
    for (let c = 1; c <= CHANNELS; c++) {
      this.state[`/ch/${pad2(c)}/config/name`].value = DEMO_NAMES[c - 1] || `Canal ${c}`;
    }
    this.listeners = { osc: [], meters: [], rta: [], status: [] };
    this._freqs = bandFreqs(RTA_BANDS);
    this._t = 0;
    this._running = false;
  }

  on(ev, cb) { (this.listeners[ev] || (this.listeners[ev] = [])).push(cb); return this; }
  _emit(ev, payload) { for (const cb of this.listeners[ev] || []) cb(payload); }

  start() {
    if (this._running) return;
    this._running = true;
    this._emit('status', { connected: true, model: 'XR18 (Offline/Demo)', offline: true });
    // meters ~30 fps
    this._meterTimer = setInterval(() => this._tickMeters(), 33);
    // rta ~20 fps
    this._rtaTimer = setInterval(() => this._tickRta(), 50);
  }

  stop() {
    this._running = false;
    clearInterval(this._meterTimer);
    clearInterval(this._rtaTimer);
  }

  /** O app usa isto no lugar de enviar OSC pela rede. */
  send(address, args) {
    const v = args && args.length ? args[0] : undefined;
    const value = (v && typeof v === 'object') ? (('f' in v) ? v.f : ('i' in v) ? v.i : v.s) : v;
    const existing = this.state[address];
    const type = existing ? existing.type : (typeof value === 'string' ? 's' : Number.isInteger(value) ? 'i' : 'f');
    this.state[address] = { type, value: type === 'i' ? Math.round(value) : type === 'f' ? Number(value) : String(value) };
    // eco imediato (como o /xremote da mesa)
    this._emit('osc', { address, args: [this._typed(address)] });
  }

  /** Consulta: devolve o valor atual pelo callback osc. */
  query(address) {
    if (this.state[address]) this._emit('osc', { address, args: [this._typed(address)] });
  }

  /** Despeja todo o estado atual (usado ao conectar, para preencher a UI). */
  snapshot() {
    for (const address of Object.keys(this.state)) {
      this._emit('osc', { address, args: [this._typed(address)] });
    }
  }

  _typed(address) {
    const e = this.state[address];
    return e.type === 'f' ? { f: e.value } : e.type === 'i' ? { i: e.value } : { s: e.value };
  }

  _val(address, def = 0) { return this.state[address] ? this.state[address].value : def; }

  _tickMeters() {
    this._t += 0.033;
    const t = this._t;
    const values = [];
    for (let c = 1; c <= CHANNELS; c++) {
      const fader = this._val(`/ch/${pad2(c)}/mix/fader`, 0.5);
      const on = this._val(`/ch/${pad2(c)}/mix/on`, 1);
      const base = fader * (on ? 1 : 0.03);
      const env = 0.5 + 0.5 * Math.sin(t * (1.3 + c * 0.17) + c) * Math.abs(Math.sin(t * 0.5 + c));
      values.push(Math.max(0, Math.min(1, base * (0.25 + 0.75 * env))));
    }
    this._emit('meters', { values });
  }

  _tickRta() {
    const spec = baseSpectrum(this._freqs, this._t);
    this._emit('rta', { freqs: this._freqs, values: spec });
  }
}
