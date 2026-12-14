// eq-view.js — gráfico de EQ em canvas com RTA (espectro) ao fundo e bandas
// arrastáveis. Arrastar um ponto muda frequência (x) e ganho (y) da banda.

import { el, clamp, SETTINGS } from './widgets.js';
import { eqFreqHz, hzToEqFreq, eqGainDb, dbToEqGain, hpfHz } from './maps.js';
import { channelEqDb, isCutType } from './dsp.js';

const FMIN = 20, FMAX = 20000, DBSPAN = 18; // eixo -18..+18 dB

export class EqView {
  constructor({ state, source }) {
    this.state = state; this.source = source;
    this.ch = 1;
    // alvo do EQ: canal (4 bandas, com low-cut) por padrão
    this.prefix = '/ch/01'; this.nBands = 4; this.hasHp = true;
    this.rta = null;
    this.canvas = el('canvas', { class: 'eq-canvas' });
    this.ctx = this.canvas.getContext('2d');
    this.el = el('div', { class: 'eq-view' }, [this.canvas]);
    this.dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    this._drag = null;
    this.sel = null;        // banda destacada (número ou 'hp')
    this.onSelect = null;   // avisa a tela quando um ponto é tocado
    this._bind();
    const ro = new ResizeObserver(() => this._resize());
    ro.observe(this.el);
    requestAnimationFrame(() => this._resize());
  }

  setChannel(c) {
    this.ch = c;
    this.prefix = `/ch/${String(c).padStart(2, '0')}`; this.nBands = 4; this.hasHp = true;
    this.draw();
  }
  /** Aponta o EQ para outro alvo (ex.: master /lr com 6 bandas, sem low-cut). */
  setTarget({ prefix, nBands, hasHp }) {
    this.prefix = prefix; this.nBands = nBands; this.hasHp = !!hasHp;
    this.draw();
  }
  setRta(rta) { this.rta = rta; }

  markFeedback(hz) { this.feedbackHz = hz; this._fbUntil = Date.now() + 6000; this.draw(); }

  /** Pico mais saliente do RTA (provável microfonia). Retorna {hz,strength} ou null. */
  findPeak() {
    if (!this.rta || !this.rta.values || !this.rta.freqs) return null;
    const v = this.rta.values, f = this.rta.freqs, n = v.length;
    if (n < 5) return null;
    const mean = v.reduce((a, b) => a + b, 0) / n;
    let best = -1, bestScore = 0;
    for (let i = 2; i < n - 2; i++) {
      const local = (v[i - 2] + v[i - 1] + v[i + 1] + v[i + 2]) / 4;
      const score = v[i] - local;
      if (v[i] > mean + 0.08 && score > bestScore) { bestScore = score; best = i; }
    }
    return best < 0 ? null : { hz: f[best], strength: bestScore };
  }

  _resize() {
    const r = this.el.getBoundingClientRect();
    this.W = Math.max(60, r.width); this.H = Math.max(60, r.height || 220); // segue a caixa (no celular ela é pequena)
    this.canvas.width = this.W * this.dpr; this.canvas.height = this.H * this.dpr;
    this.canvas.style.width = this.W + 'px'; this.canvas.style.height = this.H + 'px';
    this.draw();
  }

  // --- mapeamentos tela <-> valor ---
  _x(freqHz) { return (Math.log(freqHz / FMIN) / Math.log(FMAX / FMIN)) * this.W; }
  _freqAtX(x) { return FMIN * Math.pow(FMAX / FMIN, clamp(x / this.W)); }
  _y(db) { return this.H / 2 - (db / DBSPAN) * (this.H / 2); }
  _dbAtY(y) { return clamp((this.H / 2 - y) / (this.H / 2) * DBSPAN, -DBSPAN, DBSPAN); }

  /** Pontos arrastáveis: bandas (corte fica na linha do 0 dB) e o low cut do pré-amp, embaixo. */
  _handles() {
    const ch = this._chObj(), hs = [];
    ch.bands.forEach((b, i) => hs.push({ id: i + 1, x: this._x(eqFreqHz(b.f)), y: this._y(isCutType(Math.round(b.type)) ? 0 : eqGainDb(b.g)) }));
    if (this.hasHp) hs.push({ id: 'hp', x: Math.max(9, this._x(hpfHz(ch.hpf))), y: this._y(-DBSPAN * 0.8) });
    return hs;
  }
  _bind() {
    const handleAt = (x, y) => {
      let best = 0, bd = 24;
      for (const h of this._handles()) { const d = Math.hypot(x - h.x, y - h.y); if (d < bd) { bd = d; best = h.id; } }
      return best;
    };
    const pos = (e) => {
      const r = this.canvas.getBoundingClientRect();
      const p = e.touches ? e.touches[0] : e;
      return { x: p.clientX - r.left, y: p.clientY - r.top };
    };
    const onDown = (e) => {
      const { x, y } = pos(e);
      const b = handleAt(x, y);
      if (b) { e.preventDefault(); this._drag = b; this.sel = b; if (this.onSelect) this.onSelect(b); this.draw(); }
    };
    const onMove = (e) => {
      if (!this._drag) return;
      e.preventDefault();
      const { x, y } = pos(e);
      const b = this._drag;
      if (b === 'hp') { // low cut: só a frequência (20..400 Hz)
        const hz = Math.min(400, Math.max(20, this._freqAtX(x)));
        this.source.send(`${this.prefix}/preamp/hpf`, [{ f: clamp(Math.log(hz / 20) / Math.log(20)) }]);
        return;
      }
      const f = clamp(hzToEqFreq(this._freqAtX(x)));
      this.source.send(`${this.prefix}/eq/${b}/f`, [{ f }]);
      const type = Math.round(this.state.get(`${this.prefix}/eq/${b}/type`, 2));
      if (!isCutType(type)) this.source.send(`${this.prefix}/eq/${b}/g`, [{ f: clamp(dbToEqGain(this._dbAtY(y))) }]);
    };
    const onUp = () => { this._drag = null; };
    this.canvas.addEventListener('mousedown', onDown);
    this.canvas.addEventListener('touchstart', onDown, { passive: false });
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchend', onUp);
  }

