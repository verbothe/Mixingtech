'use strict';
/**
 * Sala de monitoração — o "cérebro" que faz o CÓDIGO funcionar de verdade.
 *
 * A sala VIVE na Ponte (este processo Node, no PC do operador, na mesma rede
 * da mesa). É o único lugar que os dois lados enxergam ao mesmo tempo:
 *
 *   celular do operador ─┐
 *                        ├─► PONTE (esta sala) ─► mesa X-Air
 *   celular do músico ───┘
 *
 * Por isso o código mora aqui. O operador abre o "Monitor Pessoal" e a Ponte
 * cria (ou carrega) uma sala com um código IEM-XXXX. O músico, no mesmo Wi-Fi,
 * digita esse código no celular dele e entra — cada um controla o seu fone
 * (uma via auxiliar da mesa). O operador vê, ao vivo, quem entrou.
 *
 * Esta classe NÃO conhece WebSocket: ela trabalha com "ids de conexão"
 * abstratos. Assim dá para testá-la sozinha, sem rede. A ponte.js liga os ids
 * às conexões WS de verdade.
 *
 * Estado PERSISTENTE (sobrevive a reiniciar a Ponte): código e ajustes.
 * Estado VIVO (só enquanto a conexão existe): quem está na sala e em qual fone.
 */

const fs = require('fs');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem O/0/I/1/L — fácil de ditar
function genCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return 'IEM-' + s;
}

/** Quantas vias auxiliares (= fones) o modelo tem. XR18=6, XR16/XR12=4. */
function busesForModel(model) {
  if (!model) return 6;
  const m = String(model).toUpperCase();
  if (m.includes('XR12') || m.includes('XR16') || m.includes('X16') || m.includes('X12')) return 4;
  return 6; // XR18 e desconhecidos
}

class RoomManager {
  /**
   * @param {object} opts
   *   file     caminho do JSON onde o estado persistente é salvo (opcional)
   *   buses    nº de fones (vias aux) — pode mudar depois com setBuses()
   *   onChange callback(snapshot) chamado a cada mudança (a ponte faz broadcast)
   */
  constructor(opts = {}) {
    this.file = opts.file || null;
    this.onChange = typeof opts.onChange === 'function' ? opts.onChange : () => {};
    this.buses = opts.buses || 6;
    this.settings = this._load() || this._fresh();
    this.members = new Map(); // connId -> { id, name, fone, approved, ts }
  }

  _fresh() {
    return {
      code: genCode(),
      autoOpen: true,   // ao entrar, já cai no primeiro fone livre
      approve: false,   // operador precisa liberar antes de controlar
      paused: false,    // sala fechada: ninguém novo entra
      lockedAll: false, // todos os fones travados (operador assumiu)
      names: {},        // nº do fone -> apelido ("Voz", "Guitarra"...)
      locks: {},        // nº do fone -> true quando travado individualmente
    };
  }

  // ---- persistência ----------------------------------------------------
  _load() {
    if (!this.file) return null;
    try {
      const s = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      // mescla com o padrão para tolerar versões antigas do arquivo
      return Object.assign(this._fresh(), s);
    } catch (_) { return null; }
  }
  _save() {
    if (!this.file) return;
    try { fs.writeFileSync(this.file, JSON.stringify(this.settings)); } catch (_) {}
  }
  _emit() { this._save(); this.onChange(this.snapshot()); }

  // ---- ajustes do operador ---------------------------------------------
  /** Muda o nº de fones (quando a Ponte descobre o modelo da mesa). */
  setBuses(n) {
    n = parseInt(n, 10);
    if (!(n > 0) || n === this.buses) return;
    this.buses = n;
    // solta quem estava num fone que não existe mais
    for (const m of this.members.values()) if (m.fone != null && m.fone > n) m.fone = null;
    this._emit();
  }

  /** Aplica um conjunto de ajustes (autoOpen, approve, paused, lockedAll). */
  update(patch) {
    if (!patch || typeof patch !== 'object') return;
    for (const k of ['autoOpen', 'approve', 'paused', 'lockedAll']) {
      if (k in patch) this.settings[k] = !!patch[k];
    }
    this._emit();
  }

