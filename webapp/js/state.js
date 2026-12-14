// state.js — espelho reativo do estado da mesa, observável pela interface.

export class MixerState {
  constructor() {
    this.values = {};                 // address -> valor simples
    this._anySubs = new Set();        // cb(address, value)
  }

  /** Aplica uma atualização OSC vinda da fonte. */
  applyOsc({ address, args }) {
    if (!args || !args.length) return;
    let v = args[0];
    if (v && typeof v === 'object') v = ('f' in v) ? v.f : ('i' in v) ? v.i : v.s;
    this.values[address] = v;
    for (const cb of this._anySubs) cb(address, v);
  }

  get(address, def = 0) { return address in this.values ? this.values[address] : def; }

  /** Assina qualquer mudança. */
  subscribeAny(cb) { this._anySubs.add(cb); return () => this._anySubs.delete(cb); }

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
}
