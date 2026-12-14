// app.js — ponto de entrada do PWA. Navegação no topo + telas fixas.

import { makeSource } from './sources.js';
import { installNative } from './native-bridge.js';
import { MixerState } from './state.js';
import { MixerView, ChannelDetail } from './ui-operator.js';
import { MonitorView } from './ui-monitor.js';
import { Scenes, CustomView } from './scenes.js';
import { download, pickFile, openLayoutEditor } from './ui-layout.js';
import { Layout } from './layout.js';
import { fetchCronograma, cachedCronograma, cronView, mmss, hm } from './verbo.js';
import { ChPresets } from './ch-presets.js';
import { Cloud } from './cloud.js';
import { el, SETTINGS, saveSettings } from './widgets.js';
import { CHANNELS, pad2 } from './model.js';
import { Auth } from './auth.js';

const LS_KEY = 'xair.conn';
export const APP_VERSION = 'v65 · 2026-12-14';

/* Altura real da área visível (px). No iPhone, "100%"/"100dvh" às vezes não
   batem com o que aparece e sobra uma faixa preta embaixo. Travando a altura
   do app no window.innerHeight o app preenche exatamente a tela. */
function setAppVH() {
  let h = window.innerHeight;
  // iPhone com o app instalado: innerHeight vem sem a barra de status e sobra
  // uma faixa preta embaixo; a tela inteira é a altura real (screen não gira).
  if (navigator.standalone) h = Math.max(h, matchMedia('(orientation: landscape)').matches ? screen.width : screen.height);
  if (h) document.documentElement.style.setProperty('--vh', h + 'px');
}
setAppVH();
window.addEventListener('resize', setAppVH);
window.addEventListener('orientationchange', () => { setAppVH(); setTimeout(setAppVH, 250); });
if (window.visualViewport) window.visualViewport.addEventListener('resize', setAppVH);

