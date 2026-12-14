'use strict';
/**
 * Sala de monitoração + CADASTRO de músicos — o "cérebro" que faz os códigos
 * funcionarem de verdade entre os aparelhos, e agora com acesso INDIVIDUAL.
 *
 * A sala VIVE na Ponte (este processo Node, no PC do operador, na mesma rede
 * da mesa). É o único lugar que os dois lados enxergam ao mesmo tempo:
 *
 *   celular do operador ─┐
 *                        ├─► PONTE (esta sala) ─► mesa X-Air
 *   celular do músico ───┘
 *
 * Dois jeitos de o músico entrar:
 *  1) CÓDIGO INDIVIDUAL (cadastro): cada músico tem nome, instrumento, um BUS
 *     fixo e um código próprio (guardado só como HASH). Ao entrar, cai direto
 *     no fone dele e só mexe nele.
 *  2) CÓDIGO DA SALA (modo rápido/demo): um código único compartilhado, para
 *     testes ou uso casual. Mantido para não quebrar o que já existia.
 *
 * Segurança desta camada (local, sem internet):
 *  - códigos guardados como SHA-256 com sal (nunca em texto puro);
 *  - proteção contra tentativas repetidas (força bruta) por conexão;
 *  - sessões com validade e revogação;
 *  - autorização de CADA comando OSC: só o BUS do músico e só comandos de
 *    volume/mute — nunca Main L/R, outro BUS ou função administrativa.
 *
 * Esta classe NÃO conhece WebSocket: trabalha com "ids de conexão" abstratos,
 * para poder ser testada sozinha. A ponte.js liga os ids às conexões reais.
 *
 * (A conta do OPERADOR por e-mail/senha e o cadastro na nuvem — Supabase — são
 *  uma camada opcional posterior. Aqui, na rede local, o operador é confiável.)
 */

const fs = require('fs');
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem O/0/I/1/L — fácil de ditar
function genCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return 'IEM-' + s;
}
/** Código individual do músico: aleatório (não sequencial), fácil de ditar. */
function genMusicianCode() {
  const b = crypto.randomBytes(6);
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[b[i] % ALPHABET.length];
  return s.slice(0, 3) + '-' + s.slice(3); // ex.: K7M-4QP
}
function normCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function hashCode(code, salt) { return crypto.createHash('sha256').update(salt + ':' + normCode(code)).digest('hex'); }
function newId(p) { return p + crypto.randomBytes(5).toString('hex'); }

/** Quantas vias auxiliares (= fones) o modelo tem. XR18=6, XR16/XR12=4. */
function busesForModel(model) {
  if (!model) return 6;
  const m = String(model).toUpperCase();
  if (m.includes('XR12') || m.includes('XR16') || m.includes('X16') || m.includes('X12')) return 4;
  return 6; // XR18 e desconhecidos
}

const MAX_FAILS = 5;          // tentativas de código antes de travar
const LOCK_MS = 30 * 1000;    // quanto tempo trava após estourar
const HISTORY_MAX = 200;      // eventos guardados no histórico

class RoomManager {
  /**
   * @param {object} opts
   *   file     caminho do JSON onde o estado persistente é salvo (opcional)
   *   buses    nº de fones (vias aux) — pode mudar depois com setBuses()
   *   onChange callback(snapshot) a cada mudança da SALA (broadcast público)
   *   onRoster callback() a cada mudança do CADASTRO (broadcast só p/ operador)
   */
  constructor(opts = {}) {
    this.file = opts.file || null;
    this.onChange = typeof opts.onChange === 'function' ? opts.onChange : () => {};
    this.onRoster = typeof opts.onRoster === 'function' ? opts.onRoster : () => {};
    this.buses = opts.buses || 6;
    this.settings = this._load() || this._fresh();
    this.members = new Map();   // connId -> { id, name, instrument, fone, approved, fixed, musicianId, ts }
    this.sessions = new Map();  // connId -> { musicianId, bus, token, device, createdAt, expiresAt, revokedAt }
    this._fails = new Map();    // connId -> { n, until }
  }

