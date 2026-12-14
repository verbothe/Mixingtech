// app.js — ponto de entrada do PWA. Navegação no topo + telas fixas.

import { makeSource } from './sources.js';
import { MixerState } from './state.js';
import { MixerView, ChannelDetail } from './ui-operator.js';
import { MonitorView } from './ui-monitor.js';
import { Scenes } from './scenes.js';
import { el, SETTINGS, saveSettings } from './widgets.js';
import { CHANNELS, pad2 } from './model.js';

const LS_KEY = 'xair.conn';
export const APP_VERSION = 'v28 · 2026-12-14';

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
// nº de fones padrão (a mesa manda o número real: XR18=6, XR16/XR12=4)
const FONES = 6;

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

    // MÚSICO: entra com o código que o operador mostra no aparelho dele
    const joinCard = el('button', { class: 'list-card', onclick: () => this._showJoin() }, [
      el('div', { class: 'ic-badge mon', html: iconHeadphone() }),
      el('div', { class: 'lc-txt' }, [el('b', {}, 'Entrar com código'), el('span', {}, 'Você é músico? Digite o código do seu operador e caia no seu fone.')]),
      el('div', { class: 'chev' }, '›'),
    ]);
    // OPERADOR: cria/mostra a sala e o código para a galera entrar
    const roomCard = el('button', { class: 'list-card', onclick: () => this._openRoom() }, [
      el('div', { class: 'ic-badge mon', html: iconSliders() }),
      el('div', { class: 'lc-txt' }, [el('b', {}, 'Monitor Pessoal (operador)'), el('span', {}, 'Mostre o código, veja quem entrou e controle os fones.')]),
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
      joinCard,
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
    const { host, port } = this._bridgeHostPort();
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
    this.source.on('room', (m) => this._onRoom(m));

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

  /* ================= Sala (Monitor Pessoal) =================
   * A sala VIVE na Ponte. Aqui a gente só desenha o que ela manda (this._rs)
   * e envia ações (room.*). Nada de estado "de mentira" guardado no navegador:
   * assim o código é o mesmo entre o celular do operador e o do músico. */
  _roomSend(obj) { if (this.source && this.source.sendRoom) this.source.sendRoom(obj); }
  _roomBuses() { return (this._rs && this._rs.buses) || FONES; }

  /** Chegou algo da sala (vindo da Ponte, ao vivo, ou da sala-demo local). */
  _onRoom(m) {
    if (m.t === 'room.state') {
      this._rs = m.room;
      if (this._inRoom) this._showRoom();
      else if (this._joinView) this._showJoin();
      else if (this._takeView) this._showTakeFone();
      else if (this._myFone != null) this._syncFoneLock();
    } else if (m.t === 'roster.state') {
      this._roster = m.roster;
      if (this._inRoom && this._roomTab === 'cadastro') this._showRoom();
    } else if (m.t === 'roster.code') {
      // o código em texto chega UMA vez: mostra para o operador copiar
      this._showGeneratedCode(m.name || '', m.code, !!m.renew);
    } else if (m.t === 'room.joined') {
      this._joinView = false; this._myId = m.member.id;
      this._myMusician = m.musician || null; // cadastrado? (fone fixo + salvar mix)
      if (m.member.fone != null) { this._myFone = m.member.fone; this._showFoneMix(m.member.fone, true); }
      else this._showTakeFone();
    } else if (m.t === 'room.denied') {
      const msg = { paused: 'A sala está pausada. Fale com o operador.',
        blocked: 'Seu acesso está bloqueado. Fale com o operador.',
        expired: 'Seu código venceu. Peça um novo ao operador.',
        locked: `Muitas tentativas. Tente de novo em ${m.retryAfter || 30}s.` }[m.reason]
        || 'Código não confere. Confira com o operador.';
      this._toast(msg);
      if (this._joinView) this._showJoin();
    } else if (m.t === 'room.take.result') {
      if (!m.ok) this._toast(m.reason === 'taken' ? 'Esse fone já foi pego.' : (m.reason === 'fixed' ? 'Seu fone é fixo pelo operador.' : 'Não consegui pegar esse fone.'));
      else { this._myFone = m.fone; this._showFoneMix(m.fone, true); }
    } else if (m.t === 'room.revoked') {
      this._myId = null; this._myFone = null; this._myMusician = null; this._myFoneAsMusician = false;
      this._toast('Seu acesso foi encerrado pelo operador.');
      this._showConnect();
    } else if (m.t === 'mix.saved') {
      this._toast(m.ok ? 'Sua mix foi salva.' : 'Não foi possível salvar.');
    } else if (m.t === 'mix.recalled') {
      this._toast(m.ok ? 'Sua mix foi recuperada.' : 'Você ainda não tem uma mix salva.');
    }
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

  /** Procura a Ponte; chama cb(true) se respondeu, cb(false) se não. */
  _probe(host, port, cb) {
    let done = false, ws;
    const finish = (ok) => { if (done) return; done = true; try { ws && ws.close(); } catch (_) {} cb(ok); };
    try { ws = new WebSocket(`ws://${host}:${port}`); ws.onopen = () => finish(true); ws.onerror = () => finish(false); setTimeout(() => finish(false), 3000); }
    catch (_) { finish(false); }
  }

  /** Onde está a Ponte: como o app é servido PELA Ponte, a origem é a melhor
      pista (location). Só caímos no salvo/8080 quando não há porta na URL. */
  _bridgeHostPort() {
    const saved = this._loadConn();
    const host = (location.hostname && location.hostname !== '') ? location.hostname : (saved.host || 'localhost');
    const port = (location.port ? parseInt(location.port, 10) : 0) || saved.port || 8080;
    return { host, port };
  }

  /** Operador abre a sala: garante conexão (mesa ou demonstração) e pede o estado. */
  _openRoom() {
    this._joinView = false; this._takeView = false;
    if (this.source) { this._enterRoom(); return; }
    const { host, port } = this._bridgeHostPort();
    this._inRoom = true; this._rs = null; this._showRoom(); // mostra "conectando…"
    this._probe(host, port, (ok) => {
      if (ok) { this._saveConn({ host, port }); this._ensureSource('live', `ws://${host}:${port}`); }
      else { this._ensureSource('offline', null); }
      this._enterRoom();
    });
  }
  _enterRoom() {
    this._inRoom = true;
    this._roomSend({ t: 'room.hello', role: 'operator' });
    this._showRoom();
    if (this.mode === 'offline') { try { this.source.snapshot && this.source.snapshot(); } catch (_) {} }
  }

  _showRoom() {
    this._inRoom = true; this._joinView = false; this._takeView = false;
    this.view = null; // não é mixer/monitor
    const r = this._rs; // estado vindo da Ponte (null enquanto conecta)
    const tab = this._roomTab || (this._roomTab = 'fones');
    const demo = this.mode === 'offline';

    // ainda conectando / pedindo o estado da sala
    if (!r) {
      const screen = el('div', { class: 'screen room' }, [
        el('div', { class: 'cx-top' }, [axLogo(), el('span', { class: 'sp' }), el('div', { class: 'cx-badge' }, 'Local')]),
        el('div', { class: 'room-head' }, [el('div', { class: 'room-title-row' }, [el('h1', { class: 'room-title' }, 'Monitor Pessoal')])]),
        el('div', { class: 'state-card closed' }, [el('b', {}, 'Procurando a mesa…'), el('span', {}, 'Conectando à Ponte na rede. Um instante.')]),
        el('button', { class: 'linkbtn', onclick: () => { this._teardownRoom(); this._showConnect(); } }, '‹ Voltar'),
      ]);
      this.root.innerHTML = ''; this.root.append(screen);
      return;
    }

    const occupied = r.fones.filter((f) => f.member).length;

    const gear = el('button', { class: 'room-gear', 'aria-label': 'Ajustes', html: iconSliders() });
    gear.addEventListener('click', () => this._roomMenu());
    const header = el('div', { class: 'room-head' }, [
      el('div', { class: 'room-title-row' }, [el('h1', { class: 'room-title' }, 'Monitor Pessoal'), gear]),
      el('div', { class: 'room-status' }, [
        el('span', { class: 'rs-dot ok' }),
        el('span', {}, demo ? 'Mesa (demonstração)' : 'Conectado à mesa'),
      ]),
    ]);

    // abas Fones / Membros (com contagem real)
    const tabBtn = (key, label, count) => {
      const b = el('button', { class: 'room-tab' + (tab === key ? ' active' : '') }, [el('span', {}, label), el('span', { class: 'rt-count' }, String(count))]);
      b.addEventListener('click', () => { this._roomTab = key; this._showRoom(); });
      return b;
    };
    const nMus = (this._roster && this._roster.musicians) ? this._roster.musicians.length : 0;
    const tabs = el('div', { class: 'room-tabs three' }, [
      tabBtn('fones', 'Fones', `${occupied}/${r.buses}`),
      tabBtn('membros', 'Ao vivo', r.members.length),
      tabBtn('cadastro', 'Cadastro', nMus),
    ]);

    // código — é ISTO que o músico digita no aparelho dele
    const copyBtn = el('button', { class: 'code-copy', 'aria-label': 'Copiar', html: iconCopy() });
    copyBtn.addEventListener('click', () => this._copy(r.code));
    const codeCard = el('div', { class: 'code-card' }, [
      el('span', { class: 'code-lbl' }, 'Código'), el('span', { class: 'code-val' }, r.code), el('span', { class: 'sp' }), copyBtn,
    ]);

    const stateCard = el('div', { class: 'state-card open' + (r.paused ? ' paused' : '') }, [
      el('b', {}, r.paused ? 'Sala pausada' : (demo ? 'Demonstração' : 'Sala aberta')),
      el('span', {}, r.paused ? 'Ninguém novo entra enquanto estiver pausado.'
        : (demo ? 'Teste no próprio aparelho — os músicos de exemplo já estão nos fones.'
          : 'Os músicos entram no app deles em “Entrar com código” e digitam o código acima.')),
    ]);

    const info = el('div', { class: 'room-info' }, [
      el('span', { class: 'ri-ic', html: iconShare() }),
      el('span', {}, 'Deixe este aparelho aberto e conectado à mesa enquanto a galera toca. Cada um controla só o próprio fone.'),
    ]);

    const back = el('button', { class: 'linkbtn', onclick: () => { this._teardownRoom(); this._showConnect(); } }, '‹ Voltar');

    let kids;
    if (tab === 'cadastro') {
      // Cadastro: códigos individuais por músico (o jeito “de verdade”)
      kids = [header, tabs, this._rosterBody(), back];
    } else {
      const body = tab === 'membros' ? this._roomMembros(r) : this._roomFones(r);
      kids = [header, tabs, codeCard, stateCard, info, body, back];
    }
    const screen = el('div', { class: 'screen room' }, [
      el('div', { class: 'cx-top' }, [axLogo(), el('span', { class: 'sp' }), el('div', { class: 'cx-badge' }, demo ? 'Demo' : 'Local')]),
      ...kids,
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  /** Lista de fones do operador: nome, quem está nele, travado/livre. */
  _roomFones(r) {
    const list = el('div', { class: 'fone-list' });
    for (const f of r.fones) {
      const n = f.n;
      const who = f.member ? (f.member.name || 'Músico') : null;
      const locked = f.locked;
      const row = el('button', { class: 'fone-row' + (locked ? ' locked' : '') }, [
        el('div', { class: 'fone-av', html: iconHeadphone() }),
        el('div', { class: 'fone-txt' }, [
          el('div', { class: 'fone-line' }, [
            el('span', { class: 'aux-badge' }, [el('span', { class: 'ab-dot' }), `AUX ${n}`]),
            el('span', { class: 'fone-name' }, f.name),
          ]),
          el('span', { class: 'fone-status' }, locked ? 'Travado' : (who ? `${who} está aqui` : 'Livre')),
        ]),
        locked ? el('span', { class: 'fone-lock', html: iconLock() }) : el('span', { class: 'chev' }, '›'),
      ]);
      row.addEventListener('click', () => {
        if (locked) { this._toast('Fone travado. Destrave em ⚙ para ajustar.'); return; }
        this._showFoneMix(n, false); // operador ajusta o fone de quem for
      });
      list.append(row);
    }
    return list;
  }

  /** Lista de músicos presentes: aprovar / remover. */
  _roomMembros(r) {
    if (!r.members.length) {
      return el('div', { class: 'room-empty' }, [
        el('div', { class: 'ic-badge', html: iconShare() }),
        el('b', {}, 'Ninguém entrou ainda'),
        el('span', {}, `Passe o código ${r.code} para os músicos. Quem entrar aparece aqui, ao vivo.`),
      ]);
    }
    const list = el('div', { class: 'fone-list' });
    for (const m of r.members) {
      const fone = m.fone != null ? `AUX ${m.fone}` : 'sem fone';
      const acts = el('div', { class: 'mb-acts' });
      if (!m.approved) {
        const ap = el('button', { class: 'chip', onclick: () => this._roomSend({ t: 'room.approve', id: m.id }) }, 'Aprovar');
        acts.append(ap);
      }
      const kick = el('button', { class: 'chip ghost', onclick: () => this._roomSend({ t: 'room.kick', id: m.id }) }, 'Remover');
      acts.append(kick);
      list.append(el('div', { class: 'fone-row' + (m.approved ? '' : ' locked') }, [
        el('div', { class: 'fone-av', html: iconHeadphone() }),
        el('div', { class: 'fone-txt' }, [
          el('div', { class: 'fone-line' }, [
            el('span', { class: 'aux-badge' }, [el('span', { class: 'ab-dot' }), fone]),
            el('span', { class: 'fone-name' }, m.name || 'Músico'),
          ]),
          el('span', { class: 'fone-status' }, m.approved ? 'No ar' : 'Aguardando aprovação'),
        ]),
        acts,
      ]));
    }
    return list;
  }

  /* ---------- OPERADOR: cadastro de músicos (códigos individuais) ---------- */
  _rosterSend(obj) { if (this.source && this.source.sendRoom) this.source.sendRoom(obj); }

  _rosterBody() {
    const ro = this._roster || { musicians: [], history: [], buses: this._roomBuses() };
    const wrap = el('div', { class: 'roster' });

    const add = el('button', { class: 'btn primary', onclick: () => this._addMusicianSheet() }, '+ Adicionar músico');
    wrap.append(add);
    wrap.append(el('div', { class: 'room-info' }, [
      el('span', { class: 'ri-ic', html: iconLock() }),
      el('span', {}, 'Cada músico tem um código próprio, com um fone fixo. O código só aparece uma vez — copie e passe para ele.'),
    ]));

    if (!ro.musicians.length) {
      wrap.append(el('div', { class: 'room-empty' }, [
        el('div', { class: 'ic-badge', html: iconHeadphone() }),
        el('b', {}, 'Nenhum músico cadastrado'),
        el('span', {}, 'Adicione os músicos da banda e gere um código para cada um.'),
      ]));
      return wrap;
    }

    const list = el('div', { class: 'fone-list' });
    for (const m of ro.musicians) {
      const busTxt = m.bus ? `AUX ${m.bus}` : 'sem fone';
      const st = m.status === 'blocked' ? 'Bloqueado' : (m.online ? 'No ar' : 'Offline');
      const menu = el('button', { class: 'fone-lock', html: iconSliders(), 'aria-label': 'Ações' });
      menu.addEventListener('click', (e) => { e.stopPropagation(); this._musicianMenu(m); });
      list.append(el('div', { class: 'fone-row' + (m.status === 'blocked' ? ' locked' : '') }, [
        el('div', { class: 'fone-av' + (m.online ? ' on' : ''), html: iconHeadphone() }),
        el('div', { class: 'fone-txt' }, [
          el('div', { class: 'fone-line' }, [
            el('span', { class: 'aux-badge' }, [el('span', { class: 'ab-dot' }), busTxt]),
            el('span', { class: 'fone-name' }, m.name + (m.instrument ? ` · ${m.instrument}` : '')),
          ]),
          el('span', { class: 'fone-status' }, st),
        ]),
        menu,
      ]));
    }
    wrap.append(list);

    if (ro.history && ro.history.length) {
      const hist = el('div', { class: 'roster-hist' }, [el('div', { class: 'rh-lbl' }, 'Histórico de acesso')]);
      for (const h of ro.history.slice(0, 12)) {
        const when = new Date(h.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        const ev = { create: 'cadastrado', join: 'entrou', renew: 'código novo', block: 'bloqueado', unblock: 'liberado', remove: 'removido', revoke: 'sessão encerrada', update: 'editado' }[h.event] || h.event;
        hist.append(el('div', { class: 'rh-row' }, [el('span', { class: 'rh-t' }, when), el('span', {}, `${h.name || '—'} · ${ev}`)]));
      }
      wrap.append(hist);
    }
    return wrap;
  }

  _addMusicianSheet() {
    const buses = this._roomBuses();
    const name = el('input', { class: 'field', type: 'text', placeholder: 'Nome (ex.: Ana)', maxlength: '40' });
    const instr = el('input', { class: 'field', type: 'text', placeholder: 'Instrumento/função (ex.: Voz)', maxlength: '40' });
    const busSel = el('select', { class: 'field' });
    for (let b = 1; b <= buses; b++) busSel.append(el('option', { value: String(b) }, `AUX ${b}`));
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const save = el('button', { class: 'btn primary', onclick: () => {
      const nm = name.value.trim(); if (!nm) { this._toast('Dê um nome ao músico.'); return; }
      this._rosterSend({ t: 'roster.add', data: { name: nm, instrument: instr.value.trim(), bus: parseInt(busSel.value, 10) } });
      close();
    } }, 'Gerar código');
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, 'Novo músico'), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      el('div', { class: 'cv-sub' }, 'O código individual aparece na tela seguinte — copie e entregue a ele.'),
      el('div', { style: { padding: '0 16px 16px' } }, [
        el('label', {}, ['Nome', name]), el('label', {}, ['Instrumento', instr]), el('label', {}, ['Fone (BUS)', busSel]), save,
      ]),
    ]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
  }

  _musicianMenu(m) {
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const act = (label, fn, cls) => { const b = el('button', { class: 'rm-act' + (cls ? ' ' + cls : '') }, [el('span', {}, label)]); b.addEventListener('click', () => { close(); fn(); }); return b; };
    const menu = el('div', { class: 'room-menu' }, [
      el('div', { class: 'rm-title' }, m.name + (m.instrument ? ` · ${m.instrument}` : '')),
      act('Gerar código novo', () => this._rosterSend({ t: 'roster.newcode', id: m.id })),
      act('Editar (nome, fone)', () => this._editMusicianSheet(m)),
      el('div', { class: 'rm-sep' }),
      m.online ? act('Encerrar sessão', () => this._rosterSend({ t: 'roster.revoke', id: m.id })) : null,
      act(m.status === 'blocked' ? 'Desbloquear' : 'Bloquear acesso', () => this._rosterSend({ t: 'roster.block', id: m.id, blocked: m.status !== 'blocked' })),
      el('div', { class: 'rm-sep' }),
      act('Remover do cadastro', () => this._rosterSend({ t: 'roster.remove', id: m.id }), 'danger'),
    ].filter(Boolean));
    const ov = el('div', { class: 'room-menu-ov', onclick: (e) => { if (e.target === ov) close(); } }, [menu]);
    document.body.append(ov);
  }

  _editMusicianSheet(m) {
    const buses = this._roomBuses();
    const name = el('input', { class: 'field', type: 'text', value: m.name, maxlength: '40' });
    const instr = el('input', { class: 'field', type: 'text', value: m.instrument || '', maxlength: '40' });
    const busSel = el('select', { class: 'field' });
    for (let b = 1; b <= buses; b++) busSel.append(el('option', { value: String(b), selected: m.bus === b }, `AUX ${b}`));
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const save = el('button', { class: 'btn primary', onclick: () => {
      this._rosterSend({ t: 'roster.update', id: m.id, patch: { name: name.value.trim(), instrument: instr.value.trim(), bus: parseInt(busSel.value, 10) } });
      close();
    } }, 'Salvar');
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, 'Editar músico'), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      el('div', { style: { padding: '0 16px 16px' } }, [el('label', {}, ['Nome', name]), el('label', {}, ['Instrumento', instr]), el('label', {}, ['Fone (BUS)', busSel]), save]),
    ]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
  }

  /** Mostra o código individual recém-gerado (só aparece uma vez). */
  _showGeneratedCode(name, code, renew) {
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const copyBtn = el('button', { class: 'btn primary', onclick: () => this._copy(code) }, 'Copiar código');
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, renew ? 'Código novo' : 'Código criado'), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      el('div', { class: 'cv-sub' }, `${name ? name + ' — ' : ''}entregue este código. Ele só aparece agora.`),
      el('div', { style: { padding: '0 16px 16px', textAlign: 'center' } }, [
        el('div', { class: 'code-val big' }, code),
        copyBtn,
      ]),
    ]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
  }

  /* ---------- MÚSICO: entrar com o código ---------- */
  _showJoin() {
    this._joinView = true; this._inRoom = false; this._takeView = false;
    const code = el('input', { class: 'field code-input', type: 'text', placeholder: 'IEM-XXXX', value: this._lastCode || '', maxlength: '12', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' });
    const name = el('input', { class: 'field', type: 'text', placeholder: 'Seu nome (ex.: Voz, Guitarra)', value: this._lastName || '', maxlength: '24' });
    const enter = el('button', { class: 'btn primary' }, 'Entrar');
    enter.addEventListener('click', () => {
      const c = code.value.trim().toUpperCase(); const nm = name.value.trim();
      if (!c) { this._toast('Digite o código que o operador mostrou.'); return; }
      this._lastCode = c; this._lastName = nm;
      this._doJoin(c, nm);
    });
    const screen = el('div', { class: 'screen connect' }, [
      el('div', { class: 'cx-top' }, [axLogo(), el('span', { class: 'sp' }), el('div', { class: 'cx-badge' }, 'Músico')]),
      el('div', { class: 'hello' }, 'Entrar com código'),
      el('div', { class: 'hello-sub' }, 'Peça o código ao operador e digite aqui. Você cai direto no seu fone — sem conta, sem senha.'),
      el('div', { class: 'card' }, [
        el('label', {}, ['Seu código', code]),
        el('label', {}, ['Seu nome (opcional)', name]),
        enter,
      ]),
      el('button', { class: 'linkbtn', onclick: () => { this._joinView = false; this._showConnect(); } }, '‹ Voltar'),
      el('div', { class: 'build-tag' }, APP_VERSION),
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  _doJoin(code, name) {
    const go = () => this._roomSend({ t: 'room.join', code, name });
    if (this.source) { go(); return; }
    this._toast('Procurando a mesa…');
    const { host, port } = this._bridgeHostPort();
    this._probe(host, port, (ok) => {
      if (ok) { this._saveConn({ host, port }); this._ensureSource('live', `ws://${host}:${port}`); }
      else { this._ensureSource('offline', null); } // sem Ponte: entra na sala-demo deste aparelho
      go();
    });
  }

  /** Escolher o fone, quando a sala NÃO abre direto (autoOpen desligado). */
  _showTakeFone() {
    this._takeView = true; this._inRoom = false; this._joinView = false;
    const r = this._rs;
    const grid = el('div', { class: 'bus-grid' });
    const buses = r ? r.buses : this._roomBuses();
    for (let n = 1; n <= buses; n++) {
      const f = r && r.fones[n - 1];
      const taken = f && f.member && (!this._myId || f.member.id !== this._myId);
      const b = el('button', { class: 'bus-card' + (taken ? ' taken' : ''), onclick: () => { if (!taken) this._roomSend({ t: 'room.take', fone: n }); } }, [
        el('div', { class: 'bc-num' }, String(n)),
        el('div', { class: 'bc-lbl' }, (f && f.name) || `AUX ${n}`),
        taken ? el('div', { class: 'bc-sub' }, f.member.name || 'ocupado') : null,
      ].filter(Boolean));
      grid.append(b);
    }
    const screen = el('div', { class: 'screen connect' }, [
      el('div', { class: 'cx-top' }, [axLogo(), el('span', { class: 'sp' }), el('div', { class: 'cx-badge' }, 'Músico')]),
      el('div', { class: 'hello' }, 'Qual é o seu fone?'),
      el('div', { class: 'hello-sub' }, 'Toque no fone que é o seu.'),
      grid,
      el('button', { class: 'linkbtn', onclick: () => { this._leaveRoom(); } }, '‹ Sair'),
      el('div', { class: 'build-tag' }, APP_VERSION),
    ]);
    this.root.innerHTML = ''; this.root.append(screen);
  }

  /** O músico controla o próprio fone; o operador abre o fone de um músico. */
  _showFoneMix(n, asMusician) {
    this._inRoom = false; this._joinView = false; this._takeView = false;
    this._myFoneAsMusician = !!asMusician;
    this.monitor.lockBus(n);
    this.view = 'monitor';
    const back = el('button', { class: 'topnav-item', title: 'Voltar', onclick: () => { if (asMusician) this._leaveRoom(); else this._showRoom(); } }, '‹');
    const title = el('div', { class: 'fonemix-title' }, `Fone ${n} · AUX ${n}`);
    // músico cadastrado pode salvar/recuperar a própria mix
    let right = el('span', { class: 'sp' });
    if (asMusician && this._myMusician) {
      const saveB = el('button', { class: 'topnav-item', title: 'Salvar minha mix', html: iconCopy(), onclick: () => this._saveMix(n) });
      const recB = el('button', { class: 'topnav-item', title: 'Recuperar minha mix', html: iconRefresh(), onclick: () => this._roomSend({ t: 'mix.recall' }) });
      right = el('div', { class: 'fonemix-acts' }, [saveB, recB]);
    }
    const topbar = el('div', { class: 'topbar' }, [back, title, right]);
    this._foneBanner = el('div', { class: 'fone-banner', style: { display: 'none' } }, 'Travado pelo operador');
    const mainCol = el('div', { class: 'main-col' }, [topbar, this._foneBanner, el('div', { class: 'view-host' }, [this.monitor.el])]);
    this.root.innerHTML = '';
    this.root.append(el('div', { class: 'app-shell' }, [mainCol]));
    this.monitor.refresh();
    this._syncFoneLock();
    if (!this._raf) this._loop();
  }

  /** Mostra/esconde o aviso de “travado” quando o músico está no fone. */
  _syncFoneLock() {
    if (!this._foneBanner || !this._myFoneAsMusician || this._myFone == null || !this._rs) return;
    const f = this._rs.fones[this._myFone - 1];
    const blocked = this._rs.paused || (f && f.locked);
    this._foneBanner.textContent = this._rs.paused ? 'Sala pausada pelo operador' : 'Fone travado pelo operador';
    this._foneBanner.style.display = blocked ? '' : 'none';
  }

  _leaveRoom() {
    this._roomSend({ t: 'room.leave' });
    this._myId = null; this._myFone = null; this._myFoneAsMusician = false;
    this._takeView = false; this._joinView = false;
    this._showConnect();
  }

  /** Junta a mix atual do fone (volume+mute de cada canal + volume geral). */
  _collectMix(bus) {
    const b = pad2(bus);
    const e = [{ address: `/bus/${b}/mix/fader`, args: [{ f: this.state.get(`/bus/${b}/mix/fader`, 0.75) }] }];
    for (let c = 1; c <= CHANNELS; c++) {
      const p = pad2(c);
      e.push({ address: `/ch/${p}/mix/${b}/level`, args: [{ f: this.state.get(`/ch/${p}/mix/${b}/level`, 0.4) }] });
      e.push({ address: `/ch/${p}/mix/${b}/on`, args: [{ i: this.state.get(`/ch/${p}/mix/${b}/on`, 1) }] });
    }
    return e;
  }
  _saveMix(bus) { this._roomSend({ t: 'mix.save', entries: this._collectMix(bus) }); }

  /** Sai da sala do operador sem derrubar nada da mesa. */
  _teardownRoom() { this._inRoom = false; }

  _roomMenu() {
    const r = this._rs; if (!r) return;
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const toggle = (label, sub, key) => {
      const b = el('button', { class: 'rm-toggle' }, [
        el('div', { class: 'rm-tg-txt' }, [el('b', {}, label), el('span', {}, sub)]),
        el('span', { class: 'rm-sw' + (r[key] ? ' on' : '') }, [el('span', { class: 'knob' })]),
      ]);
      b.addEventListener('click', () => { this._roomSend({ t: 'room.update', patch: { [key]: !r[key] } }); close(); });
      return b;
    };
    const action = (iconHtml, label, fn) => {
      const b = el('button', { class: 'rm-act' }, [el('span', { class: 'rm-ic', html: iconHtml }), el('span', {}, label)]);
      b.addEventListener('click', () => { close(); fn(); });
      return b;
    };
    const menu = el('div', { class: 'room-menu' }, [
      toggle('Abrir o fone sozinho ao entrar', 'O músico já cai num fone livre', 'autoOpen'),
      toggle('Aprovar quem entra', 'Você libera cada músico antes de ele mexer', 'approve'),
      el('div', { class: 'rm-sep' }),
      action(iconEdit(), 'Editar código', () => this._editCode()),
      action(iconRefresh(), 'Gerar código novo', () => { this._roomSend({ t: 'room.newcode' }); this._toast('Código novo gerado'); }),
      el('div', { class: 'rm-sep' }),
      action(iconLock(), r.lockedAll ? 'Destravar todos' : 'Travar todos', () => this._roomSend({ t: 'room.update', patch: { lockedAll: !r.lockedAll } })),
      action(iconPause(), r.paused ? 'Retomar' : 'Pausar', () => this._roomSend({ t: 'room.update', patch: { paused: !r.paused } })),
    ]);
    const ov = el('div', { class: 'room-menu-ov', onclick: (e) => { if (e.target === ov) close(); } }, [menu]);
    document.body.append(ov);
  }

  _editCode() {
    const r = this._rs; if (!r) return;
    const inp = el('input', { class: 'field', type: 'text', value: r.code, maxlength: '12', autocapitalize: 'characters' });
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const save = el('button', { class: 'btn primary', onclick: () => { const v = inp.value.trim().toUpperCase(); if (v) this._roomSend({ t: 'room.setcode', code: v }); close(); } }, 'Salvar');
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, 'Editar código'), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      el('div', { class: 'cv-sub' }, 'Use um código fácil de ditar para os músicos.'),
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
