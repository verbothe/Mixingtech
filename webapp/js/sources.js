// sources.js — fonte de dados do app, com a MESMA interface nos dois modos.
// Assim a interface (UI) não muda entre "offline" e "ao vivo".
//
//   on(ev, cb)   ev: 'osc' {address,args} | 'meters' {values} | 'rta' {...} | 'status' {...}
//   send(address, args)   args no formato OSC: [{f:..}] | [{i:..}] | [{s:..}]
//   query(address)
//   snapshot()   // preenche a UI com o estado atual
//   connect() / disconnect()

import { MixerSim } from './mixer-sim.js';
import { defaultState } from './model.js';

/** Base comum com registro de ouvintes. */
class Emitter {
  constructor() { this.listeners = { osc: [], meters: [], rta: [], status: [] }; }
  on(ev, cb) { (this.listeners[ev] || (this.listeners[ev] = [])).push(cb); return this; }
  emit(ev, p) { for (const cb of this.listeners[ev] || []) cb(p); }
}

/** Modo OFFLINE/DEMO: simulador dentro do navegador. Não usa rede. */
export class OfflineSource extends Emitter {
  constructor() {
    super();
    this.sim = new MixerSim();
    this.sim.on('osc', (m) => this.emit('osc', m));
    this.sim.on('meters', (m) => this.emit('meters', m));
    this.sim.on('rta', (m) => this.emit('rta', m));
    this.sim.on('status', (m) => this.emit('status', m));
  }
  connect() { this.sim.start(); }
  disconnect() { this.sim.stop(); }
  send(address, args) { this.sim.send(address, args); }
  query(address) { this.sim.query(address); }
  snapshot() { this.sim.snapshot(); }
}

/** Modo AO VIVO: WebSocket até a ponte, que fala com a mesa real. */
export class LiveSource extends Emitter {
  constructor(url) {
    super();
    this.url = url;
    this.ws = null;
    this._reconnect = true;
    this._addresses = Object.keys(defaultState());
  }

  connect() {
    this._reconnect = true;
    this._open();
  }

  _open() {
    try { this.ws = new WebSocket(this.url); } catch (e) { this._scheduleReconnect(); return; }
    this.ws.onopen = () => { this.ws.send(JSON.stringify({ t: 'hello' })); this.emit('status', { connected: false, connecting: true }); };
    this.ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.t === 'osc') this.emit('osc', { address: m.address, args: m.args });
      else if (m.t === 'meters') this.emit('meters', { values: m.values, address: m.address });
      else if (m.t === 'rta') this.emit('rta', { values: m.values, freqs: m.freqs });
      else if (m.t === 'status') this.emit('status', m);
    };
    this.ws.onclose = () => { this.emit('status', { connected: false }); this._scheduleReconnect(); };
    this.ws.onerror = () => { try { this.ws.close(); } catch (_) {} };
  }

  _scheduleReconnect() {
    if (!this._reconnect) return;
    clearTimeout(this._rt);
    this._rt = setTimeout(() => this._open(), 1500);
  }

  disconnect() { this._reconnect = false; clearTimeout(this._rt); try { this.ws && this.ws.close(); } catch (_) {} }

  _send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  send(address, args) { this._send({ t: 'osc', address, args }); }
  query(address) { this._send({ t: 'query', address }); }

  /** Pede todos os valores à mesa, em lotes, para preencher a UI. */
  snapshot() {
    const addrs = this._addresses.slice();
    const batch = () => {
      for (let i = 0; i < 40 && addrs.length; i++) this.query(addrs.shift());
      if (addrs.length) setTimeout(batch, 30);
    };
    batch();
  }
}

/** Fábrica a partir do modo escolhido. */
export function makeSource(mode, wsUrl) {
  return mode === 'live' ? new LiveSource(wsUrl) : new OfflineSource();
}
