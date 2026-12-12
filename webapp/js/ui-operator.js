// ui-operator.js — Mixer (abas CH/AUX/FX/MASTER) e tela de canal
// (INPUT/EQ/GATE/COMP/SENDS). Visual inspirado no AX Control. Tela estática.

import { el, Fader, Meter, colorFor } from './widgets.js';
import { fmtDb, fmtHz } from './maps.js';
import { EqView } from './eq-view.js';
import { CHANNELS, BUSES, pad2 } from './model.js';

const FX = 4;            // buses de FX
const STRIP_MIN = 92;    // largura-alvo por tira
const SCALE = ['+12', '+6', '0', '-6', '-12', '-18', '-24', '-30'];

/* ---------------- uma tira de canal ---------------- */
class Strip {
  constructor(kind, index, state, source, onOpen) {
    this.kind = kind; this.index = index; this.state = state; this.source = source;
    this.prefix = kind === 'ch' ? `/ch/${pad2(index)}`
      : kind === 'bus' ? `/bus/${pad2(index)}`
      : kind === 'fx' ? `/fxsend/${pad2(index)}`
      : kind === 'dca' ? `/dca/${index}`
      : '/lr';
    this.solo = false;

    this.muteBtn = el('button', { class: 'msbtn mute', onclick: (e) => { e.stopPropagation(); this._toggleMute(); } }, 'M');
    this.soloBtn = el('button', { class: 'msbtn solo', onclick: (e) => { e.stopPropagation(); this.solo = !this.solo; this.soloBtn.classList.toggle('on', this.solo); } }, 'S');

    this.fader = new Fader({ onInput: (v) => this.source.send(`${this.prefix}/mix/fader`, [{ f: v }]) });
    const hcls = { ch: '', bus: 'h-gold', fx: 'h-purple', dca: 'h-green', lr: 'h-red' }[kind];
    if (hcls) this.fader.el.classList.add(hcls);
    this.meter = new Meter({ width: 7, height: 120 });
    this.clipEl = el('div', { class: 'chx-clip' }, ['Clip', el('span', { class: 'box' })]);
    const scale = el('div', { class: 'chx-scale' }, SCALE.map((t) => el('span', {}, t)));
    const body = el('div', { class: 'chx-body' }, [
      this.clipEl, scale,
      el('div', { class: 'chx-fader' }, [this.fader.el]),
      el('div', { class: 'chx-meter' }, [this.meter.canvas]),
    ]);

    this.dbEl = el('div', { class: 'chx-db' });
    this.typeEl = el('div', { class: 'chx-type' });
    this.nameEl = el('div', { class: 'chx-name' });
    this.foot = el('div', { class: 'chx-foot' }, [this.typeEl, this.nameEl]);

    this.el = el('div', { class: 'chx ' + kind }, [
      el('div', { class: 'chx-ms' }, [this.muteBtn, this.soloBtn]),
      body, this.dbEl, this.foot,
    ]);
    // abre a tela de canal tocando no rótulo (não no fader), como no modelo
    if (kind === 'ch') { this.foot.style.cursor = 'pointer'; this.foot.addEventListener('click', () => onOpen(index)); }
    this.update();
  }

  _toggleMute() {
    const on = this.state.get(`${this.prefix}/mix/on`, 1);
    this.source.send(`${this.prefix}/mix/on`, [{ i: on ? 0 : 1 }]);
  }

  _typeLabel() {
    return this.kind === 'ch' ? `CH ${this.index}`
      : this.kind === 'bus' ? `AUX ${this.index}`
      : this.kind === 'fx' ? `FX ${this.index}`
      : this.kind === 'dca' ? `DCA ${this.index}` : 'L/R';
  }
  _defName() {
    return this.kind === 'lr' ? 'Master Bus'
      : this.kind === 'bus' ? ['Bateria', 'Baixo', 'Guitarra', 'Voz Lead', 'Backs', 'Teclado'][this.index - 1] || `Monitor ${this.index}`
      : this.kind === 'fx' ? ['Hall', 'Room', 'Delay', 'Chorus'][this.index - 1] || `FX ${this.index}`
      : this.kind === 'dca' ? ['Bateria', 'Banda', 'Vozes', 'Efeitos'][this.index - 1] || `DCA ${this.index}`
      : `${this.index}`;
  }

