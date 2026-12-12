// app.js — ponto de entrada do PWA. Navegação inferior + telas fixas.

import { makeSource } from './sources.js';
import { MixerState } from './state.js';
import { MixerView, ChannelDetail } from './ui-operator.js';
import { MonitorView } from './ui-monitor.js';
import { el } from './widgets.js';

const LS_KEY = 'xair.conn';
export const APP_VERSION = 'v5 · 2026-12-12';

class App {
  constructor(root) {
    this.root = root;
    this.state = new MixerState();
    this.view = 'mixer';
    this.detailOpen = false;
    this._snapshotted = false;
    this._installEvent = null;
    this._status = { connected: false };
    this._listenInstall();
    this._showConnect();
  }

  /* ---------------- Conexão ---------------- */
  _showConnect() {
    const saved = this._loadConn();
    const host = el('input', { class: 'field', type: 'text', value: saved.host || location.hostname || 'localhost' });
    const port = el('input', { class: 'field', type: 'number', value: saved.port || 8080 });
    const liveBtn = el('button', { class: 'btn primary' }, 'Conectar à mesa (ao vivo)');
    liveBtn.addEventListener('click', () => {
      const h = host.value.trim() || 'localhost'; const p = parseInt(port.value, 10) || 8080;
      this._saveConn({ host: h, port: p }); this._start('live', `ws://${h}:${p}`);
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
      el('div', { class: 'build-tag' }, APP_VERSION),
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  /* ---------------- Sessão ---------------- */
  _start(mode, wsUrl) {
    this.mode = mode;
    this.source = makeSource(mode, wsUrl);
    this.source.on('osc', (m) => this.state.applyOsc(m));
    this.source.on('status', (st) => this._onStatus(st));
    this.source.on('meters', ({ values }) => { const v = this._activeView(); if (v && v.setMeters) v.setMeters(values); });
    this.source.on('rta', (rta) => { if (this.detail) this.detail.setRta(rta); });

    this.mixer = new MixerView({ state: this.state, source: this.source, onOpenDetail: (c) => this._openDetail(c) });
    this.monitor = new MonitorView({ state: this.state, source: this.source });
    this.detail = new ChannelDetail({ state: this.state, source: this.source, onClose: () => this._closeDetail() });

    this._buildShell();
    this.source.connect();
    this._loop();
  }

  _buildShell() {
    this.vtitle = el('div', { class: 'vtitle' }, 'Mixer');
    this.statusDot = el('div', { class: 'status-dot wait' });
    this.statusText = el('span', { class: 'status-text' }, '…');
    const vhead = el('div', { class: 'vhead' }, [this.vtitle, el('div', { class: 'status' }, [this.statusDot, this.statusText])]);

    this.viewHost = el('div', { class: 'view-host' });

    this.navItems = {};
    const nav = el('div', { class: 'bottom-nav' }, [
      this._navItem('mixer', '🎚️', 'Mixer'),
      this._navItem('monitor', '🎧', 'Meu Fone'),
      this._navItem('config', '⚙️', 'Config'),
    ]);

    this.vhead = vhead;
    this.mainCol = el('div', { class: 'main-col' }, [vhead, this.viewHost]);
    this.root.innerHTML = '';
    this.root.append(el('div', { class: 'app-shell' }, [this.mainCol, nav]));
    // re-encaixa o painel de canal ao girar/redimensionar (overlay ↔ lateral)
    window.addEventListener('resize', () => { if (this.detailOpen) this._openDetail(this.detail.ch); });
    this._setView('mixer');
  }

  _navItem(key, icon, label) {
    const b = el('button', { class: 'nav-item', onclick: () => this._setView(key) }, [
      el('div', { class: 'ic' }, icon), el('div', {}, label),
    ]);
    this.navItems[key] = b; return b;
  }

  _setView(v) {
    if (this.detailOpen) this._closeDetail();
    this.view = v;
    for (const k of Object.keys(this.navItems)) this.navItems[k].classList.toggle('active', k === v);
    this.vtitle.textContent = v === 'mixer' ? 'Mixer' : v === 'monitor' ? 'Meu Fone' : 'Configurações';
    this.viewHost.innerHTML = '';
    if (v === 'mixer') { this.viewHost.append(this.mixer.el); this.mixer._recalc && this.mixer._recalc(); }
    else if (v === 'monitor') { this.viewHost.append(this.monitor.el); this.monitor.refresh(); }
    else this.viewHost.append(this._buildConfig());
  }

  _activeView() { return this.view === 'mixer' ? this.mixer : this.view === 'monitor' ? this.monitor : null; }

  _isWide() { return window.matchMedia('(min-width:900px)').matches; }

  _openDetail(c) {
    this.detailOpen = true;
    const d = this.detail.el;
    if (d.parentNode) d.parentNode.removeChild(d);
    if (this._isWide() && this.view === 'mixer') {
      // painel encaixado ao lado dos faders (paisagem/desktop)
      d.classList.add('docked');
      if (!this.dock) this.dock = el('div', { class: 'editor-dock' });
      this.dock.innerHTML = ''; this.dock.append(d);
      this.viewHost.classList.add('with-dock');
      if (this.dock.parentNode !== this.viewHost) this.viewHost.append(this.dock);
    } else {
      // tela cheia (celular retrato)
      d.classList.remove('docked');
      this.viewHost.classList.remove('with-dock');
      if (this.dock && this.dock.parentNode) this.dock.parentNode.removeChild(this.dock);
      document.body.append(d);
    }
    if (this.mixer.setSelected) this.mixer.setSelected(c);
    this.detail.open(c);
    if (this.mixer._recalc) this.mixer._recalc();
  }
  _closeDetail() {
    this.detailOpen = false;
    const d = this.detail.el;
    if (d.parentNode) d.parentNode.removeChild(d);
    this.viewHost.classList.remove('with-dock');
    if (this.dock && this.dock.parentNode) this.dock.parentNode.removeChild(this.dock);
    if (this.mixer && this.mixer.setSelected) this.mixer.setSelected(null);
    if (this.mixer && this.mixer._recalc) this.mixer._recalc();
  }

  _buildConfig() {
    const st = this._status;
    const installBtn = el('button', { class: 'btn' }, 'Instalar na tela de início');
    installBtn.addEventListener('click', () => this._install());
    if (!this._installEvent) installBtn.style.display = 'none';
    const trocar = el('button', { class: 'btn' }, 'Trocar conexão');
    trocar.addEventListener('click', () => this._disconnect());
    return el('div', { class: 'config' }, [
      el('div', { class: 'kv' }, [el('b', {}, 'Modo'), el('span', {}, this.mode === 'offline' ? 'Offline (Demo)' : 'Ao vivo')]),
      el('div', { class: 'kv' }, [el('b', {}, 'Mesa'), el('span', {}, st.model || st.mixer || '—')]),
      el('div', { class: 'kv' }, [el('b', {}, 'Estado'), el('span', {}, st.connected || st.offline ? 'conectado' : 'sem conexão')]),
      installBtn, trocar,
      el('p', { class: 'muted small' }, 'Mix·Monitor — controlador para Behringer X-Air. Uso local pela ponte; a demo roda sem mesa.'),
      this._installHint(),
      el('div', { class: 'kv' }, [el('b', {}, 'Versão'), el('span', {}, APP_VERSION)]),
    ]);
  }

  _onStatus(st) {
    this._status = st;
    if (this.statusDot) {
      const ok = st.connected || st.offline;
      this.statusDot.className = 'status-dot ' + (ok ? 'ok' : st.connecting ? 'wait' : 'bad');
      this.statusText.textContent = st.offline ? 'Offline (demo)'
        : st.connected ? (st.model || 'conectada') : st.connecting ? 'conectando…' : 'procurando…';
    }
    if (!this._snapshotted && (st.connected || st.offline || st.connecting)) {
      this._snapshotted = true; setTimeout(() => this.source.snapshot(), 50);
    }
    if (this.view === 'config') this._setView('config'); // atualiza infos
  }

  _loop() {
    const tick = () => {
      if (this.detailOpen) this.detail.draw();
      else { const v = this._activeView(); if (v && v.draw) v.draw(); }
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  _disconnect() {
    if (this.source) this.source.disconnect();
    cancelAnimationFrame(this._raf);
    this._snapshotted = false; this.detailOpen = false;
    this.state = new MixerState();
    this._showConnect();
  }

  /* ---------------- PWA ---------------- */
  _listenInstall() {
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this._installEvent = e; });
  }
  async _install() {
    if (!this._installEvent) return;
    this._installEvent.prompt(); await this._installEvent.userChoice; this._installEvent = null;
    if (this.view === 'config') this._setView('config');
  }
  _installHint() {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return el('p', { class: 'muted small' }, isIos
      ? 'iPhone: toque em Compartilhar e "Adicionar à Tela de Início".'
      : 'Dica: no navegador, use "Instalar app" / "Adicionar à tela de início".');
  }
  _loadConn() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (_) { return {}; } }
  _saveConn(c) { try { localStorage.setItem(LS_KEY, JSON.stringify(c)); } catch (_) {} }
}

if ('serviceWorker' in navigator) {
  // recarrega uma vez quando um service worker novo assume o controle
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return; reloaded = true; window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.update(); // força checagem de versão nova a cada abertura
      setInterval(() => reg.update(), 60 * 60 * 1000);
    }).catch(() => {});
  });
}
window.addEventListener('DOMContentLoaded', () => new App(document.getElementById('app')));
