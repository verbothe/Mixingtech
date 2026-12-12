// ui-operator.js — Mixer em bancos fixos (sem rolagem lateral) + tela de
// detalhe do canal em tela cheia com abas. Mobile-first.

import { el, Fader, Meter, colorFor } from './widgets.js';
import { fmtDb, fmtHz } from './maps.js';
import { EqView } from './eq-view.js';
import { CHANNELS, BUSES, pad2 } from './model.js';

const STRIP_MIN = 92; // largura-alvo por fader (px) para calcular quantos cabem

/* ---------------- uma tira de fader (mixer) ---------------- */
class Strip {
  constructor(kind, index, state, source, onOpen) {
    this.kind = kind; this.index = index; this.state = state; this.source = source;
    this.prefix = kind === 'ch' ? `/ch/${pad2(index)}` : kind === 'bus' ? `/bus/${pad2(index)}` : '/lr';
    this.meter = new Meter({ width: 7, height: 100 });
    this.meter.canvas.classList.add('fill-h');
    this.fader = new Fader({ onInput: (v) => this.source.send(`${this.prefix}/mix/fader`, [{ f: v }]) });
    this.dbLabel = el('div', { class: 'db' });
    this.nameEl = el('div', { class: 'strip-name' });
    this.colorBar = el('div', { class: 'color-bar' });
    this.muteBtn = el('button', { class: 'mute', onclick: (e) => { e.stopPropagation(); this._toggleMute(); } }, 'MUTE');
    const faderRow = el('div', { class: 'fader-row' }, [this.meter.el, this.fader.el]);
    const children = [this.colorBar, this.nameEl, faderRow, this.dbLabel, this.muteBtn];
    if (kind === 'ch') children.push(el('button', { class: 'tap-eq', onclick: (e) => { e.stopPropagation(); onOpen(index); } }, 'EQ ▸'));
    this.el = el('div', { class: 'strip ' + kind }, children);
    if (kind === 'ch') this.el.addEventListener('click', () => onOpen(index));
    this.update();
  }
  _toggleMute() {
    const on = this.state.get(`${this.prefix}/mix/on`, 1);
    this.source.send(`${this.prefix}/mix/on`, [{ i: on ? 0 : 1 }]);
  }
  update() {
    const s = this.state;
    const fader = s.get(`${this.prefix}/mix/fader`, 0.75);
    const on = s.get(`${this.prefix}/mix/on`, 1);
    const def = this.kind === 'lr' ? 'Main' : `${this.index}`;
    this.fader.set(fader);
    this.dbLabel.textContent = fmtDb(fader);
    this.nameEl.textContent = s.get(`${this.prefix}/config/name`, def);
    this.colorBar.style.background = colorFor(s.get(`${this.prefix}/config/color`, this.index));
    this.muteBtn.classList.toggle('muted', !on);
    this.muteBtn.textContent = on ? 'MUTE' : 'MUTADO';
  }
  setMeter(v) { this.meter.setLevel(v); }
}

/* ---------------- Mixer (paginado em bancos) ---------------- */
export class MixerView {
  constructor({ state, source, onOpenDetail }) {
    this.state = state; this.source = source; this.onOpenDetail = onOpenDetail;
    this.page = 0;
    this.perBank = 4;
    this.visible = [];
    this.selected = null;

    this.prevBtn = el('button', { class: 'arrow', onclick: () => this.go(-1) }, '‹');
    this.nextBtn = el('button', { class: 'arrow', onclick: () => this.go(1) }, '›');
    this.pgLabel = el('div', { class: 'pg-label' });
    this.dotsEl = el('div', { class: 'dots' });
    this.bankEl = el('div', { class: 'bank' });
    this.el = el('div', { class: 'mixer' }, [
      el('div', { class: 'pager' }, [this.prevBtn, el('div', { style: { flex: '1' } }, [this.pgLabel, this.dotsEl]), this.nextBtn]),
      this.bankEl,
    ]);

    this.state.subscribeAny((address) => this._onChange(address));
    const ro = new ResizeObserver(() => this._recalc());
    ro.observe(this.el);
    requestAnimationFrame(() => this._recalc());
  }

