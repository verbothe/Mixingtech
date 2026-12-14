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
import { RoomSim } from './room-sim.js';

/** Base comum com registro de ouvintes. */
class Emitter {
  constructor() { this.listeners = { osc: [], meters: [], rta: [], status: [], room: [] }; }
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
  send(address, args) {
    // no demo, respeita as travas da sala (como a Ponte faria ao vivo)
    if (this._room && this._blocksSend(address) && !this._room.canControl(this._foneOf(address))) return;
    this.sim.send(address, args);
  }
  query(address) { this.sim.query(address); }
  snapshot() { this.sim.snapshot(); }

  // --- sala (demo, no próprio navegador) ---
  _ensureRoom() {
    if (!this._room) this._room = new RoomSim((msg) => this.emit('room', msg), { buses: 6, demo: true });
    return this._room;
  }
  sendRoom(obj) { this._ensureRoom().handle(obj); }
  _foneOf(a) {
    let m = /^\/bus\/(\d+)\//.exec(a || ''); if (m) return parseInt(m[1], 10);
    m = /^\/ch\/\d+\/mix\/(\d+)\/level/.exec(a || ''); if (m) return parseInt(m[1], 10);
    return null;
  }
  _blocksSend(a) { return this._room && this._room.me != null && this._foneOf(a) != null; }
}

/** Modo AO VIVO: WebSocket até a ponte, que fala com a mesa real. */
export class LiveSource extends Emitter {
  constructor(url) {
    super();
    this.url = url;
    this.ws = null;
    this._reconnect = true;
    this._addresses = Object.keys(defaultState());
    this._queue = []; // mensagens enviadas antes do WS abrir (ex.: room.join)
  }

  connect() {
    this._reconnect = true;
    this._open();
  }

  _open() {
    try { this.ws = new WebSocket(this.url); } catch (e) { this._scheduleReconnect(); return; }
    this.ws.onopen = () => {
      this.ws.send(JSON.stringify({ t: 'hello' }));
      const q = this._queue; this._queue = []; // esvazia o que ficou pendente
      for (const o of q) { try { this.ws.send(JSON.stringify(o)); } catch (_) {} }
      this.emit('status', { connected: false, connecting: true });
    };
    this.ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.t === 'osc') this.emit('osc', { address: m.address, args: m.args });
      else if (m.t === 'meters') this.emit('meters', { values: m.values, address: m.address });
      else if (m.t === 'rta') this.emit('rta', { values: m.values, freqs: m.freqs });
      else if (m.t === 'status') this.emit('status', m);
      else if (m.t && (m.t.indexOf('room') === 0 || m.t.indexOf('roster') === 0 || m.t.indexOf('mix.') === 0)) this.emit('room', m);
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

  _send(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
    else if (this.ws && this.ws.readyState === 0) { this._queue.push(obj); if (this._queue.length > 100) this._queue.shift(); } // ainda abrindo: guarda
  }
  send(address, args) { this._send({ t: 'osc', address, args }); }
  query(address) { this._send({ t: 'query', address }); }
  /** Mensagens da sala (room.*) vão pelo mesmo WebSocket. */
  sendRoom(obj) { this._send(obj); }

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
