'use strict';
/**
 * Ponte X-Air: liga os navegadores (PWA) à mesa real.
 *
 *   Navegador  ──WebSocket(JSON)──►  PONTE  ──UDP/OSC──►  Mesa X-Air
 *
 * Também serve os arquivos estáticos do PWA (pasta webapp/) por HTTP, para que
 * qualquer celular na mesma rede acesse pelo navegador.
 *
 * Sem dependências externas (usa só módulos nativos do Node + ws-server.js).
 *
 * Uso:
 *   node bridge/bridge.js --mixer 192.168.0.10         (mesa real)
 *   node bridge/bridge.js --offline                    (sobe simulador junto)
 *   node bridge/bridge.js --offline --port 8080
 *
 * Protocolo navegador -> ponte (JSON):
 *   { "t":"hello" }
 *   { "t":"osc", "address":"/ch/01/mix/fader", "args":[{"f":0.5}] }
 *   { "t":"query", "address":"/ch/01/mix/fader" }
 *   { "t":"discover" }
 * Protocolo ponte -> navegador (JSON):
 *   { "t":"status", "connected":true, "model":"XR18", "mixer":"192.168.0.10" }
 *   { "t":"osc", "address":"...", "args":[...] }
 *   { "t":"meters", "address":"/meters/0", "values":[0.1, 0.4, ...] }
 */

const http = require('http');
const dgram = require('dgram');
const fs = require('fs');
const path = require('path');
const osc = require('../shared/osc');
const ws = require('./ws-server');
const { RoomManager, busesForModel } = require('./room');

const WEBAPP_DIR = path.join(__dirname, '..', 'webapp');
const XREMOTE_INTERVAL_MS = 8000;   // /xremote e re-assinatura de meters (<10s exigido pela mesa)
const HEALTH_INTERVAL_MS = 2500;    // checagem de saúde / re-descoberta
const RX_TIMEOUT_MS = 6000;         // sem pacote da mesa por tanto tempo => caiu
const SEND_THROTTLE_MS = 20;        // ~50 msg/s por endereço
const METER_BANK = 1;               // banco 1 = todas as tiras (40 valores), confirmado
const RTA_BANK = 4;                 // RTA 100 bandas (doc oficial fw 1.11); ajustável
// Converte dB (-128..0) em 0..1 para os medidores da interface.
const dbToNorm = (db) => Math.max(0, Math.min(1, (db + 60) / 60));
// Frequências das 100 bandas do RTA (log 20 Hz..20 kHz).
const RTA_FREQS = Array.from({ length: 100 }, (_, i) => 20 * Math.pow(1000, i / 99));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

function parseArgs(argv) {
  const out = { port: 8080, mixer: null, mixerPort: 10024, offline: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') out.port = parseInt(argv[++i], 10);
    else if (a === '--mixer') out.mixer = argv[++i];
    else if (a === '--mixer-port') out.mixerPort = parseInt(argv[++i], 10);
    else if (a === '--offline') out.offline = true;
  }
  return out;
}

class Bridge {
  constructor(opts) {
    this.opts = opts;
    this.mixerIp = opts.mixer;
    this.mixerPort = opts.mixerPort;
    this.model = null;
    this.connected = false;
    this.udp = dgram.createSocket('udp4');
    this._lastSend = new Map(); // throttle por endereço
    this._pending = new Map();
    this.lastRx = 0;            // último pacote recebido da mesa
    this._connSeq = 0;          // ids de conexão para presença na sala
    this._conns = new Map();    // connId -> conn (para avisar/expulsar)
    this._operators = new Set();// conexões que são do operador (recebem o cadastro)
    // A SALA vive aqui: é o que faz o código funcionar entre os aparelhos.
    this.room = new RoomManager({
      file: ('roomFile' in opts) ? opts.roomFile : path.join(__dirname, 'room-state.json'),
      buses: busesForModel(this.model),
      onChange: (snap) => { if (this.wss) this.wss.broadcast(JSON.stringify({ t: 'room.state', room: snap })); },
      onRoster: (snap) => this._broadcastRoster(snap),
    });
  }

  /** Cadastro só vai para os aparelhos do operador (nunca para os músicos). */
  _broadcastRoster(snap) {
    const str = JSON.stringify({ t: 'roster.state', roster: snap || this.room.rosterSnapshot() });
    for (const conn of this._operators) { try { conn.send(str); } catch (_) {} }
  }
  /** Avisa e solta as conexões que foram revogadas/bloqueadas. */
  _notifyKicked(kicked) {
    for (const connId of kicked || []) {
      const conn = this._conns.get(connId);
      if (conn) { try { conn.send(JSON.stringify({ t: 'room.revoked' })); } catch (_) {} if (conn._musician) conn._musician = false; }
    }
  }