  _recalc() {
    const w = this.el.clientWidth || window.innerWidth;
    const per = Math.max(4, Math.min(16, Math.floor((w - 20) / STRIP_MIN)));
    if (per !== this.perBank) { this.perBank = per; this._buildPages(); this.render(); }
    else if (!this.pages) { this._buildPages(); this.render(); }
  }

  _buildPages() {
    const pages = [];
    const chunk = (arr, size) => { const o = []; for (let i = 0; i < arr.length; i += size) o.push(arr.slice(i, i + size)); return o; };
    const chs = []; for (let c = 1; c <= CHANNELS; c++) chs.push({ kind: 'ch', index: c });
    for (const part of chunk(chs, this.perBank)) {
      const a = part[0].index, b = part[part.length - 1].index;
      pages.push({ label: `Canais ${a}–${b}`, items: part });
    }
    const buses = []; for (let i = 1; i <= BUSES; i++) buses.push({ kind: 'bus', index: i });
    for (const part of chunk(buses, this.perBank)) {
      const a = part[0].index, b = part[part.length - 1].index;
      pages.push({ label: BUSES > this.perBank ? `Monitores ${a}–${b}` : 'Monitores', items: part });
    }
    pages.push({ label: 'Principal (Main)', items: [{ kind: 'lr', index: 1 }] });
    this.pages = pages;
    if (this.page >= pages.length) this.page = pages.length - 1;
  }

  go(d) { this.page = Math.max(0, Math.min(this.pages.length - 1, this.page + d)); this.render(); }

  render() {
    const page = this.pages[this.page];
    this.pgLabel.textContent = page.label;
    this.dotsEl.innerHTML = '';
    this.pages.forEach((_, i) => this.dotsEl.append(el('div', { class: 'dot' + (i === this.page ? ' on' : '') })));
    this.prevBtn.disabled = this.page === 0;
    this.nextBtn.disabled = this.page === this.pages.length - 1;
    this.bankEl.innerHTML = '';
    this.visible = [];
    for (const it of page.items) {
      const st = new Strip(it.kind, it.index, this.state, this.source, (c) => this.onOpenDetail(c));
      if (st.kind === 'ch' && st.index === this.selected) st.el.classList.add('selected');
      this.visible.push(st);
      this.bankEl.append(st.el);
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
      else if (st.kind === 'lr') { let m = 0; for (let i = 0; i < values.length; i++) m = Math.max(m, values[i]); st.setMeter(m * 0.8); }
      else st.setMeter((values[st.index - 1] || 0) * 0.6);
    }
  }

  draw() { for (const st of this.visible) st.meter.draw(); }
}

/* ---------------- toggle reutilizável ---------------- */
function toggle(label, getOn, onClick) {
  const b = el('button', { class: 'toggle', onclick: () => onClick(!getOn()) }, label);
  b.refresh = () => b.classList.toggle('on', getOn());
  b.refresh();
  return b;
}

/* ---------------- Detalhe do canal (tela cheia) ---------------- */
export class ChannelDetail {
  constructor({ state, source, onClose }) {
    this.state = state; this.source = source; this.onClose = onClose;
    this.ch = 1; this.tab = 'eq'; this.band = 1;
    this.eqView = new EqView({ state, source });

    this.titleEl = el('div', { class: 'dtitle' });
    const head = el('div', { class: 'detail-head' }, [
      el('button', { class: 'ico-btn', onclick: () => this.onClose() }, '✕'),
      el('button', { class: 'ico-btn', onclick: () => this.step(-1) }, '‹'),
      this.titleEl,
      el('button', { class: 'ico-btn', onclick: () => this.step(1) }, '›'),
    ]);

    this.tabEls = {};
    const tabs = el('div', { class: 'dtabs' }, ['eq', 'dyn', 'sends'].map((t) => {
      const label = t === 'eq' ? 'EQ' : t === 'dyn' ? 'Dinâmica' : 'Envios';
      const b = el('button', { class: 'dtab', onclick: () => this.setTab(t) }, label);
      this.tabEls[t] = b; return b;
    }));

    this.bodyEl = el('div', { class: 'dbody' });

    // rodapé: mute + fader do canal
    this.footMute = el('button', { class: 'mute', onclick: () => this._toggleMute() }, 'M');
    this.footFader = new Fader({ vertical: false, onInput: (v) => this.source.send(this._a('/mix/fader'), [{ f: v }]) });
    this.footDb = el('div', { class: 'db big' });
    const foot = el('div', { class: 'dfoot' }, [this.footMute, this.footFader.el, this.footDb]);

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
    if (t === 'eq') this.bodyEl.append(this._buildEq());
    else if (t === 'dyn') this.bodyEl.append(this._buildDyn());
    else this.bodyEl.append(this._buildSends());
    this.refresh();
  }