  update() {
    const s = this.state;
    const fader = s.get(`${this.prefix}/mix/fader`, 0.75);
    const on = s.get(`${this.prefix}/mix/on`, 1);
    this.fader.set(fader);
    this.dbEl.textContent = fmtDb(fader) + ' dB';
    this.typeEl.textContent = this._typeLabel();
    this.nameEl.textContent = s.get(`${this.prefix}/config/name`, this._defName());
    // cor do rótulo: DCA verde, Master vermelho; demais fundo branco + faixa no topo
    if (this.kind === 'lr') { this.foot.style.background = 'var(--red)'; this.foot.style.borderTopColor = 'var(--red)'; this.foot.classList.add('dark'); }
    else if (this.kind === 'dca') { this.foot.style.background = 'var(--green)'; this.foot.style.borderTopColor = 'var(--green)'; }
    else { this.foot.style.background = '#eef2f6'; this.foot.style.borderTopColor = colorFor(s.get(`${this.prefix}/config/color`, this.index)); }
    this.muteBtn.classList.toggle('on', !on);
  }
  setMeter(v) {
    this.meter.setLevel(v);
    this.clipEl.classList.toggle('on', v > 0.97);
  }
}

/* ---------------- Mixer ---------------- */
export class MixerView {
  constructor({ state, source, onOpenDetail }) {
    this.state = state; this.source = source; this.onOpenDetail = onOpenDetail;
    this.group = 'ch'; this.bank = 0; this.perBank = 4; this.selected = null;
    this.visible = [];

    this.groups = [
      { key: 'ch', label: 'CH', kind: 'ch', count: CHANNELS },
      { key: 'aux', label: 'AUX', kind: 'bus', count: BUSES },
      { key: 'fx', label: 'AUX IN · FX', kind: 'fx', count: FX },
      { key: 'dca', label: 'DCA', kind: 'dca', count: 4 },
      { key: 'master', label: 'MASTER', kind: 'lr', count: 1 },
    ];
    this.tabsEl = el('div', { class: 'group-tabs' }, this.groups.map((g) => {
      g._tab = el('button', { class: 'gtab', onclick: () => this.setGroup(g.key) }, g.label);
      return g._tab;
    }));

    this.stripsEl = el('div', { class: 'mixer-strips' });
    this.prevBtn = el('button', { class: 'arrow', onclick: () => this.go(-1) }, '‹');
    this.nextBtn = el('button', { class: 'arrow', onclick: () => this.go(1) }, '›');
    this.dotsEl = el('div', { class: 'dots' });
    this.pagerEl = el('div', { class: 'mix-pager' }, [this.prevBtn, this.dotsEl, this.nextBtn]);

    this.el = el('div', { class: 'mixer' }, [this.tabsEl, this.stripsEl, this.pagerEl]);

    this.state.subscribeAny((address) => this._onChange(address));
    const ro = new ResizeObserver(() => this._recalc());
    ro.observe(this.el);
    requestAnimationFrame(() => this._recalc());
  }

  _curGroup() { return this.groups.find((g) => g.key === this.group); }
  _banks() { const g = this._curGroup(); return Math.max(1, Math.ceil(g.count / this.perBank)); }

  _recalc() {
    const w = this.stripsEl.clientWidth || this.el.clientWidth || window.innerWidth;
    const per = Math.max(4, Math.min(16, Math.floor(w / STRIP_MIN)));
    if (per !== this.perBank || !this._built) { this.perBank = per; this._built = true; this.render(); }
  }

  setGroup(key) { if (this.group === key) return; this.group = key; this.bank = 0; this.render(); }
  go(d) { this.bank = Math.max(0, Math.min(this._banks() - 1, this.bank + d)); this.render(); }

