// room-sim.js — a MESMA sala da Ponte, só que dentro do navegador.
// Serve ao modo DEMO (um aparelho só, sem mesa e sem outros celulares): o
// operador vê o código e alguns músicos de exemplo, e tudo responde igual ao
// ao vivo. A interface não sabe a diferença — fala pelos mesmos eventos 'room'.

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function pick(n) { let s = ''; for (let i = 0; i < n; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]; return s; }
function genCode() { return 'IEM-' + pick(4); }
function genMusicianCode() { const s = pick(6); return s.slice(0, 3) + '-' + s.slice(3); }
function normCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

export class RoomSim {
  /** @param {(msg)=>void} emit  chamado com {t:'room.state'|'room.joined'|...} */
  constructor(emit, { buses = 6, demo = false } = {}) {
    this.emit = emit;
    this.buses = buses;
    this.settings = { code: genCode(), autoOpen: true, approve: false, paused: false, lockedAll: false, names: {}, locks: {} };
    this.members = new Map(); // id -> {id,name,fone,approved,fixed,musicianId}
    this.musicians = new Map(); // id -> {id,name,instrument,bus,code,status,expiresAt,createdAt,lastSeen}
    this.presets = new Map(); // musicianId -> {bus,entries,updatedAt}
    this.history = [];
    this._seq = 0; this._mseq = 0;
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

  _hist(event, id, name) { this.history.unshift({ ts: Date.now(), event, musicianId: id || null, name: name || '', detail: '' }); if (this.history.length > 50) this.history.length = 50; }

  // recebe uma mensagem room.* da interface (mesmo formato do ao vivo)
  handle(msg) {
    switch (msg.t) {
      case 'room.hello': this._state(); this._roster(); return;
      case 'room.get': this._state(); return;
      case 'roster.list': this._roster(); return;
      case 'roster.add': {
        const d = msg.data || {}; const id = 'sm' + (++this._mseq); const code = genMusicianCode();
        let bus = parseInt(d.bus, 10); if (!(bus >= 1 && bus <= this.buses)) bus = null;
        this.musicians.set(id, { id, name: String(d.name || 'Músico').slice(0, 40), instrument: String(d.instrument || '').slice(0, 40), bus, code, status: 'active', expiresAt: d.expiresAt || null, createdAt: Date.now(), lastSeen: null });
        this._hist('create', id, d.name); this.emit({ t: 'roster.code', id, code, name: d.name || '' }); this._roster(); return;
      }
      case 'roster.update': { const m = this.musicians.get(msg.id); if (m) { const p = msg.patch || {}; if ('name' in p) m.name = String(p.name || m.name).slice(0, 40); if ('instrument' in p) m.instrument = String(p.instrument || '').slice(0, 40); if ('bus' in p) { const b = parseInt(p.bus, 10); m.bus = (b >= 1 && b <= this.buses) ? b : null; } this._hist('update', m.id, m.name); } this._roster(); return; }
      case 'roster.newcode': { const m = this.musicians.get(msg.id); if (m) { m.code = genMusicianCode(); this._hist('renew', m.id, m.name); this.emit({ t: 'roster.code', id: m.id, code: m.code, renew: true, name: m.name }); } this._roster(); return; }
      case 'roster.block': { const m = this.musicians.get(msg.id); if (m) { m.status = msg.blocked ? 'blocked' : 'active'; this._hist(msg.blocked ? 'block' : 'unblock', m.id, m.name); if (msg.blocked) this._dropMusician(m.id); } this._roster(); this._state(); return; }
      case 'roster.remove': { const m = this.musicians.get(msg.id); if (m) { this._dropMusician(m.id); this.musicians.delete(m.id); this.presets.delete(m.id); this._hist('remove', m.id, m.name); } this._roster(); this._state(); return; }
      case 'roster.revoke': { const m = this.musicians.get(msg.id); this._dropMusician(msg.id); this._hist('revoke', msg.id, m ? m.name : ''); this._roster(); this._state(); return; }
      case 'mix.save': { const ok = (msg.entries || []).filter((e) => e && this.canControlAddr(e.address)); if (this.me) { const mm = this.members.get(this.me); if (mm && mm.musicianId) this.presets.set(mm.musicianId, { bus: mm.fone, entries: ok, updatedAt: Date.now() }); } this.emit({ t: 'mix.saved', ok: !!(this.me), count: ok.length }); return; }
      case 'mix.recall': { const mm = this.me && this.members.get(this.me); const p = mm && mm.musicianId && this.presets.get(mm.musicianId); this.emit({ t: 'mix.recalled', ok: !!p, count: p ? p.entries.length : 0 }); return; }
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
        const given = normCode(msg.code);
        // 1) código individual (cadastro)
        const mus = [...this.musicians.values()].find((x) => normCode(x.code) === given);
        if (mus) {
          if (mus.status === 'blocked') { this.emit({ t: 'room.denied', reason: 'blocked' }); return; }
          if (mus.expiresAt && Date.now() > mus.expiresAt) { this.emit({ t: 'room.denied', reason: 'expired' }); return; }
          const bus = (mus.bus >= 1 && mus.bus <= this.buses) ? mus.bus : this._firstFree();
          if (!this.me) this.me = 'me' + (++this._seq);
          this.members.set(this.me, { id: this.me, name: mus.name, instrument: mus.instrument, fone: bus, approved: true, fixed: true, musicianId: mus.id });
          mus.lastSeen = Date.now(); this._hist('join', mus.id, mus.name);
          this.emit({ t: 'room.joined', member: { ...this.members.get(this.me) }, musician: { name: mus.name, instrument: mus.instrument, bus } });
          this._state(); this._roster(); return;
        }
        // 2) código da sala (rápido/demo)
        if (given !== normCode(this.settings.code)) { this.emit({ t: 'room.denied', reason: 'code' }); return; }
        if (this.settings.paused) { this.emit({ t: 'room.denied', reason: 'paused' }); return; }
        if (!this.me) this.me = this._add(msg.name || 'Você', null, !this.settings.approve);
        const m = this.members.get(this.me);
        if (msg.name) m.name = String(msg.name).trim().slice(0, 24);
        if (this.settings.autoOpen && m.fone == null) { const f = this._firstFree(); if (f) m.fone = f; }
        this.emit({ t: 'room.joined', member: { ...m }, musician: null });
        this._state(); return;
      }
      case 'room.take': {
        const m = this.me && this.members.get(this.me);
        const f = parseInt(msg.fone, 10);
        if (!m) { this.emit({ t: 'room.take.result', ok: false, reason: 'not-in-room' }); return; }
        if (m.fixed) { this.emit({ t: 'room.take.result', ok: false, reason: 'fixed' }); return; }
        if (!(f >= 1 && f <= this.buses)) { this.emit({ t: 'room.take.result', ok: false, reason: 'range' }); return; }
        const h = this._holderOf(f);
        if (h && h !== this.me) { this.emit({ t: 'room.take.result', ok: false, reason: 'taken' }); return; }
        m.fone = f; this.emit({ t: 'room.take.result', ok: true, fone: f }); this._state(); return;
      }
      case 'room.leave': { if (this.me) { this.members.delete(this.me); this.me = null; } this._state(); return; }
    }
  }

