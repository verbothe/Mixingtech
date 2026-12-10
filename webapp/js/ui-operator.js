// ui-operator.js — tela do operador: mixer de canais + detalhe (EQ/dyn/sends).

import { el, Fader, Meter, colorFor } from './widgets.js';
import { fmtDb, fmtPan } from './maps.js';
import { EqView } from './eq-view.js';
import { CHANNELS, BUSES, pad2 } from './model.js';

/** Uma tira de canal (fader + medidor + mute + nome). */
class Strip {
  constructor(kind, index, state, source, onSelect) {
    this.kind = kind; this.index = index; this.state = state; this.source = source;
    this.prefix = kind === 'ch' ? `/ch/${pad2(index)}` : kind === 'bus' ? `/bus/${pad2(index)}` : '/lr';

    this.meter = new Meter({ width: 7, height: 150 });
    this.fader = new Fader({ onInput: (v) => this.source.send(`${this.prefix}/mix/fader`, [{ f: v }]) });
    this.dbLabel = el('div', { class: 'db' });
    this.nameEl = el('div', { class: 'strip-name' });
    this.colorBar = el('div', { class: 'color-bar' });
    this.muteBtn = el('button', { class: 'mute', onclick: () => this._toggleMute() }, 'MUTE');
    this.panEl = el('div', { class: 'pan' });

    const faderRow = el('div', { class: 'fader-row' }, [this.meter.el, this.fader.el]);
    this.el = el('div', { class: 'strip ' + kind, onclick: (e) => { if (e.target.tagName !== 'BUTTON') onSelect && onSelect(this); } }, [
      this.colorBar, this.nameEl, faderRow, this.dbLabel, this.panEl, this.muteBtn,
    ]);
    this._subscribe();
    this.update();
  }

  _toggleMute() {
    const on = this.state.get(`${this.prefix}/mix/on`, 1);
    this.source.send(`${this.prefix}/mix/on`, [{ i: on ? 0 : 1 }]);
  }

  _subscribe() {
    const s = this.state;
    for (const suf of ['/mix/fader', '/mix/on', '/mix/pan', '/config/name', '/config/color']) {
      s.subscribe(`${this.prefix}${suf}`, () => this.update());
    }
  }

  update() {
    const s = this.state;
    const fader = s.get(`${this.prefix}/mix/fader`, 0.75);
    const on = s.get(`${this.prefix}/mix/on`, 1);
    const name = s.get(`${this.prefix}/config/name`, this.kind === 'lr' ? 'Main' : `${this.index}`);
    const color = s.get(`${this.prefix}/config/color`, this.index);
    this.fader.set(fader);
    this.dbLabel.textContent = fmtDb(fader);
    this.nameEl.textContent = name;
    this.colorBar.style.background = colorFor(color);
    this.muteBtn.classList.toggle('muted', !on);
    this.muteBtn.textContent = on ? 'MUTE' : 'MUTADO';
    if (this.kind === 'ch') { this.panEl.textContent = fmtPan(s.get(`${this.prefix}/mix/pan`, 0.5)); this.panEl.style.display = ''; }
    else this.panEl.style.display = 'none';
  }

  setMeter(v) { this.meter.setLevel(v); }
  setSelected(on) { this.el.classList.toggle('selected', on); }
}

/** Botão de alternância (toggle) reutilizável. */
function toggle(label, getOn, onClick) {
  const b = el('button', { class: 'toggle', onclick: () => onClick(!getOn()) }, label);
  const refresh = () => b.classList.toggle('on', getOn());
  refresh();
  return { el: b, refresh };
}

export class OperatorView {
  constructor({ state, source }) {
    this.state = state; this.source = source;
    this.strips = [];
    this.selected = 1;

    // Tiras de canal
    const chStrips = [];
    for (let c = 1; c <= CHANNELS; c++) {
      const st = new Strip('ch', c, state, source, (s) => this.select(s.index));
      this.strips.push(st); chStrips.push(st.el);
    }
    // Buses + Main
    const busStrips = [];
    for (let b = 1; b <= BUSES; b++) {
      const st = new Strip('bus', b, state, source, null);
      this.busStrips = this.busStrips || []; this.busStrips.push(st); busStrips.push(st.el);
    }
    this.mainStrip = new Strip('lr', 1, state, source, null);

    this.mixerEl = el('div', { class: 'mixer' }, [
      el('div', { class: 'strips channels' }, chStrips),
      el('div', { class: 'strips buses' }, [el('div', { class: 'group-label', text: 'MONITORES' }), ...busStrips]),
      el('div', { class: 'strips main' }, [el('div', { class: 'group-label', text: 'MAIN' }), this.mainStrip.el]),
    ]);

    // Detalhe do canal
    this.eqView = new EqView({ state, source });
    this.detailEl = this._buildDetail();

    this.el = el('div', { class: 'operator' }, [this.mixerEl, this.detailEl]);
    this.select(1);
  }