  _fresh() {
    return {
      // modo rápido / demo
      code: genCode(),
      autoOpen: true, approve: false, paused: false, lockedAll: false,
      names: {}, locks: {},
      // cadastro (acesso individual)
      musicians: {},  // id -> { id, name, instrument, bus, codeHash, salt, status, expiresAt, createdAt, lastSeen }
      presets: {},    // musicianId -> { bus, entries:[{address,args}], updatedAt }
      history: [],    // [{ ts, event, musicianId, name, detail }]
    };
  }

  // ---- persistência ----------------------------------------------------
  _load() {
    if (!this.file) return null;
    try { return Object.assign(this._fresh(), JSON.parse(fs.readFileSync(this.file, 'utf8'))); }
    catch (_) { return null; }
  }
  _save() { if (this.file) { try { fs.writeFileSync(this.file, JSON.stringify(this.settings)); } catch (_) {} } }
  _emit() { this._save(); this.onChange(this.snapshot()); }
  _emitRoster() { this._save(); this.onRoster(this.rosterSnapshot()); }

  _history(event, musicianId, name, detail) {
    this.settings.history.unshift({ ts: Date.now(), event, musicianId: musicianId || null, name: name || '', detail: detail || '' });
    if (this.settings.history.length > HISTORY_MAX) this.settings.history.length = HISTORY_MAX;
  }

  // ---- ajustes da sala (modo rápido) -----------------------------------
  setBuses(n) {
    n = parseInt(n, 10);
    if (!(n > 0) || n === this.buses) return;
    this.buses = n;
    for (const m of this.members.values()) if (m.fone != null && m.fone > n) m.fone = null;
    this._emit();
  }
  update(patch) {
    if (!patch || typeof patch !== 'object') return;
    for (const k of ['autoOpen', 'approve', 'paused', 'lockedAll']) if (k in patch) this.settings[k] = !!patch[k];
    this._emit();
  }
  newRoomCode() { this.settings.code = genCode(); this._emit(); return this.settings.code; }
  setCode(raw) {
    const body = normCode(raw).replace(/^IEM/, '').slice(0, 8);
    if (body) { this.settings.code = 'IEM-' + body; this._emit(); }
    return this.settings.code;
  }
  setName(fone, name) {
    fone = parseInt(fone, 10);
    if (!(fone >= 1 && fone <= this.buses)) return;
    name = String(name || '').trim().slice(0, 24);
    if (name) this.settings.names[fone] = name; else delete this.settings.names[fone];
    this._emit();
  }
  lockFone(fone, locked) {
    fone = parseInt(fone, 10);
    if (!(fone >= 1 && fone <= this.buses)) return;
    if (locked) this.settings.locks[fone] = true; else delete this.settings.locks[fone];
    this._emit();
  }

