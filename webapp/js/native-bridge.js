/**
 * Ponte DENTRO do app Android (Capacitor): faz no próprio tablet o que a Ponte
 * do PC faz (bridge/bridge.js, só a parte da mesa), sem computador.
 *
 * O plugin nativo XairUdp só manda e recebe pacotes UDP (base64). Aqui ficam o
 * codec OSC, a descoberta (/xinfo), o /xremote, meters e o throttle. Para o
 * resto do app nada muda: um WebSocket para localhost/127.0.0.1 vira esta ponte.
 */

const MIXER_PORT = 10024;
const XREMOTE_INTERVAL_MS = 8000, HEALTH_INTERVAL_MS = 2500, RX_TIMEOUT_MS = 6000, SEND_THROTTLE_MS = 20;
const METER_BANK = 1, RTA_BANK = 4;
const dbToNorm = (db) => Math.max(0, Math.min(1, (db + 60) / 60));
const RTA_FREQS = Array.from({ length: 100 }, (_, i) => 20 * Math.pow(1000, i / 99));

/* ---- OSC (mesma tipagem de shared/osc.js, em Uint8Array) ---- */
const pad = (n) => (n + 3) & ~3;
function str(s) { const b = new Uint8Array(pad(s.length + 1)); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
export function oscEncode(address, args = []) {
  let tags = ','; const parts = [];
  const num = (t, v) => { const b = new Uint8Array(4); const d = new DataView(b.buffer); t === 'f' ? d.setFloat32(0, v) : d.setInt32(0, v | 0); tags += t; parts.push(b); };
  for (const a of args) {
    if (typeof a === 'string') { tags += 's'; parts.push(str(a)); }
    else if (typeof a === 'number') num(Number.isInteger(a) ? 'i' : 'f', a);
    else if (a && 'f' in a) num('f', Number(a.f));
    else if (a && 'i' in a) num('i', Number(a.i));
    else if (a && 's' in a) { tags += 's'; parts.push(str(String(a.s))); }
    else throw new TypeError('argumento OSC sem tipo');
  }
  const all = [str(address), str(tags), ...parts];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}
export function oscDecode(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const rd = (off) => { let e = off; while (e < buf.length && buf[e]) e++; let s = ''; for (let i = off; i < e; i++) s += String.fromCharCode(buf[i]); return { v: s, next: off + pad(e - off + 1) }; };
  const a = rd(0); let off = a.next; const args = [];
  if (buf[off] === 0x2c) {
    const t = rd(off); off = t.next;
    for (const c of t.v.slice(1)) {
      if (c === 'f') { args.push(dv.getFloat32(off)); off += 4; }
      else if (c === 'i') { args.push(dv.getInt32(off)); off += 4; }
      else if (c === 's') { const r = rd(off); args.push(r.v); off = r.next; }
      else if (c === 'b') { const n = dv.getInt32(off); off += 4; args.push(buf.subarray(off, off + n)); off += pad(n); }
      else break;
    }
  }
  return { address: a.v, args };
}
/** Blob de meters do X-Air: int32 LE = quantidade; depois int16 LE; dB = valor/256. */
export function decodeMeters(b) {
  if (!(b instanceof Uint8Array) || b.length < 4) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = dv.getInt32(0, true), out = [];
  for (let i = 0; i < n && 6 + i * 2 <= b.length; i++) out.push(dv.getInt16(4 + i * 2, true) / 256);
  return out;
}

/**
 * udp: { send(host, port, bytes), broadcastAddrs(): Promise<string[]>, onPacket(cb(host, bytes)) }
 * Clientes ("sockets") recebem as mesmas mensagens JSON da Ponte do PC.
 */
export class NativeBridge {
  constructor(udp) {
    this.udp = udp; this.mixerIp = null; this.model = null; this.connected = false; this.lastRx = 0;
    this.clients = new Set(); this._last = new Map(); this._pending = new Map();
    udp.onPacket((host, bytes) => this._onUdp(host, bytes));
    this._t1 = setInterval(() => this._renew(), XREMOTE_INTERVAL_MS);
    this._t2 = setInterval(() => this._health(), HEALTH_INTERVAL_MS);
    this._discover();
  }
  stop() { clearInterval(this._t1); clearInterval(this._t2); }
  _bc(obj) { const s = JSON.stringify(obj); for (const c of this.clients) c._recv(s); }
  _status() { return { t: 'status', connected: this.connected, model: this.model, mixer: this.mixerIp, offline: false }; }
  _sendOsc(address, args) { if (this.mixerIp) this.udp.send(this.mixerIp, MIXER_PORT, oscEncode(address, args || [])); }
  _renew() {
    if (!this.mixerIp || !this.clients.size) return;
    this._sendOsc('/xremote');
    this._sendOsc('/meters', [{ s: `/meters/${METER_BANK}` }]);
    this._sendOsc('/meters', [{ s: `/meters/${RTA_BANK}` }]);
  }
  async _discover() {
    const msg = oscEncode('/xinfo');
    let addrs = []; try { addrs = await this.udp.broadcastAddrs(); } catch (_) {}
    for (const b of new Set([...addrs, '255.255.255.255'])) { try { this.udp.send(b, MIXER_PORT, msg); } catch (_) {} }
  }
  _health() {
    if (this.connected && Date.now() - this.lastRx > RX_TIMEOUT_MS) { this.connected = false; this.mixerIp = null; this._bc(this._status()); }
    if (!this.connected) this._discover();
  }
  _onUdp(host, bytes) {
    let p; try { p = oscDecode(bytes); } catch (_) { return; }
    this.lastRx = Date.now();
    if (p.address === '/xinfo' || p.address === '/status') {
      this.mixerIp = this.mixerIp || host;
      this.model = p.args[2] || p.args[1] || this.model;
      this.connected = true; this._renew(); this._bc(this._status());
      return;
    }
    if (p.address.startsWith('/meters')) {
      const db = decodeMeters(p.args[0]); if (!db) return;
      const values = db.map(dbToNorm);
      this._bc(p.address === `/meters/${RTA_BANK}` ? { t: 'rta', address: p.address, values, freqs: RTA_FREQS.slice(0, values.length) } : { t: 'meters', address: p.address, values });
      return;
    }
    this.connected = true;
    this._bc({ t: 'osc', address: p.address, args: p.args });
  }
  /** No máximo 1 envio por endereço a cada 20 ms; o último valor sempre chega. */
  _throttled(address, args) {
    const wait = SEND_THROTTLE_MS - (Date.now() - (this._last.get(address) || 0));
    clearTimeout(this._pending.get(address));
    const go = () => { this._pending.delete(address); this._last.set(address, Date.now()); this._sendOsc(address, args); };
    if (wait <= 0) go(); else this._pending.set(address, setTimeout(go, wait));
  }
  _onClient(m) {
    if (m.t === 'hello') { this._renew(); this._sendOsc('/xinfo'); }
    else if (m.t === 'discover') { this._discover(); this._sendOsc('/xinfo'); }
    else if (m.t === 'query') this._sendOsc(m.address);
    else if (m.t === 'osc') this._throttled(m.address, m.args || []);
    // shortcut: sala/Monitor Pessoal dos músicos (room.*, roster.*) só existe na Ponte do PC.
  }
  /** Objeto com a cara de um WebSocket, ligado a esta ponte. */
  socket() {
    const br = this;
    const s = {
      readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null,
      send(t) { if (s.readyState !== 1) return; let m; try { m = JSON.parse(t); } catch (_) { return; } br._onClient(m); },
      close() { if (s.readyState === 3) return; s.readyState = 3; br.clients.delete(s); setTimeout(() => s.onclose && s.onclose({})); },
      _recv(data) { if (s.readyState === 1 && s.onmessage) s.onmessage({ data }); },
    };
    setTimeout(() => {
      if (s.readyState !== 0) return;
      s.readyState = 1; br.clients.add(s);
      s.onopen && s.onopen({}); s._recv(JSON.stringify(br._status())); br._renew();
    });
    return s;
  }
}

const b64 = { to: (u8) => { let s = ''; for (const c of u8) s += String.fromCharCode(c); return btoa(s); }, from: (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)) };

/** No app Android: troca WebSocket(localhost/127.0.0.1) pela ponte nativa. No navegador não faz nada. */
export function installNative() {
  const C = typeof window !== 'undefined' && window.Capacitor;
  const P = C && C.Plugins && C.Plugins.XairUdp;
  if (!P) return false;
  const bridge = new NativeBridge({
    send: (host, port, bytes) => { P.send({ host, port, data: b64.to(bytes) }).catch(() => {}); },
    broadcastAddrs: () => P.broadcastAddrs().then((r) => r.addrs || []),
    onPacket: (cb) => P.addListener('packet', (e) => cb(e.host, b64.from(e.data))),
  });
  const Real = window.WebSocket;
  window.WebSocket = function (url, proto) {
    return /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(String(url)) ? bridge.socket() : new Real(url, proto);
  };
  window.WebSocket.prototype = Real.prototype;
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  return true;
}