  /** Expulsa o músico "deste" aparelho se ele for o cadastrado afetado. */
  _dropMusician(musicianId) {
    for (const [id, m] of this.members) if (m.musicianId === musicianId) { this.members.delete(id); if (this.me === id) { this.me = null; this.emit({ t: 'room.revoked' }); } }
  }

  canControl(fone) {
    if (this.settings.paused || this.settings.lockedAll) return false;
    if (this.settings.locks[fone]) return false;
    const m = this.me && this.members.get(this.me);
    return !!(m && m.approved && m.fone === fone);
  }
  /** (demo) autoriza um endereço OSC: só volume/mute do bus do músico. */
  canControlAddr(address) {
    const m = this.me && this.members.get(this.me);
    if (!m || m.fone == null) return false;
    return this.canControl(m.fone) && (new RegExp(`/0*${m.fone}/mix/(fader|on|pan|level)$`).test(address) || new RegExp(`/mix/0*${m.fone}/(level|on)$`).test(address));
  }

  _state() { this.emit({ t: 'room.state', room: this.snapshot() }); }
  _roster() { this.emit({ t: 'roster.state', roster: this.rosterSnapshot() }); }
  rosterSnapshot() {
    const online = new Set(); for (const m of this.members.values()) if (m.musicianId) online.add(m.musicianId);
    const musicians = [...this.musicians.values()].map((m) => ({ id: m.id, name: m.name, instrument: m.instrument, bus: m.bus, status: m.status, expiresAt: m.expiresAt, createdAt: m.createdAt, lastSeen: m.lastSeen, online: online.has(m.id), hasPreset: this.presets.has(m.id) }));
    musicians.sort((a, b) => (a.bus || 99) - (b.bus || 99) || a.name.localeCompare(b.name));
    return { buses: this.buses, musicians, history: this.history.slice(0, 50) };
  }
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
