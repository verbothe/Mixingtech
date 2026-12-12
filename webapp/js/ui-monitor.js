// ui-monitor.js — "Meu Fone": tela do músico. Ajusta o próprio mix de in-ear.
// Travada ao bus escolhido: não acessa o mix da casa nem o fone dos outros.

import { el, Fader, Meter, colorFor } from './widgets.js';
import { fmtDb } from './maps.js';
import { CHANNELS, BUSES, pad2 } from './model.js';

export class MonitorView {
  constructor({ state, source }) {
    this.state = state; this.source = source;
    this.bus = 1;
    this.rows = [];

    // seletor de monitor
    this.busButtons = [];
    const selector = el('div', { class: 'bus-selector' }, [el('span', { class: 'sel-lbl', text: 'MEU MONITOR:' })]);
    for (let b = 1; b <= BUSES; b++) {
      const btn = el('button', { class: 'bus-btn', onclick: () => this.setBus(b) }, String(b));
      this.busButtons.push(btn); selector.append(btn);
    }

    // "meu volume" (fader mestre do bus)
    this.myMeter = new Meter({ width: 10, height: 120 });
    this.myFader = new Fader({ onInput: (v) => this.source.send(`/bus/${pad2(this.bus)}/mix/fader`, [{ f: v }]) });
    this.myDb = el('div', { class: 'mv-db' });
    this.myName = el('div', { class: 'my-name' });
    const myVol = el('div', { class: 'my-volume' }, [
      el('div', { class: 'mv-title', text: 'MEU VOLUME' }), this.myName,
      el('div', { class: 'fader-wrap' }, [this.myFader.el, this.myMeter.el]), this.myDb,
    ]);

    // lista de instrumentos (sends do bus)
    this.listEl = el('div', { class: 'mix-list' });
    this._buildList();

    this.el = el('div', { class: 'monitor' }, [
      el('div', { class: 'mon-head' }, [
        el('div', { class: 'mh-sub' }, 'Monitor pessoal'),
        el('div', { class: 'mh-title' }, 'Meu Fone'),
        el('div', { class: 'mh-badge' }, 'Cada músico controla o próprio fone'),
      ]),
      selector,
      el('div', { class: 'monitor-body' }, [myVol, this.listEl]),
    ]);

    this.state.subscribeAny((address) => this._onChange(address));
    this.setBus(1);
  }

  _buildList() {
    this.listEl.innerHTML = '';
    this.rows = [];
    for (let c = 1; c <= CHANNELS; c++) {
      const meter = new Meter({ width: 6, height: 26, vertical: true });
      const fader = new Fader({ vertical: false, onInput: (v) => this.source.send(`/ch/${pad2(c)}/mix/${pad2(this.bus)}/level`, [{ f: v }]) });
      const name = el('div', { class: 'inst-name' });
      const dot = el('div', { class: 'inst-dot' });
      const muteBtn = el('button', { class: 'inst-mute', onclick: () => this._toggleSend(c) }, '🔈');
      const row = el('div', { class: 'inst-row' }, [dot, name, meter.el, fader.el, muteBtn]);
      this.rows.push({ c, fader, meter, name, dot, muteBtn });
      this.listEl.append(row);
    }
  }

  _toggleSend(c) {
    const a = `/ch/${pad2(c)}/mix/${pad2(this.bus)}/on`;
    const on = this.state.get(a, 1);
    this.source.send(a, [{ i: on ? 0 : 1 }]);
  }

  setBus(b) {
    this.bus = b;
    this.busButtons.forEach((btn, i) => btn.classList.toggle('active', i + 1 === b));
    this.refresh();
  }

  refresh() {
    const b = this.bus;
    this.myName.textContent = this.state.get(`/bus/${pad2(b)}/config/name`, `Monitor ${b}`);
    const bf = this.state.get(`/bus/${pad2(b)}/mix/fader`, 0.75);
    this.myFader.set(bf); this.myDb.textContent = fmtDb(bf) + ' dB';
    for (const r of this.rows) {
      r.name.textContent = this.state.get(`/ch/${pad2(r.c)}/config/name`, `Canal ${r.c}`);
      r.dot.style.background = colorFor(this.state.get(`/ch/${pad2(r.c)}/config/color`, r.c));
      r.fader.set(this.state.get(`/ch/${pad2(r.c)}/mix/${pad2(b)}/level`, 0.4));
      const on = this.state.get(`/ch/${pad2(r.c)}/mix/${pad2(b)}/on`, 1);
      r.muteBtn.classList.toggle('off', !on);
      r.muteBtn.textContent = on ? '🔈' : '🔇';
    }
  }

  _onChange(address) {
    const b = pad2(this.bus);
    if (address.includes(`/mix/${b}/`) || address.startsWith(`/bus/${b}`) || address.includes('/config/name') || address.includes('/config/color')) {
      this.refresh();
    }
  }

  setMeters(values) {
    for (const r of this.rows) if (values[r.c - 1] !== undefined) r.meter.setLevel(values[r.c - 1]);
    // "meu volume" mostra a soma aproximada do que está indo pro bus
    let sum = 0;
    for (const r of this.rows) sum += (values[r.c - 1] || 0) * this.state.get(`/ch/${pad2(r.c)}/mix/${pad2(this.bus)}/level`, 0);
    this.myMeter.setLevel(Math.min(1, sum / 3));
  }

  draw() { this.myMeter.draw(); for (const r of this.rows) r.meter.draw(); }
}