  // ---- CADASTRO de músicos (operador) ----------------------------------
  /** Cria um músico e devolve o código em texto UMA vez (depois só o hash). */
  addMusician({ name, instrument, bus, expiresAt } = {}) {
    const id = newId('m');
    const code = genMusicianCode();
    const salt = crypto.randomBytes(8).toString('hex');
    bus = parseInt(bus, 10); if (!(bus >= 1 && bus <= this.buses)) bus = null;
    this.settings.musicians[id] = {
      id, name: String(name || '').trim().slice(0, 40) || 'Músico',
      instrument: String(instrument || '').trim().slice(0, 40),
      bus, codeHash: hashCode(code, salt), salt,
      status: 'active', expiresAt: expiresAt || null, createdAt: Date.now(), lastSeen: null,
    };
    this._history('create', id, this.settings.musicians[id].name, instrument || '');
    this._emitRoster();
    return { id, code };
  }
  updateMusician(id, patch = {}) {
    const m = this.settings.musicians[id]; if (!m) return { ok: false };
    if ('name' in patch) m.name = String(patch.name || '').trim().slice(0, 40) || m.name;
    if ('instrument' in patch) m.instrument = String(patch.instrument || '').trim().slice(0, 40);
    if ('bus' in patch) { const b = parseInt(patch.bus, 10); m.bus = (b >= 1 && b <= this.buses) ? b : null; }
    if ('expiresAt' in patch) m.expiresAt = patch.expiresAt || null;
    this._history('update', id, m.name);
    this._emitRoster();
    return { ok: true };
  }
  /** Gera um código novo para o músico; devolve em texto UMA vez. */
  renewCode(id) {
    const m = this.settings.musicians[id]; if (!m) return { ok: false };
    const code = genMusicianCode();
    m.salt = crypto.randomBytes(8).toString('hex');
    m.codeHash = hashCode(code, m.salt);
    this._history('renew', id, m.name);
    this._emitRoster();
    return { ok: true, id, code };
  }
  blockMusician(id, blocked) {
    const m = this.settings.musicians[id]; if (!m) return { ok: false, kicked: [] };
    m.status = blocked ? 'blocked' : 'active';
    this._history(blocked ? 'block' : 'unblock', id, m.name);
    const kicked = blocked ? this._dropSessionsOf(id) : [];
    this._emitRoster();
    if (kicked.length) this._emit();
    return { ok: true, kicked };
  }
  removeMusician(id) {
    const m = this.settings.musicians[id]; if (!m) return { ok: false, kicked: [] };
    const kicked = this._dropSessionsOf(id);
    delete this.settings.musicians[id];
    delete this.settings.presets[id];
    this._history('remove', id, m.name);
    this._emitRoster();
    if (kicked.length) this._emit();
    return { ok: true, kicked };
  }
  /** Revoga as sessões ativas do músico (ele sai, mas o cadastro fica). */
  revokeMusician(id) {
    const kicked = this._dropSessionsOf(id);
    const m = this.settings.musicians[id];
    this._history('revoke', id, m ? m.name : '');
    this._emitRoster();
    if (kicked.length) this._emit();
    return { ok: true, kicked };
  }
  /** Tira o músico das conexões ativas; devolve os connIds afetados. */
  _dropSessionsOf(musicianId) {
    const kicked = [];
    for (const [connId, s] of this.sessions) if (s.musicianId === musicianId) { s.revokedAt = Date.now(); kicked.push(connId); }
    for (const connId of kicked) { this.sessions.delete(connId); this.members.delete(connId); }
    return kicked;
  }

  // ---- entrada do músico ----------------------------------------------
  _locked(connId) {
    const f = this._fails.get(connId);
    if (f && f.until > Date.now()) return Math.ceil((f.until - Date.now()) / 1000);
    return 0;
  }
  _fail(connId) {
    const f = this._fails.get(connId) || { n: 0, until: 0 };
    f.n += 1;
    if (f.n >= MAX_FAILS) { f.until = Date.now() + LOCK_MS; f.n = 0; }
    this._fails.set(connId, f);
  }
  _clearFails(connId) { this._fails.delete(connId); }