  // ---- EQ ----
  _buildEq() {
    this.eqOnTog = toggle('EQ', () => !!this.state.get(this._a('/eq/on'), 1), (v) => this.source.send(this._a('/eq/on'), [{ i: v ? 1 : 0 }]));
    this.hpOnTog = toggle('Low-Cut', () => !!this.state.get(this._a('/preamp/hpon'), 0), (v) => this.source.send(this._a('/preamp/hpon'), [{ i: v ? 1 : 0 }]));

    // seletor de banda
    this.bandTabs = {};
    const colors = { hp: '#94a3b8', 1: '#ef4444', 2: '#22c55e', 3: '#eab308', 4: '#38bdf8' };
    const bandRow = el('div', { class: 'band-tabs' }, ['hp', 1, 2, 3, 4].map((b) => {
      const btn = el('button', { class: 'band-tab', style: { color: colors[b] }, onclick: () => this._selBand(b) }, b === 'hp' ? 'HPF' : String(b));
      this.bandTabs[b] = btn; return btn;
    }));

    // sliders FREQ/GAIN/Q
    this.freqF = new Fader({ vertical: false, onInput: (v) => this._setBand('f', v) });
    this.gainF = new Fader({ vertical: false, onInput: (v) => this._setBand('g', v) });
    this.qF = new Fader({ vertical: false, onInput: (v) => this._setBand('q', v) });
    this.freqVal = el('div', { class: 'val' }); this.gainVal = el('div', { class: 'val' }); this.qVal = el('div', { class: 'val' });
    this.gainRow = el('div', { class: 'slider-row' }, [el('div', { class: 'lbl', text: 'Ganho' }), this.gainF.el, this.gainVal]);
    this.qRow = el('div', { class: 'slider-row' }, [el('div', { class: 'lbl', text: 'Q' }), this.qF.el, this.qVal]);

    const sliders = el('div', {}, [
      el('div', { class: 'slider-row' }, [el('div', { class: 'lbl', text: 'Freq' }), this.freqF.el, this.freqVal]),
      this.gainRow, this.qRow,
    ]);

    const sec = el('div', { class: 'section eq-section' }, [
      el('div', { class: 'section-head' }, [el('span', { text: 'Equalização' }), this.eqOnTog, this.hpOnTog]),
      this.eqView.el, bandRow, sliders,
    ]);
    this._selBand(this.band);
    return sec;
  }
  _selBand(b) {
    this.band = b;
    for (const k of Object.keys(this.bandTabs)) this.bandTabs[k].classList.toggle('active', String(k) === String(b));
    const isHp = b === 'hp';
    this.gainRow.style.display = isHp ? 'none' : '';
    this.qRow.style.display = isHp ? 'none' : '';
    this._refreshBand();
  }
  _setBand(param, v) {
    if (this.band === 'hp') { if (param === 'f') this.source.send(this._a('/preamp/hpf'), [{ f: v }]); return; }
    this.source.send(this._a(`/eq/${this.band}/${param}`), [{ f: v }]);
  }
  _refreshBand() {
    if (!this.freqF) return;
    if (this.band === 'hp') {
      const f = this.state.get(this._a('/preamp/hpf'), 0);
      this.freqF.set(f); this.freqVal.textContent = (20 * Math.pow(20, f)).toFixed(0) + ' Hz';
      return;
    }
    const b = this.band;
    const f = this.state.get(this._a(`/eq/${b}/f`), 0.5);
    const g = this.state.get(this._a(`/eq/${b}/g`), 0.5);
    const q = this.state.get(this._a(`/eq/${b}/q`), 0.5);
    this.freqF.set(f); this.gainF.set(g); this.qF.set(q);
    this.freqVal.textContent = fmtHz(f) + ' Hz';
    this.gainVal.textContent = ((g - 0.5) * 30 >= 0 ? '+' : '') + ((g - 0.5) * 30).toFixed(1) + ' dB';
    this.qVal.textContent = (10 * Math.pow(0.03, q)).toFixed(2);
  }