  render() {
    for (const g of this.groups) g._tab.classList.toggle('active', g.key === this.group);
    const g = this._curGroup();
    const banks = this._banks();
    if (this.bank >= banks) this.bank = banks - 1;

    // pager só quando há mais de um banco
    this.pagerEl.style.display = banks > 1 ? '' : 'none';
    this.prevBtn.disabled = this.bank === 0;
    this.nextBtn.disabled = this.bank === banks - 1;
    this.dotsEl.innerHTML = '';
    for (let i = 0; i < banks; i++) this.dotsEl.append(el('div', { class: 'dot' + (i === this.bank ? ' on' : '') }));

    this.stripsEl.innerHTML = '';
    this.visible = [];
    const start = this.bank * this.perBank;
    const end = Math.min(g.count, start + this.perBank);
    for (let i = start + 1; i <= end; i++) {
      const st = new Strip(g.kind, g.kind === 'lr' ? 1 : i, this.state, this.source, (c) => this.onOpenDetail(c));
      if (st.kind === 'ch' && st.index === this.selected) st.el.classList.add('selected');
      this.visible.push(st);
      this.stripsEl.append(st.el);
    }
    // painel lateral do MASTER (LINK L&R + MUTE 1-4)
    if (this.group === 'master') {
      const mk = (label, primary) => {
        const b = el('button', { class: 'mbtn' + (primary ? ' primary on' : '') }, label);
        b.addEventListener('click', () => { if (!primary) b.classList.toggle('on'); });
        return b;
      };
      const panel = el('div', { class: 'master-panel' }, [
        mk('LINK L&R', true), mk('MUTE 1'), mk('MUTE 2'), mk('MUTE 3'), mk('MUTE 4'),
      ]);
      this.stripsEl.append(panel);
    }
  }

  setSelected(c) {
    this.selected = c;
    for (const st of this.visible) st.el.classList.toggle('selected', st.kind === 'ch' && st.index === c);
  }

  _onChange(address) {
    for (const st of this.visible) if (address.startsWith(st.prefix + '/')) st.update();
  }

  setMeters(values) {
    for (const st of this.visible) {
      if (st.kind === 'ch') st.setMeter(values[st.index - 1] || 0);
      else if (st.kind === 'lr') { let m = 0; for (let i = 0; i < values.length; i++) m = Math.max(m, values[i]); st.setMeter(m * 0.85); }
      else st.setMeter((values[st.index - 1] || 0) * 0.6);
    }
  }
  draw() { for (const st of this.visible) st.meter.draw(); }
}

/* ============================================================= *
 *  Tela de canal (INPUT / EQ / GATE / COMP / SENDS)
 * ============================================================= */
function sw(label, getOn, onClick) {
  const b = el('button', { class: 'sw', onclick: () => onClick(!getOn()) }, [el('span', {}, label), el('span', { class: 'knob' })]);
  b.refresh = () => b.classList.toggle('on', getOn());
  b.refresh();
  return b;
}
function seg(options, getVal, onPick, neutral) {
  const wrap = el('div', { class: 'seg' + (neutral ? ' neutral' : '') });
  const btns = {};
  for (const o of options) {
    const b = el('button', { onclick: () => { onPick(o.v); refresh(); } }, o.t);
    btns[o.v] = b; wrap.append(b);
  }
  function refresh() { const v = getVal(); for (const k of Object.keys(btns)) btns[k].classList.toggle('on', String(k) === String(v)); }
  wrap.refresh = refresh; refresh();
  return wrap;
}
function slider(label, cls, getV, onInput, fmt) {
  const f = new Fader({ vertical: false, onInput: (v) => { onInput(v); val.textContent = fmt(v); } });
  const val = el('div', { class: 'val' });
  const row = el('div', { class: 'srow ' + (cls || '') }, [el('div', { class: 'lbl' }, label), f.el, val]);
  row.refresh = (v) => { f.set(v); val.textContent = fmt(v); };
  row.fader = f;
  return row;
}