/* ---- logo e ícones (SVG próprios) ---- */
function axLogo() {
  const n = el('div', { class: 'ax-logo' });
  n.innerHTML = '<svg class="mark" viewBox="0 0 106 116" fill="none">'
    + '<g stroke="currentColor" stroke-width="6.3" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M23 79h-5A13 13 0 0 1 5 66V21A16 16 0 0 1 21 5h64a16 16 0 0 1 16 16v65a12 12 0 0 1-12 12h-5a7 7 0 0 1-7-7v-8M5 50h24l8-21 17 41 16-41 9 21h22"/>'
    + '<circle cx="32" cy="79" r="7"/><circle cx="77" cy="76" r="7"/><circle cx="54" cy="91" r="7"/><path d="M54 98v13"/></g>'
    + '<circle cx="54" cy="113" r="5" fill="currentColor"/></svg>'
    + '<span>Mixing<b>Tech</b></span>';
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
/* ---- tela inicial modernizada (do Figma: MixingTech) ---- */
const _stroke = (d, w) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="${w || 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const iconMoon = () => _stroke('M20.8 14a8.8 8.8 0 0 1-10.9-10.9A9 9 0 1 0 20.8 14Z');
const iconSun = () => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/><circle cx="12" cy="12" r="4.4"/></svg>';
const iconGlobe = () => _stroke('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z');
const iconPlay = () => _stroke('M8 5.7v12.6a.7.7 0 0 0 1.1.6l10-6.3a.7.7 0 0 0 0-1.2l-10-6.3a.7.7 0 0 0-1.1.6z');
const iconArrow = () => _stroke('M5 12h14m-6-6 6 6-6 6');
const iconHome = () => _stroke('M3 11.5 12 4l9 7.5M5 10v10h5v-6h4v6h5V10');
const iconHeart = () => '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 21 3.8 13A5.6 5.6 0 1 1 12 5.5a5.6 5.6 0 1 1 8.2 7.5Z"/></svg>';
/** Marca MixingTech (logo + palavra + subtítulo). */
// Animações do vídeo de referência: colchetes que giram (carregando) e que emolduram o aparelho com ondas (buscando).
const mtLoader = () => el('div', { class: 'sp-load', 'aria-hidden': 'true' }, [el('i'), el('b'), el('i')]);
const mtSearch = () => el('div', { class: 'mt-search', 'aria-hidden': 'true' }, [
  el('em', { class: 'l a' }), el('em', { class: 'l b' }), el('div', { class: 'ms-core' }, [el('i'), el('b'), el('i')]), el('em', { class: 'r a' }), el('em', { class: 'r b' }),
]);
function brandMark() {
  const n = el('div', { class: 'brand' });
  n.innerHTML =
    '<div class="brand-row">'
    + '<svg class="brand-logo" viewBox="0 0 106 116" fill="none"><g stroke="currentColor" stroke-width="6.3" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M23 79h-5A13 13 0 0 1 5 66V21A16 16 0 0 1 21 5h64a16 16 0 0 1 16 16v65a12 12 0 0 1-12 12h-5a7 7 0 0 1-7-7v-8M5 50h24l8-21 17 41 16-41 9 21h22"/>'
    + '<circle cx="32" cy="79" r="7"/><circle cx="77" cy="76" r="7"/><circle cx="54" cy="91" r="7"/><path d="M54 98v13"/></g>'
    + '<circle cx="54" cy="113" r="5" fill="currentColor"/></svg>'
    + '<div class="brand-word">MIXING<span>TECH</span></div>'
    + '</div>'
    + '<div class="brand-sub"><span class="bl"></span><span>MIX MONITOR</span><span class="bl"></span></div>';
  return n;
}
/** Ondas decorativas do fundo da tela inicial. */
function homeWaves() {
  const n = el('div', { class: 'home-waves', 'aria-hidden': 'true' });
  n.innerHTML =
    '<svg class="w-top" viewBox="0 0 600 330" fill="none"><path d="M286 0h314v311C448 232 332 204 170 273 314 150 163 152 286 0Z" fill="currentColor" opacity=".14"/>'
    + '<g stroke="currentColor" stroke-width="2">'
    + '<path d="M613 64C508 68 436 113 330 208" opacity=".18"/><path d="M613 64C508 68 436 113 330 208" transform="translate(0 16)" opacity=".24"/>'
    + '<path d="M613 64C508 68 436 113 330 208" transform="translate(0 32)" opacity=".3"/><path d="M613 64C508 68 436 113 330 208" transform="translate(0 48)" opacity=".36"/></g></svg>'
    + '<svg class="w-bot" viewBox="0 0 1200 230" preserveAspectRatio="none" fill="none"><path d="M0 76c174 84 205 154 478 154H0Z" fill="currentColor" opacity=".16"/>'
    + '<g stroke="currentColor" stroke-width="2"><path d="M-15 42c175 77 231 176 458 188" opacity=".26"/><path d="M-15 42c175 77 231 176 458 188" transform="translate(0 15)" opacity=".34"/>'
    + '<path d="M-15 42c175 77 231 176 458 188" transform="translate(0 30)" opacity=".42"/></g>'
    + '<path d="M365 230c323-30 558-122 835-115v115Z" fill="var(--wave-fill1)"/><path d="M365 230c386-38 592-103 835-83v83Z" fill="var(--wave-fill2)"/></svg>';
  return n;
}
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
    addEventListener('mt-data', () => { Cloud.touched(); this._cloudSoon(); });
    addEventListener('online', () => this._cloudSync());
    const back = Auth.finishOAuth(location.hash); // volta do login Google
    this._cloudSync();
    if (!back) return this._loading('Carregando…', () => this._showRole(), 1500);
    history.replaceState(null, '', location.pathname + location.search);
    if (back.ok) return this._loading('Carregando sua conta…', () => this._showConnect(), 700);
    this._showLogin('login'); this._toast(back.error);
  }

  /* ---- cópia na conta Google (cloud.js): cenas daqui + músicos/mixes da Ponte ---- */
  _cloudSoon() { clearTimeout(this._cloudT); this._cloudT = setTimeout(() => this._cloudSync(), 2000); }
  _cloudSync() {
    if (!Auth.session()) return;
    Cloud.sync(() => ({ scenes: Scenes.list(), customView: CustomView.get(), layout: Layout.get(), layouts: Layout.profiles(), chPresets: { folders: ChPresets.folders(), items: ChPresets.items() } }), (d) => {
      try {
        if (Array.isArray(d.scenes)) localStorage.setItem(Scenes._k, JSON.stringify(d.scenes));
        if (Array.isArray(d.customView)) localStorage.setItem(CustomView._k, JSON.stringify(d.customView));
        if (d.layout) { localStorage.setItem(Layout._k, JSON.stringify(d.layout)); Layout._cur = null; dispatchEvent(new Event('mt-layout')); }
        if (Array.isArray(d.layouts)) localStorage.setItem(Layout._pk, JSON.stringify(d.layouts));
        if (d.chPresets && Array.isArray(d.chPresets.items)) localStorage.setItem(ChPresets._k, JSON.stringify(d.chPresets));
      } catch (_) {}
    }).then((r) => { if (r === 'pulled') { this._toast('Cenas e mixes da sua conta carregadas'); this._sendBackup(); } return Cloud.checkAdmin(); })
      .catch(() => {}) // sem rede ou nuvem fora: tenta de novo na próxima mudança ou quando a internet voltar
      .then(() => Cloud.blocked()).then((b) => {
        if (!b || !Auth.session()) return;
        Auth.logout(); this._showLogin('login'); this._toast('Seu acesso foi bloqueado pelo administrador.');
      });
  }
  /** Devolve à Ponte os músicos e mixes guardados na conta (ela só acrescenta o que falta). */
  _sendBackup() { const r = Cloud.room(); if (r && this.mode === 'live' && this._inRoom) this._roomSend({ t: 'backup.put', data: r }); }

  /** Acessos: quem entrou com o Google. Só aparece para a conta marcada como administradora no Supabase. */
  _showAccess() {
    this._reshow = () => this._showAccess();
    const list = el('div', { class: 'acc-list' }, [el('div', { class: 'acc-load' }, [mtLoader(), el('span', {}, 'Carregando acessos…')])]);
    this._brandScreen([
      el('div', { class: 'join-top' }, [el('button', { class: 'brand-back icon', 'aria-label': 'Voltar', html: iconArrow(), onclick: () => this._showConnect() }), el('div', { class: 'join-ttl' }, 'Acessos')]),
      el('header', { class: 'home-head' }, [el('h1', { class: 'home-h1' }, 'Quem entrou no app'), el('p', { class: 'home-sub' }, 'Contas que entraram com o Google. Só você vê esta tela.')]),
      list,
    ], { tall: true });
    const when = (t) => (t ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
    Cloud.rpc('mt_access_list').then((rows) => {
      if (!list.isConnected) return;
      list.innerHTML = '';
      const me = (Auth.session() || {}).email;
      const toggle = (u) => {
        const nm = u.name || u.email;
        if (!confirm(u.blocked ? `Desbloquear ${nm}? A pessoa volta a poder entrar com o Google.` : `Bloquear ${nm}? A pessoa sai do app e não consegue mais entrar com o Google.`)) return;
        Cloud.rpc('mt_set_blocked', { target: u.id, blocked: !u.blocked })
          .then(() => { this._toast(u.blocked ? `${nm} desbloqueado` : `${nm} bloqueado`); if (list.isConnected) this._showAccess(); })
          .catch(() => this._toast('Não deu para alterar. Confira a internet e tente de novo.'));
      };
      const nBlocked = rows.filter((u) => u.blocked).length;
      list.append(el('div', { class: 'acc-count' }, `${rows.length} ${rows.length === 1 ? 'conta' : 'contas'}` + (nBlocked ? ` · ${nBlocked} bloqueada${nBlocked > 1 ? 's' : ''}` : '')), ...rows.map((u) => el('div', { class: 'acc-row' + (u.blocked ? ' blocked' : '') }, [
        el('div', { class: 'acc-av' }, String(u.name || u.email || '?').trim().charAt(0).toUpperCase()),
        el('div', { class: 'acc-txt' }, [
          el('b', {}, [u.name || u.email || '—', u.blocked ? el('em', { class: 'acc-tag' }, 'Bloqueado') : null]),
          el('span', {}, u.email || ''),
          el('small', {}, `Último acesso: ${when(u.last_sign_in_at)} · conta desde ${when(u.created_at).slice(0, 8)}`),
        ]),
        u.email && u.email === me ? el('span', { class: 'acc-me' }, 'Você')
          : (u.id ? el('button', { class: 'acc-btn' + (u.blocked ? '' : ' danger'), onclick: () => toggle(u) }, u.blocked ? 'Desbloquear' : 'Bloquear') : null),
      ])));
    }).catch(() => { if (list.isConnected) { list.innerHTML = ''; list.append(el('p', { class: 'acc-err' }, 'Não deu para carregar os acessos. Confira a internet e tente de novo.')); } });
  }

  /** Tela de carregamento (marca + barra). Só segue se ninguém navegou antes. */
  _loading(text, next, ms) {
    const id = this._loadId = (this._loadId || 0) + 1;
    this._reshow = () => this._loading(text, next, ms);
    this._brandScreen([el('div', { class: 'splash' }, [
      brandMark(),
      mtLoader(),
      el('div', { class: 'sp-lbl' }, text),
    ])]);
    setTimeout(() => { if (this._loadId === id) next(); }, ms);
  }

  /** Operador: com sessão aberta vai à home; senão, login (ou criar conta). */
  _operatorGo() {
    if (!Auth.session()) return this._showLogin(Auth.account() ? 'login' : 'create');
    this._loading('Carregando sua conta…', () => this._showConnect(), 700);
  }

  _showLogin(mode = 'login') {
    this._loadId++; // cancela um carregamento pendente
    this._reshow = () => this._showLogin(mode);
    const create = mode === 'create';
    const acc = Auth.account();
    const name = el('input', { class: 'field', type: 'text', placeholder: 'Seu nome', autocomplete: 'name' });
    const email = el('input', { class: 'field', type: 'email', placeholder: 'Insira o seu e-mail', autocomplete: 'email', inputmode: 'email', value: (!create && acc && acc.email) || '' });
    const pw = el('input', { class: 'field', type: 'password', placeholder: create ? 'Crie uma senha (mín. 6 caracteres)' : 'Insira a sua senha', autocomplete: create ? 'new-password' : 'current-password' });
    const eye = el('button', { class: 'pw-eye', type: 'button', 'aria-label': 'Mostrar senha', html: _stroke('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z') });
    eye.addEventListener('click', () => { pw.type = pw.type === 'password' ? 'text' : 'password'; });
    const submit = () => {
      const e = email.value.trim(), p = pw.value;
      if (create) {
        if (!name.value.trim()) return this._toast('Digite o seu nome.');
        if (!/^\S+@\S+\.\S+$/.test(e)) return this._toast('Digite um e-mail válido.');
        if (p.length < 6) return this._toast('A senha precisa de pelo menos 6 caracteres.');
        Auth.create(name.value, e, p);
      } else if (!Auth.login(e, p)) return this._toast('E-mail ou senha não conferem.');
      this._operatorGo();
    };
    const go = el('button', { class: 'btn primary', onclick: submit }, create ? 'Criar conta' : 'Entrar');
    const forgot = el('button', { class: 'brand-link login-forgot', type: 'button' }, 'Esqueci a senha');
    forgot.addEventListener('click', () => {
      if (confirm('Sem internet não dá para mandar e-mail. Apagar a conta deste aparelho e criar outra?\nSuas cenas e mixes continuam salvas.')) { Auth.forget(); this._showLogin('create'); }
    });
    const social = (provider) => () => navigator.onLine === false
      ? this._toast('Entrar com o Google precisa de internet. Use e-mail e senha.')
      : Auth.startOAuth(provider);
    const oauth = [
      el('div', { class: 'oauth-sep' }, 'ou'),
      el('button', { class: 'oauth-btn google', type: 'button', onclick: social('google') }, [el('span', { html: '<svg viewBox="0 0 24 24"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2-1.9 3.3-4.7 3.3-8.1Z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9l3.7-2.8Z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4Z"/></svg>' }), 'Continuar com Google']),
    ];
    const swap = el('p', { class: 'login-swap' }, create
      ? ['Já tem conta? ', el('button', { class: 'brand-link', onclick: () => this._showLogin('login') }, 'Entrar')]
      : ['Ainda não tem conta? ', el('button', { class: 'brand-link', onclick: () => this._showLogin('create') }, 'Criar conta')]);
    const form = el('div', { class: 'brand-form' }, [
      create ? name : null,
      email,
      el('div', { class: 'pw-wrap' }, [pw, eye]),
      create ? null : forgot,
      go,
    ].filter(Boolean));
    form.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') submit(); });
    this._brandScreen([
      el('div', { class: 'join-top' }, [el('button', { class: 'brand-back icon', 'aria-label': 'Voltar', html: iconArrow(), onclick: () => this._showRole() }), el('div', { class: 'join-ttl' }, 'Modo Operador')]),
      el('header', { class: 'home-head' }, [
        el('h1', { class: 'home-h1' }, create ? 'Crie sua conta' : 'Acesse sua conta'),
        el('p', { class: 'home-sub' }, create
          ? (acc ? 'Isso substitui a conta salva neste aparelho.' : 'Fica salva só neste aparelho — funciona sem internet.')
          : 'Entre com seu e-mail e senha pra continuar.'),
      ]),
      form, ...oauth, swap,
    ], { tall: true });
  }

  /* ---------------- Identidade visual / tema (MixingTech) ---------------- */
  _dark() { if (!this._theme) { try { this._theme = localStorage.getItem('xair.theme') || 'dark'; } catch (_) { this._theme = 'dark'; } } return this._theme === 'dark'; }
  _toggleTheme() {
    this._theme = this._dark() ? 'light' : 'dark';
    try { localStorage.setItem('xair.theme', this._theme); } catch (_) {}
    try { document.documentElement.setAttribute('data-theme', this._theme); } catch (_) {}
    (this._reshow || (() => this._showConnect()))();
  }

  /** Troca a tela com suavidade: a antiga some (fade) enquanto a nova entra. */
  _swap(screen) {
    for (const o of [...this.root.children]) {
      if (o.classList.contains('page-out')) { o.remove(); continue; }
      o.classList.add('page-out'); o.inert = true;
      setTimeout(() => o.remove(), 190);
    }
    this.root.append(screen);
  }

  /** Casca visual comum a TODAS as telas de entrada/gestão: fundo com a marca,
      ondas decorativas e botão de tema. Mantém a identidade em todas as páginas. */
  _brandScreen(kids, opts = {}) {
    try { document.documentElement.setAttribute('data-theme', this._dark() ? 'dark' : 'light'); } catch (_) {}
    const toggle = el('button', { class: 'home-toggle', 'aria-label': 'Alternar tema', title: 'Tema claro/escuro', html: this._dark() ? iconSun() : iconMoon() });
    toggle.addEventListener('click', () => this._toggleTheme());
    const main = el('main', { class: 'home-main' + (opts.tall ? ' tall' : '') + (opts.wide ? ' wide' : '') }, kids);
    const screen = el('div', { class: 'home', 'data-theme': this._dark() ? 'dark' : 'light' }, [homeWaves(), toggle, main]);
    this._swap(screen);
    return screen;
  }

  /** Home do operador: barra lateral no PC, empilhado no celular. */
  _showConnect() {
    this._inRoom = false;
    this.view = null;
    this._reshow = () => this._showConnect();
    try { document.documentElement.setAttribute('data-theme', this._dark() ? 'dark' : 'light'); } catch (_) {}

    const navItem = (active, icHtml, label, onClick) => {
      const b = el('button', { class: 'ops-item' + (active ? ' active' : '') }, [el('span', { class: 'ops-ic', html: icHtml }), el('span', { class: 'ops-lbl' }, label)]);
      b.addEventListener('click', onClick);
      return b;
    };
    const nav = el('nav', { class: 'ops-nav' }, [
      navItem(true, iconHome(), 'Início', () => this._showConnect()),
      navItem(false, iconGlobe(), 'Mesas', () => this._showConnectIp()),
      navItem(false, iconHeadphone(), 'Monitor Pessoal', () => this._openRoom()),
      navItem(false, iconPlay(), 'Demonstração', () => this._start('offline', null)),
    ]);
    const themeBtn = el('button', { class: 'ops-item', onclick: () => this._toggleTheme() }, [el('span', { class: 'ops-ic', html: this._dark() ? iconSun() : iconMoon() }), el('span', { class: 'ops-lbl' }, this._dark() ? 'Tema claro' : 'Tema escuro')]);
    const side = el('aside', { class: 'ops-side' }, [
      brandMark(),
      nav,
      el('div', { class: 'ops-bottom' }, [navItem(false, iconGear(), 'Configurações', () => this._settingsSheet()), themeBtn]),
    ]);

    // topo só no celular (marca + tema)
    const mTop = el('div', { class: 'op-mtop' }, [brandMark(), el('div', { class: 'opm-acts' }, [
      el('button', { class: 'home-toggle', 'aria-label': 'Alternar tema', html: this._dark() ? iconSun() : iconMoon(), onclick: () => this._toggleTheme() }),
      el('button', { class: 'home-toggle', 'aria-label': 'Configurações', html: iconSliders(), onclick: () => this._settingsSheet() }),
    ])]);

    const h = new Date().getHours(), nome = (Auth.session() || {}).name;
    const dataTxt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const head = el('header', { class: 'op-welcome' }, [
      el('h1', { class: 'opw-h1', tabindex: '-1' }, (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite') + (nome ? ', ' + nome.split(' ')[0] : '') + '!'),
      el('p', { class: 'opw-sub' }, dataTxt.charAt(0).toUpperCase() + dataTxt.slice(1)),
    ]);

    // MESA DE SOM: procurar a mesa na rede (ou conectar por IP pela seta)
    const findBtn = el('button', { class: 'op-find-btn' }, [el('span', { class: 'lbl' }, 'Procurar mesas'), el('span', { class: 'spin', html: iconRefresh() })]);
    findBtn.addEventListener('click', () => this._scan(findBtn));
    const findCard = el('div', { class: 'hm-card mesa' }, [
      el('button', { class: 'hm-row', 'aria-label': 'Conectar por IP', onclick: () => this._showConnectIp() }, [
        el('span', { class: 'hm-ic', html: iconSliders() }),
        el('span', { class: 'hm-txt' }, [el('small', {}, 'MESA DE SOM'), el('b', {}, 'Nenhuma mesa conectada'), el('span', {}, 'Conecte sua mesa para começar.')]),
        el('span', { class: 'chev' }, '›'),
      ]),
      findBtn,
    ]);

    // CRONOGRAMA DO CULTO (VerboService) — só aparece quando há culto hoje/próximo
    const cron = el('button', { class: 'hm-card cron', style: { display: 'none' }, 'aria-label': 'Acompanhar o culto' });
    let cronData = cachedCronograma();
    const drawCron = () => {
      if (!cron.isConnected && cron._t) { clearInterval(cron._t); clearInterval(cron._f); return; }
      const v = cronView(cronData, Date.now());
      cron.style.display = v ? '' : 'none';
      if (!v) return;
      const neg = v.atual && v.restante < 0;
      cron.replaceChildren(
        el('span', { class: 'cr-lb' }, v.atual ? 'AGORA' : 'PRÓXIMO CULTO'),
        el('p', { class: 'cr-cur' }, v.atual || v.nome),
        el('div', { class: 'cr-cd' + (neg ? ' neg' : '') }, v.atual ? mmss(v.restante) : v.quando),
        v.seguir ? el('p', { class: 'cr-nxt' }, 'A seguir: ' + v.seguir) : null,
        el('div', { class: 'cr-prv' }, [
          el('span', {}, 'Término previsto ' + v.termino),
          v.preve ? el('b', { class: v.delta > 0 ? 'at' : v.delta < 0 ? 'ad' : '' }, 'Agora prevê ' + v.preve) : null,
        ]),
        el('p', { class: 'cr-tot' }, 'Somente visualização. Toque para acompanhar o culto.'),
      );
    };
    cron.addEventListener('click', () => this._cronSheet(cronData));
    const pull = () => fetchCronograma().then((d) => { cronData = this._cronData = d; drawCron(); });
    drawCron(); pull();
    cron._t = setInterval(drawCron, 1000); cron._f = setInterval(pull, 20000);

    // CONTROLES RÁPIDOS
    const quick = (cls, icHtml, title, desc, onClick) => el('button', { class: 'opq ' + cls, onclick: onClick }, [
      el('span', { class: 'opq-ic', html: icHtml }), el('b', {}, [title, el('span', { class: 'chev' }, '›')]), el('span', {}, desc),
    ]);
    const cards = el('section', {}, [
      el('h2', { class: 'hm-h2' }, 'Controles rápidos'),
      el('div', { class: 'op-quick' }, [
        quick('mix', iconSliders(), 'Mixer', 'Controle completo da mesa', () => this._scan(findBtn)),
        quick('mon', iconHeadphone(), 'Monitor Pessoal', 'Seu retorno na palma da mão', () => this._openRoom()),
        quick('demo', iconPlay(), 'Demonstração', 'Explore o mixer sem conectar', () => this._start('offline', null)),
      ]),
    ]);

    const footer = el('footer', { class: 'op-footer' }, [
      el('b', {}, 'MixingTech'), el('span', {}, ' · Controle inteligente para sua igreja '), el('span', { class: 'hf-heart', html: iconHeart() }),
    ]);

    const body = el('main', { class: 'op-body' }, [mTop, head, findCard, cron, cards, footer]);
    const screen = el('div', { class: 'op-home', 'data-theme': this._dark() ? 'dark' : 'light' }, [homeWaves(), side, body]);
    this._swap(screen);
    this._titleEl = head.querySelector('.opw-h1');
  }

  /** Acompanhamento do culto (VerboService, só visualização): agora + programação;
      tocar num item mostra as observações. */
  _cronSheet(data) {
    const open = new Set();
    const head = el('div'), list = el('ul', { class: 'cr-list' });
    const draw = () => {
      const v = cronView(this._cronData || data, Date.now()); if (!v) return; // segue atualizando com a busca da tela inicial
      const neg = v.atual && v.restante < 0;
      head.replaceChildren(
        el('div', { class: 'cv-head' }, [el('b', {}, v.nome), el('button', { class: 'cv-x', 'aria-label': 'Fechar', onclick: close }, '✕')]),
        el('div', { class: 'cv-sub' }, `${v.quando} · do VerboService`),
        el('section', { class: 'hm-card cron flat' }, [
          el('span', { class: 'cr-lb' }, v.atual ? 'AGORA' : 'AINDA NÃO COMEÇOU'),
          el('p', { class: 'cr-cur' }, v.atual || v.nome),
          el('div', { class: 'cr-cd' + (neg ? ' neg' : '') }, v.atual ? mmss(v.restante) : v.quando),
          v.seguir ? el('p', { class: 'cr-nxt' }, 'A seguir: ' + v.seguir) : null,
          el('div', { class: 'cr-prv' }, [el('span', {}, 'Término previsto ' + v.termino), v.preve ? el('b', { class: v.delta > 0 ? 'at' : v.delta < 0 ? 'ad' : '' }, 'Agora prevê ' + v.preve) : null]),
          el('p', { class: 'cr-tot' }, 'Somente visualização. Toque em um item para ver as observações.'),
        ]),
      );
      list.replaceChildren(...v.lista.map((it, i) => it.hdr ? el('li', { class: 'cr-hdr' }, it.nome) : el('li', { class: 'cr-item' + (it.atual ? ' now' : '') + (it.feito ? ' done' : '') + (open.has(i) ? ' abre' : '') }, [
        el('button', { class: 'cri-row', 'aria-expanded': String(open.has(i)), onclick: () => { open.has(i) ? open.delete(i) : open.add(i); draw(); } }, [
          el('span', { class: 'cri-n' }, it.nome), el('span', { class: 'cri-m' }, `${hm(it.ini)} · ${it.minutos} min`), el('span', { class: 'cri-cv' }, '›'),
        ]),
        open.has(i) ? el('div', { class: 'cri-notas' }, it.notas || 'Sem observações.') : null,
      ])));
    };
    const close = () => ov.remove();
    const sheet = el('div', { class: 'cv-sheet cr-sheet' }, [head, list]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
    draw();
    const t = setInterval(() => { if (!ov.isConnected) return clearInterval(t); draw(); }, 1000);
  }

  /** Sonda a ponte: só entra "ao vivo" se ela responder. */
  _scan(btn) {
    const { host, port } = this._bridgeHostPort();
    const lbl = btn && (btn.querySelector('.lbl') || btn.querySelector('.bc-title'));
    const orig = lbl ? lbl.textContent : '';
    if (btn) { btn.classList.add('searching'); btn.disabled = true; if (lbl) lbl.textContent = 'Procurando mesa…'; }
    let done = false, ws; const t0 = Date.now();
    const finish = (ok) => {
      if (done) return; done = true;
      if (btn) { btn.classList.remove('searching'); btn.disabled = false; if (lbl) lbl.textContent = orig || 'Procurar de novo'; }
      if (ok) { this._saveConn({ host, port }); this._start('live', `ws://${host}:${port}`); }
      else { try { ws && ws.close(); } catch (_) {} this._toast('Nenhuma mesa encontrada. Confira a rede ou conecte por IP.'); }
    };
    try {
      ws = new WebSocket(`ws://${host}:${port}`);
      ws.onopen = () => finish(true);
      ws.onerror = () => setTimeout(() => finish(false), Math.max(0, 1500 - (Date.now() - t0))); // deixa ver a busca
      setTimeout(() => finish(false), 3000);
    } catch (_) { finish(false); }
  }

  /** Configurações rápidas (tema, versão). */
  _settingsSheet() {
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const themeRow = el('button', { class: 'rm-act', onclick: () => { close(); this._toggleTheme(); } }, [el('span', {}, this._dark() ? 'Tema claro' : 'Tema escuro')]);
    const acc = Auth.session();
    const modeRow = el('button', { class: 'rm-act', onclick: () => { close(); this._showRole(); } }, [el('span', {}, 'Trocar modo (operador / músico)')]);
    const outRow = el('button', { class: 'rm-act danger', onclick: () => {
      if (!confirm('Sair da sua conta? Para entrar de novo, use o seu e-mail e senha.')) return;
      close(); Auth.logout(); this._showLogin('login');
    } }, [el('span', {}, 'Sair da conta' + (acc ? ` (${acc.email})` : ''))]);
    const accessRow = Cloud.isAdmin() ? el('button', { class: 'rm-act', onclick: () => { close(); this._showAccess(); } }, [el('span', {}, 'Acessos')]) : null;
    const menu = el('div', { class: 'room-menu' }, [
      el('div', { class: 'rm-title' }, 'Configurações'),
      themeRow,
      modeRow,
      accessRow,
      acc ? outRow : null,
      el('div', { class: 'rm-sep' }),
      el('div', { class: 'rm-note' }, `MixingTech · ${APP_VERSION}`),
    ]);
    const ov = el('div', { class: 'room-menu-ov', onclick: (e) => { if (e.target === ov) close(); } }, [menu]);
    document.body.append(ov);
  }

  _showConnectIp() {
    this._inRoom = false;
    this._reshow = () => this._showConnectIp();
    const saved = this._loadConn();
    const host = el('input', { class: 'field', type: 'text', value: saved.host || location.hostname || 'localhost' });
    const port = el('input', { class: 'field', type: 'number', value: saved.port || 8080 });
    const liveBtn = el('button', { class: 'btn primary' }, 'Conectar');
    liveBtn.addEventListener('click', () => {
      const h = host.value.trim() || 'localhost'; const p = parseInt(port.value, 10) || 8080;
      this._saveConn({ host: h, port: p }); this._start('live', `ws://${h}:${p}`);
    });
    this._brandScreen([
      el('div', { class: 'join-top' }, [el('button', { class: 'brand-back icon', 'aria-label': 'Voltar', html: iconArrow(), onclick: () => this._showConnect() }), el('div', { class: 'join-ttl' }, 'Mesa de som')]),
      el('header', { class: 'home-head' }, [
        el('h1', { class: 'home-h1' }, 'Conectar à mesa'),
        el('p', { class: 'home-sub' }, 'Pela Ponte, na mesma rede Wi-Fi da mesa.'),
      ]),
      el('div', { class: 'brand-panel' }, [
        el('p', { class: 'bp-muted' }, 'A ponte acha a mesa sozinha — você não digita o IP da mesa, nem perde a conexão se ela cair e voltar.'),
        el('div', { class: 'row' }, [el('label', {}, ['PC / Ponte', host]), el('label', {}, ['Porta', port])]),
        liveBtn,
      ]),
    ], { tall: true });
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

    this.mixer = new MixerView({ state: this.state, source: this.source, onOpenDetail: (c) => this._openDetail(c), onConfig: () => this._setView('config'), onMonitor: () => this._setView('monitor'), onScenes: () => this._setView('scenes'), onHome: () => this._showConnect() });
    this.monitor = new MonitorView({ state: this.state, source: this.source });
    this.detail = new ChannelDetail({ state: this.state, source: this.source, onClose: () => this._closeDetail() });

    this.source.connect();
  }
  // só o operador chega aqui (o modo já foi escolhido na entrada do app)
  _start(mode, wsUrl) { this._ensureSource(mode, wsUrl); this._enter(); }

  /* ---------------- Entrada: escolher o modo ---------------- */
  _showRole() {
    this._loadId++; // cancela um carregamento pendente
    this._inRoom = false;
    this._reshow = () => this._showRole();
    const li = (t) => el('li', {}, [el('span', { class: 'ck' }, '✓'), el('span', {}, t)]);
    const card = (cls, icHtml, title, sub, items, link, onClick) => el('button', { class: 'role-card ' + cls, onclick: onClick }, [
      el('div', { class: 'rc-ic ' + cls, html: icHtml }),
      el('div', { class: 'rc-title' }, title),
      el('div', { class: 'rc-sub' }, sub),
      el('ul', { class: 'rc-list' }, items.map(li)),
      el('div', { class: 'rc-link' }, link + ' ›'),
    ]);
    const opCard = card('op', iconSliders(), 'Modo Operador', 'Para quem opera a mesa.',
      ['O mixer completo da mesa', 'O Monitor Pessoal dos músicos', 'Cenas, presets e efeitos'],
      'Entrar como operador', () => this._operatorGo());
    const monCard = card('mon', iconHeadphone(), 'Modo Músico', 'Para quem toca e quer o próprio retorno.',
      ['Sem conta: só o código da sessão', 'Escolha o seu fone e monte a mix', 'Mix pessoal salva no aparelho'],
      'Entrar como músico', () => this._showJoinScan());
    this._brandScreen([
      brandMark(),
      el('header', { class: 'home-head' }, [el('h1', { class: 'home-h1' }, 'Como você quer usar o MixingTech?'), el('p', { class: 'home-sub' }, 'Dá para trocar depois, em Configurações.')]),
      opCard, monCard,
    ], { tall: true });
  }

  _enter() { this._buildShell(); this._loop(); }

  _buildShell() {
    this._inRoom = false;
    this.statusDot = el('div', { class: 'status-dot wait' });
    this.statusText = el('span', { class: 'status-text' }, '…');
    this.statusWrap = el('div', { class: 'status' }, [this.statusDot, this.statusText]);

    // navegação no TOPO (sem barra inferior): só ícones, perto da engrenagem
    this.navItems = {};
    const navKids = [
      this._navItem('mixer', iconMixer(), 'Mesa'),
      this._navItem('scenes', iconScenes(), 'Cenas'),
      this._navItem('monitor', iconHeadphone(), 'Meu Fone'),
      this._navItem('config', iconGear(), 'Config'),
    ];
    const topnav = el('div', { class: 'topnav' }, navKids);
    const topbar = el('div', { class: 'topbar' }, [axLogo(), this.statusWrap, topnav]);

    this.viewHost = el('div', { class: 'view-host' });
    this.vhead = topbar;
    this.mainCol = el('div', { class: 'main-col' }, [topbar, this.viewHost]);
    this._swap(el('div', { class: 'app-shell' }, [this.mainCol]));
    this._setView('mixer');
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


  _openDetail(c) {
    // evita reabertura imediata pelo toque que acabou de fechar o canal (iOS)
    if (this._closedAt && Date.now() - this._closedAt < 600) return;
    this.detailOpen = true;
    const d = this.detail.el;
    d.classList.remove('page-out');
    if (d.parentNode) d.parentNode.removeChild(d);
    document.body.append(d); // tela cheia (2 colunas em paisagem, via CSS)
    if (c === 'lr') { this.detail.openMaster(); return; }
    if (typeof c === 'string') { const [k, n] = c.split(':'); if (k === 'bus') this.detail.openBus(+n); else this.detail.openFx(+n); return; }
    if (this.mixer.setSelected) this.mixer.setSelected(c);
    this.detail.open(c);
  }
  _closeDetail() {
    this.detailOpen = false;
    this._closedAt = Date.now();
    const d = this.detail.el;
    d.classList.add('page-out'); // sai suave
    setTimeout(() => { d.classList.remove('page-out'); if (!this.detailOpen && d.parentNode) d.parentNode.removeChild(d); }, 180);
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
      if (this._inRoom && this._roomTab === 'membros') this._showRoom();
      if (this.mode === 'live' && Cloud.on()) { clearTimeout(this._bkT); this._bkT = setTimeout(() => this._roomSend({ t: 'backup.get' }), 1500); }
    } else if (m.t === 'backup.data') {
      if (JSON.stringify(m.data) !== JSON.stringify(Cloud.room())) { Cloud.touched(m.data); this._cloudSoon(); }
    } else if (m.t === 'backup.restored') {
      if (m.count) this._toast('Músicos e mixes da sua conta trazidos para esta Ponte');
    } else if (m.t === 'roster.code') {
      // o código em texto chega UMA vez: mostra para o operador copiar
      this._showGeneratedCode(m.name || '', m.code, !!m.renew);
    } else if (m.t === 'room.joined') {
      this._joinView = false; this._joinArgs = null;
      clearTimeout(this._joinRetry); clearTimeout(this._joinWatch);
      this._myId = m.member.id;
      this._myMusician = m.musician || null; // cadastrado? (fone fixo + salvar mix)
      if (m.member.fone != null) { this._myFone = m.member.fone; this._showFoneMix(m.member.fone, true); }
      else this._showTakeFone();
    } else if (m.t === 'room.denied') {
      const h = this._joinArgs && this._joinArgs.host;
      this._joinArgs = null; clearTimeout(this._joinRetry); clearTimeout(this._joinWatch);
      const msg = { paused: 'A sala está pausada. Fale com o operador.',
        blocked: 'Seu acesso está bloqueado. Fale com o operador.',
        expired: 'Seu código venceu. Peça um novo ao operador.',
        locked: `Muitas tentativas. Tente de novo em ${m.retryAfter || 30}s.` }[m.reason]
        || 'Código não confere. Confira com o operador.';
      this._toast(msg);
      this._showJoin(h);
    } else if (m.t === 'room.take.result') {
      if (!m.ok) this._toast(m.reason === 'taken' ? 'Esse fone já foi pego.' : (m.reason === 'fixed' ? 'Seu fone é fixo pelo operador.' : 'Não consegui pegar esse fone.'));
      else { this._myFone = m.fone; this._showFoneMix(m.fone, true); }
    } else if (m.t === 'room.revoked') {
      this._myId = null; this._myFone = null; this._myMusician = null; this._myFoneAsMusician = false;
      this._toast('Seu acesso foi encerrado pelo operador.');
      this._showRole();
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
    if (Cloud.on()) this._sendBackup();
    this._showRoom();
    if (this.mode === 'offline') { try { this.source.snapshot && this.source.snapshot(); } catch (_) {} }
  }

  _showRoom() {
    this._inRoom = true; this._joinView = false; this._takeView = false;
    this.view = null; // não é mixer/monitor
    this._reshow = () => this._showRoom();
    const r = this._rs; // estado vindo da Ponte (null enquanto conecta)
    if (this._roomTab === 'cadastro') this._roomTab = 'membros'; // aba antiga → membros
    const tab = this._roomTab || (this._roomTab = 'fones');
    const demo = this.mode === 'offline';

    const titleRow = (right) => el('div', { class: 'room-head2' }, [
      el('button', { class: 'brand-back icon', 'aria-label': 'Voltar', html: iconArrow(), onclick: () => { this._teardownRoom(); this._showConnect(); } }),
      el('div', { class: 'rh-tt' }, [el('h1', { class: 'room-title' }, 'Monitor Pessoal'), el('div', { class: 'room-sub' }, 'Mesa')]),
      right || null,
    ].filter(Boolean));

    // ainda conectando / pedindo o estado da sala
    if (!r) {
      this._brandScreen([
        titleRow(),
        el('div', { class: 'state-card closed' }, [el('b', {}, 'Procurando a mesa…'), el('span', {}, 'Conectando à Ponte na rede. Um instante.')]),
      ], { tall: true });
      return;
    }

    const occupied = r.fones.filter((f) => f.member).length;
    const nMus = (this._roster && this._roster.musicians) ? this._roster.musicians.length : 0;

    const gear = el('button', { class: 'room-gear', 'aria-label': 'Ajustes', html: iconSliders() });
    gear.addEventListener('click', () => this._roomMenu());
    const header = titleRow(gear);

    // abas Fones / Membros (só duas)
    const tabBtn = (key, label, count) => {
      const b = el('button', { class: 'room-tab' + (tab === key ? ' active' : '') }, [el('span', {}, label), el('span', { class: 'rt-count' }, String(count))]);
      b.addEventListener('click', () => { this._roomTab = key; this._showRoom(); });
      return b;
    };
    const tabs = el('div', { class: 'room-tabs' }, [
      tabBtn('fones', 'Fones', `${occupied}/${r.buses}`),
      tabBtn('membros', 'Membros', nMus || r.members.length),
    ]);

    // código — é ISTO que o músico digita no aparelho dele
    const copyBtn = el('button', { class: 'code-copy', 'aria-label': 'Copiar', html: iconCopy() });
    copyBtn.addEventListener('click', () => this._copy(r.code));
    const editBtn = el('button', { class: 'code-copy', 'aria-label': 'Ajustes do código', html: iconEdit() });
    editBtn.addEventListener('click', () => this._roomMenu());
    const codeCard = el('div', { class: 'code-card' }, [
      el('span', { class: 'code-lbl' }, 'Código'), el('span', { class: 'code-val' }, r.code), el('span', { class: 'sp' }), copyBtn, editBtn,
    ]);

    const stateCard = el('div', { class: 'state-card ' + (r.paused ? 'paused' : (demo ? 'closed' : 'open')) }, [
      el('b', {}, r.paused ? 'Monitor Pessoal pausado' : (demo ? 'Monitor Pessoal sem Ponte' : 'Monitor Pessoal aberto')),
      el('span', {}, r.paused ? 'Ninguém novo entra enquanto estiver pausado.'
        : (demo ? 'Os músicos só entram com a Ponte ligada no computador da mesa. Ligue a Ponte e conecte para usar.'
          : 'Os músicos entram no app deles e digitam o código acima.')),
    ]);

    const info = el('div', { class: 'room-info' }, [
      el('span', { class: 'ri-ic', html: iconShare() }),
      el('span', {}, 'Nesta mesa os músicos entram pelo seu app. Deixe-o aberto e conectado à mesa enquanto eles tocam.'),
    ]);

    const body = tab === 'membros' ? this._roomMembros(r) : this._roomFones(r);
    this._brandScreen([header, codeCard, tabs, stateCard, info, body], { tall: true, wide: true });
  }

  /** Grade de fones do operador: nome, quem está nele, travado/livre (2 col). */
  _roomFones(r) {
    const grid = el('div', { class: 'fone-grid' });
    for (const f of r.fones) {
      const n = f.n;
      const who = f.member ? (f.member.name || 'Músico') : null;
      const locked = f.locked;
      const card = el('button', { class: 'fone-card' + (locked ? ' locked' : '') + (who ? ' taken' : '') }, [
        el('div', { class: 'fc-top' }, [
          el('span', { class: 'aux-badge' }, [el('span', { class: 'ab-dot' }), `AUX ${n}`]),
          el('span', { class: 'fc-name' }, f.name),
          locked ? el('span', { class: 'fc-lock', html: iconLock() }) : null,
        ].filter(Boolean)),
        el('div', { class: 'fc-status' }, locked ? 'Travado' : (who ? `${who} está aqui` : 'Livre')),
      ]);
      card.addEventListener('click', () => {
        if (locked) { this._toast('Fone travado. Destrave em ⚙ para ajustar.'); return; }
        this._showFoneMix(n, false); // operador ajusta o fone de quem for
      });
      grid.append(card);
    }
    return grid;
  }

  /** Membros: adicionar músico + cadastrados (código próprio) + pendentes ao vivo. */
  _roomMembros(r) {
    const wrap = el('div', { class: 'roster' });
    wrap.append(el('button', { class: 'btn primary', onclick: () => this._addMusicianSheet() }, '+ Adicionar músico'));
    wrap.append(el('div', { class: 'room-info' }, [
      el('span', { class: 'ri-ic', html: iconLock() }),
      el('span', {}, 'Cada músico tem um código próprio, com um fone fixo. O código só aparece uma vez — copie e passe para ele.'),
    ]));

    // pendentes de aprovação (quem entrou ao vivo e aguarda)
    const pend = (r.members || []).filter((m) => !m.approved);
    const live = (r.members || []).filter((m) => m.approved);
    if (pend.length) {
      const pl = el('div', { class: 'fone-list' });
      for (const m of pend) {
        const fone = m.fone != null ? `AUX ${m.fone}` : 'sem fone';
        const acts = el('div', { class: 'mb-acts' }, [
          el('button', { class: 'chip', onclick: () => this._roomSend({ t: 'room.approve', id: m.id }) }, 'Aprovar'),
          el('button', { class: 'chip ghost', onclick: () => this._roomSend({ t: 'room.kick', id: m.id }) }, 'Remover'),
        ]);
        pl.append(el('div', { class: 'fone-row locked' }, [
          el('div', { class: 'fone-av', html: iconHeadphone() }),
          el('div', { class: 'fone-txt' }, [
            el('div', { class: 'fone-line' }, [el('span', { class: 'aux-badge' }, [el('span', { class: 'ab-dot' }), fone]), el('span', { class: 'fone-name' }, m.name || 'Músico')]),
            el('span', { class: 'fone-status' }, 'Aguardando aprovação'),
          ]),
          acts,
        ]));
      }
      wrap.append(el('div', { class: 'roster-sec' }, [el('div', { class: 'rs-lbl' }, 'Aguardando aprovação'), pl]));
    }

    // cadastrados (códigos individuais)
    const ro = this._roster || { musicians: [], history: [] };
    const liveIds = new Set(live.map((m) => m.musicianId).filter(Boolean));
    if (ro.musicians.length) {
      const list = el('div', { class: 'fone-list' });
      for (const m of ro.musicians) {
        const busTxt = m.bus ? `AUX ${m.bus}` : 'sem fone';
        const online = m.online || liveIds.has(m.id);
        const st = m.status === 'blocked' ? 'Bloqueado' : (online ? 'No ar' : 'Offline');
        const menu = el('button', { class: 'fone-lock', html: iconSliders(), 'aria-label': 'Ações' });
        menu.addEventListener('click', (e) => { e.stopPropagation(); this._musicianMenu(m); });
        list.append(el('div', { class: 'fone-row' + (m.status === 'blocked' ? ' locked' : '') }, [
          el('div', { class: 'fone-av' + (online ? ' on' : ''), html: iconHeadphone() }),
          el('div', { class: 'fone-txt' }, [
            el('div', { class: 'fone-line' }, [el('span', { class: 'aux-badge' }, [el('span', { class: 'ab-dot' }), busTxt]), el('span', { class: 'fone-name' }, m.name + (m.instrument ? ` · ${m.instrument}` : ''))]),
            el('span', { class: 'fone-status' }, st),
          ]),
          menu,
        ]));
      }
      wrap.append(el('div', { class: 'roster-sec' }, [el('div', { class: 'rs-lbl' }, 'Cadastrados'), list]));
    } else if (!pend.length) {
      wrap.append(el('div', { class: 'room-empty' }, [
        el('div', { class: 'ic-badge', html: iconHeadphone() }),
        el('b', {}, 'Nenhum músico ainda'),
        el('span', {}, `Adicione os músicos da banda e gere um código para cada um. Ou passe o código ${r.code} para entrarem na hora.`),
      ]));
    }

    // histórico de acesso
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

  /* ---------- OPERADOR: cadastro de músicos (códigos individuais) ---------- */
  _rosterSend(obj) { if (this.source && this.source.sendRoom) this.source.sendRoom(obj); }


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

  /* ---------- MÚSICO: procurar a mesa e entrar ---------- */
  /** Passo 1 (imagem 3): procura as mesas neste Wi-Fi. */
  _showJoinScan() {
    this._joinView = false; this._inRoom = false; this._takeView = false;
    this._reshow = () => this._showJoinScan();
    const { host, port } = this._bridgeHostPort();
    const scan = el('div', { class: 'join-scan' });
    const scanning = () => { scan.innerHTML = ''; scan.className = 'join-scan'; scan.append(mtSearch(), el('b', {}, 'Procurando mesas neste Wi-Fi…'), el('span', {}, 'Leva poucos segundos.')); };
    const empty = () => { scan.innerHTML = ''; scan.className = 'join-scan'; scan.append(el('div', { class: 'js-ic', html: iconSearch() }), el('b', {}, 'Nenhuma mesa encontrada'), el('span', {}, 'Digite o endereço do operador abaixo.'),
      el('button', { class: 'op-find-btn js-retry', onclick: run }, [el('span', { class: 'lbl' }, 'Procurar de novo'), el('span', { class: 'spin', html: iconRefresh() })])); };
    const found = () => {
      scan.innerHTML = ''; scan.className = 'join-scan found';
      const b = el('button', { class: 'js-found', onclick: () => this._showJoin(host) }, [
        el('span', { class: 'js-fic', html: iconHeadphone() }),
        el('span', { class: 'js-ftx' }, [el('b', {}, 'Mesa nesta rede'), el('span', {}, 'Toque para entrar no seu fone.')]),
        el('span', { class: 'chev' }, '›'),
      ]);
      scan.append(b);
    };
    // mostra a busca por pelo menos ~2,5 s: sem a Ponte por perto ela falha na hora
    const run = () => {
      scanning(); const t0 = Date.now();
      this._probe(host, port, (ok) => setTimeout(() => { if (scan.isConnected) (ok ? found() : empty()); }, Math.max(0, 2600 - (Date.now() - t0))));
    };
    run();
    this._brandScreen([
      el('div', { class: 'join-top' }, [el('button', { class: 'brand-back icon', 'aria-label': 'Voltar', html: iconArrow(), onclick: () => this._showRole() }), el('div', { class: 'join-ttl' }, 'Monitor Pessoal')]),
      el('header', { class: 'home-head' }, [el('h1', { class: 'home-h1' }, 'Em qual mesa você vai tocar?'), el('p', { class: 'home-sub' }, 'Mostramos as mesas deste Wi-Fi. Nas que você já usou, você entra direto no seu fone.')]),
      el('div', { class: 'join-sec-lbl' }, 'Neste Wi-Fi'),
      scan,
      el('button', { class: 'brand-link center', onclick: () => this._showJoin(host) }, 'Não achou a mesa? Digitar o endereço'),
    ], { tall: true });
  }

  /** Passo 2 (imagem 4): código + endereço do operador + nome. */
  _showJoin(host) {
    this._joinView = true; this._inRoom = false; this._takeView = false;
    this._reshow = () => this._showJoin(host);
    const def = this._bridgeHostPort();
    const code = el('input', { class: 'field code-input', type: 'text', placeholder: 'IEM-', value: this._lastCode || '', maxlength: '12', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' });
    const addr = el('input', { class: 'field', type: 'text', placeholder: 'Ex.: 192.168.0.10', value: host || this._loadConn().host || def.host || '' });
    const name = el('input', { class: 'field', type: 'text', placeholder: 'Como o operador vê você', value: this._lastName || '', maxlength: '24' });
    const cont = el('button', { class: 'btn primary' }, 'Continuar');
    cont.addEventListener('click', () => {
      const c = code.value.trim().toUpperCase();
      if (!c) { this._toast('Digite o código que o operador mostrou.'); return; }
      const h = addr.value.trim() || def.host; const nm = name.value.trim();
      this._lastCode = c; this._lastName = nm;
      this._doJoin(c, nm, h);
    });
    this._brandScreen([
      el('div', { class: 'join-top' }, [el('button', { class: 'brand-back icon', 'aria-label': 'Voltar', html: iconArrow(), onclick: () => this._showJoinScan() }), el('div', { class: 'join-ttl' }, 'Monitor Pessoal')]),
      el('header', { class: 'home-head' }, [el('h1', { class: 'home-h1' }, 'Digite o endereço e o código'), el('p', { class: 'home-sub' }, 'Os dois estão no Monitor Pessoal de quem opera a mesa. O endereço fica no menu da sessão.')]),
      el('div', { class: 'brand-form' }, [
        el('label', {}, ['Código', code]),
        el('label', {}, ['Endereço do operador', addr]),
        el('label', {}, ['Seu nome', name, el('span', { class: 'lbl-hint' }, 'É assim que o operador vê você.')]),
        cont,
      ]),
    ], { tall: true });
  }

  _doJoin(code, name, host) {
    const def = this._bridgeHostPort();
    this._joinArgs = { code, name, host: host || def.host, port: def.port };
    this._attemptJoin();
  }

  /** Tenta conectar à mesa pela Ponte do operador; mostra "Entrando…" e,
      se não achar, "Procurando o Monitor Pessoal…" seguindo tentando. */
  _attemptJoin() {
    const a = this._joinArgs; if (!a) return;
    clearTimeout(this._joinRetry); clearTimeout(this._joinWatch);
    this._showJoinConnecting();
    // já conectado ao vivo? manda direto
    if (this.source && this.mode === 'live') { this._roomSend({ t: 'room.join', code: a.code, name: a.name }); this._armJoinWatch(); return; }
    this._probe(a.host, a.port, (ok) => {
      if (!this._joinArgs) return; // cancelado
      if (ok) {
        this._saveConn({ host: a.host, port: a.port });
        this._ensureSource('live', `ws://${a.host}:${a.port}`);
        this._showJoinConnecting();
        this._roomSend({ t: 'room.join', code: a.code, name: a.name });
        this._armJoinWatch();
      } else {
        this._showJoinSearching();
        this._joinRetry = setTimeout(() => this._attemptJoin(), 2500);
      }
    });
  }
  /** Se a mesa não responder o join a tempo, volta a procurar. */
  _armJoinWatch() {
    clearTimeout(this._joinWatch);
    this._joinWatch = setTimeout(() => {
      if (!this._joinArgs) return;
      this._showJoinSearching();
      this._joinRetry = setTimeout(() => this._attemptJoin(), 1500);
    }, 6000);
  }
  _cancelJoin(to) {
    const h = this._joinArgs && this._joinArgs.host;
    this._joinArgs = null; clearTimeout(this._joinRetry); clearTimeout(this._joinWatch);
    if (to === 'form') this._showJoin(h); else this._showJoinScan();
  }

  /** Tela de carregamento do músico (Entrando… / Procurando…). */
  _showJoinLoad({ title, sub, btnLabel, onBtn, searching }) {
    this._brandScreen([
      el('div', { class: 'join-top' }, [el('button', { class: 'brand-back icon', 'aria-label': btnLabel, html: iconArrow(), onclick: onBtn }), el('div', { class: 'join-ttl' }, 'Monitor Pessoal')]),
      el('div', { class: 'join-load' + (searching ? ' searching' : '') }, [
        searching ? mtSearch() : mtLoader(),
        el('h1', { class: 'jl-title' }, title),
        el('p', { class: 'jl-sub' }, sub),
      ]),
      el('button', { class: 'btn join-cancel', onclick: onBtn }, btnLabel),
    ], { tall: true });
  }
  _showJoinConnecting() {
    this._reshow = () => this._showJoinConnecting();
    this._showJoinLoad({ title: 'Entrando…', sub: 'Conectando à mesa pelo app do operador. Leva só alguns segundos.', btnLabel: 'Cancelar', onBtn: () => this._cancelJoin('scan') });
  }
  _showJoinSearching() {
    this._reshow = () => this._showJoinSearching();
    this._showJoinLoad({ title: 'Procurando o Monitor Pessoal…', sub: 'Ainda não encontramos o operador. Confira o endereço e se ele abriu o Monitor Pessoal; seguimos tentando.', btnLabel: 'Voltar', onBtn: () => this._cancelJoin('form'), searching: true });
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
    this._reshow = () => this._showTakeFone();
    this._brandScreen([
      el('div', { class: 'join-top' }, [el('button', { class: 'brand-back icon', 'aria-label': 'Sair', html: iconArrow(), onclick: () => this._leaveRoom() }), el('div', { class: 'join-ttl' }, 'Monitor Pessoal')]),
      el('header', { class: 'home-head' }, [el('h1', { class: 'home-h1' }, 'Qual é o seu fone?'), el('p', { class: 'home-sub' }, 'Toque no fone que é o seu.')]),
      grid,
    ], { tall: true });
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
    this._swap(el('div', { class: 'app-shell' }, [mainCol]));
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
    this._showRole();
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

    // LAYOUT DA MESA (camadas, tira de canal, barra de MIX, perfis)
    const layout = el('div', { class: 'cfg-card' }, [
      el('div', { class: 'cfg-head' }, 'LAYOUT DA MESA'),
      el('p', { class: 'muted small' }, 'Escolha as abas da mesa e a ordem, quantos canais por aba, o que aparece em cada canal (Pan, Ganho, gráficos, Mute/Solo), os auxiliares da barra MIX, e salve seus layouts.'),
      el('button', { class: 'btn primary', onclick: () => openLayoutEditor((m) => this._toast(m)) }, 'Editar layout da mesa'),
    ]);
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
    const colors = ['#2f9bff', '#9aa6b4', '#3b82f6', '#9b7ce0', '#d8b23c', '#ec4899', '#35c94a'];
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
      layout, medicao, rta, delay, conexao,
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
      el('div', { class: 'cfg-card' }, [el('div', { class: 'cfg-head' }, 'CENAS SALVAS'), list,
        el('div', { class: 'row' }, [
          el('button', { class: 'btn', onclick: () => download('mixingtech-cenas.json', Scenes.exportJson()) }, 'Exportar arquivo'),
          el('button', { class: 'btn', onclick: () => pickFile((t) => { try { this._toast(`${Scenes.import(t)} cenas importadas`); refresh(); } catch (_) { this._toast('Arquivo de cenas inválido'); } }) }, 'Importar arquivo'),
        ]),
      ]),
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

const NATIVE = installNative(); // app Android: a ponte roda no próprio tablet
if (!NATIVE && 'serviceWorker' in navigator) {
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