  // ---- Dinâmica ----
  _buildDyn() {
    this.gateTog = toggle('Gate', () => !!this.state.get(this._a('/gate/on'), 0), (v) => this.source.send(this._a('/gate/on'), [{ i: v ? 1 : 0 }]));
    this.gateThr = new Fader({ vertical: false, onInput: (v) => this.source.send(this._a('/gate/thr'), [{ f: v }]) });
    this.dynTog = toggle('Comp', () => !!this.state.get(this._a('/dyn/on'), 0), (v) => this.source.send(this._a('/dyn/on'), [{ i: v ? 1 : 0 }]));
    this.dynThr = new Fader({ vertical: false, onInput: (v) => this.source.send(this._a('/dyn/thr'), [{ f: v }]) });
    const sec = el('div', {}, [
      el('div', { class: 'section' }, [
        el('div', { class: 'section-head' }, [el('span', { text: 'Gate (porta de ruído)' }), this.gateTog]),
        el('div', { class: 'slider-row' }, [el('div', { class: 'lbl', text: 'Limiar' }), this.gateThr.el]),
      ]),
      el('div', { class: 'section' }, [
        el('div', { class: 'section-head' }, [el('span', { text: 'Compressor' }), this.dynTog]),
        el('div', { class: 'slider-row' }, [el('div', { class: 'lbl', text: 'Limiar' }), this.dynThr.el]),
      ]),
    ]);
    return sec;
  }

  // ---- Envios ----
  _buildSends() {
    this.sendF = []; this.sendLbl = [];
    const rows = [];
    for (let b = 1; b <= BUSES; b++) {
      const f = new Fader({ vertical: false, onInput: (v) => this.source.send(this._a(`/mix/${pad2(b)}/level`), [{ f: v }]) });
      const lbl = el('div', { class: 'send-lbl' });
      this.sendF.push(f); this.sendLbl.push(lbl);
      rows.push(el('div', { class: 'send-row' }, [lbl, f.el]));
    }
    return el('div', { class: 'section sends' }, [
      el('div', { class: 'section-head' }, [el('span', { text: 'Envios aos monitores' })]),
      ...rows,
    ]);
  }

  refresh() {
    const name = this.state.get(this._a('/config/name'), `Canal ${this.ch}`);
    this.titleEl.textContent = `Canal ${this.ch} — ${name}`;
    const fader = this.state.get(this._a('/mix/fader'), 0.75);
    const on = this.state.get(this._a('/mix/on'), 1);
    this.footFader.set(fader); this.footDb.textContent = fmtDb(fader) + ' dB';
    this.footMute.classList.toggle('muted', !on);
    this.footMute.textContent = on ? 'M' : '✕';
    if (this.tab === 'eq' && this.eqOnTog) {
      this.eqOnTog.refresh(); this.hpOnTog.refresh(); this._refreshBand(); this.eqView.draw();
    } else if (this.tab === 'dyn' && this.gateTog) {
      this.gateTog.refresh(); this.dynTog.refresh();
      this.gateThr.set(this.state.get(this._a('/gate/thr'), 0.3));
      this.dynThr.set(this.state.get(this._a('/dyn/thr'), 0.6));
    } else if (this.tab === 'sends' && this.sendF) {
      for (let b = 1; b <= BUSES; b++) {
        this.sendF[b - 1].set(this.state.get(this._a(`/mix/${pad2(b)}/level`), 0.4));
        this.sendLbl[b - 1].textContent = this.state.get(`/bus/${pad2(b)}/config/name`, `Monitor ${b}`);
      }
    }
  }

  setRta(rta) { this.eqView.setRta(rta); }
  draw() { if (this.tab === 'eq') this.eqView.draw(); }
}