export class ChannelDetail {
  constructor({ state, source, onClose }) {
    this.state = state; this.source = source; this.onClose = onClose;
    this.ch = 1; this.tab = 'input'; this.band = 1;
    this.eqView = new EqView({ state, source });

    this.badge = el('div', { class: 'ch-badge' }, 'CH 1');
    this.titleEl = el('div', { class: 'dtitle' }, 'Canal');
    const head = el('div', { class: 'detail-head' }, [
      el('button', { class: 'ico-btn', onclick: () => this.onClose() }, '✕'),
      this.badge, this.titleEl, el('span', { class: 'sp' }),
      el('button', { class: 'ico-btn', onclick: () => this.step(-1) }, '‹'),
      el('button', { class: 'ico-btn', onclick: () => this.step(1) }, '›'),
    ]);

    this.tabEls = {};
    const tabDefs = [['input', 'INPUT'], ['eq', 'EQ'], ['gate', 'GATE'], ['comp', 'COMP'], ['sends', 'SENDS']];
    const tabs = el('div', { class: 'detail-tabs' }, tabDefs.map(([k, t]) => {
      const b = el('button', { class: 'dtab', onclick: () => this.setTab(k) }, t);
      this.tabEls[k] = b; return b;
    }));

    this.bodyEl = el('div', { class: 'dbody' });

    this.footMute = el('button', { class: 'msbtn mute', onclick: () => this._toggleMute() }, 'M');
    this.footSolo = el('button', { class: 'msbtn solo', onclick: () => this.footSolo.classList.toggle('on') }, 'S');
    this.footFader = new Fader({ vertical: false, onInput: (v) => this.source.send(this._a('/mix/fader'), [{ f: v }]) });
    this.footDb = el('div', { class: 'db' });
    const foot = el('div', { class: 'dfoot' }, [this.footMute, this.footSolo, this.footFader.el, this.footDb]);

    this.el = el('div', { class: 'detail-screen' }, [head, tabs, this.bodyEl, foot]);
    this.state.subscribeAny((address) => { if (address.startsWith(`/ch/${pad2(this.ch)}`)) this.refresh(); });
  }

  _a(suf) { return `/ch/${pad2(this.ch)}${suf}`; }
  _toggleMute() { const on = this.state.get(this._a('/mix/on'), 1); this.source.send(this._a('/mix/on'), [{ i: on ? 0 : 1 }]); }

  open(c) { this.ch = c; this.eqView.setChannel(c); this.setTab(this.tab); this.refresh(); }
  step(d) { const n = Math.max(1, Math.min(CHANNELS, this.ch + d)); this.open(n); }

  setTab(t) {
    this.tab = t;
    for (const k of Object.keys(this.tabEls)) this.tabEls[k].classList.toggle('active', k === t);
    this.bodyEl.innerHTML = '';
    this.bodyEl.scrollTop = 0;
    const build = { input: this._buildInput, eq: this._buildEq, gate: this._buildGate, comp: this._buildComp, sends: this._buildSends }[t];
    const nodes = build.call(this);
    (Array.isArray(nodes) ? nodes : [nodes]).forEach((n) => this.bodyEl.append(n));
    this.refresh();
    requestAnimationFrame(() => { if (this._gateCv) this._drawGate(); if (this._compCv) this._drawComp(); });
  }

