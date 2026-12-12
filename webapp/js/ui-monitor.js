// ui-monitor.js — "Meu Fone": tela do músico. Ajusta o próprio mix de in-ear.
// Linhas horizontais (como o AX Control em retrato). Travada ao bus escolhido.

import { el, Fader, Meter, colorFor } from './widgets.js';
import { fmtDb } from './maps.js';
import { CHANNELS, BUSES, pad2 } from './model.js';

export class MonitorView {
  constructor({ state, source }) {
    this.state = state; this.source = source;
    this.bus = 1;
    this.locked = false;
    this.rows = [];

    // cabeçalho
    this.headSub = el('div', { class: 'mon-sub' }, 'Livre · quem entrar neste fone recebe esta mix');
    this.headTitle = el('div', { class: 'mon-title' }, 'Monitor');
    this.headChip = el('div', { class: 'mon-chip' }, 'AUX 1');

    // seletor de monitor (qual fone estou ajustando)
    this.busButtons = [];
    const selector = el('div', { class: 'bus-selector' }, [el('span', { class: 'sel-lbl', text: 'MEU FONE:' })]);
    for (let b = 1; b <= BUSES; b++) {
      const btn = el('button', { class: 'bus-btn', onclick: () => this.setBus(b) }, String(b));
      this.busButtons.push(btn); selector.append(btn);
    }
    this.selector = selector;

    // lista de fontes (sends do bus) em linhas
    this.listEl = el('div', { class: 'mon-list' });

    // "Fone do músico" — volume geral do fone (fader do bus)
    this.myMeter = new Meter({ width: 300, height: 10, vertical: false });
    this.myFader = new Fader({ vertical: false, onInput: (v) => this.source.send(`/bus/${pad2(this.bus)}/mix/fader`, [{ f: v }]) });
    this.myFader.el.classList.add('round');
    this.myDb = el('div', { class: 'mr-db' });
    const masterRow = el('div', { class: 'mon-row master' }, [
      el('div', { class: 'mr-head' }, [el('span', { class: 'mr-ico' }, '🎧'), el('div', { class: 'mr-name' }, 'Master')]),
      el('div', { class: 'mr-ctl' }, [this.myFader.el, this.myDb]),
      el('div', { class: 'mr-meter' }, [this.myMeter.canvas]),
    ]);
    this.masterSec = el('div', { class: 'mon-master' }, [
      el('div', { class: 'mon-grouplbl' }, 'Fone do músico'), masterRow,
    ]);

    this._buildList();

    this.el = el('div', { class: 'monitor' }, [
      el('div', { class: 'mon-head' }, [
        this.headSub, this.headTitle, this.headChip,
      ]),
      selector,
      el('div', { class: 'mon-grouplbl top' }, 'Fontes'),
      this.listEl,
      this.masterSec,
    ]);

    this.state.subscribeAny((address) => this._onChange(address));
    this.setBus(1);
  }

  _buildList() {
    this.listEl.innerHTML = '';
    this.rows = [];
    for (let c = 1; c <= CHANNELS; c++) {
      const meter = new Meter({ width: 300, height: 8, vertical: false });
      const fader = new Fader({ vertical: false, onInput: (v) => { this.source.send(`/ch/${pad2(c)}/mix/${pad2(this.bus)}/level`, [{ f: v }]); db.textContent = fmtDb(v) + ' dB'; } });
      fader.el.classList.add('round');
      const badge = el('div', { class: 'ch-chip' }, `CH ${c}`);
      const name = el('div', { class: 'mr-name' });
      const db = el('div', { class: 'mr-db' });
      const row = el('div', { class: 'mon-row', onclick: (e) => { if (e.target.closest('.ch-chip')) this._toggleSend(c); } }, [
        el('div', { class: 'mr-head' }, [badge, name]),
        el('div', { class: 'mr-ctl' }, [fader.el, db]),
        el('div', { class: 'mr-meter' }, [meter.canvas]),
      ]);
      this.rows.push({ c, fader, meter, name, db, badge, row });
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

  // trava este fone a um único AUX (login de músico/monitor)
  lockBus(b) {
    this.locked = true;
    if (this.selector) this.selector.style.display = 'none';
    this.headSub.textContent = 'Seu retorno pessoal · você ajusta somente o seu fone';
    this.setBus(b);
  }

  refresh() {
    const b = this.bus;
    const bname = this.state.get(`/bus/${pad2(b)}/config/name`, `Monitor ${b}`);
    this.headTitle.textContent = bname;
    this.headChip.textContent = `${bname} · AUX ${b}`;
    const bf = this.state.get(`/bus/${pad2(b)}/mix/fader`, 0.75);
    this.myFader.set(bf); this.myDb.textContent = fmtDb(bf) + ' dB';
    for (const r of this.rows) {
      r.name.textContent = this.state.get(`/ch/${pad2(r.c)}/config/name`, `Canal ${r.c}`);
      r.fader.set(this.state.get(`/ch/${pad2(r.c)}/mix/${pad2(b)}/level`, 0.4));
      r.db.textContent = fmtDb(this.state.get(`/ch/${pad2(r.c)}/mix/${pad2(b)}/level`, 0.4)) + ' dB';
      const on = this.state.get(`/ch/${pad2(r.c)}/mix/${pad2(b)}/on`, 1);
      r.row.classList.toggle('muted', !on);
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
    let sum = 0;
    for (const r of this.rows) sum += (values[r.c - 1] || 0) * this.state.get(`/ch/${pad2(r.c)}/mix/${pad2(this.bus)}/level`, 0);
    this.myMeter.setLevel(Math.min(1, sum / 3));
  }

  draw() { this.myMeter.draw(); for (const r of this.rows) r.meter.draw(); }
}
