// mixer-sim.js — simulador de mesa X-Air RODANDO NO NAVEGADOR (modo offline).
// Permite usar e demonstrar todo o app (mixer, EQ, RTA, meters, Meu Fone) sem
// hardware e sem ponte — ideal para hospedar no GitHub Pages.

import { defaultState, DEMO_NAMES, CHANNELS, pad2 } from './model.js';
import { bandFreqs, baseSpectrum } from './dsp.js';

const RTA_BANDS = 60;

export class MixerSim {
  constructor() {
    this.state = defaultState();
    // aplica nomes de demonstração
    for (let c = 1; c <= CHANNELS; c++) {
      this.state[`/ch/${pad2(c)}/config/name`].value = DEMO_NAMES[c - 1] || `Canal ${c}`;
    }
    // pertencimentos de DEMO (bitmask: bit0=DCA/MG1 .. bit3=4)
    // DCA 1 Bateria=1..6 · DCA 2 Banda=7..10 · DCA 3 Vozes=11..13 · DCA 4 Efeitos=14..16
    const DCA_MEMBERS = [[1, 2, 3, 4, 5, 6], [7, 8, 9, 10], [11, 12, 13], [14, 15, 16]];
    DCA_MEMBERS.forEach((chs, d) => chs.forEach((c) => { this.state[`/ch/${pad2(c)}/grp/dca`].value |= (1 << d); }));
    // Mute Group 1 = Playback+Click (15,16) · MG 2 = Coro+Sax (13,14)
    const MG_MEMBERS = [[15, 16], [13, 14]];
    MG_MEMBERS.forEach((chs, g) => chs.forEach((c) => { this.state[`/ch/${pad2(c)}/grp/mute`].value |= (1 << g); }));
    this.listeners = { osc: [], meters: [], rta: [], status: [] };
    this._freqs = bandFreqs(RTA_BANDS);
    this._t = 0;
    this._running = false;
  }

  on(ev, cb) { (this.listeners[ev] || (this.listeners[ev] = [])).push(cb); return this; }
  _emit(ev, payload) { for (const cb of this.listeners[ev] || []) cb(payload); }

  start() {
    if (this._running) return;
    this._running = true;
    this._emit('status', { connected: true, model: 'XR18 (Offline/Demo)', offline: true });
    // meters ~30 fps
    this._meterTimer = setInterval(() => this._tickMeters(), 33);
    // rta ~20 fps
    this._rtaTimer = setInterval(() => this._tickRta(), 50);
  }

  stop() {
    this._running = false;
    clearInterval(this._meterTimer);
    clearInterval(this._rtaTimer);
  }

  /** O app usa isto no lugar de enviar OSC pela rede. */
  send(address, args) {
    this._apply(address, args);
    // Ao ligar um link, copia o canal ímpar para o par (como a mesa faz)
    const lm = address.match(/^\/config\/chlink\/(\d+)-(\d+)$/);
    if (lm && this._val(address, 0)) this._copyChannel(parseInt(lm[1], 10), parseInt(lm[2], 10));
    const bm = address.match(/^\/config\/buslink\/(\d+)-(\d+)$/);
    if (bm && this._val(address, 0)) this._copyBus(parseInt(bm[1], 10), parseInt(bm[2], 10));
    // Espelha o par linkado (fader/mute/processamento), como a mesa real
    const partner = this._linkedPartner(address);
    if (partner) this._apply(partner, args);
  }

  _apply(address, args) {
    const v = args && args.length ? args[0] : undefined;
    const value = (v && typeof v === 'object') ? (('f' in v) ? v.f : ('i' in v) ? v.i : v.s) : v;
    const existing = this.state[address];
    const type = existing ? existing.type : (typeof value === 'string' ? 's' : Number.isInteger(value) ? 'i' : 'f');
    this.state[address] = { type, value: type === 'i' ? Math.round(value) : type === 'f' ? Number(value) : String(value) };
    this._emit('osc', { address, args: [this._typed(address)] });
  }

  /** Endereço do parceiro, se este canal/headamp estiver num par linkado ativo. */
  _linkedPartner(address) {
    let m = address.match(/^\/ch\/(\d\d)(\/.*)$/);
    let kind = 'ch';
    if (!m) { m = address.match(/^\/headamp\/(\d\d)(\/.*)$/); kind = 'ha'; }
    if (!m) return null;
    const ch = parseInt(m[1], 10);
    const odd = ch % 2 === 1 ? ch : ch - 1;
    if (!this._val(`/config/chlink/${odd}-${odd + 1}`, 0)) return null;
    // não espelha identidade nem o pan (canais linkados espalham L/R)
    if (/\/config\/(name|color|insrc)$/.test(address)) return null;
    if (/\/mix\/pan$/.test(address)) return null;
    const partner = ch % 2 === 1 ? ch + 1 : ch - 1;
    const pp = String(partner).padStart(2, '0');
    return kind === 'ch' ? `/ch/${pp}${m[2]}` : `/headamp/${pp}${m[2]}`;
  }