  // ---------------- INPUT ----------------
  _buildInput() {
    this.gainRow = slider('GAIN', '', () => this.state.get(this._a('/preamp/gain'), 0.6), (v) => this.source.send(this._a('/preamp/gain'), [{ f: v }]), (v) => ((v * 60 - 12) >= 0 ? '+' : '') + (v * 60 - 12).toFixed(1));
    this.panRow = slider('PAN', '', () => this.state.get(this._a('/mix/pan'), 0.5), (v) => this.source.send(this._a('/mix/pan'), [{ f: v }]), (v) => Math.abs(v - 0.5) < 0.02 ? 'C' : (v < 0.5 ? 'L' + Math.round((0.5 - v) * 200) : 'R' + Math.round((v - 0.5) * 200)));
    this.v48 = sw('48v', () => !!this.state.get(this._a('/preamp/phantom'), 0), (v) => this.source.send(this._a('/preamp/phantom'), [{ i: v ? 1 : 0 }]));
    this.vphase = sw('Ø', () => !!this.state.get(this._a('/preamp/invert'), 0), (v) => this.source.send(this._a('/preamp/invert'), [{ i: v ? 1 : 0 }]));
    this.inMeter = new Meter({ width: 16, height: 150, vertical: true });

    const left = el('div', { class: 'section' }, [
      el('div', { class: 'lbl-top' }, 'FONTE'),
      el('button', { class: 'kvbtn' }, `Entrada ${this.ch}`),
      el('div', { class: 'lbl-top', style: { marginTop: '14px' } }, 'PRÉ'),
      this.gainRow, this.panRow,
      el('div', { class: 'seg', style: { marginTop: '6px' } }, [this.v48, this.vphase]),
      el('div', { class: 'lbl-top', style: { marginTop: '14px' } }, 'DESTINO'),
      el('button', { class: 'kvbtn' }, 'Main L/R'),
    ]);
    const right = el('div', { class: 'section' }, [
      el('div', { class: 'lbl-top' }, 'NÍVEL DE ENTRADA'),
      el('div', { class: 'in-meter' }, [this.inMeter.canvas]),
    ]);
    return [left, right];
  }

  // ---------------- EQ ----------------
  _buildEq() {
    this.eqOnSw = sw('EQ', () => !!this.state.get(this._a('/eq/on'), 1), (v) => this.source.send(this._a('/eq/on'), [{ i: v ? 1 : 0 }]));
    const reset = el('button', { class: 'reset-btn', onclick: () => this._eqReset() }, 'RESET');

    const colors = { hp: '#8b95a5', 1: '#ef4444', 2: '#22c55e', 3: '#eab308', 4: '#38bdf8' };
    this.bandTabs = {};
    const bandRow = el('div', { class: 'band-tabs' }, ['hp', 1, 2, 3, 4].map((b) => {
      const btn = el('button', { class: 'band-tab', style: { color: colors[b] }, onclick: () => this._selBand(b) }, b === 'hp' ? 'HPF' : String(b));
      this.bandTabs[b] = btn; return btn;
    }));

    this.freqRow = slider('FREQ', '', () => this._bandGet('f'), (v) => this._bandSet('f', v), (v) => this.band === 'hp' ? (20 * Math.pow(20, v)).toFixed(0) + 'Hz' : fmtHz(v) + 'Hz');
    this.gainRowEq = slider('GAIN', '', () => this._bandGet('g'), (v) => this._bandSet('g', v), (v) => ((v - 0.5) * 30 >= 0 ? '+' : '') + ((v - 0.5) * 30).toFixed(1) + 'dB');
    this.qRow = slider('Q', '', () => this._bandGet('q'), (v) => this._bandSet('q', v), (v) => (10 * Math.pow(0.03, v)).toFixed(1));
    this.typeSeg = seg([{ v: 'bell', t: 'BELL' }, { v: 'shelf', t: 'SHELF' }], () => this._bandType(), (v) => this._setBandType(v), true);

    const graphSec = el('div', { class: 'section' }, [
      el('div', { class: 'section-head' }, [el('span', { class: 'st' }, 'QuadCurve EQ'), this.eqOnSw, reset]),
      this.eqView.el,
    ]);
    const ctrlSec = el('div', { class: 'section' }, [
      bandRow, this.freqRow, this.gainRowEq, this.qRow,
      el('div', { class: 'lbl-top', style: { marginTop: '10px' } }, 'TIPO'), this.typeSeg,
    ]);
    this._selBand(this.band);
    return [graphSec, ctrlSec];
  }
  _eqReset() { for (let b = 1; b <= 4; b++) { this.source.send(this._a(`/eq/${b}/g`), [{ f: 0.5 }]); } this.refresh(); }
  _bandGet(p) {
    if (this.band === 'hp') return p === 'f' ? this.state.get(this._a('/preamp/hpf'), 0) : 0.5;
    return this.state.get(this._a(`/eq/${this.band}/${p}`), 0.5);
  }
  _bandSet(p, v) {
    if (this.band === 'hp') { if (p === 'f') this.source.send(this._a('/preamp/hpf'), [{ f: v }]); return; }
    this.source.send(this._a(`/eq/${this.band}/${p}`), [{ f: v }]);
  }
  _bandType() { return this.band === 'hp' ? 'bell' : (this.state.get(this._a(`/eq/${this.band}/type`), 0) >= 0.5 ? 'shelf' : 'bell'); }
  _setBandType(v) { if (this.band !== 'hp') this.source.send(this._a(`/eq/${this.band}/type`), [{ f: v === 'shelf' ? 1 : 0 }]); }
  _selBand(b) {
    this.band = b;
    for (const k of Object.keys(this.bandTabs)) this.bandTabs[k].classList.toggle('active', String(k) === String(b));
    const isHp = b === 'hp';
    this.gainRowEq.style.display = isHp ? 'none' : '';
    this.qRow.style.display = isHp ? 'none' : '';
    // cor dos sliders conforme banda
    const col = { hp: 'var(--cyan)', 1: '#ef4444', 2: '#22c55e', 3: '#eab308', 4: '#38bdf8' }[b];
    for (const r of [this.freqRow, this.gainRowEq, this.qRow]) r.querySelector('.fader-fill').style.background = col;
    this._refreshEqBand();
  }
  _refreshEqBand() {
    if (!this.freqRow) return;
    this.freqRow.refresh(this._bandGet('f'));
    if (this.band !== 'hp') { this.gainRowEq.refresh(this._bandGet('g')); this.qRow.refresh(this._bandGet('q')); }
    if (this.typeSeg) this.typeSeg.refresh();
  }

