'use strict';
/**
 * Servidor WebSocket mínimo (RFC 6455), sem dependências externas.
 *
 * Cobre o necessário para o nosso caso: handshake de upgrade, frames de texto
 * (JSON), ping/pong e close. Mensagens do cliente vêm mascaradas (regra do
 * protocolo); as do servidor vão sem máscara.
 *
 * Não implementa extensões (permessage-deflate) nem frames binários grandes —
 * nossas mensagens são JSON curtos. Fragmentação é tratada de forma básica.
 */

const crypto = require('crypto');
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function acceptKey(key) {
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

/** Codifica um frame de texto do servidor (sem máscara). */
function encodeTextFrame(str) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81; header[1] = 126; header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = 127;
    header.writeUInt32BE(Math.floor(len / 2 ** 32), 2);
    header.writeUInt32BE(len >>> 0, 6);
  }
  return Buffer.concat([header, payload]);
}

function encodeCloseFrame() { return Buffer.from([0x88, 0x00]); }
function encodePong(payload) {
  const p = payload || Buffer.alloc(0);
  return Buffer.concat([Buffer.from([0x8a, p.length]), p]);
}

class WsConnection {
  constructor(socket) {
    this.socket = socket;
    this.handlers = { message: [], close: [] };
    this._buf = Buffer.alloc(0);
    this._fragOpcode = null;
    this._fragParts = [];
    this.alive = true;
    socket.on('data', (d) => this._onData(d));
    socket.on('close', () => this._fireClose());
    socket.on('error', () => this._fireClose());
  }

  on(ev, cb) { if (this.handlers[ev]) this.handlers[ev].push(cb); return this; }
  _fire(ev, arg) { for (const cb of this.handlers[ev] || []) { try { cb(arg); } catch (_) {} } }

  _fireClose() {
    if (!this.alive) return;
    this.alive = false;
    this._fire('close');
  }

  send(str) {
    if (!this.alive) return;
    try { this.socket.write(encodeTextFrame(str)); } catch (_) {}
  }

  close() {
    if (!this.alive) return;
    try { this.socket.write(encodeCloseFrame()); } catch (_) {}
    try { this.socket.end(); } catch (_) {}
    this._fireClose();
  }

  _onData(chunk) {
    this._buf = Buffer.concat([this._buf, chunk]);
    // processa quantos frames couberem no buffer
    while (true) {
      const frame = this._tryReadFrame();
      if (!frame) break;
      this._handleFrame(frame);
    }
  }

  _tryReadFrame() {
    const b = this._buf;
    if (b.length < 2) return null;
    const fin = (b[0] & 0x80) !== 0;
    const opcode = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let offset = 2;
    if (len === 126) { if (b.length < 4) return null; len = b.readUInt16BE(2); offset = 4; }
    else if (len === 127) { if (b.length < 10) return null; len = Number(b.readBigUInt64BE(2)); offset = 10; }
    let mask = null;
    if (masked) { if (b.length < offset + 4) return null; mask = b.slice(offset, offset + 4); offset += 4; }
    if (b.length < offset + len) return null;
    let payload = b.slice(offset, offset + len);
    if (masked) {
      const out = Buffer.alloc(len);
      for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3];
      payload = out;
    }
    this._buf = b.slice(offset + len);
    return { fin, opcode, payload };
  }

  _handleFrame(frame) {
    const { fin, opcode, payload } = frame;
    if (opcode === 0x8) { this.close(); return; } // close
    if (opcode === 0x9) { try { this.socket.write(encodePong(payload)); } catch (_) {} return; } // ping
    if (opcode === 0xa) { return; } // pong

    if (opcode === 0x0) {
      // continuação
      this._fragParts.push(payload);
      if (fin) {
        const full = Buffer.concat(this._fragParts);
        const op = this._fragOpcode; this._fragParts = []; this._fragOpcode = null;
        if (op === 0x1) this._fire('message', full.toString('utf8'));
      }
      return;
    }

    if (opcode === 0x1 || opcode === 0x2) {
      if (fin) {
        if (opcode === 0x1) this._fire('message', payload.toString('utf8'));
      } else {
        this._fragOpcode = opcode;
        this._fragParts = [payload];
      }
    }
  }
}

/**
 * Anexa o tratamento de WebSocket a um servidor HTTP já existente.
 * @param {http.Server} server
 * @param {(conn:WsConnection, req)=>void} onConnection
 */
function attach(server, onConnection) {
  const connections = new Set();
  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key || (req.headers['upgrade'] || '').toLowerCase() !== 'websocket') {
      socket.destroy(); return;
    }
    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey(key)}`,
      '\r\n',
    ];
    socket.write(headers.join('\r\n'));
    const conn = new WsConnection(socket);
    connections.add(conn);
    conn.on('close', () => connections.delete(conn));
    try { onConnection(conn, req); } catch (e) { /* ignora */ }
  });
  return {
    broadcast(str) { for (const c of connections) c.send(str); },
    get size() { return connections.size; },
    connections,
  };
}

module.exports = { attach, WsConnection, acceptKey, encodeTextFrame };
