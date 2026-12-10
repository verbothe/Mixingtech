'use strict';
/**
 * Simulador de mesa Behringer X-Air (perfil XR18) sobre UDP/OSC :10024.
 *
 * Imita o suficiente do comportamento real para desenvolver e demonstrar o
 * sistema SEM hardware:
 *   - responde /xinfo (identidade);
 *   - guarda o estado (via shared/model.js) e responde consultas (endereço
 *     sem argumentos devolve o valor atual);
 *   - aplica escritas e as ecoa para quem assinou /xremote;
 *   - renova assinaturas /xremote (expiram em ~10 s, como no X-Air);
 *   - emite /meters sintéticos periodicamente para os assinantes.
 *
 * Uso:
 *   node sim/sim.js [--port 10024] [--host 0.0.0.0]
 *
 * ATENÇÃO: metering sintético. O formato de blob de meters do X-Air real é
 * confirmado na mesa (ver docs/osc-map.md e o plano de validação).
 */

const dgram = require('dgram');
const osc = require('../shared/osc');
const model = require('../shared/model');

const XREMOTE_TTL_MS = 10000; // assinatura expira em ~10 s
const METERS_HZ = 25; // taxa de emissão de meters sintéticos

function parseArgs(argv) {
  const out = { port: 10024, host: '0.0.0.0' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--port') out.port = parseInt(argv[++i], 10);
    else if (argv[i] === '--host') out.host = argv[++i];
  }
  return out;
}

class XAirSimulator {
  constructor(opts = {}) {
    this.port = opts.port || 10024;
    this.host = opts.host || '0.0.0.0';
    this.state = model.defaultState();
    this.subscribers = new Map(); // "ip:porta" -> { addr, port, expires }
    this.sock = dgram.createSocket('udp4');
    this._bindHandlers();
  }

  _bindHandlers() {
    this.sock.on('message', (msg, rinfo) => this._onMessage(msg, rinfo));
    this.sock.on('error', (err) => console.error('[sim] erro socket:', err.message));
  }

  start() {
    return new Promise((resolve) => {
      this.sock.bind(this.port, this.host, () => {
        try { this.sock.setBroadcast(true); } catch (_) {}
        console.log(`[sim] Mesa X-Air simulada ouvindo em ${this.host}:${this.port}`);
        this._meterTimer = setInterval(() => this._emitMeters(), Math.round(1000 / METERS_HZ));
        this._gcTimer = setInterval(() => this._gcSubscribers(), 2000);
        resolve(this);
      });
    });
  }

  stop() {
    clearInterval(this._meterTimer);
    clearInterval(this._gcTimer);
    try { this.sock.close(); } catch (_) {}
  }

  _key(rinfo) { return `${rinfo.address}:${rinfo.port}`; }

  _subscribe(rinfo) {
    this.subscribers.set(this._key(rinfo), {
      address: rinfo.address, port: rinfo.port, expires: Date.now() + XREMOTE_TTL_MS,
    });
  }

  _gcSubscribers() {
    const now = Date.now();
    for (const [k, s] of this.subscribers) if (s.expires < now) this.subscribers.delete(k);
  }

  _send(rinfo, address, args) {
    const buf = osc.encode(address, args);
    this.sock.send(buf, rinfo.port, rinfo.address);
  }

  _broadcastToSubscribers(address, args, exceptKey) {
    const buf = osc.encode(address, args);
    for (const [k, s] of this.subscribers) {
      if (k === exceptKey) continue;
      this.sock.send(buf, s.port, s.address);
    }
  }

  /** Converte {type,value} do estado no argumento OSC tipado correspondente. */
  _typedArg(entry) {
    if (entry.type === 'f') return { f: entry.value };
    if (entry.type === 'i') return { i: entry.value };
    return { s: String(entry.value) };
  }