  // ---------------- GATE ----------------
  _buildGate() {
    this.gateOnSw = sw('GATE', () => !!this.state.get(this._a('/gate/on'), 0), (v) => this.source.send(this._a('/gate/on'), [{ i: v ? 1 : 0 }]));
    const reset = el('button', { class: 'reset-btn', onclick: () => {} }, 'RESET');
    this._gateCv = el('canvas', {});
    const graph = el('div', { class: 'graph' }, [this._gateCv]);
    this.gateMode = seg([{ v: 0, t: 'EXP 2:1' }, { v: 1, t: 'EXP 3:1' }, { v: 2, t: 'EXP 4:1' }, { v: 3, t: 'GATE' }, { v: 4, t: 'DUCK' }], () => this.state.get(this._a('/gate/mode'), 0), (v) => this.source.send(this._a('/gate/mode'), [{ i: v }]));
    const mk = (lbl, key, def) => slider(lbl, 'green', () => this.state.get(this._a('/gate/' + key), def), (v) => this.source.send(this._a('/gate/' + key), [{ f: v }]), () => '—');
    this.gThrs = mk('THRS', 'thr', 0.2); this.gRng = mk('RNG', 'range', 0.8);
    this.gAtck = mk('ATCK', 'attack', 0.2); this.gHold = mk('HOLD', 'hold', 0.5); this.gDcy = mk('DCY', 'release', 0.4);
    const graphSec = el('div', { class: 'section' }, [
      el('div', { class: 'section-head' }, [el('span', { class: 'st' }, 'GATE'), this.gateOnSw, reset]),
      graph,
    ]);
    const ctrlSec = el('div', { class: 'section' }, [
      el('div', { class: 'lbl-top' }, 'MODO'), this.gateMode,
      this.gThrs, this.gRng, this.gAtck, this.gHold, this.gDcy,
    ]);
    return [graphSec, ctrlSec];
  }
  _drawGate() {
    const cv = this._gateCv; const r = cv.parentNode.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr);
    const W = r.width, H = r.height; c.clearRect(0, 0, W, H);
    c.strokeStyle = 'rgba(120,135,155,0.12)';
    for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(W * i / 4, 0); c.lineTo(W * i / 4, H); c.moveTo(0, H * i / 4); c.lineTo(W, H * i / 4); c.stroke(); }
    const thr = this.state.get(this._a('/gate/thr'), 0.2);
    c.fillStyle = 'rgba(53,201,74,0.14)';
    c.beginPath(); c.moveTo(0, H); c.lineTo(W * thr, H); c.lineTo(W, 0); c.lineTo(W, H); c.closePath(); c.fill();
    c.strokeStyle = '#9aa4b2'; c.lineWidth = 2; c.beginPath();
    c.moveTo(0, H); c.lineTo(W * thr, H); c.lineTo(W, 0); c.stroke();
    c.fillStyle = '#35c94a'; c.beginPath(); c.arc(W * thr, H, 5, 0, Math.PI * 2); c.fill();
  }

  // ---------------- COMP ----------------
  _buildComp() {
    this.compOnSw = sw('COMP', () => !!this.state.get(this._a('/dyn/on'), 0), (v) => this.source.send(this._a('/dyn/on'), [{ i: v ? 1 : 0 }]));
    this.autoSw = sw('AUTO', () => !!this.state.get(this._a('/dyn/auto'), 0), (v) => this.source.send(this._a('/dyn/auto'), [{ i: v ? 1 : 0 }]));
    const reset = el('button', { class: 'reset-btn', onclick: () => {} }, 'RESET');
    this._compCv = el('canvas', {});
    const graph = el('div', { class: 'graph' }, [this._compCv]);
    const mk = (lbl, key, def) => slider(lbl, 'purple', () => this.state.get(this._a('/dyn/' + key), def), (v) => this.source.send(this._a('/dyn/' + key), [{ f: v }]), () => '—');
    this.cThrs = mk('THRS', 'thr', 0.5); this.cRatio = mk('RATIO', 'ratio', 0.4);
    this.cAtck = mk('ATCK', 'attack', 0.3); this.cRls = mk('RLS', 'release', 0.4);
    this.cGain = mk('GAIN', 'mgain', 0.2); this.cMix = mk('MIX', 'mix', 1);
    this.knee = seg([{ v: 0, t: 'HARD' }, { v: 1, t: 'MEDIUM' }, { v: 2, t: 'SOFT' }], () => this.state.get(this._a('/dyn/knee'), 1), (v) => this.source.send(this._a('/dyn/knee'), [{ i: v }]), true);
    const graphSec = el('div', { class: 'section' }, [
      el('div', { class: 'section-head' }, [el('span', { class: 'st' }, 'COMPRESSOR'), this.autoSw, this.compOnSw, reset]),
      graph,
    ]);
    const ctrlSec = el('div', { class: 'section' }, [
      this.cThrs, this.cRatio, this.cAtck, this.cRls, this.cGain, this.cMix,
      el('div', { class: 'lbl-top', style: { marginTop: '10px' } }, 'KNEE'), this.knee,
    ]);
    return [graphSec, ctrlSec];
  }
  _drawComp() {
    const cv = this._compCv; const r = cv.parentNode.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr);
    const W = r.width, H = r.height; c.clearRect(0, 0, W, H);
    c.strokeStyle = 'rgba(120,135,155,0.12)';
    for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(W * i / 4, 0); c.lineTo(W * i / 4, H); c.moveTo(0, H * i / 4); c.lineTo(W, H * i / 4); c.stroke(); }
    const thr = Math.min(1, this.state.get(this._a('/dyn/thr'), 0.5));
    const ratio = Math.min(1, this.state.get(this._a('/dyn/ratio'), 0.4));
    const tx = W * thr;                 // posição do limiar
    const unityY = (x) => H - x * (H / W);
    const ky = unityY(tx);              // y no joelho (1:1 até aqui)
    const slope = (H / W) * (1 - ratio * 0.75); // acima do limiar: sobe menos
    c.strokeStyle = '#b79ef0'; c.lineWidth = 2; c.beginPath();
    c.moveTo(0, H); c.lineTo(tx, ky);
    c.lineTo(W, Math.max(0, ky - (W - tx) * slope)); c.stroke();
  }

  // ---------------- SENDS ----------------
  _buildSends() {
    this.sendRows = [];
    const rows = [];
    for (let b = 1; b <= BUSES; b++) {
      const pill = el('button', { class: 'send-pill', onclick: () => { pill.classList.toggle('pre'); pill.textContent = pill.classList.contains('pre') ? 'Pre' : 'Post'; } }, 'Post');
      const f = new Fader({ vertical: false, onInput: (v) => { this.source.send(this._a(`/mix/${pad2(b)}/level`), [{ f: v }]); val.textContent = fmtDb(v); } });
      const val = el('div', { class: 'val' });
      const name = this.state.get(`/bus/${pad2(b)}/config/name`, `Monitor ${b}`);
      rows.push(el('div', { class: 'send-row' }, [
        pill,
        el('div', { class: 'lbl' }, [el('span', {}, name), el('small', {}, `AUX ${b}`)]),
        f.el, val,
      ]));
      this.sendRows.push({ b, set: (v) => { f.set(v); val.textContent = fmtDb(v); } });
    }
    return el('div', { class: 'section span2' }, [
      el('div', { class: 'lbl-top' }, 'ENVIOS AOS MONITORES'),
      ...rows,
    ]);
  }

  // ---------------- refresh ----------------
  refresh() {
    const name = this.state.get(this._a('/config/name'), `Canal ${this.ch}`);
    this.badge.textContent = `CH ${this.ch}`;
    this.titleEl.textContent = name;
    const fader = this.state.get(this._a('/mix/fader'), 0.75);
    const on = this.state.get(this._a('/mix/on'), 1);
    this.footFader.set(fader); this.footDb.textContent = fmtDb(fader) + ' dB';
    this.footMute.classList.toggle('on', !on);

    if (this.tab === 'input' && this.gainRow) {
      this.gainRow.refresh(this.state.get(this._a('/preamp/gain'), 0.6));
      this.panRow.refresh(this.state.get(this._a('/mix/pan'), 0.5));
      this.v48.refresh(); this.vphase.refresh();
    } else if (this.tab === 'eq' && this.eqOnSw) {
      this.eqOnSw.refresh(); this._refreshEqBand(); this.eqView.draw();
    } else if (this.tab === 'gate' && this.gateOnSw) {
      this.gateOnSw.refresh(); this.gateMode.refresh();
      this.gThrs.refresh(this.state.get(this._a('/gate/thr'), 0.2));
      this.gRng.refresh(this.state.get(this._a('/gate/range'), 0.8));
      this.gAtck.refresh(this.state.get(this._a('/gate/attack'), 0.2));
      this.gHold.refresh(this.state.get(this._a('/gate/hold'), 0.5));
      this.gDcy.refresh(this.state.get(this._a('/gate/release'), 0.4));
      if (this._gateCv) this._drawGate();
    } else if (this.tab === 'comp' && this.compOnSw) {
      this.compOnSw.refresh(); this.autoSw.refresh(); this.knee.refresh();
      this.cThrs.refresh(this.state.get(this._a('/dyn/thr'), 0.5));
      this.cRatio.refresh(this.state.get(this._a('/dyn/ratio'), 0.4));
      this.cAtck.refresh(this.state.get(this._a('/dyn/attack'), 0.3));
      this.cRls.refresh(this.state.get(this._a('/dyn/release'), 0.4));
      this.cGain.refresh(this.state.get(this._a('/dyn/mgain'), 0.2));
      this.cMix.refresh(this.state.get(this._a('/dyn/mix'), 1));
      if (this._compCv) this._drawComp();
    } else if (this.tab === 'sends' && this.sendRows) {
      for (const { b, set } of this.sendRows) set(this.state.get(this._a(`/mix/${pad2(b)}/level`), 0.4));
    }
  }

  setRta(rta) { this.eqView.setRta(rta); }
  draw() {
    if (this.tab === 'eq') this.eqView.draw();
    else if (this.tab === 'input' && this.inMeter) { this.inMeter.setLevel(this._inLvl || 0); this.inMeter.draw(); }
  }
}
