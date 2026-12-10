// app.js — ponto de entrada do PWA. Liga fonte -> estado -> interface.

import { makeSource } from './sources.js';
import { MixerState } from './state.js';
import { OperatorView } from './ui-operator.js';
import { MonitorView } from './ui-monitor.js';
import { el } from './widgets.js';

const LS_KEY = 'xair.conn';

class App {
  constructor(root) {
    this.root = root;
    this.state = new MixerState();
    this.source = null;
    this.operator = null;
    this.monitor = null;
    this.view = 'operator';
    this._snapshotted = false;
    this._installEvent = null;
    this._showConnect();
    this._listenInstall();
  }

  // ---------- Tela de conexão ----------
  _showConnect() {
    const saved = this._loadConn();
    const host = el('input', { class: 'field', type: 'text', value: saved.host || location.hostname || 'localhost', placeholder: 'IP do PC com a ponte' });
    const port = el('input', { class: 'field', type: 'number', value: saved.port || 8080 });

    const liveBtn = el('button', { class: 'btn primary' }, 'Conectar à mesa (ao vivo)');
    liveBtn.addEventListener('click', () => {
      const h = host.value.trim() || 'localhost'; const p = parseInt(port.value, 10) || 8080;
      this._saveConn({ host: h, port: p });
      this._start('live', `ws://${h}:${p}`);
    });

    const offlineBtn = el('button', { class: 'btn' }, '▶ Modo Offline (Demo) — sem mesa');
    offlineBtn.addEventListener('click', () => this._start('offline', null));

    const screen = el('div', { class: 'screen connect' }, [
      el('div', { class: 'logo' }, 'MIX·MONITOR'),
      el('div', { class: 'subtitle' }, 'Controlador para mesas Behringer X-Air'),
      el('div', { class: 'card' }, [
        el('h3', {}, 'Explorar sem mesa'),
        el('p', { class: 'muted' }, 'Abra a demonstração completa (mixer, EQ, RTA, Meu Fone) sem hardware e sem ponte.'),
        offlineBtn,
      ]),
      el('div', { class: 'card' }, [
        el('h3', {}, 'Conectar à mesa real'),
        el('p', { class: 'muted' }, 'Requer a Ponte rodando no PC do operador, na mesma rede da mesa.'),
        el('div', { class: 'row' }, [el('label', {}, ['PC/Ponte', host]), el('label', {}, ['Porta', port])]),
        liveBtn,
      ]),
      this._installHint(),
    ]);
    this.root.innerHTML = '';
    this.root.append(screen);
  }

  // ---------- Início da sessão ----------
  _start(mode, wsUrl) {
    this.mode = mode;
    this.source = makeSource(mode, wsUrl);
    this.source.on('osc', (m) => this.state.applyOsc(m));
    this.source.on('status', (st) => this._onStatus(st));
    this.source.on('meters', ({ values }) => this._activeView() && this._activeView().setMeters(values));
    this.source.on('rta', (rta) => { if (this.operator) this.operator.setRta(rta); });

    this.operator = new OperatorView({ state: this.state, source: this.source });
    this.monitor = new MonitorView({ state: this.state, source: this.source });

    this._buildShell();
    this.source.connect();
    this._loop();
  }

  _onStatus(st) {
    if (this.statusDot) {
      const ok = st.connected || st.offline;
      this.statusDot.className = 'status-dot ' + (ok ? 'ok' : st.connecting ? 'wait' : 'bad');
      this.statusText.textContent = st.offline ? 'OFFLINE (DEMO)'
        : st.connected ? `MESA: ${st.model || 'conectada'}`
        : st.connecting ? 'conectando…' : 'procurando ponte/mesa…';
    }
    if (!this._snapshotted && (st.connected || st.offline || st.connecting)) {
      this._snapshotted = true;
      setTimeout(() => this.source.snapshot(), 50);
    }
  }

  _buildShell() {
    this.statusDot = el('div', { class: 'status-dot wait' });
    this.statusText = el('span', { class: 'status-text' }, '…');

    const opBtn = el('button', { class: 'tab active', onclick: () => this._setView('operator') }, 'Operador');
    const monBtn = el('button', { class: 'tab', onclick: () => this._setView('monitor') }, 'Meu Fone');
    this.tabs = { operator: opBtn, monitor: monBtn };

    const installBtn = el('button', { class: 'btn ghost', onclick: () => this._install() }, 'Instalar');
    if (!this._installEvent) installBtn.style.display = 'none';
    this.installBtn = installBtn;

    const back = el('button', { class: 'btn ghost', onclick: () => this._disconnect() }, '⟲ Trocar');

    const bar = el('div', { class: 'topbar' }, [
      el('div', { class: 'brand' }, 'MIX·MONITOR'),
      el('div', { class: 'tabs' }, [opBtn, monBtn]),
      el('div', { class: 'status' }, [this.statusDot, this.statusText]),
      el('div', { class: 'actions' }, [installBtn, back]),
    ]);

    this.viewHost = el('div', { class: 'view-host' }, [this.operator.el]);
    this.root.innerHTML = '';
    this.root.append(el('div', { class: 'app-shell' }, [bar, this.viewHost]));
  }

  _setView(v) {
    this.view = v;
    this.tabs.operator.classList.toggle('active', v === 'operator');
    this.tabs.monitor.classList.toggle('active', v === 'monitor');
    this.viewHost.innerHTML = '';
    this.viewHost.append(v === 'operator' ? this.operator.el : this.monitor.el);
    if (v === 'operator') this.operator.refreshDetail();
    else this.monitor.refresh();
  }

  _activeView() { return this.view === 'operator' ? this.operator : this.monitor; }

  _disconnect() {
    if (this.source) this.source.disconnect();
    this._snapshotted = false;
    cancelAnimationFrame(this._raf);
    this.state = new MixerState();
    this._showConnect();
  }

  _loop() {
    const tick = () => {
      const v = this._activeView();
      if (v) v.draw();
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  // ---------- PWA install ----------
  _listenInstall() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); this._installEvent = e;
      if (this.installBtn) this.installBtn.style.display = '';
    });
  }
  async _install() {
    if (!this._installEvent) return;
    this._installEvent.prompt();
    await this._installEvent.userChoice;
    this._installEvent = null;
    if (this.installBtn) this.installBtn.style.display = 'none';
  }
  _installHint() {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return el('p', { class: 'muted small' }, isIos
      ? 'iPhone: toque em Compartilhar e "Adicionar à Tela de Início" para instalar.'
      : 'Dica: no navegador, use "Instalar app" / "Adicionar à tela de início".');
  }

  _loadConn() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (_) { return {}; } }
  _saveConn(c) { try { localStorage.setItem(LS_KEY, JSON.stringify(c)); } catch (_) {} }
}

// Service worker (instalação PWA / cache do shell)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

window.addEventListener('DOMContentLoaded', () => new App(document.getElementById('app')));