  _onMessage(msg, rinfo) {
    let parsed;
    try { parsed = osc.decode(msg); } catch (e) { return; }
    const { address, args } = parsed;

    // /xremote: cliente quer receber atualizações
    if (address === '/xremote') { this._subscribe(rinfo); return; }

    // /xinfo: identidade da mesa
    if (address === '/xinfo') {
      this._send(rinfo, '/xinfo', [
        { s: this._localIp() }, { s: 'XR18-SIM' }, { s: 'XR18' }, { s: '1.00-SIM' },
      ]);
      return;
    }

    // /status (algumas versões usam)
    if (address === '/status') {
      this._send(rinfo, '/status', [{ s: 'active' }, { s: this._localIp() }, { s: 'XR18-SIM' }]);
      return;
    }

    // Assinatura de meters: /meters ,s "/meters/N" [opções]
    if (address === '/meters') { this._subscribe(rinfo); return; }
    if (address === '/renew' || address === '/batchsubscribe') { this._subscribe(rinfo); return; }

    // Consulta (sem argumentos) -> devolve valor atual
    if (args.length === 0 && this.state[address]) {
      this._send(rinfo, address, [this._typedArg(this.state[address])]);
      return;
    }

    // Escrita -> atualiza estado e ecoa aos assinantes
    if (args.length >= 1) {
      const existing = this.state[address];
      const type = existing ? existing.type : (typeof args[0] === 'string' ? 's' : (Number.isInteger(args[0]) ? 'i' : 'f'));
      let value = args[0];
      if (type === 'i') value = Math.round(Number(value));
      else if (type === 'f') value = Number(value);
      else value = String(value);
      this.state[address] = { type, value };
      // ecoa para todos os assinantes (comportamento do /xremote do X-Air)
      this._broadcastToSubscribers(address, [this._typedArg(this.state[address])], null);
      return;
    }

    // Consulta de endereço desconhecido: responde 0.0 (tolerante)
    if (args.length === 0) {
      this._send(rinfo, address, [{ f: 0.0 }]);
    }
  }

  /**
   * Emite /meters sintéticos. Formato: blob com int32 (contagem) seguido de
   * int16 little-endian por canal (0..+32767). APROXIMAÇÃO do X-Air; o formato
   * real é confirmado na mesa. O modo offline do PWA tem seu próprio metering.
   */
  _emitMeters() {
    if (this.subscribers.size === 0) return;
    const count = model.CHANNELS;
    const blob = Buffer.alloc(4 + count * 2);
    blob.writeInt32LE(count, 0);
    const t = Date.now() / 1000;
    for (let i = 0; i < count; i++) {
      const faderEntry = this.state[`/ch/${model.pad2(i + 1)}/mix/fader`];
      const on = this.state[`/ch/${model.pad2(i + 1)}/mix/on`];
      const base = (faderEntry ? faderEntry.value : 0.5) * (on && on.value ? 1 : 0.05);
      // oscilação pseudo-aleatória por canal
      const osc01 = 0.5 + 0.5 * Math.sin(t * (1.3 + i * 0.17) + i);
      const level = Math.max(0, Math.min(1, base * (0.3 + 0.7 * osc01)));
      blob.writeInt16LE(Math.round(level * 32767), 4 + i * 2);
    }
    this._broadcastToSubscribers('/meters/0', [{ blob }], null);
  }

  _localIp() {
    try {
      const os = require('os');
      const ifaces = os.networkInterfaces();
      for (const name of Object.keys(ifaces)) {
        for (const ni of ifaces[name]) {
          if (ni.family === 'IPv4' && !ni.internal) return ni.address;
        }
      }
    } catch (_) {}
    return '127.0.0.1';
  }
}

module.exports = { XAirSimulator };

// Execução direta: node sim/sim.js
if (require.main === module) {
  const opts = parseArgs(process.argv);
  const sim = new XAirSimulator(opts);
  sim.start();
  process.on('SIGINT', () => { console.log('\n[sim] encerrando'); sim.stop(); process.exit(0); });
}