  async start() {
    // Modo offline: sobe o simulador interno e aponta para ele.
    if (this.opts.offline) {
      const { XAirSimulator } = require('../sim/sim');
      this.sim = new XAirSimulator({ port: 10024, host: '127.0.0.1' });
      await this.sim.start();
      this.mixerIp = '127.0.0.1';
      this.mixerPort = 10024;
      console.log('[bridge] MODO OFFLINE: simulador interno ligado.');
    }

    await new Promise((r) => this.udp.bind(0, () => { try { this.udp.setBroadcast(true); } catch (_) {} r(); }));
    this.udp.on('message', (msg, rinfo) => this._onUdp(msg, rinfo));

    // HTTP estático + WebSocket
    this.http = http.createServer((req, res) => this._serveStatic(req, res));
    this.wss = ws.attach(this.http, (conn) => this._onWsConnection(conn));
    await new Promise((r, j) => { this.http.once('error', j); this.http.listen(this.opts.port, r); }); // porta ocupada vira erro, não crash

    // Keep-alive /xremote enquanto houver cliente
    this._keepAlive = setInterval(() => this._renew(), XREMOTE_INTERVAL_MS);
    // Saúde da conexão: detecta queda e re-descobre / reconecta sozinho
    this._healthTimer = setInterval(() => this._health(), HEALTH_INTERVAL_MS);

    if (this.mixerIp) this._renew(); // já tenta assinar
    this._discover(); // procura mesa na rede (mesmo com IP fixo, confirma identidade)

    this._banner();
  }

  stop() {
    clearInterval(this._keepAlive);
    clearInterval(this._healthTimer);
    try { this.http.close(); } catch (_) {}
    try { this.udp.close(); } catch (_) {}
    if (this.sim) this.sim.stop();
  }

  _banner() {
    const ips = this._localIps();
    console.log('\n=============================================================');
    console.log(' PONTE X-AIR no ar');
    console.log(` Abra o PWA em:   http://localhost:${this.opts.port}`);
    for (const ip of ips) console.log(`   na rede:       http://${ip}:${this.opts.port}  (use este no celular)`);
    console.log(` Mesa alvo:       ${this.mixerIp || '(procurando...)'}:${this.mixerPort}`);
    console.log('=============================================================\n');
  }

  // ---- UDP / OSC --------------------------------------------------------
  _sendOsc(address, args) {
    if (!this.mixerIp) return;
    this.udp.send(osc.encode(address, args || []), this.mixerPort, this.mixerIp);
  }

  _renew() {
    if (!this.mixerIp) return;
    if (this.wss && this.wss.size === 0) return; // sem clientes, não incomoda a mesa
    this._sendOsc('/xremote', []);
    // assinatura de meters: a mesa empurra o blob para quem pediu, ~a cada 50 ms,
    // por ~10 s; por isso re-assinamos aqui a cada 8 s.
    this._sendOsc('/meters', [{ s: `/meters/${METER_BANK}` }]);
    this._sendOsc('/meters', [{ s: `/meters/${RTA_BANK}` }]);
  }

  _discover() {
    // broadcast /xinfo para achar a mesa (sub-redes calculadas das interfaces)
    const buf = osc.encode('/xinfo', []);
    for (const b of this._broadcastAddrs()) { try { this.udp.send(buf, this.mixerPort, b); } catch (_) {} }
  }

  /** Endereços de broadcast de cada interface IPv4 + global + loopback (p/ sim local). */
  _broadcastAddrs() {
    const os = require('os');
    const set = new Set(['255.255.255.255', '127.0.0.1']);
    const ifaces = os.networkInterfaces();
    for (const name of Object.keys(ifaces)) {
      for (const ni of ifaces[name]) {
        if (ni.family !== 'IPv4' || ni.internal) continue;
        const ip = ni.address.split('.').map(Number);
        const mask = (ni.netmask || '255.255.255.0').split('.').map(Number);
        set.add(ip.map((o, i) => (o & mask[i]) | (~mask[i] & 255)).join('.'));
      }
    }
    return [...set];
  }

  /** Detecta queda da mesa e re-descobre/reconecta sozinho. */
  _health() {
    const now = Date.now();
    if (this.connected && this.lastRx && now - this.lastRx > RX_TIMEOUT_MS) {
      this.connected = false;
      if (!this.opts.mixer) this.mixerIp = null; // IP pode mudar (DHCP) — reaponta
      console.log('[bridge] mesa sem resposta — procurando de novo…');
      this._broadcastStatus();
    }
    if (!this.connected) {
      this._discover();
      if (this.mixerIp) { this._sendOsc('/xinfo', []); this._sendOsc('/xremote', []); }
    }
  }

