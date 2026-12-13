// room-sim.js — a MESMA sala da Ponte, só que dentro do navegador.
// Serve ao modo DEMO (um aparelho só, sem mesa e sem outros celulares): o
// operador vê o código e alguns músicos de exemplo, e tudo responde igual ao
// ao vivo. A interface não sabe a diferença — fala pelos mesmos eventos 'room'.

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return 'IEM-' + s;
}

export class RoomSim {
  /** @param {(msg)=>void} emit  chamado com {t:'room.state'|'room.joined'|...} */
  constructor(emit, { buses = 6, demo = false } = {}) {
    this.emit = emit;
    this.buses = buses;
    this.settings = { code: genCode(), autoOpen: true, approve: false, paused: false, lockedAll: false, names: {}, locks: {} };
    this.members = new Map(); // id -> {id,name,fone,approved}
    this._seq = 0;
    this.me = null; // id do músico "deste" aparelho (quando entra no demo)
    if (demo) {
      // dois músicos de exemplo para a tela do operador não ficar vazia
      this._add('Voz', 1, true);
      this._add('Guitarra', 2, true);
    }
  }

  _add(name, fone, approved) {
    const id = 'sim' + (++this._seq);
    this.members.set(id, { id, name, fone, approved });
    return id;
  }
  _holderOf(f) { for (const m of this.members.values()) if (m.fone === f) return m.id; return null; }
  _firstFree() { for (let n = 1; n <= this.buses; n++) if (!this._holderOf(n)) return n; return null; }

  // recebe uma mensagem room.* da interface (mesmo formato do ao vivo)
  handle(msg) {
    switch (msg.t) {
      case 'room.hello':
      case 'room.get': this._state(); return;
      case 'room.update': {
        for (const k of ['autoOpen', 'approve', 'paused', 'lockedAll']) if (k in (msg.patch || {})) this.settings[k] = !!msg.patch[k];
        this._state(); return;
      }
      case 'room.newcode': this.settings.code = genCode(); this.members.clear(); this.me = null; this._state(); return;
      case 'room.setcode': {
        const body = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^IEM/, '').slice(0, 8);
        if (body) this.settings.code = 'IEM-' + body; this._state(); return;
      }
      case 'room.name': {
        const f = parseInt(msg.fone, 10); const nm = String(msg.name || '').trim().slice(0, 24);
        if (f >= 1 && f <= this.buses) { if (nm) this.settings.names[f] = nm; else delete this.settings.names[f]; }
        this._state(); return;
      }
      case 'room.lock': {
        const f = parseInt(msg.fone, 10);
        if (f >= 1 && f <= this.buses) { if (msg.locked) this.settings.locks[f] = true; else delete this.settings.locks[f]; }
        this._state(); return;
      }
      case 'room.approve': { const m = this.members.get(msg.id); if (m) m.approved = true; this._state(); return; }
      case 'room.kick': { this.members.delete(msg.id); if (this.me === msg.id) this.me = null; this._state(); return; }
      case 'room.join': {
        const given = String(msg.code || '').toUpperCase().replace(/\s/g, '');
        if (given !== this.settings.code.toUpperCase()) { this.emit({ t: 'room.denied', reason: 'code' }); return; }
        if (this.settings.paused) { this.emit({ t: 'room.denied', reason: 'paused' }); return; }
        if (!this.me) this.me = this._add(msg.name || 'Você', null, !this.settings.approve);
        const m = this.members.get(this.me);
        if (msg.name) m.name = String(msg.name).trim().slice(0, 24);
        if (this.settings.autoOpen && m.fone == null) { const f = this._firstFree(); if (f) m.fone = f; }
        this.emit({ t: 'room.joined', member: { ...m } });
        this._state(); return;
      }
      case 'room.take': {
        const m = this.me && this.members.get(this.me);
        const f = parseInt(msg.fone, 10);
        if (!m) { this.emit({ t: 'room.take.result', ok: false, reason: 'not-in-room' }); return; }
        if (!(f >= 1 && f <= this.buses)) { this.emit({ t: 'room.take.result', ok: false, reason: 'range' }); return; }
        const h = this._holderOf(f);
        if (h && h !== this.me) { this.emit({ t: 'room.take.result', ok: false, reason: 'taken' }); return; }
        m.fone = f; this.emit({ t: 'room.take.result', ok: true, fone: f }); this._state(); return;
      }
      case 'room.leave': { if (this.me) { this.members.delete(this.me); this.me = null; } this._state(); return; }
    }
  }

  canControl(fone) {
    if (this.settings.paused || this.settings.lockedAll) return false;
    if (this.settings.locks[fone]) return false;
    const m = this.me && this.members.get(this.me);
    return !!(m && m.approved && m.fone === fone);
  }

  _state() { this.emit({ t: 'room.state', room: this.snapshot() }); }
  snapshot() {
    const members = [...this.members.values()].map((m) => ({ id: m.id, name: m.name || '', fone: m.fone, approved: !!m.approved }));
    const byFone = new Map(); for (const m of members) if (m.fone != null) byFone.set(m.fone, m);
    const fones = [];
    for (let n = 1; n <= this.buses; n++) {
      const h = byFone.get(n) || null;
      fones.push({ n, name: this.settings.names[n] || `Fone ${n}`, locked: !!this.settings.locks[n] || !!this.settings.lockedAll, member: h ? { id: h.id, name: h.name, approved: h.approved } : null });
    }
    return { code: this.settings.code, autoOpen: this.settings.autoOpen, approve: this.settings.approve, paused: this.settings.paused, lockedAll: this.settings.lockedAll, buses: this.buses, fones, members, me: this.me };
  }
}
