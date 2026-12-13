// app.js — ponto de entrada do PWA. Navegação no topo + telas fixas.

import { makeSource } from './sources.js';
import { MixerState } from './state.js';
import { MixerView, ChannelDetail } from './ui-operator.js';
import { MonitorView } from './ui-monitor.js';
import { Scenes } from './scenes.js';
import { el, SETTINGS, saveSettings } from './widgets.js';

const LS_KEY = 'xair.conn';
export const APP_VERSION = 'v26 · 2026-12-13';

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
const iconSearch = () => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="21" y2="21"/></svg>';
const iconCopy = () => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
const iconEdit = () => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const iconRefresh = () => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></svg>';
const iconLock = () => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const iconPause = () => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="9" y1="5" x2="9" y2="19"/><line x1="15" y1="5" x2="15" y2="19"/></svg>';
const iconShare = () => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8.1 11 15.9 7M8.1 13l7.8 4"/></svg>';
const iconSliders = () => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="8" x2="20" y2="8"/><line x1="4" y1="16" x2="20" y2="16"/><circle cx="9" cy="8" r="2.3" fill="var(--panel)"/><circle cx="15" cy="16" r="2.3" fill="var(--panel)"/></svg>';
// quantos fones a sala mostra (como no AX Control de referência: 8)
const FONES = 8;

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
    this._inRoom = false;
    // cartão "procurar mesa"
    const scanBtn = el('button', { class: 'btn scan-btn' }, [el('span', {}, 'Procurar de novo'), el('span', { class: 'scan-spin', html: iconRefresh() })]);
    scanBtn.addEventListener('click', () => this._scan(scanBtn));
    const ipRow = el('button', { class: 'scan-ip' }, [
      el('span', { class: 'ip-ic', html: iconSearch() }),
      el('span', { class: 'ip-lbl' }, 'Ver todas as mesas ou conectar por IP'),
      el('span', { class: 'chev' }, '›'),
    ]);
    ipRow.addEventListener('click', () => this._showConnectIp());
    const scanCard = el('div', { class: 'card scan-card' }, [
      el('div', { class: 'scan-top' }, [
        el('div', { class: 'ic-badge', html: iconSearch() }),
        el('div', { class: 'scan-txt' }, [
          el('b', {}, 'Nenhuma mesa encontrada'),
          el('span', {}, 'Confira se a mesa está ligada e no mesmo Wi-Fi deste aparelho.'),
        ]),
      ]),
      scanBtn,
      el('div', { class: 'scan-div' }),
      ipRow,
    ]);

    const roomCard = el('button', { class: 'list-card', onclick: () => this._showRoom() }, [
      el('div', { class: 'ic-badge mon', html: iconHeadphone() }),
      el('div', { class: 'lc-txt' }, [el('b', {}, 'Monitor Pessoal'), el('span', {}, 'Cada músico no controle do próprio fone')]),
      el('div', { class: 'chev' }, '›'),
    ]);
    const demoCard = el('button', { class: 'list-card', onclick: () => this._start('offline', null) }, [
      el('div', { class: 'ic-badge demo' }, '✦'),
      el('div', { class: 'lc-txt' }, [el('b', {}, 'Demonstração'), el('span', {}, 'Monte a mix sem a mesa. Cada modelo guarda onde você parou.')]),
      el('div', { class: 'chev' }, '›'),
    ]);

    const screen = el('div', { class: 'screen connect' }, [
      el('div', { class: 'cx-top' }, [axLogo(), el('span', { class: 'sp' }), el('div', { class: 'cx-badge' }, 'Local')]),
      el('div', { class: 'hello' }, 'Bem-vindo'),
      el('div', { class: 'hello-sub' }, 'Nenhuma mesa na rede agora.'),
      scanCard,
      roomCard,
      demoCard,
      this._installHint(),
      el('div', { class: 'build-tag' }, APP_VERSION),
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  /** Sonda a ponte: só entra "ao vivo" se ela responder; senão, segue mostrando
      "nenhuma mesa". Assim o botão "Procurar de novo" não leva pra lugar nenhum
      quando não há mesa. */
  _scan(btn) {
    const saved = this._loadConn();
    const host = saved.host || location.hostname || 'localhost';
    const port = saved.port || 8080;
    btn.classList.add('scanning');
    let done = false, ws;
    const finish = (ok) => {
      if (done) return; done = true;
      btn.classList.remove('scanning');
      if (ok) { this._saveConn({ host, port }); this._start('live', `ws://${host}:${port}`); }
      else { try { ws && ws.close(); } catch (_) {} this._toast('Nenhuma mesa encontrada'); }
    };
    try {
      ws = new WebSocket(`ws://${host}:${port}`);
      ws.onopen = () => finish(true);
      ws.onerror = () => finish(false);
      setTimeout(() => finish(false), 3000);
    } catch (_) { finish(false); }
  }

  _showConnectIp() {
    this._inRoom = false;
    const saved = this._loadConn();
    const host = el('input', { class: 'field', type: 'text', value: saved.host || location.hostname || 'localhost' });
    const port = el('input', { class: 'field', type: 'number', value: saved.port || 8080 });
    const liveBtn = el('button', { class: 'btn primary' }, 'Conectar');
    liveBtn.addEventListener('click', () => {
      const h = host.value.trim() || 'localhost'; const p = parseInt(port.value, 10) || 8080;
      this._saveConn({ host: h, port: p }); this._start('live', `ws://${h}:${p}`);
    });
    const screen = el('div', { class: 'screen connect' }, [
      axLogo(),
      el('div', { class: 'hello' }, 'Conectar à mesa'),
      el('div', { class: 'hello-sub' }, 'Pela Ponte, na mesma rede Wi-Fi da mesa.'),
      el('div', { class: 'card' }, [
        el('p', { class: 'muted' }, 'A ponte acha a mesa sozinha — você não digita o IP da mesa, nem perde a conexão se ela cair e voltar.'),
        el('div', { class: 'row' }, [el('label', {}, ['PC / Ponte', host]), el('label', {}, ['Porta', port])]),
        liveBtn,
      ]),
      el('button', { class: 'linkbtn', onclick: () => this._showConnect() }, '‹ Voltar'),
      el('div', { class: 'build-tag' }, APP_VERSION),
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  /* ---------------- Sessão ---------------- */
  // cria a fonte (ponte/demo) e as views, SEM navegar. Reutilizável pela sala.
  _ensureSource(mode, wsUrl) {
    if (this.source) return;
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
  }
  _start(mode, wsUrl) { this._ensureSource(mode, wsUrl); this._showRole(); }

  /* ---------------- Login (quem é quem) ---------------- */
  _showRole() {
    this._inRoom = false;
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
    this._inRoom = false;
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

  /* ================= Monitor Pessoal (sala do host) ================= */
  _roomState() {
    if (this._room) return this._room;
    let s = {};
    try { s = JSON.parse(localStorage.getItem('xair.room') || '{}'); } catch (_) {}
    this._room = {
      code: s.code || this._genCode(),
      autoOpen: s.autoOpen !== false, // padrão ligado
      approve: !!s.approve,           // padrão desligado
      paused: !!s.paused,
      lockedAll: !!s.lockedAll,
      names: s.names || {},
    };
    this._saveRoom();
    return this._room;
  }
  _saveRoom() { try { localStorage.setItem('xair.room', JSON.stringify(this._room)); } catch (_) {} }
  _genCode() {
    const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = ''; for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)];
    return 'IEM-' + s;
  }
  _copy(t) {
    const ok = () => this._toast('Código copiado');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(ok).catch(() => this._copyFallback(t, ok));
    } else this._copyFallback(t, ok);
  }
  _copyFallback(t, ok) {
    try { const ta = el('textarea', {}); ta.value = t; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); ok(); }
    catch (_) { this._toast('Copie: ' + t); }
  }

  _showRoom() {
    this._inRoom = true;
    this.view = null; // não é mixer/monitor
    const r = this._roomState();
    const tab = this._roomTab || (this._roomTab = 'fones');
    const connected = !!(this.source && this._status && (this._status.connected || this._status.offline));
    const demo = !!(this.source && this._status && this._status.offline && !this._status.connected);

    // engrenagem (abre o menu de ajustes da sala)
    const gear = el('button', { class: 'room-gear', 'aria-label': 'Ajustes', html: iconSliders() });
    gear.addEventListener('click', () => this._roomMenu());

    const header = el('div', { class: 'room-head' }, [
      el('div', { class: 'room-title-row' }, [el('h1', { class: 'room-title' }, 'Monitor Pessoal'), gear]),
      el('div', { class: 'room-status' }, [
        el('span', { class: 'rs-dot' + (connected ? ' ok' : '') }),
        el('span', {}, connected ? (demo ? 'Mesa (demo)' : 'Mesa') : 'Sem conexão'),
      ]),
    ]);

    // abas Fones / Membros
    const tabBtn = (key, label, count) => {
      const b = el('button', { class: 'room-tab' + (tab === key ? ' active' : '') }, [el('span', {}, label), el('span', { class: 'rt-count' }, String(count))]);
      b.addEventListener('click', () => { this._roomTab = key; this._showRoom(); });
      return b;
    };
    const tabs = el('div', { class: 'room-tabs' }, [tabBtn('fones', 'Fones', `0/${FONES}`), tabBtn('membros', 'Membros', '0')]);

    // código
    const copyBtn = el('button', { class: 'code-copy', 'aria-label': 'Copiar', html: iconCopy() });
    copyBtn.addEventListener('click', () => this._copy(r.code));
    const codeCard = el('div', { class: 'code-card' }, [
      el('span', { class: 'code-lbl' }, 'Código'), el('span', { class: 'code-val' }, r.code), el('span', { class: 'sp' }), copyBtn,
    ]);

    // estado (fechado / aberto / pausado)
    let stateCard;
    if (!connected) {
      const openDemo = el('button', { class: 'btn', onclick: () => this._roomOpenDemo() }, '▶ Abrir demonstração');
      const conn = el('button', { class: 'btn', onclick: () => this._showConnectIp() }, 'Conectar à mesa');
      stateCard = el('div', { class: 'state-card closed' }, [
        el('b', {}, 'Monitor Pessoal fechado'),
        el('span', {}, 'Conecte na mesa para abrir o Monitor Pessoal.'),
        el('div', { class: 'state-acts' }, [openDemo, conn]),
      ]);
    } else {
      stateCard = el('div', { class: 'state-card open' + (r.paused ? ' paused' : '') }, [
        el('b', {}, r.paused ? 'Monitor Pessoal pausado' : 'Monitor Pessoal aberto'),
        el('span', {}, r.paused ? 'Os fones estão em pausa. Retome quando quiser.'
          : (demo ? 'Demonstração — monte os fones livremente.' : 'Os músicos já podem entrar pelo app com o código.')),
      ]);
    }

    const info = el('div', { class: 'room-info' }, [
      el('span', { class: 'ri-ic', html: iconShare() }),
      el('span', {}, 'Nesta mesa os músicos entram pelo seu app. Deixe ele aberto e conectado à mesa enquanto eles tocam.'),
    ]);

    const body = tab === 'membros' ? this._roomMembros(r) : this._roomFones(connected, r);
    const back = el('button', { class: 'linkbtn', onclick: () => this._showConnect() }, '‹ Voltar');

    const screen = el('div', { class: 'screen room' }, [
      el('div', { class: 'cx-top' }, [axLogo(), el('span', { class: 'sp' }), el('div', { class: 'cx-badge' }, demo ? 'Demo' : 'Local')]),
      header, tabs, codeCard, stateCard, info, body, back,
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  _roomFones(connected, r) {
    const list = el('div', { class: 'fone-list' });
    for (let n = 1; n <= FONES; n++) {
      const name = r.names[n] || `Fone ${n}`;
      const locked = r.lockedAll;
      const row = el('button', { class: 'fone-row' + (locked ? ' locked' : '') }, [
        el('div', { class: 'fone-av', html: iconHeadphone() }),
        el('div', { class: 'fone-txt' }, [
          el('div', { class: 'fone-line' }, [
            el('span', { class: 'aux-badge' }, [el('span', { class: 'ab-dot' }), `AUX ${n}`]),
            el('span', { class: 'fone-name' }, name),
          ]),
          el('span', { class: 'fone-status' }, locked ? 'Travado' : 'Livre'),
        ]),
        locked ? el('span', { class: 'fone-lock', html: iconLock() }) : el('span', { class: 'chev' }, '›'),
      ]);
      row.addEventListener('click', () => {
        if (!connected) { this._toast('Abra o Monitor Pessoal para ajustar os fones.'); return; }
        if (r.lockedAll) { this._toast('Fones travados. Destrave em ⚙ para ajustar.'); return; }
        this._showFoneMix(n);
      });
      list.append(row);
    }
    return list;
  }

  _roomMembros(r) {
    return el('div', { class: 'room-empty' }, [
      el('div', { class: 'ic-badge', html: iconShare() }),
      el('b', {}, 'Ninguém entrou ainda'),
      el('span', {}, `Compartilhe o código ${r.code} com os músicos. Quem entrar aparece aqui.`),
    ]);
  }

  _roomOpenDemo() {
    this._ensureSource('offline', null);
    this._showRoom();
    setTimeout(() => { try { this.source.snapshot && this.source.snapshot(); } catch (_) {} this._showRoom(); }, 80);
  }

  _showFoneMix(n) {
    this._inRoom = false;
    this.monitor.lockBus(n);
    this.view = 'monitor';
    const back = el('button', { class: 'topnav-item', title: 'Voltar aos fones', onclick: () => this._showRoom() }, '‹');
    const title = el('div', { class: 'fonemix-title' }, `Fone ${n} · AUX ${n}`);
    const topbar = el('div', { class: 'topbar' }, [back, title, el('span', { class: 'sp' })]);
    const mainCol = el('div', { class: 'main-col' }, [topbar, el('div', { class: 'view-host' }, [this.monitor.el])]);
    this.root.innerHTML = '';
    this.root.append(el('div', { class: 'app-shell' }, [mainCol]));
    this.monitor.refresh();
    if (!this._raf) this._loop();
  }

  _roomMenu() {
    const r = this._roomState();
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const toggle = (label, sub, get, set) => {
      const b = el('button', { class: 'rm-toggle' }, [
        el('div', { class: 'rm-tg-txt' }, [el('b', {}, label), el('span', {}, sub)]),
        el('span', { class: 'rm-sw' + (get() ? ' on' : '') }, [el('span', { class: 'knob' })]),
      ]);
      b.addEventListener('click', () => { set(!get()); this._saveRoom(); b.querySelector('.rm-sw').classList.toggle('on', get()); });
      return b;
    };
    const action = (iconHtml, label, fn) => {
      const b = el('button', { class: 'rm-act' }, [el('span', { class: 'rm-ic', html: iconHtml }), el('span', {}, label)]);
      b.addEventListener('click', () => { close(); fn(); });
      return b;
    };
    const menu = el('div', { class: 'room-menu' }, [
      toggle('Abrir sozinho ao conectar', 'Nesta mesa', () => r.autoOpen, (v) => r.autoOpen = v),
      toggle('Aprovar quem entra pela primeira vez', 'Membros continuam entrando direto', () => r.approve, (v) => r.approve = v),
      el('div', { class: 'rm-sep' }),
      action(iconEdit(), 'Editar código', () => this._editCode()),
      action(iconRefresh(), 'Gerar código novo', () => { r.code = this._genCode(); this._saveRoom(); this._toast('Código novo: ' + r.code); this._showRoom(); }),
      el('div', { class: 'rm-sep' }),
      action(iconLock(), r.lockedAll ? 'Destravar todos' : 'Travar todos', () => { r.lockedAll = !r.lockedAll; this._saveRoom(); this._toast(r.lockedAll ? 'Todos os fones travados' : 'Fones destravados'); this._showRoom(); }),
      action(iconPause(), r.paused ? 'Retomar' : 'Pausar', () => { r.paused = !r.paused; this._saveRoom(); this._showRoom(); }),
    ]);
    const ov = el('div', { class: 'room-menu-ov', onclick: (e) => { if (e.target === ov) close(); } }, [menu]);
    document.body.append(ov);
  }

  _editCode() {
    const r = this._roomState();
    const inp = el('input', { class: 'field', type: 'text', value: r.code, maxlength: '12' });
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const save = el('button', { class: 'btn primary', onclick: () => { const v = inp.value.trim().toUpperCase(); if (v) { r.code = v; this._saveRoom(); } close(); this._showRoom(); } }, 'Salvar');
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, 'Editar código'), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      el('div', { class: 'cv-sub' }, 'Use um código fácil de lembrar para os músicos entrarem.'),
      el('div', { style: { padding: '0 16px 16px' } }, [inp, save]),
    ]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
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
    if (this._inRoom) this._showRoom(); // reflete aberto/fechado na sala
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