  _onUdp(msg, rinfo) {
    let p;
    try { p = osc.decode(msg); } catch (_) { return; }
    this.lastRx = Date.now(); // chegou pacote da mesa: conexão viva

    // resposta de identidade -> fixa o IP da mesa
    if (p.address === '/xinfo' || p.address === '/status') {
      this.mixerIp = this.mixerIp || rinfo.address;
      this.model = p.args[2] || p.args[1] || this.model;
      this.room.setBuses(busesForModel(this.model)); // nº de fones = vias da mesa
      this.connected = true;
      this._renew();
      this._broadcastStatus();
      return;
    }

    // meters -> decodifica o blob (int32 count LE + int16 LE; dB = valor/256)
    if (p.address.startsWith('/meters')) {
      const db = this._decodeMeters(p.args[0]);
      if (db) {
        if (p.address === `/meters/${RTA_BANK}`) {
          const values = db.map(dbToNorm);
          this.wss.broadcast(JSON.stringify({ t: 'rta', address: p.address, values, freqs: RTA_FREQS.slice(0, values.length) }));
        } else {
          const values = db.map(dbToNorm); // banco 1: 40 valores (ver layout em ui-operator)
          this.wss.broadcast(JSON.stringify({ t: 'meters', address: p.address, values }));
        }
      }
      return;
    }

    // qualquer outro: repassa como atualização de estado
    this.connected = true;
    this.wss.broadcast(JSON.stringify({ t: 'osc', address: p.address, args: p.args }));
  }

  /** Decodifica o blob de meters do X-Air em dB. Formato (confirmado em hardware):
   *  int32 little-endian = quantidade; depois N × int16 little-endian; dB = valor/256. */
  _decodeMeters(blob) {
    if (!Buffer.isBuffer(blob) || blob.length < 4) return null;
    const count = blob.readInt32LE(0);
    const out = [];
    for (let i = 0; i < count && 4 + i * 2 + 2 <= blob.length; i++) {
      out.push(blob.readInt16LE(4 + i * 2) / 256);
    }
    return out;
  }

  // ---- WebSocket --------------------------------------------------------
  _onWsConnection(conn) {
    conn._id = 'c' + (++this._connSeq); // identidade desta conexão, para a presença
    conn._musician = false;             // vira true quando entra na sala com código
    this._conns.set(conn._id, conn);
    conn.on('message', (str) => {
      let m; try { m = JSON.parse(str); } catch (_) { return; }
      const op = () => conn._role === 'operator'; // ações de cadastro só do operador
      switch (m.t) {
        // --- mesa ---
        case 'hello': this._renew(); this._sendOsc('/xinfo', []); conn.send(JSON.stringify(this._status())); return;
        case 'discover': this._discover(); this._sendOsc('/xinfo', []); return;
        case 'query': this._sendOsc(m.address, []); return;
        case 'osc': {
          // músico: cada comando é autorizado por BUS e por tipo (volume/mute)
          if (conn._musician && !this.room.authorizeOsc(conn._id, m.address)) return;
          this._throttledSend(m.address, m.args || []);
          return;
        }
        // --- sala (operador) ---
        case 'room.hello': conn._role = 'operator'; this._operators.add(conn); conn.send(JSON.stringify(this._roomState())); conn.send(JSON.stringify({ t: 'roster.state', roster: this.room.rosterSnapshot() })); return;
        case 'room.get': conn.send(JSON.stringify(this._roomState())); return;
        case 'room.update': if (op()) this.room.update(m.patch); return;
        case 'room.newcode': if (op()) this.room.newRoomCode(); return;
        case 'room.setcode': if (op()) this.room.setCode(m.code); return;
        case 'room.name': if (op()) this.room.setName(m.fone, m.name); return;
        case 'room.lock': if (op()) this.room.lockFone(m.fone, m.locked); return;
        case 'room.approve': if (op()) this.room.approve(m.id); return;
        case 'room.kick': if (op()) this.room.kick(m.id); return;
        // --- cadastro (operador) ---
        case 'backup.get': if (op()) conn.send(JSON.stringify({ t: 'backup.data', data: this.room.exportBackup() })); return;
        case 'backup.put': if (op()) conn.send(JSON.stringify(Object.assign({ t: 'backup.restored' }, this.room.importBackup(m.data)))); return;
        case 'roster.list': if (op()) conn.send(JSON.stringify({ t: 'roster.state', roster: this.room.rosterSnapshot() })); return;
        case 'roster.add': if (op()) { const r = this.room.addMusician(m.data || {}); conn.send(JSON.stringify({ t: 'roster.code', id: r.id, code: r.code, name: (m.data && m.data.name) || '' })); } return;
        case 'roster.update': if (op()) this.room.updateMusician(m.id, m.patch || {}); return;
        case 'roster.newcode': if (op()) { const r = this.room.renewCode(m.id); if (r.ok) conn.send(JSON.stringify({ t: 'roster.code', id: r.id, code: r.code, renew: true })); } return;
        case 'roster.block': if (op()) this._notifyKicked(this.room.blockMusician(m.id, m.blocked).kicked); return;
        case 'roster.remove': if (op()) this._notifyKicked(this.room.removeMusician(m.id).kicked); return;
        case 'roster.revoke': if (op()) this._notifyKicked(this.room.revokeMusician(m.id).kicked); return;
        // --- sala (músico) ---
        case 'room.join': {
          const r = this.room.join(conn._id, { code: m.code, name: m.name, device: m.device });
          if (r.ok) { conn._musician = true; conn.send(JSON.stringify({ t: 'room.joined', member: r.member, musician: r.musician || null })); }
          else conn.send(JSON.stringify({ t: 'room.denied', reason: r.reason, retryAfter: r.retryAfter }));
          return;
        }
        case 'room.take': conn.send(JSON.stringify(Object.assign({ t: 'room.take.result' }, this.room.take(conn._id, m.fone)))); return;
        case 'room.leave': this.room.leave(conn._id); conn._musician = false; return;
        // --- mix pessoal (músico cadastrado) ---
        case 'mix.save': { const r = this.room.savePreset(conn._id, m.entries || []); conn.send(JSON.stringify({ t: 'mix.saved', ok: r.ok, count: r.count, reason: r.reason })); return; }
        case 'mix.recall': {
          const p = this.room.getPreset(conn._id);
          if (!p) { conn.send(JSON.stringify({ t: 'mix.recalled', ok: false })); return; }
          for (const e of p.entries) if (this.room.authorizeOsc(conn._id, e.address)) this._throttledSend(e.address, e.args || []);
          conn.send(JSON.stringify({ t: 'mix.recalled', ok: true, count: p.entries.length }));
          return;
        }
      }
    });
    conn.on('close', () => { this._conns.delete(conn._id); this._operators.delete(conn); this.room.leave(conn._id); }); // some da sala e solta o fone
    // ao conectar, manda status e tenta garantir assinatura
    conn.send(JSON.stringify(this._status()));
    this._renew();
  }