  /**
   * Músico entra com um código (individual OU da sala).
   * @returns { ok:true, member, musician? } | { ok:false, reason, retryAfter? }
   *   reason: 'locked' | 'blocked' | 'expired' | 'paused' | 'code'
   */
  join(connId, { code, name, device } = {}) {
    const wait = this._locked(connId);
    if (wait) return { ok: false, reason: 'locked', retryAfter: wait };
    const given = normCode(code);

    // 1) código INDIVIDUAL (cadastro)
    const mus = this._findMusicianByCode(given);
    if (mus) {
      if (mus.status === 'blocked') return { ok: false, reason: 'blocked' };
      if (mus.expiresAt && Date.now() > mus.expiresAt) return { ok: false, reason: 'expired' };
      this._clearFails(connId);
      const bus = (mus.bus >= 1 && mus.bus <= this.buses) ? mus.bus : this._firstFreeFone();
      const member = { id: connId, name: mus.name, instrument: mus.instrument, fone: bus, approved: true, fixed: true, musicianId: mus.id, ts: Date.now() };
      this.members.set(connId, member);
      const token = crypto.randomBytes(16).toString('hex');
      this.sessions.set(connId, { musicianId: mus.id, bus, token, device: String(device || '').slice(0, 40), createdAt: Date.now(), expiresAt: mus.expiresAt || null, revokedAt: null });
      mus.lastSeen = Date.now();
      this._history('join', mus.id, mus.name, device || '');
      this._emit(); this._emitRoster();
      return { ok: true, member: this._publicMember(member), musician: { name: mus.name, instrument: mus.instrument, bus } };
    }

    // 2) código da SALA (modo rápido / demo)
    if (given === normCode(this.settings.code)) {
      if (this.settings.paused) return { ok: false, reason: 'paused' };
      this._clearFails(connId);
      let m = this.members.get(connId);
      if (!m) { m = { id: connId, name: '', instrument: '', fone: null, approved: !this.settings.approve, fixed: false, musicianId: null, ts: Date.now() }; this.members.set(connId, m); }
      if (name) m.name = String(name).trim().slice(0, 24);
      if (this.settings.autoOpen && m.fone == null) { const free = this._firstFreeFone(); if (free) m.fone = free; }
      this._emit();
      return { ok: true, member: this._publicMember(m) };
    }

    // nada bateu: conta como tentativa (força bruta)
    this._fail(connId);
    const wait2 = this._locked(connId);
    return wait2 ? { ok: false, reason: 'locked', retryAfter: wait2 } : { ok: false, reason: 'code' };
  }

  _findMusicianByCode(given) {
    for (const m of Object.values(this.settings.musicians)) {
      if (m.codeHash && m.codeHash === hashCode(given, m.salt)) return m;
    }
    return null;
  }

  take(connId, fone) {
    const m = this.members.get(connId);
    if (!m) return { ok: false, reason: 'not-in-room' };
    if (m.fixed) return { ok: false, reason: 'fixed' }; // músico cadastrado não troca de fone
    fone = parseInt(fone, 10);
    if (!(fone >= 1 && fone <= this.buses)) return { ok: false, reason: 'range' };
    const holder = this._holderOf(fone);
    if (holder && holder !== connId) return { ok: false, reason: 'taken' };
    m.fone = fone;
    this._emit();
    return { ok: true, fone };
  }

  leave(connId) {
    const had = this.members.delete(connId);
    this.sessions.delete(connId);
    if (had) this._emit();
  }

  approve(connId) { const m = this.members.get(connId); if (m && !m.approved) { m.approved = true; this._emit(); } }
  kick(connId) { this.leave(connId); }

  // ---- autorização ------------------------------------------------------
  _holderOf(fone) { for (const m of this.members.values()) if (m.fone === fone) return m.id; return null; }
  _firstFreeFone() { for (let n = 1; n <= this.buses; n++) if (!this._holderOf(n)) return n; return null; }

  /** (compat) o músico pode mexer NESTE fone agora? */
  canControl(connId, fone) {
    if (this.settings.paused || this.settings.lockedAll) return false;
    if (this.settings.locks[fone]) return false;
    const m = this.members.get(connId);
    return !!(m && m.approved && m.fone === fone);
  }

  /** Autoriza (ou não) UM comando OSC do músico: só volume/mute do BUS dele. */
  authorizeOsc(connId, address) {
    const m = this.members.get(connId);
    if (!m || !m.approved || m.fone == null) return false;
    if (this.settings.paused || this.settings.lockedAll || this.settings.locks[m.fone]) return false;
    const bus = m.fone;
    const allow = [
      new RegExp(`^/bus/0*${bus}/mix/(fader|on|pan)$`),      // próprio retorno: volume, mute, pan
      new RegExp(`^/ch/\\d+/mix/0*${bus}/(level|on|pan)$`),  // canais no mix dele
      new RegExp(`^/rtn/\\d+/mix/0*${bus}/(level|on)$`),     // retornos/efeitos no mix dele
      new RegExp(`^/aux/mix/0*${bus}/(level|on)$`),          // entrada aux no mix dele
    ];
    return allow.some((re) => re.test(address));
  }