  draw() {
    const ctx = this.ctx, dpr = this.dpr;
    if (!this.W) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, this.W, this.H);
    // fundo
    ctx.fillStyle = '#0b0f14'; ctx.fillRect(0, 0, this.W, this.H);

    // RTA ao fundo (on/estilo/cor conforme preferências)
    if (SETTINGS.rta && this.rta && this.rta.values) {
      const vals = this.rta.values, freqs = this.rta.freqs;
      const col = SETTINGS.rtaColor || '#2f9bff';
      const yOf = (i) => this.H - clamp(vals[i], 0, 1) * this.H * 0.95;
      if (SETTINGS.rtaStyle === 'bars') {
        ctx.fillStyle = this._rgba(col, 0.5);
        const bw = Math.max(1, this.W / vals.length - 1);
        for (let i = 0; i < vals.length; i++) { const y = yOf(i); ctx.fillRect(this._x(freqs[i]) - bw / 2, y, bw, this.H - y); }
      } else if (SETTINGS.rtaStyle === 'line') {
        ctx.strokeStyle = this._rgba(col, 0.9); ctx.lineWidth = 1.5; ctx.beginPath();
        for (let i = 0; i < vals.length; i++) { const x = this._x(freqs[i]); const y = yOf(i); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.stroke();
      } else { // area
        ctx.fillStyle = this._rgba(col, 0.22);
        ctx.beginPath(); ctx.moveTo(0, this.H);
        for (let i = 0; i < vals.length; i++) ctx.lineTo(this._x(freqs[i]), yOf(i));
        ctx.lineTo(this.W, this.H); ctx.closePath(); ctx.fill();
      }
    }

    // grade dB
    ctx.strokeStyle = 'rgba(148,163,184,0.15)'; ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(148,163,184,0.6)'; ctx.font = '10px system-ui';
    for (const db of [-15, -10, -5, 0, 5, 10, 15]) {
      const y = this._y(db);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.W, y); ctx.stroke();
      if (db === 0) { ctx.strokeStyle = 'rgba(148,163,184,0.35)'; ctx.stroke(); ctx.strokeStyle = 'rgba(148,163,184,0.15)'; }
      ctx.fillText((db > 0 ? '+' : '') + db, 2, y - 2);
    }
    // grade de frequência
    for (const hz of [100, 1000, 10000]) {
      const x = this._x(hz);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.H); ctx.stroke();
      ctx.fillText(hz >= 1000 ? hz / 1000 + 'k' : hz + '', x + 2, this.H - 3);
    }

    // curva de EQ
    const ch = this._chObj();
    ctx.strokeStyle = ch.eqOn ? '#f8fafc' : 'rgba(148,163,184,0.4)';
    ctx.lineWidth = 2; ctx.beginPath();
    for (let px = 0; px <= this.W; px += 2) {
      const f = this._freqAtX(px);
      const y = this._y(clamp(channelEqDb(ch, f), -DBSPAN, DBSPAN));
      px === 0 ? ctx.moveTo(px, y) : ctx.lineTo(px, y);
    }
    ctx.stroke();

    // pontos das bandas (até 6 cores, para o master) + low cut (cinza desligado, vermelho ligado)
    const colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#38bdf8', '#a78bfa'];
    const r = this.W < 300 ? 5.5 : 7;
    for (const h of this._handles()) {
      const isHp = h.id === 'hp';
      if (isHp) { ctx.strokeStyle = ch.hpOn ? 'rgba(239,68,68,0.55)' : 'rgba(148,163,184,0.35)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(h.x, 0); ctx.lineTo(h.x, this.H); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = isHp ? (ch.hpOn ? '#ef4444' : '#64748b') : colors[h.id - 1];
      ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, Math.PI * 2); ctx.fill();
      if (String(h.id) === String(this.sel)) { ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(h.x, h.y, r + 4, 0, Math.PI * 2); ctx.stroke(); }
      if (r > 6) { ctx.fillStyle = '#0b0f14'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.fillText(isHp ? 'LC' : String(h.id), h.x, h.y + 3); ctx.textAlign = 'start'; }
    }

    // marcador de microfonia detectada
    if (this.feedbackHz && Date.now() < (this._fbUntil || 0)) {
      const x = this._x(this.feedbackHz);
      ctx.strokeStyle = 'rgba(239,68,68,0.9)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.H); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ef4444'; ctx.font = 'bold 10px system-ui';
      const lbl = (this.feedbackHz >= 1000 ? (this.feedbackHz / 1000).toFixed(1) + 'k' : Math.round(this.feedbackHz)) + 'Hz';
      ctx.fillText(lbl, Math.min(this.W - 42, x + 4), 12);
    } else if (this.feedbackHz) { this.feedbackHz = null; }
    ctx.restore();
  }

  _chObj() {
    return this.state.eqOf(this.prefix, this.nBands, this.hasHp);
  }

  _rgba(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
}