  /** Gera um código novo. Expulsa todo mundo (o código antigo não vale mais). */
  newCode() {
    this.settings.code = genCode();
    this.members.clear();
    this._emit();
    return this.settings.code;
  }

  /** Define o código manualmente (operador editou). Normaliza para IEM-XXXX. */
  setCode(raw) {
    const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const body = clean.replace(/^IEM/, '').slice(0, 8);
    if (!body) return this.settings.code;
    this.settings.code = 'IEM-' + body;
    this._emit();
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

  // ---- entrada / presença dos músicos ----------------------------------
  /**
   * Músico tenta entrar com o código.
   * @returns { ok:true, member } | { ok:false, reason:'code'|'paused' }
   */
  join(connId, { code, name } = {}) {
    const given = String(code || '').toUpperCase().replace(/\s/g, '');
    if (given !== this.settings.code.toUpperCase()) return { ok: false, reason: 'code' };
    if (this.settings.paused) return { ok: false, reason: 'paused' };

    let m = this.members.get(connId);
    if (!m) {
      m = { id: connId, name: '', fone: null, approved: !this.settings.approve, ts: Date.now() };
      this.members.set(connId, m);
    }
    if (name) m.name = String(name).trim().slice(0, 24);
    // entrada automática: cai no primeiro fone livre
    if (this.settings.autoOpen && m.fone == null) {
      const free = this._firstFreeFone();
      if (free) m.fone = free;
    }
    this._emit();
    return { ok: true, member: this._publicMember(m) };
  }

  /** Músico escolhe (ou troca) o fone. */
  take(connId, fone) {
    const m = this.members.get(connId);
    if (!m) return { ok: false, reason: 'not-in-room' };
    fone = parseInt(fone, 10);
    if (!(fone >= 1 && fone <= this.buses)) return { ok: false, reason: 'range' };
    const holder = this._holderOf(fone);
    if (holder && holder !== connId) return { ok: false, reason: 'taken' };
    m.fone = fone;
    this._emit();
    return { ok: true, fone };
  }

  /** Músico sai (ou a conexão caiu): solta o fone. */
  leave(connId) {
    if (this.members.delete(connId)) this._emit();
  }

  /** Operador libera um músico pendente. */
  approve(connId) {
    const m = this.members.get(connId);
    if (m && !m.approved) { m.approved = true; this._emit(); }
  }

  /** Operador remove um músico. */
  kick(connId) { this.leave(connId); }

  // ---- consultas internas ----------------------------------------------
  _holderOf(fone) {
    for (const m of this.members.values()) if (m.fone === fone) return m.id;
    return null;
  }
  _firstFreeFone() {
    for (let n = 1; n <= this.buses; n++) if (!this._holderOf(n)) return n;
    return null;
  }

  /** Um músico pode mexer no fone n agora? (não pausado, não travado, aprovado). */
  canControl(connId, fone) {
    if (this.settings.paused || this.settings.lockedAll) return false;
    if (this.settings.locks[fone]) return false;
    const m = this.members.get(connId);
    return !!(m && m.approved && m.fone === fone);
  }

  // ---- fotografia do estado (para a interface) --------------------------
  _publicMember(m) {
    return { id: m.id, name: m.name || '', fone: m.fone, approved: !!m.approved };
  }

  snapshot() {
    const members = [...this.members.values()].map((m) => this._publicMember(m));
    const byFone = new Map();
    for (const m of members) if (m.fone != null) byFone.set(m.fone, m);
    const fones = [];
    for (let n = 1; n <= this.buses; n++) {
      const holder = byFone.get(n) || null;
      fones.push({
        n,
        name: this.settings.names[n] || `Fone ${n}`,
        locked: !!this.settings.locks[n] || !!this.settings.lockedAll,
        member: holder ? { id: holder.id, name: holder.name, approved: holder.approved } : null,
      });
    }
    return {
      code: this.settings.code,
      autoOpen: this.settings.autoOpen,
      approve: this.settings.approve,
      paused: this.settings.paused,
      lockedAll: this.settings.lockedAll,
      buses: this.buses,
      fones,
      members,
    };
  }
}

module.exports = { RoomManager, genCode, busesForModel };