  _copyChannel(a, b) {
    const pa = `/ch/${pad2(a)}`, pb = `/ch/${pad2(b)}`;
    for (const addr of Object.keys(this.state)) {
      if (!addr.startsWith(pa + '/')) continue;
      if (/\/config\/(name|color|insrc)$/.test(addr) || /\/mix\/pan$/.test(addr)) continue;
      this._apply(pb + addr.slice(pa.length), [this._typed(addr)]);
    }
    // head-amp também
    const ha = `/headamp/${pad2(a)}`, hb = `/headamp/${pad2(b)}`;
    for (const suf of ['/gain', '/phantom']) if (this.state[ha + suf]) this._apply(hb + suf, [this._typed(ha + suf)]);
  }
  _copyBus(a, b) {
    const pa = `/bus/${pad2(a)}`, pb = `/bus/${pad2(b)}`;
    for (const addr of Object.keys(this.state)) {
      if (!addr.startsWith(pa + '/')) continue;
      if (/\/config\/(name|color)$/.test(addr)) continue;
      this._apply(pb + addr.slice(pa.length), [this._typed(addr)]);
    }
  }

  /** Consulta: devolve o valor atual pelo callback osc. */
  query(address) {
    if (this.state[address]) this._emit('osc', { address, args: [this._typed(address)] });
  }

  /** Despeja todo o estado atual (usado ao conectar, para preencher a UI). */
  snapshot() {
    for (const address of Object.keys(this.state)) {
      this._emit('osc', { address, args: [this._typed(address)] });
    }
  }

  _typed(address) {
    const e = this.state[address];
    return e.type === 'f' ? { f: e.value } : e.type === 'i' ? { i: e.value } : { s: e.value };
  }

  _val(address, def = 0) { return this.state[address] ? this.state[address].value : def; }

  /** Canal "ligado" de fato: respeitando o mute próprio E os Mute Groups ativos. */
  _chEffOn(c) {
    if (!this._val(`/ch/${pad2(c)}/mix/on`, 1)) return 0;
    const memb = this._val(`/ch/${pad2(c)}/grp/mute`, 0);
    for (let g = 1; g <= 4; g++) {
      if ((memb & (1 << (g - 1))) && this._val(`/config/mute/${g}`, 0)) return 0;
    }
    return 1;
  }

  _tickMeters() {
    this._t += 0.033;
    const t = this._t;
    // Emula o banco 1 do X-Air: 40 valores (ver layout em ui-operator setMeters)
    const values = new Array(40).fill(0);
    const ch = [];
    for (let c = 1; c <= CHANNELS; c++) {
      const fader = this._val(`/ch/${pad2(c)}/mix/fader`, 0.5);
      const on = this._chEffOn(c);
      const base = fader * (on ? 1 : 0.03);
      const env = 0.5 + 0.5 * Math.sin(t * (1.3 + c * 0.17) + c) * Math.abs(Math.sin(t * 0.5 + c));
      const lvl = Math.max(0, Math.min(1, base * (0.25 + 0.75 * env)));
      ch.push(lvl);
      values[c - 1] = lvl; // canais 1..16 -> 0..15
    }
    // buses 1..6 -> 26..31 (soma aproximada do que recebem)
    for (let b = 1; b <= 6; b++) {
      let s = 0;
      for (let c = 1; c <= CHANNELS; c++) s += ch[c - 1] * this._val(`/ch/${pad2(c)}/mix/${pad2(b)}/level`, 0);
      values[26 + b - 1] = Math.min(1, s / 3);
    }
    // fx sends 1..4 -> 32..35
    for (let f = 1; f <= 4; f++) {
      let s = 0;
      for (let c = 1; c <= CHANNELS; c++) s += ch[c - 1] * this._val(`/ch/${pad2(c)}/mix/${pad2(6 + f)}/level`, 0);
      values[32 + f - 1] = Math.min(1, s / 3);
    }
    // main L/R -> 36,37
    const main = Math.min(1, Math.max(...ch) * this._val('/lr/mix/fader', 0.75) * 1.1);
    values[36] = main; values[37] = main;
    this._emit('meters', { values });
  }

  _tickRta() {
    const spec = baseSpectrum(this._freqs, this._t);
    this._emit('rta', { freqs: this._freqs, values: spec });
  }
}
