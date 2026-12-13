// app.js — ponto de entrada do PWA. Navegação no topo + telas fixas.

import { makeSource } from './sources.js';
import { MixerState } from './state.js';
import { MixerView, ChannelDetail } from './ui-operator.js';
import { MonitorView } from './ui-monitor.js';
import { Scenes } from './scenes.js';
import { el, SETTINGS, saveSettings } from './widgets.js';

const LS_KEY = 'xair.conn';
export const APP_VERSION = 'v24 · 2026-12-13';

/* Altura real da área visível (px). No iPhone, "100%"/"100dvh" às vezes não
   batem com o que aparece e sobra uma faixa preta embaixo. Travando a altura
   do app no window.innerHeight o app preenche exatamente a tela. */
function setAppVH() {
  const h = window.innerHeight;
  if (h) document.documentElement.style.setProperty('--vh', h + 'px');
}
setAppVH();
window.addEventListener('resize', setAppVH);
window.addEventListener('orientationchange', () => { setAppVH(); setTimeout(setAppVH, 250); });
if (window.visualViewport) window.visualViewport.addEventListener('resize', setAppVH);

/* ---- logo e ícones (SVG próprios) ---- */
function axLogo() {
  const n = el('div', { class: 'ax-logo' });
  n.innerHTML = '<svg class="mark" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">'
    + '<path d="M5 6 L16 15 L27 6 L23 6 L16 11 L9 6 Z" fill="#28b4e6"/>'
    + '<path d="M5 26 L16 17 L27 26 L23 26 L16 21 L9 26 Z" fill="#28b4e6"/>'
    + '<rect x="14.5" y="13" width="3" height="6" rx="1" fill="#28b4e6"/></svg>'
    + '<span>Mix·Monitor</span>';
  return n;
}
const iconMixer = () => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="6" y1="4" x2="6" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/><line x1="18" y1="4" x2="18" y2="20"/><rect x="3" y="8" width="6" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="9" y="13" width="6" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="15" y="6" width="6" height="4" rx="1" fill="currentColor" stroke="none"/></svg>';
const iconHeadphone = () => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5" fill="currentColor" stroke="none"/><rect x="17" y="14" width="4" height="6" rx="1.5" fill="currentColor" stroke="none"/></svg>';
const iconGear = () => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>';
const iconScenes = () => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M8 5l-2 4M13 5l-2 4M18 5l-2 4"/></svg>';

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
    const offlineBtn = el('button', { class: 'btn' }, '▶ Abrir demonstração (sem mesa)');
    offlineBtn.addEventListener('click', () => this._start('offline', null));

    const demoCard = el('button', { class: 'list-card', onclick: () => this._start('offline', null) }, [
      el('div', { class: 'ic-badge' }, '✦'),
      el('div', { class: 'lc-txt' }, [el('b', {}, 'Demonstração'), el('span', {}, 'Monte a mix sem a mesa. Mixer, EQ, RTA e Meu Fone.')]),
      el('div', { class: 'chev' }, '›'),
    ]);

    const screen = el('div', { class: 'screen connect' }, [
      axLogo(),
      el('div', { class: 'hello' }, 'Bem-vindo'),
      el('div', { class: 'hello-sub' }, 'Controlador para mesas Behringer X-Air (XR18/XR16/XR12).'),
      demoCard,
      el('div', { class: 'card' }, [
        el('h3', {}, 'Conectar à mesa'),
        el('p', { class: 'muted' }, 'Requer a Ponte rodando no PC do operador, na mesma rede Wi-Fi da mesa. A ponte acha a mesa sozinha — você não digita o IP da mesa, nem perde a conexão se ela cair e voltar.'),
        el('div', { class: 'row' }, [el('label', {}, ['PC / Ponte', host]), el('label', {}, ['Porta', port])]),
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

    this.mixer = new MixerView({ state: this.state, source: this.source, onOpenDetail: (c) => this._openDetail(c), onConfig: () => this._setView('config'), onMonitor: () => this._setView('monitor'), onScenes: () => this._setView('scenes') });
    this.monitor = new MonitorView({ state: this.state, source: this.source });
    this.detail = new ChannelDetail({ state: this.state, source: this.source, onClose: () => this._closeDetail() });

    this.source.connect();
    this._showRole();
  }

  /* ---------------- Login (quem é quem) ---------------- */
  _showRole() {
    const li = (t) => el('li', {}, [el('span', { class: 'ck' }, '✓'), el('span', {}, t)]);
    const card = (cls, ic, title, sub, items, link, onClick) => el('button', { class: 'role-card ' + cls, onclick: onClick }, [
      el('div', { class: 'rc-ic ' + cls }, ic),
      el('div', { class: 'rc-title' }, title),
      el('div', { class: 'rc-sub' }, sub),
      el('ul', { class: 'rc-list' }, items.map(li)),
      el('div', { class: 'rc-link' }, link + ' ›'),
    ]);
    const opCard = card('op', '🎛', 'Modo Operador', 'Para quem opera a mesa.',
      ['O mixer completo da mesa', 'EQ, gate e compressor por canal', 'RTA e todos os auxiliares'],
      'Entrar como operador', () => this._enter('operator'));
    const monCard = card('mon', '🎧', 'Modo Músico', 'Para quem toca e quer o próprio retorno.',
      ['Sem conta: escolha o seu fone', 'Monte a sua própria mix', 'Controla apenas o seu retorno'],
      'Entrar como músico', () => this._showBusPicker());
    const screen = el('div', { class: 'screen connect' }, [
      axLogo(),
      el('div', { class: 'hello' }, 'Quem é você?'),
      el('div', { class: 'hello-sub' }, 'Escolha o seu acesso. Dá para trocar depois.'),
      opCard, monCard,
      el('button', { class: 'linkbtn', onclick: () => this._showConnect() }, '‹ Voltar'),
      el('div', { class: 'build-tag' }, APP_VERSION),
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  _showBusPicker() {
    const grid = el('div', { class: 'bus-grid' });
    for (let b = 1; b <= 6; b++) {
      const name = this.state.get(`/bus/${String(b).padStart(2, '0')}/config/name`, '');
      grid.append(el('button', { class: 'bus-card', onclick: () => this._enter('monitor', b) }, [
        el('div', { class: 'bc-num' }, String(b)),
        el('div', { class: 'bc-lbl' }, name || `AUX ${b}`),
      ]));
    }
    const screen = el('div', { class: 'screen connect' }, [
      axLogo(),
      el('div', { class: 'hello' }, 'Qual é o seu fone?'),
      el('div', { class: 'hello-sub' }, 'Selecione o auxiliar que você usa (1 a 6).'),
      grid,
      el('button', { class: 'linkbtn', onclick: () => this._showRole() }, '‹ Voltar'),
      el('div', { class: 'build-tag' }, APP_VERSION),
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  _enter(role, bus) {
    this.role = role;
    this.monitorBus = bus || null;
    if (role === 'monitor') this.monitor.lockBus(bus);
    this._buildShell();
    this._loop();
  }

  _buildShell() {
    this.statusDot = el('div', { class: 'status-dot wait' });
    this.statusText = el('span', { class: 'status-text' }, '…');
    this.statusWrap = el('div', { class: 'status' }, [this.statusDot, this.statusText]);

    // navegação no TOPO (sem barra inferior): só ícones, perto da engrenagem
    this.navItems = {};
    const navKids = [];
    if (this.role === 'operator') {
      navKids.push(this._navItem('mixer', iconMixer(), 'Mesa'));
      navKids.push(this._navItem('scenes', iconScenes(), 'Cenas'));
      navKids.push(this._navItem('monitor', iconHeadphone(), 'Meu Fone'));
    } else {
      navKids.push(this._navItem('monitor', iconHeadphone(), 'Meu Fone'));
    }
    navKids.push(this._navItem('config', iconGear(), 'Config'));
    const topnav = el('div', { class: 'topnav' }, navKids);
    const topbar = el('div', { class: 'topbar' }, [axLogo(), this.statusWrap, topnav]);

    this.viewHost = el('div', { class: 'view-host' });
    this.vhead = topbar;
    this.mainCol = el('div', { class: 'main-col' }, [topbar, this.viewHost]);
    this.root.innerHTML = '';
    this.root.append(el('div', { class: 'app-shell' }, [this.mainCol]));
    this._setView(this.role === 'operator' ? 'mixer' : 'monitor');
  }

  _navItem(key, iconHtml, label) {
    const ic = el('div', { class: 'ic' }); ic.innerHTML = iconHtml;
    const b = el('button', { class: 'topnav-item', title: label, onclick: () => this._setView(key) }, [ic]);
    this.navItems[key] = b; return b;
  }

  _setView(v) {
    if (this.detailOpen) this._closeDetail();
    this.view = v;
    for (const k of Object.keys(this.navItems)) this.navItems[k].classList.toggle('active', k === v);
    this.viewHost.innerHTML = '';
    // no mixer o próprio trilho lateral traz logo/status/config, então escondemos a barra superior
    if (this.vhead) this.vhead.style.display = v === 'mixer' ? 'none' : '';
    if (v === 'mixer') { this.viewHost.append(this.mixer.el); this.mixer._recalc && this.mixer._recalc(); }
    else if (v === 'monitor') { this.viewHost.append(this.monitor.el); this.monitor.refresh(); }
    else if (v === 'scenes') this.viewHost.append(this._buildScenes());
    else this.viewHost.append(this._buildConfig());
  }

  _activeView() { return this.view === 'mixer' ? this.mixer : this.view === 'monitor' ? this.monitor : null; }

  _isWide() { return window.matchMedia('(min-width:900px)').matches; }

  _openDetail(c) {
    // evita reabertura imediata pelo toque que acabou de fechar o canal (iOS)
    if (this._closedAt && Date.now() - this._closedAt < 600) return;
    this.detailOpen = true;
    const d = this.detail.el;
    if (d.parentNode) d.parentNode.removeChild(d);
    document.body.append(d); // tela cheia (2 colunas em paisagem, via CSS)
    if (c === 'lr') { this.detail.openMaster(); return; }
    if (this.mixer.setSelected) this.mixer.setSelected(c);
    this.detail.open(c);
  }
  _closeDetail() {
    this.detailOpen = false;
    this._closedAt = Date.now();
    const d = this.detail.el;
    if (d.parentNode) d.parentNode.removeChild(d);
    if (this.mixer && this.mixer.setSelected) this.mixer.setSelected(null);
  }

  // ---- controles reutilizáveis da Config ----
  _cfgSwitch(label, get, set) {
    const knob = el('span', { class: 'knob' });
    const b = el('button', { class: 'sw' + (get() ? ' on' : '') }, [el('span', {}, label), knob]);
    b.addEventListener('click', () => { set(!get()); b.classList.toggle('on', get()); saveSettings(); });
    return b;
  }
  _cfgSeg(options, get, set) {
    const wrap = el('div', { class: 'seg neutral' });
    const btns = {};
    const refresh = () => { for (const k of Object.keys(btns)) btns[k].classList.toggle('on', String(k) === String(get())); };
    for (const o of options) {
      const btn = el('button', { onclick: () => { set(o.v); refresh(); saveSettings(); } }, o.t);
      btns[o.v] = btn; wrap.append(btn);
    }
    refresh();
    return wrap;
  }
  _cfgRow(label, control) {
    return el('div', { class: 'cfg-row' }, [el('div', { class: 'cfg-lbl' }, label), control]);
  }

  _buildConfig() {
    const st = this._status;
    const installBtn = el('button', { class: 'btn' }, 'Instalar na tela de início');
    installBtn.addEventListener('click', () => this._install());
    if (!this._installEvent) installBtn.style.display = 'none';
    const trocar = el('button', { class: 'btn' }, 'Trocar conexão');
    trocar.addEventListener('click', () => this._disconnect());

    // MEDIÇÃO
    const medicao = el('div', { class: 'cfg-card' }, [
      el('div', { class: 'cfg-head' }, 'MEDIÇÃO'),
      this._cfgRow('Escala dos meters', this._cfgSeg(
        [{ v: 'dbnom', t: 'dB nominal' }, { v: 'dbfs', t: 'dBFS' }],
        () => SETTINGS.meterScale, (v) => { SETTINGS.meterScale = v; })),
      this._cfgRow('Peak Hold', this._cfgSwitch('', () => SETTINGS.peakHold, (v) => { SETTINGS.peakHold = v; })),
      this._cfgRow('Tempo de retenção', this._cfgSeg(
        [{ v: 2000, t: '2s' }, { v: 4000, t: '4s' }, { v: 6000, t: '6s' }],
        () => SETTINGS.peakMs, (v) => { SETTINGS.peakMs = v; })),
    ]);

    // RTA
    const colors = ['#28b4e6', '#9aa6b4', '#3b82f6', '#9b7ce0', '#d8b23c', '#ec4899', '#35c94a'];
    const swatchWrap = el('div', { class: 'rta-colors' }, colors.map((c) => {
      const s = el('button', { class: 'swatch' + (SETTINGS.rtaColor === c ? ' on' : ''), style: { background: c } });
      s.addEventListener('click', () => { SETTINGS.rtaColor = c; saveSettings(); for (const n of swatchWrap.children) n.classList.toggle('on', n === s); });
      return s;
    }));
    const rta = el('div', { class: 'cfg-card' }, [
      el('div', { class: 'cfg-head' }, 'ANALISADOR DE ESPECTRO (RTA)'),
      this._cfgRow('Mostrar RTA', this._cfgSwitch('', () => SETTINGS.rta, (v) => { SETTINGS.rta = v; })),
      this._cfgRow('Estilo', this._cfgSeg(
        [{ v: 'area', t: 'Área' }, { v: 'bars', t: 'Barras' }, { v: 'line', t: 'Linha' }],
        () => SETTINGS.rtaStyle, (v) => { SETTINGS.rtaStyle = v; })),
      this._cfgRow('Cor', swatchWrap),
    ]);

    // DELAY
    const delay = el('div', { class: 'cfg-card' }, [
      el('div', { class: 'cfg-head' }, 'DELAY'),
      this._cfgRow('Unidade', this._cfgSeg(
        [{ v: 'ms', t: 'Milissegundos' }, { v: 'm', t: 'Metros' }],
        () => SETTINGS.delayUnit, (v) => { SETTINGS.delayUnit = v; })),
      el('p', { class: 'muted small' }, 'Edição do delay de saída da mesa é adicionada após confirmar o endereço OSC na sua XR18.'),
    ]);

    // CONEXÃO
    const conexao = el('div', { class: 'cfg-card' }, [
      el('div', { class: 'cfg-head' }, 'CONEXÃO'),
      el('div', { class: 'kv' }, [el('b', {}, 'Modo'), el('span', {}, this.mode === 'offline' ? 'Offline (Demo)' : 'Ao vivo')]),
      el('div', { class: 'kv' }, [el('b', {}, 'Mesa'), el('span', {}, st.model || st.mixer || '—')]),
      el('div', { class: 'kv' }, [el('b', {}, 'Estado'), el('span', {}, st.connected || st.offline ? 'conectado' : 'sem conexão')]),
      installBtn, trocar,
      el('div', { class: 'kv' }, [el('b', {}, 'Versão'), el('span', {}, APP_VERSION)]),
    ]);

    return el('div', { class: 'config' }, [
      medicao, rta, delay, conexao,
      el('p', { class: 'muted small' }, 'Mix·Monitor — controlador para Behringer X-Air. Uso local pela ponte; a demo roda sem mesa.'),
      this._installHint(),
    ]);
  }

  _buildScenes() {
    const list = el('div', { class: 'scene-list' });
    const fmtTime = (ts) => { const d = new Date(ts); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`; };
    const refresh = () => {
      list.innerHTML = '';
      const scenes = Scenes.list();
      if (!scenes.length) { list.append(el('div', { class: 'scene-empty' }, 'Nenhuma cena salva ainda. Monte a mesa e toque em "Salvar cena atual".')); return; }
      for (const s of scenes) {
        const recall = el('button', { class: 'btn primary', onclick: () => { Scenes.recall(s, this.state, this.source); this._toast(`Cena "${s.name}" aplicada`); } }, 'Recuperar');
        const del = el('button', { class: 'scene-del', title: 'Apagar', onclick: () => { Scenes.remove(s.ts); refresh(); } }, '🗑');
        list.append(el('div', { class: 'scene-card' }, [
          el('div', { class: 'scene-info' }, [el('b', {}, s.name), el('span', {}, fmtTime(s.ts))]),
          el('div', { class: 'scene-acts' }, [recall, del]),
        ]));
      }
    };
    refresh();
    const nameIn = el('input', { class: 'field', type: 'text', placeholder: 'Nome da cena (ex.: Louvor, Pregação)' });
    const saveBtn = el('button', { class: 'btn primary' }, 'Salvar cena atual');
    saveBtn.addEventListener('click', () => { Scenes.save(nameIn.value.trim(), this.state); nameIn.value = ''; refresh(); this._toast('Cena salva'); });
    return el('div', { class: 'config' }, [
      el('div', { class: 'cfg-card' }, [
        el('div', { class: 'cfg-head' }, 'NOVA CENA'),
        el('p', { class: 'muted small' }, 'Guarda faders, mutes, EQ, dinâmica, sends, grupos e Mute Groups — no próprio aparelho. Recuperar aplica tudo de volta num toque.'),
        el('div', { class: 'row' }, [el('label', { style: { flex: '1' } }, ['Nome', nameIn])]),
        saveBtn,
      ]),
      el('div', { class: 'cfg-card' }, [el('div', { class: 'cfg-head' }, 'CENAS SALVAS'), list]),
    ]);
  }

  _toast(msg) {
    const t = el('div', { class: 'toast' }, msg);
    document.body.append(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 1800);
  }

  _onStatus(st) {
    this._status = st;
    const ok = st.connected || st.offline;
    if (this.statusDot) {
      this.statusDot.className = 'status-dot ' + (ok ? 'ok' : st.connecting ? 'wait' : 'bad');
      if (this.statusWrap) this.statusWrap.classList.toggle('ok', !!ok);
      this.statusText.textContent = st.offline ? 'Offline (demo)'
        : st.connected ? (st.model || 'Conectado') : st.connecting ? 'conectando…' : 'procurando…';
    }
    if (this.mixer && this.mixer.setStatus) {
      this.mixer.setStatus(ok, st.offline ? 'Demo' : st.connected ? (st.model || 'Conectado') : st.connecting ? 'conectando…' : 'procurando…');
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