  _buildDetail() {
    const ch = () => this.selected;
    const addr = (suf) => `/ch/${pad2(ch())}${suf}`;

    this.detailTitle = el('div', { class: 'detail-title' });

    // EQ: liga/desliga, HPF, Q por banda
    this.eqOnTog = toggle('EQ', () => !!this.state.get(addr('/eq/on'), 1), (v) => this.source.send(addr('/eq/on'), [{ i: v ? 1 : 0 }]));
    this.hpOnTog = toggle('Low-Cut', () => !!this.state.get(addr('/preamp/hpon'), 0), (v) => this.source.send(addr('/preamp/hpon'), [{ i: v ? 1 : 0 }]));
    const qControls = el('div', { class: 'q-row' });
    this.qFaders = [];
    for (let b = 1; b <= 4; b++) {
      const f = new Fader({ vertical: false, onInput: (v) => this.source.send(addr(`/eq/${b}/q`), [{ f: v }]) });
      this.qFaders.push(f);
      qControls.append(el('div', { class: 'q-cell' }, [el('span', { class: 'q-lbl', text: 'Q' + b }), f.el]));
    }

    const eqSection = el('div', { class: 'section eq-section' }, [
      el('div', { class: 'section-head' }, [el('span', { text: 'Equalização' }), this.eqOnTog.el, this.hpOnTog.el]),
      this.eqView.el,
      qControls,
    ]);

    // Gate + Compressor
    this.gateTog = toggle('Gate', () => !!this.state.get(addr('/gate/on'), 0), (v) => this.source.send(addr('/gate/on'), [{ i: v ? 1 : 0 }]));
    this.gateThr = new Fader({ vertical: false, onInput: (v) => this.source.send(addr('/gate/thr'), [{ f: v }]) });
    this.dynTog = toggle('Comp', () => !!this.state.get(addr('/dyn/on'), 0), (v) => this.source.send(addr('/dyn/on'), [{ i: v ? 1 : 0 }]));
    this.dynThr = new Fader({ vertical: false, onInput: (v) => this.source.send(addr('/dyn/thr'), [{ f: v }]) });
    const dynSection = el('div', { class: 'section' }, [
      el('div', { class: 'section-head' }, [el('span', { text: 'Dinâmica' })]),
      el('div', { class: 'dyn-row' }, [this.gateTog.el, el('span', { class: 'mini', text: 'Limiar' }), this.gateThr.el]),
      el('div', { class: 'dyn-row' }, [this.dynTog.el, el('span', { class: 'mini', text: 'Limiar' }), this.dynThr.el]),
    ]);

    // Sends para os buses
    this.sendFaders = [];
    const sendRows = el('div', { class: 'sends' });
    for (let b = 1; b <= BUSES; b++) {
      const f = new Fader({ vertical: false, onInput: (v) => this.source.send(addr(`/mix/${pad2(b)}/level`), [{ f: v }]) });
      this.sendFaders.push(f);
      const label = el('span', { class: 'send-lbl' });
      this._sendLabels = this._sendLabels || []; this._sendLabels.push(label);
      sendRows.append(el('div', { class: 'send-row' }, [label, f.el]));
    }
    const sendSection = el('div', { class: 'section' }, [
      el('div', { class: 'section-head' }, [el('span', { text: 'Envios aos monitores' })]),
      sendRows,
    ]);

    // atualiza detalhe quando o estado do canal muda
    this.state.subscribeAny((address) => {
      if (address.startsWith(`/ch/${pad2(this.selected)}`)) this.refreshDetail();
    });

    return el('div', { class: 'detail' }, [this.detailTitle, eqSection, dynSection, sendSection]);
  }

  select(c) {
    this.selected = c;
    this.strips.forEach((s) => s.setSelected(s.index === c));
    this.eqView.setChannel(c);
    this.refreshDetail();
  }

  refreshDetail() {
    const c = this.selected;
    const addr = (suf) => `/ch/${pad2(c)}${suf}`;
    const name = this.state.get(addr('/config/name'), `Canal ${c}`);
    this.detailTitle.textContent = `Canal ${c} — ${name}`;
    this.eqOnTog.refresh(); this.hpOnTog.refresh();
    this.gateTog.refresh(); this.dynTog.refresh();
    for (let b = 1; b <= 4; b++) this.qFaders[b - 1].set(this.state.get(addr(`/eq/${b}/q`), 0.5));
    this.gateThr.set(this.state.get(addr('/gate/thr'), 0.3));
    this.dynThr.set(this.state.get(addr('/dyn/thr'), 0.6));
    for (let b = 1; b <= BUSES; b++) {
      this.sendFaders[b - 1].set(this.state.get(addr(`/mix/${pad2(b)}/level`), 0.4));
      this._sendLabels[b - 1].textContent = this.state.get(`/bus/${pad2(b)}/config/name`, `Monitor ${b}`);
    }
    this.eqView.draw();
  }

  /** Recebe meters (array por canal 0..n). */
  setMeters(values) {
    for (let i = 0; i < this.strips.length && i < values.length; i++) this.strips[i].setMeter(values[i]);
  }

  setRta(rta) { this.eqView.setRta(rta); }

  /** Loop de desenho (chamado em rAF pelo app). */
  draw() {
    for (const s of this.strips) s.meter.draw();
    if (this.busStrips) for (const s of this.busStrips) s.meter.draw();
    this.mainStrip.meter.draw();
    this.eqView.draw();
  }
}