  // ---- presets de mix (salvar/recuperar) -------------------------------
  savePreset(connId, entries) {
    const m = this.members.get(connId);
    if (!m || !m.musicianId) return { ok: false, reason: 'no-musician' };
    const ok = (entries || []).filter((e) => e && this.authorizeOsc(connId, e.address)).slice(0, 200);
    this.settings.presets[m.musicianId] = { bus: m.fone, entries: ok, updatedAt: Date.now() };
    this._emitRoster(); // o operador fica sabendo (e guarda a cópia na conta dele)
    return { ok: true, count: ok.length };
  }

  // ---- cópia na conta do operador (músicos + mixes) -----------------------
  exportBackup() {
    const { musicians, presets, names } = this.settings;
    return JSON.parse(JSON.stringify({ musicians, presets, names }));
  }
  /** Traz de volta só o que falta aqui (ou mix mais nova). O recall reautoriza cada endereço. */
  importBackup(b) {
    if (!b || typeof b !== 'object') return { ok: false, count: 0 };
    let n = 0;
    for (const [id, m] of Object.entries(b.musicians || {})) {
      if (!this.settings.musicians[id] && m && m.id === id && typeof m.name === 'string' && m.codeHash && m.salt) { this.settings.musicians[id] = m; n++; }
    }
    for (const [id, p] of Object.entries(b.presets || {})) {
      const cur = this.settings.presets[id];
      if (this.settings.musicians[id] && p && Array.isArray(p.entries) && (!cur || (p.updatedAt || 0) > (cur.updatedAt || 0))) {
        this.settings.presets[id] = { bus: p.bus, entries: p.entries.slice(0, 200), updatedAt: p.updatedAt || Date.now() }; n++;
      }
    }
    for (const [k, v] of Object.entries(b.names || {})) if (!(k in this.settings.names) && typeof v === 'string') this.settings.names[k] = v.slice(0, 40);
    if (n) this._emitRoster();
    return { ok: true, count: n };
  }
  getPreset(connId) {
    const m = this.members.get(connId);
    if (!m || !m.musicianId) return null;
    return this.settings.presets[m.musicianId] || null;
  }

  // ---- fotografias ------------------------------------------------------
  _publicMember(m) {
    return { id: m.id, name: m.name || '', instrument: m.instrument || '', fone: m.fone, approved: !!m.approved, fixed: !!m.fixed, musicianId: m.musicianId || null };
  }

  /** Estado PÚBLICO da sala (vai para todos os aparelhos). Sem códigos/hashes. */
  snapshot() {
    const members = [...this.members.values()].map((m) => this._publicMember(m));
    const byFone = new Map();
    for (const m of members) if (m.fone != null) byFone.set(m.fone, m);
    const fones = [];
    for (let n = 1; n <= this.buses; n++) {
      const h = byFone.get(n) || null;
      fones.push({
        n, name: this.settings.names[n] || `Fone ${n}`,
        locked: !!this.settings.locks[n] || !!this.settings.lockedAll,
        member: h ? { id: h.id, name: h.name, approved: h.approved } : null,
      });
    }
    return {
      code: this.settings.code, autoOpen: this.settings.autoOpen, approve: this.settings.approve,
      paused: this.settings.paused, lockedAll: this.settings.lockedAll, buses: this.buses, fones, members,
    };
  }

  /** Estado do CADASTRO (só para o operador). Nunca inclui código/hash. */
  rosterSnapshot() {
    const online = new Set();
    for (const s of this.sessions.values()) if (!s.revokedAt) online.add(s.musicianId);
    const musicians = Object.values(this.settings.musicians).map((m) => ({
      id: m.id, name: m.name, instrument: m.instrument, bus: m.bus,
      status: m.status, expiresAt: m.expiresAt, createdAt: m.createdAt, lastSeen: m.lastSeen,
      online: online.has(m.id), hasPreset: !!this.settings.presets[m.id],
    }));
    musicians.sort((a, b) => (a.bus || 99) - (b.bus || 99) || a.name.localeCompare(b.name));
    return { buses: this.buses, musicians, history: this.settings.history.slice(0, 50) };
  }
}

module.exports = { RoomManager, genCode, genMusicianCode, busesForModel, hashCode, normCode };