  _roomState() { return { t: 'room.state', room: this.room.snapshot() }; }

  _status() { return { t: 'status', connected: this.connected, model: this.model, mixer: this.mixerIp, offline: !!this.opts.offline }; }
  _broadcastStatus() { if (this.wss) this.wss.broadcast(JSON.stringify(this._status())); }

  /** Coalescência: no máximo 1 envio por endereço a cada SEND_THROTTLE_MS. */
  _throttledSend(address, args) {
    const now = Date.now();
    const last = this._lastSend.get(address) || 0;
    if (now - last >= SEND_THROTTLE_MS) {
      this._lastSend.set(address, now);
      this._sendOsc(address, args);
      const pend = this._pending.get(address);
      if (pend) { clearTimeout(pend.timer); this._pending.delete(address); }
    } else {
      const existing = this._pending.get(address);
      if (existing) clearTimeout(existing.timer);
      const delay = SEND_THROTTLE_MS - (now - last);
      const timer = setTimeout(() => {
        this._lastSend.set(address, Date.now());
        this._sendOsc(address, this._pending.get(address).args);
        this._pending.delete(address);
      }, delay);
      this._pending.set(address, { args, timer });
    }
  }

  // ---- HTTP estático ----------------------------------------------------
  _serveStatic(req, res) {
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/') urlPath = '/index.html';
    const filePath = path.join(WEBAPP_DIR, path.normalize(urlPath));
    // impede sair da pasta webapp
    if (!filePath.startsWith(WEBAPP_DIR)) { res.writeHead(403); res.end('403'); return; }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        // fallback SPA -> index.html
        fs.readFile(path.join(WEBAPP_DIR, 'index.html'), (e2, idx) => {
          if (e2) { res.writeHead(404); res.end('404'); return; }
          res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end(idx);
        });
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  }

  _localIps() {
    const os = require('os');
    const out = [];
    const ifaces = os.networkInterfaces();
    for (const name of Object.keys(ifaces)) {
      for (const ni of ifaces[name]) if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
    return out.length ? out : ['127.0.0.1'];
  }
}

module.exports = { Bridge };

if (require.main === module) {
  const opts = parseArgs(process.argv);
  const bridge = new Bridge(opts);
  bridge.start().catch((e) => { console.error('[bridge] falhou:', e); process.exit(1); });
  process.on('SIGINT', () => { console.log('\n[bridge] encerrando'); bridge.stop(); process.exit(0); });
}
