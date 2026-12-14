// ui-operator.js — Mixer (abas CH/AUX/FX/MASTER) e tela de canal
// (INPUT/EQ/GATE/COMP/SENDS). Visual inspirado no AX Control. Tela estática.

import { el, Fader, Meter, colorStyle, clamp, faderScale } from './widgets.js';
import { openScribble, onLongPress, iconGlyph } from './scribble.js';
import {
  fmtDb, fmtHz, fmtPan, fmtGain, fmtHpf,
  fmtGateThr, fmtGateRange, fmtAtk, fmtHold, fmtRel,
  fmtCompThr, fmtRatio, fmtMgain, fmtMix, RATIOS,
  eqFreqHz, hzToEqFreq, dbToEqGain,
  compThrDb, gateThrDb, gateRangeDb, linSet,
} from './maps.js';
import { EqView } from './eq-view.js';
import { EQ_TYPES, isCutType, channelEqDb } from './dsp.js';
import { CHANNELS, BUSES, FX, pad2 } from './model.js';
import { CustomView } from './scenes.js';
import { Layout, chBanks, SOF } from './layout.js';
import { download, pickFile } from './ui-layout.js';
import { ChPresets, SCOPES, DEFAULT_SCOPE, capture, applyTo } from './ch-presets.js';
import { PRESETS, applyPreset } from './presets.js';
import { FX_TYPES, FX_PRESETS, fxParams, isDelayType, isReverbType, hallDecayS, delayTimeValue } from './fx-defs.js';
// escala impressa sobre o medidor horizontal (esquerda → direita)
const SCALE = ['Clip', '+12', '+6', '0', '-6', '-12', '-18', '-24', '-30'];

/* ---- identidade MixingTech (logo + ícones do trilho lateral, como no vídeo) ---- */
const MT_MARK = '<svg class="mt-mark" viewBox="0 0 106 116" fill="none">'
  + '<g stroke="currentColor" stroke-width="6.3" stroke-linecap="round" stroke-linejoin="round">'
  + '<path d="M23 79h-5A13 13 0 0 1 5 66V21A16 16 0 0 1 21 5h64a16 16 0 0 1 16 16v65a12 12 0 0 1-12 12h-5a7 7 0 0 1-7-7v-8M5 50h24l8-21 17 41 16-41 9 21h22"/>'
  + '<circle cx="32" cy="79" r="7"/><circle cx="77" cy="76" r="7"/><circle cx="54" cy="91" r="7"/><path d="M54 98v13"/></g>'
  + '<circle cx="54" cy="113" r="5" fill="currentColor"/></svg>';
const _si = (d, w) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="${w || 1.8}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const NAV_ICONS = {
  scenes: _si('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M8 5l-2 4M13 5l-2 4M18 5l-2 4"/>'),
  grid: _si('<rect x="4" y="4" width="4" height="4" rx="1"/><rect x="10" y="4" width="4" height="4" rx="1"/><rect x="16" y="4" width="4" height="4" rx="1"/><rect x="4" y="10" width="4" height="4" rx="1"/><rect x="10" y="10" width="4" height="4" rx="1"/><rect x="16" y="10" width="4" height="4" rx="1"/><rect x="4" y="16" width="4" height="4" rx="1"/><rect x="10" y="16" width="4" height="4" rx="1"/><rect x="16" y="16" width="4" height="4" rx="1"/>'),
  gear: _si('<circle cx="12" cy="12" r="3.1"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'),
};

// mini-aviso flutuante
function toast(msg) {
  const t = el('div', { class: 'toast' }, msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 1700);
}

/* ---------------- uma tira de canal ----------------
   orient 'v' = retrato (fader vertical, em coluna, igual console)
   orient 'h' = paisagem (linha horizontal) */
class Strip {
  constructor(kind, index, state, source, onOpen, opts = {}) {
    this.kind = kind; this.index = index; this.state = state; this.source = source;
    this.pairLabel = opts.pairLabel || null;
    this.orient = opts.orient || 'h';
    this.activeMutes = 0; // bitmask dos Mute Groups ligados (vem da MixerView)
    this.prefix = kind === 'ch' ? `/ch/${pad2(index)}`
      : kind === 'bus' ? `/bus/${index}`
      : kind === 'fx' ? `/fxsend/${index}`
      : kind === 'dca' ? `/dca/${index}`
      : '/lr';
    this.solo = false;
    const vert = this.orient === 'v';
    // DCA no X-Air: /dca/N/fader e /dca/N/on (sem /mix)
    this.faderAddr = kind === 'dca' ? `${this.prefix}/fader` : `${this.prefix}/mix/fader`;
    this.onAddr = kind === 'dca' ? `${this.prefix}/on` : `${this.prefix}/mix/on`;
    this.ha = `/headamp/${pad2(index)}/gain`;
    // Sends on Fader: o fader do canal passa a controlar o envio para um AUX/FX ou o ganho
    this.sof = kind === 'ch' ? opts.sof || null : null;
    if (this.sof) this.faderAddr = this.sof.send ? `${this.prefix}/mix/${pad2(this.sof.send)}/level` : this.ha;
    this.stripCfg = opts.strip || [{ key: 'mini', on: true }, { key: 'ms', on: true }];

    this.muteBtn = el('button', { class: 'msbtn mute', onclick: (e) => { e.stopPropagation(); this._toggleMute(); } }, 'M');
    this.soloBtn = el('button', { class: 'msbtn solo', onclick: (e) => { e.stopPropagation(); this.solo = !this.solo; this.soloBtn.classList.toggle('on', this.solo); } }, 'S');

    this.fader = new Fader({ vertical: vert, onInput: (v) => this.source.send(this.faderAddr, [{ f: v }]) });
    this.meter = new Meter({ vertical: vert, width: vert ? 10 : 300, height: vert ? 160 : 8 });

    this.typeEl = el('div', { class: 'chx-type' });
    this.nameEl = el('div', { class: 'chx-name' });
    this.iconEl = kind === 'ch' ? el('span', { class: 'chx-ic', 'aria-hidden': 'true' }) : null;
    const finKids = this.pairLabel ? [el('span', { class: 'chx-link' }, '◎'), this.typeEl, this.nameEl] : [this.iconEl, this.typeEl, this.nameEl].filter(Boolean);

    if (vert) this._buildVertical(finKids); else this._buildHorizontal(finKids);

    // abre a tela de ajuste tocando no rótulo (não no fader): canais e master
    if (kind !== 'dca') {
      this.foot.style.cursor = 'pointer';
      this.foot.addEventListener('click', () => onOpen(kind === 'ch' ? index : kind === 'lr' ? 'lr' : `${kind}:${index}`));
    }
    // tocar e segurar no rótulo: nome, cor e ícone (scribble strip)
    onLongPress(this.foot, () => openScribble({
      state, source, prefix: this.prefix, title: this._typeLabel(), defName: this._defName(),
      icon: kind === 'ch', color: kind === 'ch' || kind === 'bus' || kind === 'dca',
    }));
    this.update();
  }

  _buildHorizontal(finKids) {
    const hcls = { ch: '', bus: 'h-gold', fx: 'h-purple', dca: 'h-green', lr: 'h-red' }[this.kind];
    if (hcls) this.fader.el.classList.add(hcls);
    this.clipEl = el('div', { class: 'chx-clip' }, [el('span', { class: 'box' })]);
    const scale = el('div', { class: 'chx-scale' }, SCALE.map((t) => el('span', {}, t)));
    const stack = el('div', { class: 'chx-stack' }, [
      scale,
      el('div', { class: 'chx-meter-wrap' }, [this.clipEl, el('div', { class: 'chx-meter' }, [this.meter.canvas])]),
      el('div', { class: 'chx-fader-wrap' }, [this.fader.el]),
    ]);
    this.dbEl = el('div', { class: 'chx-db' });
    this.foot = el('div', { class: 'chx-foot' }, [el('div', { class: 'fin' }, finKids)]);
    this.el = el('div', { class: 'chx ' + this.kind + (this.pairLabel ? ' linked' : '') }, [
      el('div', { class: 'chx-ms' }, [this.muteBtn, this.soloBtn]),
      stack, this.dbEl, this.foot,
    ]);
  }

  _buildVertical(finKids) {
    this.clipEl = el('div', { class: 'vclip' }, [el('span', { class: 'ct' }, 'Clip'), el('span', { class: 'box' })]);
    // escala vertical (sem "Clip": o box acima já o representa)
    const body = el('div', { class: 'vstrip-body' }, [
      el('div', { class: 'vstrip-fader' }, [this.fader.el]),
      faderScale(),
      el('div', { class: 'vstrip-meter' }, [this.clipEl, el('div', { class: 'vmeter-row' }, [this.meter.canvas])]),
    ]);
    // canal: mini gráficos de EQ, gate e comp acima do M/S (visão geral da mesa)
    // partes de cima da tira, na ordem e com a visibilidade do editor de layout
    const ch = this.kind === 'ch', top = [];
    for (const { key, on } of this.stripCfg) {
      if (!on) continue;
      if (key === 'mini' && ch) { this.miniCv = el('canvas', { class: 'vstrip-mini' }); top.push(this.miniCv); }
      if (key === 'gain' && ch) { this.gainK = this._mini('GAIN', this.ha, fmtGain, 0.3); top.push(this.gainK.el); }
      if (key === 'pan' && ch) { this.panK = this._mini('PAN', `${this.prefix}/mix/pan`, fmtPan, 0.5); top.push(this.panK.el); }
      if (key === 'ms') top.push(el('div', { class: 'vstrip-ms' }, [this.muteBtn, this.soloBtn]));
    }
    if (this.miniCv) requestAnimationFrame(() => this._drawMini());
    this.dbEl = el('div', { class: 'vstrip-db' });
    this.foot = el('div', { class: 'vstrip-foot' }, [el('div', { class: 'fin' }, finKids)]);
    this.el = el('div', { class: 'vstrip ' + this.kind + (this.pairLabel ? ' linked' : '') + (this.sof ? ' sof' : '') }, [
      ...top, body, this.dbEl, this.foot,
    ]);
  }

  /** Mini controle deslizante (pan / ganho) na tira; toque duplo volta ao padrão. */
  _mini(label, addr, fmt, dflt) {
    const inp = el('input', { type: 'range', min: '0', max: '1', step: '0.005', 'aria-label': label });
    const val = el('span', { class: 'vk-v' });
    const send = (v) => { this.source.send(addr, [{ f: v }]); val.textContent = fmt(v); };
    inp.addEventListener('input', () => send(+inp.value));
    inp.addEventListener('dblclick', () => { inp.value = dflt; send(dflt); });
    inp.addEventListener('click', (e) => e.stopPropagation());
    return {
      el: el('div', { class: 'vk' }, [el('span', { class: 'vk-l' }, label), inp, val]),
      set: (v) => { inp.value = v; val.textContent = fmt(v); },
      addr, dflt,
    };
  }

  /** Mini gráficos: EQ em cima; gate e comp lado a lado embaixo. */
  _drawMini() {
    const cv = this.miniCv; if (!cv) return;
    const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const s = this.state, p = this.prefix, eh = Math.round(H * 0.52), bh = H - eh - 2, hw = (W - 2) / 2;
    c.fillStyle = '#070b11'; c.fillRect(0, 0, W, eh); c.fillRect(0, eh + 2, hw, bh); c.fillRect(hw + 2, eh + 2, hw, bh);
    c.strokeStyle = 'rgba(120,135,155,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, eh / 2); c.lineTo(W, eh / 2); c.stroke();
    c.lineWidth = 1.3;
    const ch = s.eqOf(p, 4, true);
    c.strokeStyle = ch.eqOn || ch.hpOn ? '#eab308' : 'rgba(234,179,8,.35)'; c.beginPath();
    for (let i = 0; i <= W; i += 1.5) {
      const db = Math.max(-18, Math.min(18, channelEqDb(ch, 20 * Math.pow(1000, i / W))));
      const y = eh / 2 - (db / 18) * (eh / 2 - 2); i ? c.lineTo(i, y) : c.moveTo(i, y);
    }
    c.stroke();
    // curva entrada→saída numa caixa (x0..x0+w), faixa dB0..0
    const box = (x0, dB0, pts, on, col) => {
      const X = (db) => x0 + 1 + (hw - 2) * (db - dB0) / -dB0, Y = (db) => eh + 3 + (bh - 2) * (1 - (db - dB0) / -dB0);
      c.strokeStyle = on ? col : 'rgba(148,163,184,.45)'; c.beginPath();
      pts.forEach(([a, b], k) => (k ? c.lineTo(X(a), Y(b)) : c.moveTo(X(a), Y(b)))); c.stroke();
    };
    const thr = gateThrDb(s.get(`${p}/gate/thr`, 0.35)), fl = Math.max(-80, thr - gateRangeDb(s.get(`${p}/gate/range`, 0.6)));
    box(0, -80, [[-80, fl], [thr, fl], [thr, thr], [0, 0]], !!s.get(`${p}/gate/on`, 0), '#35c94a');
    const ct = compThrDb(s.get(`${p}/dyn/thr`, 0.5));
    const r = RATIOS[Math.max(0, Math.min(RATIOS.length - 1, Math.round(s.get(`${p}/dyn/ratio`, 3))))] || 1;
    box(hw + 2, -60, [[-60, -60], [ct, ct], [0, ct - ct / r]], !!s.get(`${p}/dyn/on`, 0), '#b79ef0');
  }

  _toggleMute() {
    const on = this.state.get(this.onAddr, 1);
    this.source.send(this.onAddr, [{ i: on ? 0 : 1 }]);
  }

  _typeLabel() {
    if (this.pairLabel) return (this.kind === 'ch' ? 'CH ' : this.kind === 'bus' ? 'AUX ' : '') + this.pairLabel;
    return this.kind === 'ch' ? `CH ${this.index}`
      : this.kind === 'bus' ? `AUX ${this.index}`
      : this.kind === 'fx' ? `FX ${this.index}`
      : this.kind === 'dca' ? `DCA ${this.index}` : 'L/R';
  }
  _defName() {
    return this.kind === 'lr' ? 'Master Bus'
      : this.kind === 'bus' ? ['Bateria', 'Baixo', 'Guitarra', 'Voz Lead', 'Backs', 'Teclado'][this.index - 1] || `Monitor ${this.index}`
      : this.kind === 'fx' ? ['Hall', 'Room', 'Delay', 'Chorus'][this.index - 1] || `FX ${this.index}`
      : this.kind === 'dca' ? ['Bateria', 'Banda', 'Vozes', 'Efeitos'][this.index - 1] || `DCA ${this.index}`
      : `${this.index}`;
  }

  update() {
    const s = this.state;
    const fader = s.get(this.faderAddr, this.sof ? (this.sof.send ? 0.4 : 0.3) : 0.75);
    const on = s.get(this.onAddr, 1);
    this.fader.set(fader);
    this.dbEl.textContent = this.sof && !this.sof.send ? fmtGain(fader) + ' dB' : fmtDb(fader) + ' dB';
    for (const k of [this.gainK, this.panK]) if (k) k.set(s.get(k.addr, k.dflt));
    this.typeEl.textContent = this._typeLabel();
    this.nameEl.textContent = s.get(`${this.prefix}/config/name`, this._defName());
    // cor do rótulo: DCA verde, Master vermelho; demais fundo branco + faixa na borda
    const edge = (c) => this.foot.style.setProperty('--edge', c);
    if (this.kind === 'lr') { this.foot.style.background = 'var(--red)'; edge('var(--red)'); this.foot.classList.add('dark'); }
    else if (this.kind === 'fx') { this.foot.style.background = '#eef2f6'; edge('var(--purple, #8b5cf6)'); }
    else { // cor da mesa (0-7 cheia, 8-15 invertida), igual ao scribble strip
      const st = colorStyle(s.get(`${this.prefix}/config/color`, this.kind === 'dca' ? 2 : this.index));
      Object.assign(this.foot.style, { background: st.background, color: st.color });
      this.foot.classList.add('sc');
      edge(this.pairLabel ? 'var(--orange)' : st.borderColor);
    }
    if (this.iconEl) this.iconEl.textContent = iconGlyph(s.get(`${this.prefix}/config/icon`, 1));
    // mute efetivo: mute próprio OU pertence a um Mute Group ativo
    const memb = this.kind === 'ch' ? s.get(`${this.prefix}/grp/mute`, 0) : 0;
    const mgMuted = !!(memb & this.activeMutes);
    this.muteBtn.classList.toggle('on', !on || mgMuted);
    this.muteBtn.classList.toggle('bymg', mgMuted && !!on); // mutado só pelo grupo
    this.el.classList.toggle('mg-muted', mgMuted);
    if (this.miniCv) this._drawMini();
  }
  /** Este endereço mexe nesta tira? (o ganho mora em /headamp, fora do prefixo) */
  watches(a) { return a.startsWith(this.prefix + '/') || (this.kind === 'ch' && a === this.ha); }
  setActiveMutes(mask) { this.activeMutes = mask; this.update(); }
  setMeter(v) {
    this.meter.setLevel(v);
    this.clipEl.classList.toggle('on', v > 0.97);
  }
}

/* ---------------- Mixer ---------------- */
export class MixerView {
  constructor({ state, source, onOpenDetail, onConfig, onMonitor, onScenes, onHome }) {
    this.state = state; this.source = source; this.onOpenDetail = onOpenDetail;
    this.onConfig = onConfig || (() => {}); this.onMonitor = onMonitor || (() => {});
    this.onScenes = onScenes || (() => {}); this.onHome = onHome || (() => {});
    this.group = 'ch'; this.selected = null; this.mode = 'mixer';
    this.visible = [];
    this.muteActive = 0;   // bitmask dos Mute Groups ligados
    this.spillDca = null;  // DCA em "spill" (mostrando só seus canais)
    this.customView = CustomView.get(); // canais da aba "MINHA"

    this.layout = Layout.get();
    this.sofKey = ''; // '' = fader controla o volume (Main); senão um item de SOF

    // ---- barra de topo da mesa: logo (= Início) • MIXER/FADERS/METERS • status ----
    const topLogo = el('button', { class: 'mt-logo', title: 'Início', onclick: () => this.onHome() }); topLogo.innerHTML = MT_MARK;
    this.topStatus = el('div', { class: 'mt-status' }, [el('span', { class: 'd' }), el('span', { class: 't' }, 'procurando…')]);
    const topScenes = el('button', { class: 'mt-ico', title: 'Cenas', onclick: () => this.onScenes() });
    topScenes.innerHTML = NAV_ICONS.scenes;
    const topMon = el('button', { class: 'mt-ico', title: 'Meu Fone', onclick: () => this.onMonitor() });
    topMon.innerHTML = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5" fill="currentColor" stroke="none"/><rect x="17" y="14" width="4" height="6" rx="1.5" fill="currentColor" stroke="none"/></svg>';
    const topQuick = el('button', { class: 'mt-ico', title: 'Mute Groups / FX Tap', 'aria-label': 'Mute Groups e FX Tap', onclick: () => this._openQuick() });
    topQuick.innerHTML = NAV_ICONS.grid;
    const topGear = el('button', { class: 'mt-ico', title: 'Configurações', onclick: () => this.onConfig() });
    topGear.innerHTML = NAV_ICONS.gear;

    // barra de MIX: MIX (volume principal) | AUX 1..6, FX 1..4, Ganho. Arrasta para o lado
    // quando não cabe. Tocar num AUX faz os faders dos canais virarem o envio para ele.
    this.modeBtns = {};
    this.modeTabsEl = el('div', { class: 'mix-modes' });

    // abas de banco (CH / AUX / AUX IN·FX / DCA / MASTER) + MINHA
    this.topTabsEl = el('div', { class: 'mix-tabs' });
    this.customTab = el('button', { class: 'mix-tab custom', onclick: () => this.setGroup('custom') }, 'MINHA');
    this.plusTab = el('button', { class: 'mix-tab plus', title: 'Montar a minha view', onclick: () => this._editCustomView() }, '+');

    // ---- barra de MUTE GROUPS (sempre visível, igual aos consoles) ----
    this.mgBtns = [];
    const mgKids = [el('span', { class: 'mg-cap' }, 'MUTES')];
    for (let gi = 1; gi <= 4; gi++) {
      const b = el('button', { class: 'mg-btn', title: `Mute Group ${gi}`, onclick: () => this._toggleMute(gi) }, String(gi));
      this.mgBtns.push(b); mgKids.push(b);
    }
    this.muteBar = el('div', { class: 'mute-groups' }, mgKids);

    const head = el('div', { class: 'mt-head' }, [
      topLogo, el('div', { class: 'mt-title' }, 'Mesa'),
      this.modeTabsEl,
      this.topStatus, topQuick, topScenes, topMon, topGear,
    ]);
    const tabrow = el('div', { class: 'mix-tabrow' }, [this.topTabsEl]);
    this.mixTop = el('div', { class: 'mix-top' }, [head, tabrow]);

    // banner do DCA Spill (fica entre o cabeçalho e as tiras)
    this.spillBar = el('div', { class: 'spill-banner', style: { display: 'none' } });

    this.stripsEl = el('div', { class: 'mixer-strips' });
    this.mainEl = el('div', { class: 'mix-main' }, [this.mixTop, this.spillBar, this.stripsEl]);
    // deitado: barra MIX e camadas numa coluna à direita (o topo fica só com logo e ícones)
    this.sideEl = el('aside', { class: 'mix-side', 'aria-label': 'Mix e camadas' });
    this.el = el('div', { class: 'mixer' }, [this.mainEl, this.sideEl]);
    const mq = matchMedia('(orientation: landscape) and (min-width: 560px)');
    const place = () => {
      if (mq.matches) this.sideEl.replaceChildren(this.modeTabsEl, this.topTabsEl);
      else { head.insertBefore(this.modeTabsEl, this.topStatus); tabrow.replaceChildren(this.topTabsEl); }
      this.el.classList.toggle('side', mq.matches);
    };
    mq.addEventListener('change', place); place();

    // layout de console (faders VERTICAIS) em qualquer orientação; na
    // paisagem cabem mais tiras lado a lado. (igual ao AX Control)
    this.orient = 'v';

    this.state.subscribeAny((address) => this._onChange(address));
    addEventListener('mt-layout', () => { this.layout = Layout.get(); this._applyLayout(); this.render(); });
    this._applyLayout();
    this.setMode('mixer');
    this.render();
  }

  /** Monta as abas (camadas) e a lista do "fader controla" a partir do layout salvo. */
  _applyLayout() {
    const L = this.layout, G = [];
    for (const { key, on } of L.layers) {
      if (!on) continue;
      if (key === 'ch') {
        const banks = chBanks(L.perLayer, CHANNELS);
        banks.forEach(([a, b]) => G.push({ key: banks.length > 1 ? `ch${a}` : 'ch', label: banks.length > 1 ? `CH ${a}-${b}` : 'CH', kind: 'ch', from: a, to: b }));
      } else if (key === 'aux') G.push({ key, label: 'AUX', kind: 'bus', from: 1, to: BUSES });
      else if (key === 'fx') G.push({ key, label: 'AUX IN · FX', kind: 'fx', from: 1, to: FX });
      else if (key === 'dca') G.push({ key, label: 'DCA', kind: 'dca', from: 1, to: 4 });
      else if (key === 'master') G.push({ key, label: 'MASTER', kind: 'lr', from: 1, to: 1 });
    }
    if (!G.length) G.push({ key: 'ch', label: 'CH', kind: 'ch', from: 1, to: CHANNELS }); // nunca fica sem mesa
    this.groups = G;
    this.topTabsEl.innerHTML = '';
    for (const g of G) {
      g._topTab = g._railTab = el('button', { class: 'mix-tab', onclick: () => this.setGroup(g.key) }, g.label);
      this.topTabsEl.append(g._topTab);
    }
    this.topTabsEl.append(this.customTab, this.plusTab);
    if (this.group !== 'custom' && !G.some((g) => g.key === this.group)) this.group = G[0].key;
    const vis = L.sof.filter((x) => x.on).map((x) => SOF.find((d) => d.key === x.key));
    if (!vis.some((d) => d.key === this.sofKey)) this.sofKey = '';
    this.sofVis = vis;
  }

  /** Barra de MIX no topo (os nomes dos AUX/FX vêm da mesa). */
  _drawMixBar() {
    const nm = (d) => (d.send ? this.state.get(d.send <= BUSES ? `/bus/${d.send}/config/name` : `/fxsend/${d.send - BUSES}/config/name`, '') : 'Pré-amp');
    const btn = (d) => el('button', {
      class: 'mode-tab' + (this.sofKey === d.key ? ' active' : '') + (d.key ? '' : ' main'),
      onclick: () => { this.sofKey = d.key; this.render(); },
    }, [el('b', {}, d.key ? d.label.toUpperCase() : 'MIX'), d.key ? el('small', {}, nm(d)) : null]);
    this.modeTabsEl.replaceChildren(btn({ key: '' }), ...(this.sofVis.length ? [el('span', { class: 'mix-sep' })] : []), ...this.sofVis.map(btn));
    const a = this.modeTabsEl.querySelector('.active');
    if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  _curGroup() { return this.groups.find((g) => g.key === this.group); }
  _recalc() { /* layout vertical fixo; nada a recalcular ao girar */ }

  // ---- Mute Groups ----
  _toggleMute(g) {
    const on = this.state.get(`/config/mute/${g}`, 0);
    this.source.send(`/config/mute/${g}`, [{ i: on ? 0 : 1 }]);
  }
  _refreshMuteBar() {
    let mask = 0;
    for (let g = 1; g <= 4; g++) {
      const on = !!this.state.get(`/config/mute/${g}`, 0);
      if (on) mask |= (1 << (g - 1));
      this.mgBtns[g - 1].classList.toggle('on', on);
    }
    this.muteActive = mask;
  }

  // ---- Custom View (a sua tela, na sua ordem) ----
  _chName(c) { return this.state.get(`/ch/${pad2(c)}/config/name`, `Canal ${c}`); }
  _editCustomView() {
    let sel = this.customView.slice();
    const selList = el('div', { class: 'cv-list' });
    const addWrap = el('div', { class: 'cv-chips' });
    const rebuild = () => {
      selList.innerHTML = ''; addWrap.innerHTML = '';
      if (!sel.length) selList.append(el('div', { class: 'cv-empty' }, 'Toque nos canais abaixo para montar a sua view.'));
      sel.forEach((c, i) => {
        const up = el('button', { class: 'cv-mv', title: 'Subir', onclick: () => { if (i > 0) { [sel[i - 1], sel[i]] = [sel[i], sel[i - 1]]; rebuild(); } } }, '▲');
        const dn = el('button', { class: 'cv-mv', title: 'Descer', onclick: () => { if (i < sel.length - 1) { [sel[i + 1], sel[i]] = [sel[i], sel[i + 1]]; rebuild(); } } }, '▼');
        const rm = el('button', { class: 'cv-rm', title: 'Remover', onclick: () => { sel = sel.filter((x) => x !== c); rebuild(); } }, '✕');
        selList.append(el('div', { class: 'cv-row' }, [
          el('span', { class: 'cv-tag' }, `CH ${c}`), el('span', { class: 'cv-nm' }, this._chName(c)),
          el('span', { class: 'cv-mvs' }, [up, dn]), rm,
        ]));
      });
      for (let c = 1; c <= CHANNELS; c++) {
        if (sel.includes(c)) continue;
        addWrap.append(el('button', { class: 'cv-chip', onclick: () => { sel.push(c); rebuild(); } }, [
          el('b', {}, `CH ${c}`), el('span', {}, this._chName(c)),
        ]));
      }
    };
    rebuild();
    const close = () => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); };
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, 'Minha View'), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      el('div', { class: 'cv-sub' }, 'Uma tela só com o que você mexe, na sua ordem. Fica salva neste aparelho.'),
      el('div', { class: 'cv-lbl' }, 'NA SUA VIEW'), selList,
      el('div', { class: 'cv-lbl' }, 'ADICIONAR CANAIS'), addWrap,
      el('div', { class: 'cv-foot' }, [
        el('button', { class: 'cv-btn ghost', onclick: () => { sel = []; rebuild(); } }, 'Limpar'),
        el('button', { class: 'cv-btn primary', onclick: () => {
          this.customView = sel.slice(); CustomView.set(this.customView);
          if (this.customView.length) this.group = 'custom';
          else if (this.group === 'custom') this.group = this.groups[0].key;
          close(); this.render();
        } }, 'Salvar'),
      ]),
    ]);
    const overlay = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === overlay) close(); } }, [sheet]);
    document.body.append(overlay);
  }

  // ---- DCA Spill (toca no DCA e vê só os canais dele) ----
  spill(d) { this.spillDca = d; this.render(); }
  exitSpill() { this.spillDca = null; this.render(); }
  _updateSpillBar() {
    if (this.spillDca == null) { this.spillBar.style.display = 'none'; this.spillBar.innerHTML = ''; return; }
    const d = this.spillDca;
    const name = this.state.get(`/dca/${d}/config/name`, `DCA ${d}`);
    this.spillBar.style.display = '';
    this.spillBar.innerHTML = '';
    this.spillBar.append(
      el('span', { class: 'sb-tag' }, `DCA ${d}`),
      el('span', { class: 'sb-name' }, name),
      el('button', { class: 'sb-exit', onclick: () => this.exitSpill() }, 'Sair ✕'),
    );
  }

  setStatus(ok, text) {
    const t = text || (ok ? 'Conectado' : 'procurando…');
    for (const s of [this.topStatus]) {
      s.classList.toggle('ok', !!ok);
      s.querySelector('.t').textContent = t;
    }
  }

  setGroup(key) {
    this.spillDca = null; this.group = key; this.setMode('mixer'); this.render();
  }

  /** Visão da mesa: MIXER (fader+medidor), FADERS (só faders), METERS (medidores). */
  setMode(m) {
    this.mode = m;
    this.el.classList.toggle('mode-faders', m === 'faders');
    this.el.classList.toggle('mode-meters', m === 'meters');
    for (const k of Object.keys(this.modeBtns)) this.modeBtns[k].classList.toggle('active', k === m);
  }

  /** Lista de tiras a exibir: {kind, index, pairLabel}. */
  _stripItems() {
    // Em spill, mostramos só os canais do DCA selecionado.
    if (this.spillDca != null) {
      const bit = 1 << (this.spillDca - 1);
      const items = [];
      for (let c = 1; c <= CHANNELS; c++) {
        if (this.state.get(`/ch/${pad2(c)}/grp/dca`, 0) & bit) items.push({ kind: 'ch', index: c, pairLabel: null });
      }
      return items;
    }
    // Custom View: só os canais escolhidos, na ordem do usuário.
    if (this.group === 'custom') {
      return this.customView.filter((c) => c >= 1 && c <= CHANNELS).map((c) => ({ kind: 'ch', index: c, pairLabel: null }));
    }
    const g = this._curGroup();
    const linkPrefix = g.kind === 'ch' ? 'chlink' : g.kind === 'bus' ? 'buslink' : null;
    const items = [];
    let i = g.from;
    while (i <= g.to) {
      let pairLabel = null, step = 1;
      if (linkPrefix && i % 2 === 1 && i + 1 <= g.to && this.state.get(`/config/${linkPrefix}/${i}-${i + 1}`, 0)) {
        pairLabel = `${i}&${i + 1}`; step = 2;
      }
      items.push({ kind: g.kind, index: g.kind === 'lr' ? 1 : i, pairLabel });
      i += step;
    }
    return items;
  }

  render() {
    for (const g of this.groups) {
      g._railTab.classList.toggle('active', g.key === this.group);
      g._topTab.classList.toggle('active', g.key === this.group);
    }
    // aba "MINHA" só aparece quando há canais na Custom View
    this.customTab.style.display = this.customView.length ? '' : 'none';
    this.customTab.classList.toggle('active', this.group === 'custom');
    this.el.classList.toggle('vmode', this.orient === 'v');
    this.el.classList.toggle('hmode', this.orient === 'h');
    this.el.classList.toggle('spilling', this.spillDca != null);
    this._refreshMuteBar();
    this._updateSpillBar();
    this._drawMixBar();

    this.stripsEl.innerHTML = '';
    this.visible = [];
    for (const it of this._stripItems()) {
      const st = new Strip(it.kind, it.index, this.state, this.source, (c) => this.onOpenDetail(c), { pairLabel: it.pairLabel, orient: this.orient, strip: this.layout.strip, sof: SOF.find((d) => d.key === this.sofKey) });
      if (st.kind === 'ch') { st.setActiveMutes(this.muteActive); if (st.index === this.selected) st.el.classList.add('selected'); }
      // tocar no rótulo de um DCA faz "spill": mostra só os canais dele
      if (st.kind === 'dca') {
        st.foot.style.cursor = 'pointer';
        st.foot.title = 'Ver os canais deste DCA (spill)';
        st.foot.classList.add('spillable');
        st.foot.addEventListener('click', () => this.spill(st.index));
      }
      this.visible.push(st);
      this.stripsEl.append(st.el);
    }
    // painel do MASTER (LINK L&R) abaixo da tira
    if (this.group === 'master' && this.spillDca == null) {
      const b = el('button', { class: 'mbtn primary on' }, 'LINK L&R');
      this.stripsEl.append(el('div', { class: 'master-panel' }, [b]));
    }
    // Tap Tempo ao lado dos FX
    if (this.group === 'fx' && this.spillDca == null) {
      this.stripsEl.append(this._buildTapPanel());
    }
  }

  // ---- painel rápido: Mute Groups (tocar = liga/desliga, segurar = escolher canais) e FX Tap ----
  _openQuick() {
    const s = this.state, taps = {};
    const fxTime = (f) => {
      const t = s.get(`/fx/${f}/type`, 0);
      if (isDelayType(t)) return { ms: 1 + 2999 * s.get(`/fx/${f}/par/02`, 0.5), par: '02', set: (ms) => delayTimeValue(Math.min(3000, ms)) };
      if (isReverbType(t)) return { ms: 200 * s.get(`/fx/${f}/par/01`, 0.5), par: '01', set: (ms) => Math.min(1, ms / 200), pre: true };
      return null;
    };
    const mg = el('div', { class: 'qp-grid' }), fx = el('div', { class: 'qp-grid' }), extra = el('div');
    const members = (g) => {
      const bit = 1 << (g - 1);
      extra.replaceChildren(el('div', { class: 'qp-sec' }, `Canais no Mute Group ${g}`), el('div', { class: 'qp-chs' }, Array.from({ length: CHANNELS }, (_, i) => {
        const a = `/ch/${pad2(i + 1)}/grp/mute`, on = !!(s.get(a, 0) & bit);
        return el('button', { class: 'qp-ch' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => {
          const v = s.get(a, 0) ^ bit; this.source.send(a, [{ i: v }]); s.applyOsc({ address: a, args: [{ i: v }] }); members(g);
        } }, `${i + 1} ${this._chName(i + 1)}`);
      })));
    };
    const draw = () => {
      mg.replaceChildren(...[1, 2, 3, 4].map((g) => {
        const b = el('button', { class: 'qp-mg' + (s.get(`/config/mute/${g}`, 0) ? ' on' : ''), onclick: () => { this._toggleMute(g); setTimeout(draw, 60); } }, String(g));
        onLongPress(b, () => members(g));
        return b;
      }));
      fx.replaceChildren(...[1, 2, 3, 4].map((f) => {
        const tm = fxTime(f), name = FX_TYPES[s.get(`/fx/${f}/type`, 0)] || `FX ${f}`;
        const b = el('button', { class: 'qp-tap' + (tm ? '' : ' off'), onclick: () => {
          if (!tm) { toast(`${name} não tem tempo para ajustar.`); return; }
          const now = Date.now(), l = taps[f] = (taps[f] && now - taps[f][taps[f].length - 1] < 2000 ? taps[f] : []);
          l.push(now); if (l.length > 6) l.shift();
          b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 110);
          if (l.length < 2) return;
          const ms = (l[l.length - 1] - l[0]) / (l.length - 1), a = `/fx/${f}/par/${tm.par}`, v = tm.set(ms);
          this.source.send(a, [{ f: v }]); s.applyOsc({ address: a, args: [{ f: v }] }); draw();
        } }, [el('b', {}, name), tm ? el('span', {}, `${Math.round(tm.ms)} ms${tm.pre ? ' pré' : ''}`) : el('span', {}, 'sem tempo'), tm && !tm.pre ? el('span', {}, `${Math.round(60000 / tm.ms)} bpm`) : null]);
        return b;
      }));
    };
    draw();
    const close = () => ov.remove();
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, 'Mute Groups / FX'), el('button', { class: 'cv-x', 'aria-label': 'Fechar', onclick: close }, '✕')]),
      el('div', { class: 'qp-sec' }, 'Mute Groups — toque liga/desliga, segure para escolher os canais'), mg,
      extra,
      el('div', { class: 'qp-sec' }, 'FX Tap — toque no ritmo da música'), fx,
      el('div', { class: 'qp-hint' }, 'No delay o toque ajusta o TIME; no reverb, o pré-delay (até 200 ms).'),
    ]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
  }

  // ---- Tap Tempo (delay no tempo da música) ----
  _buildTapPanel() {
    const bpmEl = el('div', { class: 'tap-bpm' }, '— BPM');
    const msEl = el('div', { class: 'tap-ms' }, 'toque na batida');
    const tapBtn = el('button', { class: 'tap-btn' }, 'TAP');
    tapBtn.addEventListener('click', () => this._tap(bpmEl, msEl, tapBtn));
    return el('div', { class: 'tap-panel' }, [
      el('div', { class: 'tap-title' }, 'TAP TEMPO'),
      el('div', { class: 'tap-sub' }, 'Delay no tempo da música'),
      tapBtn, bpmEl, msEl,
    ]);
  }
  _tap(bpmEl, msEl, btn) {
    const now = Date.now();
    if (!this._taps || now - (this._taps[this._taps.length - 1] || 0) > 2000) this._taps = [];
    this._taps.push(now);
    if (this._taps.length > 6) this._taps.shift();
    btn.classList.add('flash'); setTimeout(() => btn.classList.remove('flash'), 120);
    if (this._taps.length < 2) { bpmEl.textContent = '…'; msEl.textContent = 'toque de novo'; return; }
    let sum = 0; for (let i = 1; i < this._taps.length; i++) sum += this._taps[i] - this._taps[i - 1];
    let ms = sum / (this._taps.length - 1);
    while (ms > 1000) ms /= 2; while (ms < 200) ms *= 2; // mantém na faixa musical
    bpmEl.textContent = Math.round(60000 / ms) + ' BPM';
    msEl.textContent = Math.round(ms) + ' ms';
    // ajusta o TIME de todo FX que for Stereo Delay
    let any = false;
    for (let f = 1; f <= FX; f++) if (isDelayType(this.state.get(`/fx/${f}/type`, 0))) { this.source.send(`/fx/${f}/par/02`, [{ f: delayTimeValue(ms) }]); any = true; }
    if (!any) toast('Nenhum FX está como Stereo Delay.');
  }

  setSelected(c) {
    this.selected = c;
    for (const st of this.visible) st.el.classList.toggle('selected', st.kind === 'ch' && st.index === c);
  }

  _onChange(address) {
    if (address.indexOf('/config/chlink/') === 0 || address.indexOf('/config/buslink/') === 0) { this.render(); return; }
    if (address.indexOf('/config/mute/') === 0) {
      this._refreshMuteBar();
      for (const st of this.visible) if (st.kind === 'ch') st.setActiveMutes(this.muteActive);
      return;
    }
    for (const st of this.visible) if (st.watches(address)) st.update();
  }

  // Mapeia o banco 1 do X-Air (40 valores) para cada tira.
  // canais 1..16 -> 0..15 | AUX L/R 16,17 | FX ret 18..25 | buses 1..6 -> 26..31
  // | FX sends 1..4 -> 32..35 | Main L/R 36,37 | monitor 38,39. DCA não tem meter.
  setMeters(values) {
    const at = (i) => values[i] || 0;
    for (const st of this.visible) {
      let v = 0;
      if (st.kind === 'ch') v = at(st.index - 1);
      else if (st.kind === 'bus') v = at(26 + st.index - 1);
      else if (st.kind === 'fx') v = at(32 + st.index - 1);
      else if (st.kind === 'lr') v = Math.max(at(36), at(37));
      st.setMeter(v);
    }
  }
  draw() { for (const st of this.visible) st.meter.draw(); }
}

/* ============================================================= *
 *  Tela de canal (INPUT / EQ / GATE / COMP / SENDS)
 * ============================================================= */
function sw(label, getOn, onClick) {
  const b = el('button', { class: 'sw', onclick: () => onClick(!getOn()) }, [el('span', {}, label), el('span', { class: 'knob' })]);
  b.refresh = () => b.classList.toggle('on', getOn());
  b.refresh();
  return b;
}
function seg(options, getVal, onPick, neutral) {
  const wrap = el('div', { class: 'seg' + (neutral ? ' neutral' : '') });
  const btns = {};
  for (const o of options) {
    const b = el('button', { onclick: () => { onPick(o.v); refresh(); } }, o.t);
    btns[o.v] = b; wrap.append(b);
  }
  function refresh() { const v = getVal(); for (const k of Object.keys(btns)) btns[k].classList.toggle('on', String(k) === String(v)); }
  wrap.refresh = refresh; refresh();
  return wrap;
}
function slider(label, cls, getV, onInput, fmt) {
  const f = new Fader({ vertical: false, onInput: (v) => { onInput(v); val.textContent = fmt(v); } });
  const val = el('div', { class: 'val' });
  const row = el('div', { class: 'srow ' + (cls || '') }, [el('div', { class: 'lbl' }, label), f.el, val]);
  row.refresh = (v) => { f.set(v); val.textContent = fmt(v); };
  row.fader = f;
  return row;
}

const TYPE_PATHS = [
  'M2 18 Q10 4 17 4 H38', 'M2 5 H11 C17 5 17 12 23 12 H38', 'M2 14 H11 C15 14 16 3 20 3 C24 3 25 14 29 14 H38',
  'M2 14 H15 C18 14 18.5 3 20 3 C21.5 3 22 14 25 14 H38', 'M2 12 H17 C23 12 23 5 29 5 H38', 'M2 4 H23 Q30 4 38 18',
];
const typeIcon = (t) => `<svg viewBox="0 0 40 20" width="40" height="20"><path d="${TYPE_PATHS[t]}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

export class ChannelDetail {
  constructor({ state, source, onClose }) {
    this.state = state; this.source = source; this.onClose = onClose;
    this.ch = 1; this.tab = 'geral'; this.band = 1;
    this.eqView = new EqView({ state, source });
    this.eqView.onSelect = (b) => this._selBand(b); // tocar num ponto do gráfico escolhe a banda

    this.badge = el('div', { class: 'ch-badge' }, 'CH 1');
    this.titleEl = el('div', { class: 'dtitle' }, 'Canal');
    // alvo atual: 'ch' (prefixo /ch/NN, 4 bandas) ou 'lr' (master /lr, 6 bandas)
    this.kind = 'ch'; this.prefix = '/ch/01'; this.nBands = 4;
    // Botão voltar robusto no celular: trata touchend (evita o "clique fantasma"
    // do iOS que atravessava e reabria o canal) e também clique no desktop.
    const closeBtn = el('button', { class: 'ico-btn', 'aria-label': 'Voltar' }, '✕');
    // Só fecha com um TOQUE DELIBERADO de um dedo. No celular em paisagem o polegar
    // esquerdo descansa bem em cima do ✕ (canto sup. esquerdo); antes, soltar esse
    // polegar — mesmo durante um arraste no EQ com a outra mão — fechava a tela
    // ("a tela fica afastando"). Agora ignoramos: multi-toque, arraste e o clique
    // fantasma do iOS.
    let tcx = 0, tcy = 0, tMulti = false;
    closeBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.onClose(); });
    closeBtn.addEventListener('touchstart', (e) => {
      tMulti = !!(e.touches && e.touches.length > 1);
      const t = e.changedTouches[0]; tcx = t.clientX; tcy = t.clientY;
    }, { passive: true });
    closeBtn.addEventListener('touchend', (e) => {
      e.preventDefault(); e.stopPropagation();        // mata o clique fantasma do iOS
      if (tMulti) return;                              // tinha outro dedo na tela
      if (e.touches && e.touches.length > 0) return;   // ainda há dedo(s) tocando
      const t = e.changedTouches[0];
      if (Math.hypot(t.clientX - tcx, t.clientY - tcy) > 12) return; // foi arraste
      this.onClose();
    }, { passive: false });
    this.presetBtn = el('button', { class: 'preset-btn', onclick: () => this._openPresets() }, '★ Presets');
    this.prevBtn = el('button', { class: 'ico-btn', onclick: () => this.step(-1) }, '‹');
    this.nextBtn = el('button', { class: 'ico-btn', onclick: () => this.step(1) }, '›');
    const head = el('div', { class: 'detail-head' }, [
      closeBtn,
      this.badge, this.titleEl, el('span', { class: 'sp' }),
      this.presetBtn, this.prevBtn, this.nextBtn,
    ]);

    this.tabEls = {};
    this.tabsEl = el('div', { class: 'detail-tabs' });

    this.bodyEl = el('div', { class: 'dbody' });

    this.footMute = el('button', { class: 'msbtn mute', onclick: () => this._toggleMute() }, 'M');
    this.footSolo = el('button', { class: 'msbtn solo', onclick: () => this.footSolo.classList.toggle('on') }, 'S');
    this.footFader = new Fader({ vertical: true, onInput: (v) => { this.source.send(this._a('/mix/fader'), [{ f: v }]); this.footDb.textContent = fmtDb(v); } });
    this.footDb = el('div', { class: 'db' });
    // volume na lateral direita (M/S em cima, fader com escala em dB embaixo)
    const side = el('div', { class: 'dside' }, [this.footMute, this.footSolo, this.footDb,
      el('div', { class: 'dside-f' }, [this.footFader.el, faderScale()])]);

    this.el = el('div', { class: 'detail-screen' }, [head, this.tabsEl, el('div', { class: 'dmain' }, [this.bodyEl, side])]);
    // ao girar o aparelho o corpo muda de largura: redesenha os gráficos
    if (typeof ResizeObserver !== 'undefined') {
      let raf = 0;
      new ResizeObserver(() => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          if (this._gateCv) this._drawGate();
          if (this._compCv) this._drawComp();
          if (this._revCv) this._drawRev();
        });
      }).observe(this.bodyEl);
    }
    // arraste nos gráficos (gate/comp): move/solta globais com alvo compartilhado
    this._activeDrag = null;
    const dmove = (e) => {
      const d = this._activeDrag; if (!d) return; e.preventDefault();
      const p = this._evPos(d.cv, e); d.apply(d.id, p.x, p.y, p.W, p.H); d.redraw();
    };
    const dup = () => { this._activeDrag = null; };
    window.addEventListener('mousemove', dmove);
    window.addEventListener('touchmove', dmove, { passive: false });
    window.addEventListener('mouseup', dup);
    window.addEventListener('touchend', dup);

    this.state.subscribeAny((address) => {
      if (address.startsWith(this.prefix)
        || (this.kind === 'ch' && address.startsWith(`/headamp/${pad2(this.ch)}`))
        || (this.eqPrefix && address.startsWith(this.eqPrefix + '/'))
        || (this.kind === 'fx' && address.startsWith(`/fx/${this.ch}/`))
        || ((this.kind === 'bus' || this.kind === 'fx') && /^\/ch\/\d\d\/mix\/\d\d\//.test(address))
        || address.indexOf('/config/chlink/') === 0) this.refresh();
    });
  }

  _a(suf) { return `${this.prefix}${suf}`; }
  _e(suf) { return `${this.eqPrefix || this.prefix}${suf}`; } // EQ do FX fica no retorno /rtn/N
  _toggleMute() { const on = this.state.get(this._a('/mix/on'), 1); this.source.send(this._a('/mix/on'), [{ i: on ? 0 : 1 }]); }

  _renderTabs(defs) {
    this.tabEls = {};
    this.tabsEl.innerHTML = '';
    for (const [k, t] of defs) {
      const b = el('button', { class: 'dtab', onclick: () => this.setTab(k) }, t);
      this.tabEls[k] = b; this.tabsEl.append(b);
    }
  }

  open(c) {
    const fresh = this.kind !== 'ch'; this.kind = 'ch'; this.ch = c; this.prefix = `/ch/${pad2(c)}`; this.nBands = 4; this.eqPrefix = null;
    this.eqView.setChannel(c);
    this.presetBtn.style.display = ''; this.prevBtn.style.display = ''; this.nextBtn.style.display = '';
    this._renderTabs([['geral', 'GERAL'], ['input', 'INPUT'], ['eq', 'EQ'], ['gate', 'GATE'], ['comp', 'COMP'], ['sends', 'SENDS']]);
    if (fresh || !this.tabEls[this.tab]) this.tab = 'geral';
    this.setTab(this.tab); this.refresh();
  }

  openMaster() {
    const fresh = this.kind !== 'lr'; this.kind = 'lr'; this.prefix = '/lr'; this.nBands = 6; this.eqPrefix = null;
    this.eqView.setTarget({ prefix: '/lr', nBands: 6, hasHp: false });
    this.presetBtn.style.display = 'none'; this.prevBtn.style.display = 'none'; this.nextBtn.style.display = 'none';
    this._renderTabs([['main', 'MAIN'], ['eq', 'EQ'], ['comp', 'COMP']]);
    if (fresh || !this.tabEls[this.tab]) this.tab = 'eq';
    this.setTab(this.tab); this.refresh();
  }

  /** Auxiliar (monitor): EQ de 6 bandas, compressor e quais canais vão para ele. */
  openBus(n) {
    const fresh = this.kind !== 'bus'; this.kind = 'bus'; this.ch = n; this.prefix = `/bus/${n}`; this.nBands = 6; this.eqPrefix = null;
    this.eqView.setTarget({ prefix: this.prefix, nBands: 6, hasHp: false });
    this.presetBtn.style.display = 'none'; this.prevBtn.style.display = ''; this.nextBtn.style.display = '';
    this._renderTabs([['eq', 'EQ'], ['comp', 'COMP'], ['mixa', 'CANAIS']]);
    if (fresh || !this.tabEls[this.tab]) this.tab = 'eq';
    this.setTab(this.tab); this.refresh();
  }
  /** Efeito: tipo e parâmetros, EQ do retorno (/rtn/N) e quais canais mandam para ele. */
  openFx(n) {
    const fresh = this.kind !== 'fx'; this.kind = 'fx'; this.ch = n; this.prefix = `/fxsend/${n}`; this.nBands = 4; this.eqPrefix = `/rtn/${n}`;
    this.eqView.setTarget({ prefix: this.eqPrefix, nBands: 4, hasHp: false });
    this.presetBtn.style.display = 'none'; this.prevBtn.style.display = ''; this.nextBtn.style.display = '';
    this._renderTabs([['fx', 'EFEITO'], ['eq', 'EQ'], ['mixa', 'CANAIS']]);
    if (fresh || !this.tabEls[this.tab]) this.tab = 'fx';
    this.setTab(this.tab); this.refresh();
  }

  step(d) {
    const max = { ch: CHANNELS, bus: BUSES, fx: FX }[this.kind]; if (!max) return;
    const n = Math.max(1, Math.min(max, this.ch + d));
    if (this.kind === 'ch') this.open(n); else if (this.kind === 'bus') this.openBus(n); else this.openFx(n);
  }

  // posição do ponteiro/toque relativa ao canvas (px CSS) + tamanho
  _evPos(cv, e) {
    const r = cv.getBoundingClientRect();
    const p = e.touches && e.touches[0] ? e.touches[0] : (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : e);
    return { x: p.clientX - r.left, y: p.clientY - r.top, W: r.width, H: r.height };
  }
  // liga o arraste de um canvas de gráfico: handles() dá os nós, apply() aplica
  _bindGraph(cv, handles, apply, redraw) {
    const down = (e) => {
      const p = this._evPos(cv, e);
      const hs = handles(p.W, p.H);
      let id = null, best = 30;
      for (const h of hs) { const d = Math.hypot(p.x - h.x, p.y - h.y); if (d < best) { best = d; id = h.id; } }
      if (id) { e.preventDefault(); this._activeDrag = { cv, id, apply, redraw }; apply(id, p.x, p.y, p.W, p.H); redraw(); }
    };
    cv.addEventListener('mousedown', down);
    cv.addEventListener('touchstart', down, { passive: false });
  }
  _handle(c, x, y, label, col) {
    c.fillStyle = col; c.strokeStyle = '#0b0f14'; c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, 10, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#0b0f14'; c.font = 'bold 11px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(label, x, y + 0.5); c.textAlign = 'start'; c.textBaseline = 'alphabetic';
  }
  _grid(c, W, H) {
    c.strokeStyle = 'rgba(120,135,155,0.12)'; c.lineWidth = 1;
    for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(W * i / 4, 0); c.lineTo(W * i / 4, H); c.moveTo(0, H * i / 4); c.lineTo(W, H * i / 4); c.stroke(); }
  }

  _openPresets() {
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const grid = el('div', { class: 'pre-grid' }, PRESETS.map((p) =>
      el('button', { class: 'pre-card', onclick: () => {
        applyPreset(p, this.ch, this.source, this.state);
        close(); this.setTab('eq'); toast(`Preset "${p.name}" aplicado no CH ${this.ch}`);
      } }, [
        el('span', { class: 'pre-ic' }, p.icon),
        el('span', { class: 'pre-nm' }, p.name),
        el('span', { class: 'pre-grp' }, p.grp),
      ])));
    const inst = el('div', {}, [el('div', { class: 'cv-sub' }, 'Um ponto de partida de EQ, low cut, gate e compressor por instrumento. Ajuste fino depois.'), grid]);
    const mine = this._myPresets(close);
    const body = el('div', {}, [inst]);
    const tabs = [['MEUS PRESETS', mine], ['INSTRUMENTOS', inst]].map(([t, pane]) => el('button', { class: 'dtab', onclick: (e) => {
      body.replaceChildren(pane); for (const b of e.target.parentNode.children) b.classList.toggle('active', b === e.target);
    } }, t));
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, `Presets — CH ${this.ch}`), el('button', { class: 'cv-x', 'aria-label': 'Fechar', onclick: close }, '✕')]),
      el('div', { class: 'lay-tabs' }, tabs), body,
    ]);
    tabs[0].click();
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
  }

  /** Presets do usuário para o canal: escopo (o que salvar/carregar), pastas, arquivo. */
  _myPresets(close) {
    let scope; try { scope = JSON.parse(localStorage.getItem('mt.chpresets.scope')) || DEFAULT_SCOPE.slice(); } catch (_) { scope = DEFAULT_SCOPE.slice(); }
    let folder = '';
    const wrap = el('div');
    const draw = () => {
      const chips = el('div', { class: 'scope-grid' }, SCOPES.map((sc) => el('button', {
        class: 'scope-b' + (scope.includes(sc.key) ? ' on' : ''),
        onclick: () => { scope = scope.includes(sc.key) ? scope.filter((k) => k !== sc.key) : [...scope, sc.key]; localStorage.setItem('mt.chpresets.scope', JSON.stringify(scope)); draw(); },
      }, sc.label)));
      const nameIn = el('input', { class: 'lay-in', placeholder: `Nome do preset${folder ? ' em ' + folder : ''}`, maxlength: '40' });
      const save = el('button', { class: 'lay-vis on', onclick: () => {
        const n = nameIn.value.trim(); if (!n) { nameIn.focus(); return; }
        if (!scope.length) { toast('Escolha pelo menos um item do escopo'); return; }
        ChPresets.save(n, folder, scope.slice(), capture(this.state, this.ch, scope)); toast(`Preset "${n}" salvo`); draw();
      } }, 'Salvar');
      const folderIn = el('input', { class: 'lay-in', placeholder: 'Nova pasta', maxlength: '30' });
      const rows = el('div', { class: 'lay-list' });
      if (folder) rows.append(el('button', { class: 'lay-row pfold', onclick: () => { folder = ''; draw(); } }, [el('span', { class: 'pf-ic' }, '‹'), el('span', { class: 'lay-nm' }, `Voltar (pasta ${folder})`)]));
      else for (const f of ChPresets.folders()) rows.append(el('div', { class: 'lay-row pfold' }, [
        el('button', { class: 'lay-nm pf-open', onclick: () => { folder = f; draw(); } }, [el('span', { class: 'pf-ic' }, '📁'), ` ${f}`]),
        el('button', { class: 'cv-rm', title: 'Apagar pasta', 'aria-label': 'Apagar pasta', onclick: () => { if (confirm(`Apagar a pasta "${f}" e os presets dela?`)) { ChPresets.removeFolder(f); draw(); } } }, '✕'),
      ]));
      const items = ChPresets.items().filter((p) => (p.folder || '') === folder);
      if (!items.length && !(folder ? 0 : ChPresets.folders().length)) rows.append(el('div', { class: 'cv-empty' }, 'Nenhum preset aqui ainda. Ajuste o canal, escolha o escopo e toque em Salvar.'));
      for (const p of items) rows.append(el('div', { class: 'lay-row' }, [
        el('span', { class: 'lay-nm' }, [el('b', {}, p.name), el('small', {}, (p.scopes || []).map((k) => (SCOPES.find((x) => x.key === k) || {}).label || k).join(', '))]),
        el('button', { class: 'lay-vis on', onclick: () => {
          const n = applyTo(p, this.ch, scope, this.state, this.source);
          if (!n) { toast('Nada do escopo marcado está neste preset'); return; }
          close(); this.refresh(); toast(`"${p.name}" carregado no CH ${this.ch}`);
        } }, 'Carregar'),
        el('button', { class: 'cv-rm', title: 'Apagar', 'aria-label': 'Apagar', onclick: () => { ChPresets.remove(p.ts); draw(); } }, '✕'),
      ]));
      wrap.replaceChildren(...[
        el('div', { class: 'cv-lbl' }, 'ESCOPO — O QUE SALVAR E CARREGAR'), chips,
        el('div', { class: 'lay-line' }, [nameIn, save]),
        folder ? null : el('div', { class: 'lay-line' }, [folderIn, el('button', { class: 'lay-vis', onclick: () => { if (folderIn.value.trim()) { ChPresets.addFolder(folderIn.value); draw(); } } }, '+ Pasta')]),
        rows,
        el('div', { class: 'cv-foot' }, [
          el('button', { class: 'cv-btn ghost', onclick: () => download('mixingtech-presets-canal.json', ChPresets.exportJson()) }, 'Exportar arquivo'),
          el('button', { class: 'cv-btn ghost', onclick: () => pickFile((t) => { try { toast(`${ChPresets.import(t)} presets importados`); draw(); } catch (_) { toast('Arquivo de presets inválido'); } }) }, 'Importar arquivo'),
        ]),
      ].filter(Boolean));
    };
    draw();
    return wrap;
  }

  setTab(t) {
    this.tab = t;
    for (const k of Object.keys(this.tabEls)) this.tabEls[k].classList.toggle('active', k === t);
    this.bodyEl.innerHTML = '';
    this.bodyEl.scrollTop = 0;
    this.bodyEl.classList.toggle('ov', t === 'geral');
    this.bodyEl.classList.toggle('eqmode', t === 'eq');
    this._gateCv = null; this._compCv = null; // serão recriados pela aba que precisar
    this.refs = []; // controles extras (grupos, insert) atualizados em refresh()
    this._revCv = null;
    // campos das abas antigas apontariam para elementos fora da tela
    for (const k of ['gainRow', 'eqOnSw', 'gateOnSw', 'compOnSw', 'sendRows', 'gThrs', 'gRng', 'cThrs', 'cRatio', 'freqRow', 'ovSw']) this[k] = null;
    const build = { fx: this._buildFx, mixa: this._buildMixA, geral: this._buildGeral, main: this._buildMain, input: this._buildInput, eq: this._buildEq, gate: this._buildGate, comp: this._buildComp, sends: this._buildSends }[t];
    const nodes = build.call(this);
    (Array.isArray(nodes) ? nodes : [nodes]).forEach((n) => this.bodyEl.append(n));
    this.refresh();
    requestAnimationFrame(() => { if (this._gateCv) this._drawGate(); if (this._compCv) this._drawComp(); });
  }

  /** Linha "MUTE 1 2 3 4" / "DCA 1 2 3 4": bitmask de pertencimento do canal. */
  _grpRow(label, key) {
    const addr = this._a(`/grp/${key}`);
    const btns = [1, 2, 3, 4].map((n) => el('button', { class: 'grp-b', onclick: () => {
      this.source.send(addr, [{ i: (this.state.get(addr, 0) | 0) ^ (1 << (n - 1)) }]); row.refresh();
    } }, String(n)));
    const row = el('div', { class: 'grp-row ' + key }, [el('span', { class: 'grp-l' }, label), ...btns]);
    row.refresh = () => { const m = this.state.get(addr, 0) | 0; btns.forEach((b, i) => b.classList.toggle('on', !!(m & (1 << i)))); };
    row.refresh(); this.refs.push(row);
    return row;
  }
  /** Insert de efeito no canal: liga/desliga + qual FX (1..4). */
  _insertRow() {
    const on = sw('INSERT', () => !!this.state.get(this._a('/insert/on'), 0), (v) => this.source.send(this._a('/insert/on'), [{ i: v ? 1 : 0 }]));
    const slot = seg([{ v: 0, t: 'Nenhum' }, { v: 1, t: 'FX1' }, { v: 2, t: 'FX2' }, { v: 3, t: 'FX3' }, { v: 4, t: 'FX4' }],
      () => this.state.get(this._a('/insert/sel'), 0), (v) => this.source.send(this._a('/insert/sel'), [{ i: v }]), true);
    this.refs.push(on, slot);
    return el('div', { class: 'ins-row' }, [on, slot]);
  }

  // ---------------- EFEITO (FX 1..4) ----------------
  _buildFx() {
    const n = this.ch, typeA = `/fx/${n}/type`;
    const type = Math.round(this.state.get(typeA, 0));
    const typeBtn = el('button', { class: 'type-btn', onclick: () => this._openFxTypes() }, [
      el('span', { class: 'fx-num' }, String(type + 1)), el('span', {}, FX_TYPES[type] || `Tipo ${type}`), el('span', { class: 'ov-go' }, '›'),
    ]);
    this.fxType = type;
    // preset: último aplicado neste FX (se o tipo ainda bate)
    const last = (this._fxPreset || {})[n];
    const presetBtn = el('button', { class: 'type-btn', onclick: () => this._openFxPresets() }, [
      el('span', {}, last && last.type === type ? last.name : 'Escolher um preset…'), el('span', { class: 'ov-go' }, '›'),
    ]);
    // gráfico do reverb: pré-delay + cauda até -60 dB
    let revSec = null;
    if (isReverbType(type)) {
      this._revCv = el('canvas', {});
      this._revT = el('b', { class: 'rev-t' });
      revSec = el('div', { class: 'section' }, [
        el('div', { class: 'section-head' }, [el('span', { class: 'st' }, 'REVERB'), this._revT]),
        el('div', { class: 'graph fx-rev' }, [this._revCv]),
      ]);
      requestAnimationFrame(() => this._drawRev());
    }
    const rows = fxParams(type).map(([lbl, fmt], i) => {
      const a = `/fx/${n}/par/${pad2(i + 1)}`;
      const r = slider(lbl, '', () => this.state.get(a, 0.5), (v) => this.source.send(a, [{ f: v }]), fmt);
      r.refresh = ((orig) => () => orig(this.state.get(a, 0.5)))(r.refresh);
      this.refs.push(r); return r;
    });
    const rtn = slider('RETORNO', '', () => this.state.get(`/rtn/${n}/mix/fader`, 0.75), (v) => this.source.send(`/rtn/${n}/mix/fader`, [{ f: v }]), (v) => fmtDb(v) + ' dB');
    rtn.refresh = ((orig) => () => orig(this.state.get(`/rtn/${n}/mix/fader`, 0.75)))(rtn.refresh);
    const rtnOn = sw('RETORNO LIGADO', () => !!this.state.get(`/rtn/${n}/mix/on`, 1), (v) => this.source.send(`/rtn/${n}/mix/on`, [{ i: v ? 1 : 0 }]));
    this.refs.push(rtn, rtnOn);
    return [
      el('div', { class: 'section' }, [
        el('div', { class: 'lbl-top' }, 'PRESET'), presetBtn,
        el('div', { class: 'lbl-top', style: { marginTop: '10px' } }, 'TIPO DE EFEITO'), typeBtn,
        el('div', { class: 'lbl-top', style: { marginTop: '12px' } }, 'RETORNO DO EFEITO NA MESA'), rtn, rtnOn,
      ]),
      revSec,
      el('div', { class: 'section fx-pars' }, [el('div', { class: 'lbl-top' }, 'PARÂMETROS'), ...rows]),
    ].filter(Boolean);
  }
  _openFxPresets() {
    const n = this.ch;
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const list = el('div', { class: 'fx-list' }, FX_PRESETS.map((p, i) =>
      el('button', { class: 'fx-opt', onclick: () => {
        // tipo primeiro (a mesa recarrega os padrões do tipo), depois os parâmetros
        this.source.send(`/fx/${n}/type`, [{ i: p.type }]);
        setTimeout(() => p.par.forEach((v, k) => this.source.send(`/fx/${n}/par/${pad2(k + 1)}`, [{ f: v }])), 150);
        (this._fxPreset = this._fxPreset || {})[n] = p;
        close(); setTimeout(() => this.setTab('fx'), 200);
        toast(`FX ${n}: ${p.name}`);
      } }, [el('span', { class: 'fx-pn' }, `${i + 1}. ${p.name}`), el('small', {}, FX_TYPES[p.type])])));
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, `Presets de efeito — FX ${n}`), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      list,
    ]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
  }
  _drawRev() {
    const cv = this._revCv; if (!cv || !cv.parentNode) return;
    const r = cv.parentNode.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r.width, H = r.height, n = this.ch;
    const exact = Math.round(this.state.get(`/fx/${n}/type`, 0)) === 0; // unidades reais só no Hall
    const pre = this.state.get(`/fx/${n}/par/01`, 0.5) * 0.2;              // 0..200 ms
    const dec = hallDecayS(this.state.get(`/fx/${n}/par/02`, 0.5));        // 0.2..5 s
    this._revT.textContent = (exact ? '' : '≈ ') + dec.toFixed(1) + ' s';
    const T = Math.max(1, Math.ceil((pre + dec * 1.08) * 4) / 4);          // janela em s
    const top = 8, bot = 18, mid = top + (H - top - bot) / 2, amp = (H - top - bot) / 2;
    const X = (t) => 6 + (W - 12) * t / T;
    c.clearRect(0, 0, W, H);
    // grade de tempo
    c.font = '9px system-ui'; c.fillStyle = 'rgba(230,238,245,.45)'; c.strokeStyle = 'rgba(120,135,155,.15)'; c.lineWidth = 1;
    const step = T > 3 ? 1 : T > 1.5 ? 0.5 : 0.25;
    for (let t = 0; t <= T + 1e-6; t += step) {
      c.beginPath(); c.moveTo(X(t), top); c.lineTo(X(t), H - bot); c.stroke();
      if (X(t) + 34 < W) c.fillText(t < 1 ? Math.round(t * 1000) + ' ms' : t.toFixed(t % 1 ? 2 : 0).replace(/0$/, '') + ' s', X(t) + 2, H - 5);
    }
    // cauda: ruído com envelope exponencial (-60 dB no tempo de decaimento)
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    c.strokeStyle = '#e8eef5'; c.beginPath();
    for (let px = X(pre); px < W - 6; px += 1) {
      const t = (px - 6) / (W - 12) * T - pre;
      const e = Math.exp(-6.91 * t / dec);
      if (e < 0.002) break;
      const a = e * amp * (0.35 + 0.65 * rnd());
      c.moveTo(px, mid - a); c.lineTo(px, mid + a);
    }
    c.stroke();
    c.strokeStyle = 'rgba(120,135,155,.35)'; c.beginPath(); c.moveTo(6, mid); c.lineTo(W - 6, mid); c.stroke();
    // marcas: pré-delay e -60 dB
    c.setLineDash([3, 3]); c.strokeStyle = 'rgba(47,155,255,.8)'; c.fillStyle = '#9fc9ff';
    c.beginPath(); c.moveTo(X(pre), top); c.lineTo(X(pre), H - bot); c.stroke(); c.fillText('pré-delay', X(pre) + 3, top + 9);
    c.beginPath(); c.moveTo(X(pre + dec), top); c.lineTo(X(pre + dec), H - bot); c.stroke();
    c.textAlign = 'right'; c.fillText('-60 dB', X(pre + dec) - 3, top + 9); c.textAlign = 'start';
    c.setLineDash([]);
  }
  _openFxTypes() {
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const cur = Math.round(this.state.get(`/fx/${this.ch}/type`, 0));
    const list = el('div', { class: 'fx-list' }, FX_TYPES.map((name, t) =>
      el('button', { class: 'fx-opt' + (t === cur ? ' on' : ''), onclick: () => {
        this.source.send(`/fx/${this.ch}/type`, [{ i: t }]); close(); this.setTab('fx');
      } }, `${t + 1}. ${name}`)));
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, `Tipo do efeito — FX ${this.ch}`), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      list,
    ]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
  }

  // ---------------- CANAIS que mandam para este AUX / FX ----------------
  _buildMixA() {
    const m = pad2(this.kind === 'fx' ? BUSES + this.ch : this.ch); // envio /ch/NN/mix/MM: 01..06 AUX, 07..10 FX
    const rows = [];
    for (let c = 1; c <= CHANNELS; c++) {
      const a = `/ch/${pad2(c)}/mix/${m}/level`, tapA = `/ch/${pad2(c)}/mix/${m}/tap`;
      const pill = el('button', { class: 'send-pill', onclick: () => this.source.send(tapA, [{ i: this.state.get(tapA, 4) < 4 ? 4 : 0 }]) });
      const val = el('div', { class: 'val' });
      const f = new Fader({ vertical: false, onInput: (v) => { this.source.send(a, [{ f: v }]); val.textContent = fmtDb(v); } });
      if (this.kind === 'fx') f.el.classList.add('h-purple');
      const name = el('span');
      const row = el('div', { class: 'send-row' }, [pill, el('div', { class: 'lbl' }, [name, el('small', {}, `CH ${c}`)]), f.el, val]);
      row.refresh = () => {
        const v = this.state.get(a, 0.4); f.set(v); val.textContent = fmtDb(v);
        const pre = this.state.get(tapA, 4) < 4; pill.classList.toggle('pre', pre); pill.textContent = pre ? 'Pre' : 'Post';
        name.textContent = this.state.get(`/ch/${pad2(c)}/config/name`, `Canal ${c}`);
      };
      row.refresh(); this.refs.push(row); rows.push(row);
    }
    const dest = this.kind === 'fx' ? `FX ${this.ch}` : `AUX ${this.ch}`;
    return el('div', { class: 'section span2' }, [el('div', { class: 'lbl-top' }, `QUANTO DE CADA CANAL VAI PARA O ${dest}`), ...rows]);
  }

  // ---------------- GERAL (visão compacta, tudo do canal numa tela) ----------------
  _buildGeral() {
    const col = (title, tab, color, kids) => el('div', { class: 'section ov-col' }, [
      el('button', { class: 'ov-title', style: { color }, onclick: () => this.setTab(tab) }, [el('span', {}, title), el('span', { class: 'ov-go' }, '›')]),
      ...kids,
    ]);
    const tg = (label, addr, inv) => sw(label, () => !!this.state.get(addr, inv ? 1 : 0), (v) => this.source.send(addr, [{ i: v ? 1 : 0 }]));
    const odd = this.ch % 2 === 1 ? this.ch : this.ch - 1;
    this.linkAddr = `/config/chlink/${odd}-${odd + 1}`;
    this.ovSw = [
      tg('+48V', this._ha('/phantom')), tg('Ø', this._a('/preamp/invert')), tg('LINK', this.linkAddr),
      tg('GATE', this._a('/gate/on')), tg('EQ', this._e('/eq/on'), true), tg('LOW CUT', this._a('/preamp/hpon')), tg('COMP', this._a('/dyn/on')),
    ];
    const [v48, ph, lk, gOn, eqOn, lcOn, cOn] = this.ovSw;
    this.gainRow = slider('GAIN', '', () => this.state.get(this._ha('/gain'), 0.3), (v) => this.source.send(this._ha('/gain'), [{ f: v }]), fmtGain);
    this.gThrs = slider('THR', 'green', () => this.state.get(this._a('/gate/thr'), 0.35), (v) => this.source.send(this._a('/gate/thr'), [{ f: v }]), fmtGateThr);
    this.gRng = slider('RANGE', 'green', () => this.state.get(this._a('/gate/range'), 0.6), (v) => this.source.send(this._a('/gate/range'), [{ f: v }]), fmtGateRange);
    this.cThrs = slider('THR', 'purple', () => this.state.get(this._a('/dyn/thr'), 0.5), (v) => this.source.send(this._a('/dyn/thr'), [{ f: v }]), fmtCompThr);
    const N = RATIOS.length - 1;
    this.cRatio = slider('RATIO', 'purple', () => this.state.get(this._a('/dyn/ratio'), 3) / N, (v) => this.source.send(this._a('/dyn/ratio'), [{ i: Math.round(v * N) }]), (v) => fmtRatio(Math.round(v * N)));
    this._gateCv = el('canvas', {}); this._compCv = el('canvas', {});
    this._bindGraph(this._gateCv, (W, H) => this._gateHandles(W, H), (id, x, y, W, H) => this._gateDrag(id, x, y, W, H), () => this._drawGate());
    this._bindGraph(this._compCv, (W, H) => this._compHandles(W, H), (id, x, y, W, H) => this._compDrag(id, x, y, W, H), () => this._drawComp());
    this.eqView.sel = null;
    const sends = this._buildSends(); sends.className = 'ov-sends';
    sends.firstChild.remove(); // tira o título longo; a coluna já tem o seu
    return el('div', { class: 'ov-grid span2' }, [
      col('ENTRADA', 'input', 'var(--cyan)', [this.gainRow, el('div', { class: 'ov-sw' }, [v48, ph, lk]), this._grpRow('MUTE', 'mute'), this._grpRow('DCA', 'dca')]),
      col('GATE', 'gate', 'var(--green)', [el('div', { class: 'graph ov-g' }, [this._gateCv]), this.gThrs, this.gRng, el('div', { class: 'ov-sw' }, [gOn])]),
      col('EQ', 'eq', '#eab308', [el('div', { class: 'ov-eq' }, [this.eqView.el]), el('div', { class: 'ov-sw' }, [eqOn, lcOn])]),
      col('COMP', 'comp', 'var(--purple)', [el('div', { class: 'graph ov-g' }, [this._compCv]), this.cThrs, this.cRatio, el('div', { class: 'ov-sw' }, [cOn])]),
      col('ENVIOS', 'sends', 'var(--txt)', [sends]),
    ]);
  }

  // ---------------- MAIN (master) ----------------
  _buildMain() {
    this.mMute = sw('MUTE Main L/R', () => !this.state.get(this._a('/mix/on'), 1), (v) => this.source.send(this._a('/mix/on'), [{ i: v ? 0 : 1 }]));
    this.mMono = sw('MONO (soma L+R)', () => !!this.state.get(this._a('/mix/mono'), 0), (v) => this.source.send(this._a('/mix/mono'), [{ i: v ? 1 : 0 }]));
    const left = el('div', { class: 'section' }, [
      el('div', { class: 'lbl-top' }, 'SAÍDA PRINCIPAL'),
      el('div', { class: 'muted', style: { fontSize: '13px', lineHeight: '1.5', marginBottom: '10px' } },
        'Esta é a mistura que vai para a P.A. (caixas da casa). O volume geral está na barra de baixo. Use as abas EQ e COMP para dar o acabamento no som da casa.'),
      el('div', { class: 'seg', style: { marginBottom: '6px' } }, [this.mMute]),
      el('div', { class: 'seg' }, [this.mMono]),
    ]);
    const right = el('div', { class: 'section' }, [
      el('div', { class: 'lbl-top' }, 'DICA AO VIVO'),
      el('div', { class: 'muted', style: { fontSize: '13px', lineHeight: '1.5' } },
        'No EQ do master, arraste os pontos para ajustar graves/agudos da casa. No COMP, arraste o ponto T (limiar) e o R (quanto comprime) para segurar os picos — a mesma pegada do canal.'),
    ]);
    return [left, right];
  }

  // ---------------- INPUT ----------------
  _ha(suf) { return `/headamp/${pad2(this.ch)}${suf}`; }
  _buildInput() {
    // Ganho fica no head-amp (/headamp/NN/gain), -12..+60 dB
    this.gainRow = slider('GAIN', '', () => this.state.get(this._ha('/gain'), 0.3), (v) => this.source.send(this._ha('/gain'), [{ f: v }]), fmtGain);
    this.panRow = slider('PAN', '', () => this.state.get(this._a('/mix/pan'), 0.5), (v) => this.source.send(this._a('/mix/pan'), [{ f: v }]), fmtPan);
    this.v48 = sw('48v', () => !!this.state.get(this._ha('/phantom'), 0), (v) => this.source.send(this._ha('/phantom'), [{ i: v ? 1 : 0 }]));
    this.vphase = sw('Ø', () => !!this.state.get(this._a('/preamp/invert'), 0), (v) => this.source.send(this._a('/preamp/invert'), [{ i: v ? 1 : 0 }]));
    // Low-cut (corta graves): liga/desliga + frequência 20..400 Hz
    this.lcOn = sw('LOW CUT', () => !!this.state.get(this._a('/preamp/hpon'), 0), (v) => this.source.send(this._a('/preamp/hpon'), [{ i: v ? 1 : 0 }]));
    this.hpfRow = slider('FREQ', '', () => this.state.get(this._a('/preamp/hpf'), 0), (v) => this.source.send(this._a('/preamp/hpf'), [{ f: v }]), fmtHpf);
    this.toMain = sw('Main L/R', () => !!this.state.get(this._a('/mix/lr'), 1), (v) => this.source.send(this._a('/mix/lr'), [{ i: v ? 1 : 0 }]));
    // Link estéreo do par (ex.: CH 7 & 8)
    const odd = this.ch % 2 === 1 ? this.ch : this.ch - 1;
    this.linkAddr = `/config/chlink/${odd}-${odd + 1}`;
    this.linkSw = sw(`LINK ${odd}–${odd + 1}`, () => !!this.state.get(this.linkAddr, 0), (v) => this.source.send(this.linkAddr, [{ i: v ? 1 : 0 }]));
    this.inMeter = new Meter({ width: 16, height: 150, vertical: true });

    const left = el('div', { class: 'section' }, [
      el('div', { class: 'lbl-top' }, 'PRÉ-AMP'),
      this.gainRow,
      el('div', { class: 'seg', style: { marginTop: '6px' } }, [this.v48, this.vphase]),
      el('div', { class: 'lbl-top', style: { marginTop: '14px' } }, 'LOW CUT'),
      el('div', { class: 'section-head', style: { marginBottom: '6px' } }, [el('span', { class: 'st', style: { fontSize: '13px' } }, 'Corta-graves'), this.lcOn]),
      this.hpfRow,
      el('div', { class: 'lbl-top', style: { marginTop: '14px' } }, 'PAN / DESTINO'),
      this.panRow,
      el('div', { class: 'seg', style: { marginTop: '6px' } }, [this.toMain]),
      el('div', { class: 'lbl-top', style: { marginTop: '14px' } }, 'ESTÉREO'),
      el('div', { class: 'seg' }, [this.linkSw]),
    ]);
    const right = el('div', { class: 'section' }, [
      el('div', { class: 'lbl-top' }, 'GRUPOS'),
      this._grpRow('MUTE', 'mute'), this._grpRow('DCA', 'dca'),
      el('div', { class: 'lbl-top', style: { marginTop: '14px' } }, 'INSERT (EFEITO NO CANAL)'),
      this._insertRow(),
      el('div', { class: 'lbl-top', style: { marginTop: '14px' } }, 'NÍVEL DE ENTRADA'),
      el('div', { class: 'in-meter' }, [this.inMeter.canvas]),
    ]);
    return [left, right];
  }

  // ---------------- EQ ----------------
  // paleta de até 6 bandas (igual ao gráfico) + cinza para o HPF
  _bandColors() { return ['#ef4444', '#f97316', '#eab308', '#22c55e', '#38bdf8', '#a78bfa']; }
  _bandColor(b) { return b === 'hp' ? '#8b95a5' : this._bandColors()[b - 1]; }
  _buildEq() {
    this.eqOnSw = sw('EQ', () => !!this.state.get(this._e('/eq/on'), 1), (v) => this.source.send(this._e('/eq/on'), [{ i: v ? 1 : 0 }]));
    const reset = el('button', { class: 'reset-btn', onclick: () => this._eqReset() }, 'RESET');

    // canal: HPF + 4 bandas; master: 6 bandas (sem low-cut)
    const bandList = this.kind === 'ch' ? ['hp', 1, 2, 3, 4] : Array.from({ length: this.nBands }, (_, i) => i + 1);
    if (!bandList.includes(this.band)) this.band = this.kind === 'ch' ? 'hp' : 1;
    this.bandTabs = {};
    const bandRow = el('div', { class: 'band-tabs' }, bandList.map((b) => {
      const btn = el('button', { class: 'band-tab', style: { color: this._bandColor(b) }, onclick: () => this._selBand(b) }, b === 'hp' ? 'LOW CUT' : String(b));
      this.bandTabs[b] = btn; return btn;
    }));

    this.freqRow = slider('FREQ', '', () => this._bandGet('f'), (v) => this._bandSet('f', v), (v) => this.band === 'hp' ? fmtHpf(v) : fmtHz(v) + 'Hz');
    this.gainRowEq = slider('GAIN', '', () => this._bandGet('g'), (v) => this._bandSet('g', v), (v) => ((v - 0.5) * 30 >= 0 ? '+' : '') + ((v - 0.5) * 30).toFixed(1) + 'dB');
    this.qRow = slider('Q', '', () => this._bandGet('q'), (v) => this._bandSet('q', v), (v) => (10 * Math.pow(0.03, v)).toFixed(1));
    // tipo do filtro da banda (abre a lista dos 6) ou, no LOW CUT, liga/desliga
    this.typeBtn = el('button', { class: 'type-btn', onclick: () => this._openTypes() });
    this.typeBtn.refresh = () => { const t = this._bandType(); this.typeBtn.innerHTML = `${typeIcon(t)}<span>${EQ_TYPES[t]}</span><span class="ov-go">›</span>`; };
    this.lcSw = sw('LOW CUT', () => !!this.state.get(this._a('/preamp/hpon'), 0), (v) => this.source.send(this._a('/preamp/hpon'), [{ i: v ? 1 : 0 }]));

    // layout grande: gráfico ocupa a tela; comandos numa coluna estreita e numa barra embaixo
    const sideKids = [el('div', { class: 'eqb-name' }, this.nBands >= 6 ? 'HexaCurve EQ' : 'QuadCurve EQ'), this.eqOnSw];
    if (this.kind === 'ch') sideKids.push(el('button', { class: 'reset-btn fb', onclick: () => this._antiFeedback() }, '🎯 Microfonia'));
    sideKids.push(reset);
    const stepBand = (d) => { const i = bandList.indexOf(this.band); this._selBand(bandList[(i + d + bandList.length) % bandList.length]); this.eqView.draw(); };
    const bar = el('div', { class: 'eqb-bar' }, [
      el('div', { class: 'eqb-nav' }, [
        el('button', { class: 'eqb-arrow', 'aria-label': 'Banda anterior', onclick: () => stepBand(-1) }, '‹'),
        bandRow,
        el('button', { class: 'eqb-arrow', 'aria-label': 'Próxima banda', onclick: () => stepBand(1) }, '›'),
      ]),
      el('div', { class: 'eqb-ctl' }, [this.typeBtn, this.lcSw, this.freqRow, this.gainRowEq, this.qRow]),
    ]);
    this.typeLbl = el('span'); // compat com _selBand (o rótulo TIPO saiu: o botão já diz o tipo)
    this._selBand(this.band);
    return el('div', { class: 'section span2 eq-big' }, [
      el('div', { class: 'eqb-side' }, sideKids),
      el('div', { class: 'eqb-main' }, [this.eqView.el, bar]),
    ]);
  }
  _eqReset() { for (let b = 1; b <= this.nBands; b++) { this.source.send(this._e(`/eq/${b}/g`), [{ f: 0.5 }]); } this.refresh(); }
  _antiFeedback() {
    const peak = this.eqView.findPeak();
    if (!peak) { toast('Sem pico de microfonia claro agora.'); return; }
    const hz = peak.hz;
    // usa a banda cuja frequência está mais perto do pico
    let band = 1, bestD = Infinity;
    for (let b = 1; b <= this.nBands; b++) {
      const bf = eqFreqHz(this.state.get(this._e(`/eq/${b}/f`), 0.5));
      const d = Math.abs(Math.log(bf) - Math.log(hz));
      if (d < bestD) { bestD = d; band = b; }
    }
    this.source.send(this._e('/eq/on'), [{ i: 1 }]);
    this.source.send(this._e(`/eq/${band}/f`), [{ f: hzToEqFreq(hz) }]);
    this.source.send(this._e(`/eq/${band}/g`), [{ f: dbToEqGain(-6) }]);
    this.source.send(this._e(`/eq/${band}/q`), [{ f: 0.12 }]); // Q estreito (notch)
    this.eqView.markFeedback(hz);
    this._selBand(band);
    this.refresh();
    const lbl = hz >= 1000 ? (hz / 1000).toFixed(1) + ' kHz' : Math.round(hz) + ' Hz';
    toast(`Microfonia ~${lbl}: corte de -6 dB na banda ${band}`);
  }
  _bandGet(p) {
    if (this.band === 'hp') return p === 'f' ? this.state.get(this._a('/preamp/hpf'), 0) : 0.5;
    return this.state.get(this._e(`/eq/${this.band}/${p}`), 0.5);
  }
  _bandSet(p, v) {
    if (this.band === 'hp') { if (p === 'f') this.source.send(this._a('/preamp/hpf'), [{ f: v }]); return; }
    this.source.send(this._e(`/eq/${this.band}/${p}`), [{ f: v }]);
  }
  // tipo na mesa é inteiro: 0 Lo-Cut, 1 Lo-Shelf, 2 PEQ, 3 VEQ, 4 Hi-Shelf, 5 Hi-Cut
  _bandType() { return this.band === 'hp' ? 2 : Math.max(0, Math.min(5, Math.round(this.state.get(this._e(`/eq/${this.band}/type`), 2)))); }
  _setBandType(t) { if (this.band !== 'hp') { this.source.send(this._e(`/eq/${this.band}/type`), [{ i: t }]); this._selBand(this.band); this.eqView.draw(); } }
  _openTypes() {
    const close = () => { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    const cur = this._bandType();
    // mesma ordem da mesa: dos agudos para os graves
    const list = el('div', { class: 'type-list' }, [5, 4, 3, 2, 1, 0].map((t) =>
      el('button', { class: 'type-opt' + (t === cur ? ' on' : ''), onclick: () => { this._setBandType(t); close(); } }, [
        el('span', { html: typeIcon(t) }), el('span', {}, EQ_TYPES[t]),
      ])));
    const sheet = el('div', { class: 'cv-sheet' }, [
      el('div', { class: 'cv-head' }, [el('b', {}, `Tipo do filtro — banda ${this.band}`), el('button', { class: 'cv-x', onclick: close }, '✕')]),
      list,
    ]);
    const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
    document.body.append(ov);
  }
  _selBand(b) {
    this.band = b;
    for (const k of Object.keys(this.bandTabs || {})) this.bandTabs[k].classList.toggle('active', String(k) === String(b));
    this.eqView.sel = b;
    if (!this.freqRow) return; // aba GERAL: só destaca o ponto
    const isHp = b === 'hp', t = this._bandType();
    // corte: só frequência; shelf: sem Q (como na mesa)
    this.gainRowEq.style.visibility = isHp || isCutType(t) ? 'hidden' : '';
    this.qRow.style.visibility = isHp || isCutType(t) || t === 1 || t === 4 ? 'hidden' : '';
    this.typeLbl.style.display = this.typeBtn.style.display = isHp ? 'none' : '';
    this.lcSw.style.display = isHp ? '' : 'none';
    // cor dos sliders conforme banda
    const col = b === 'hp' ? 'var(--cyan)' : this._bandColor(b);
    for (const r of [this.freqRow, this.gainRowEq, this.qRow]) r.querySelector('.fader-fill').style.background = col;
    this._refreshEqBand();
  }
  _refreshEqBand() {
    if (!this.freqRow) return;
    this.freqRow.refresh(this._bandGet('f'));
    if (this.band !== 'hp') { this.gainRowEq.refresh(this._bandGet('g')); this.qRow.refresh(this._bandGet('q')); }
    if (this.typeBtn) { this.typeBtn.refresh(); this.lcSw.refresh(); }
  }

  // ---------------- GATE ----------------
  _buildGate() {
    this.gateOnSw = sw('GATE', () => !!this.state.get(this._a('/gate/on'), 0), (v) => this.source.send(this._a('/gate/on'), [{ i: v ? 1 : 0 }]));
    const reset = el('button', { class: 'reset-btn', onclick: () => {} }, 'RESET');
    this._gateCv = el('canvas', {});
    const graph = el('div', { class: 'graph' }, [this._gateCv]);
    this._bindGraph(this._gateCv, (W, H) => this._gateHandles(W, H), (id, x, y, W, H) => this._gateDrag(id, x, y, W, H), () => this._drawGate());
    this.gateMode = seg([{ v: 0, t: 'EXP 2:1' }, { v: 1, t: 'EXP 3:1' }, { v: 2, t: 'EXP 4:1' }, { v: 3, t: 'GATE' }, { v: 4, t: 'DUCK' }], () => this.state.get(this._a('/gate/mode'), 3), (v) => this.source.send(this._a('/gate/mode'), [{ i: v }]));
    const mk = (lbl, key, def, fmt) => slider(lbl, 'green', () => this.state.get(this._a('/gate/' + key), def), (v) => this.source.send(this._a('/gate/' + key), [{ f: v }]), fmt);
    this.gThrs = mk('THRS', 'thr', 0.35, fmtGateThr); this.gRng = mk('RNG', 'range', 0.6, fmtGateRange);
    this.gAtck = mk('ATCK', 'attack', 0.1, fmtAtk); this.gHold = mk('HOLD', 'hold', 0.5, fmtHold); this.gDcy = mk('DCY', 'release', 0.5, fmtRel);
    const graphSec = el('div', { class: 'section' }, [
      el('div', { class: 'section-head' }, [el('span', { class: 'st' }, 'GATE'), this.gateOnSw, reset]),
      graph,
      el('div', { class: 'graph-hint' }, 'Arraste T (limiar) e R (profundidade) no gráfico.'),
    ]);
    // SIDECHAIN / KEY FILTER
    const fmtKf = (v) => (20 * Math.pow(1000, v)).toFixed(0) + ' Hz';
    this.gKeyOn = sw('KEY FILTER', () => !!this.state.get(this._a('/gate/filter/on'), 0), (v) => this.source.send(this._a('/gate/filter/on'), [{ i: v ? 1 : 0 }]));
    this.gKeyF = slider('FREQ', 'green', () => this.state.get(this._a('/gate/filter/f'), 0.5), (v) => this.source.send(this._a('/gate/filter/f'), [{ f: v }]), fmtKf);
    const srcLbl = (v) => (v === 0 ? 'SELF (próprio)' : `CH ${v}`);
    this.gKeySrcLbl = el('div', { class: 'step-val' }, srcLbl(this.state.get(this._a('/gate/keysrc'), 0)));
    const srcSet = (d) => {
      const v = Math.max(0, Math.min(CHANNELS, this.state.get(this._a('/gate/keysrc'), 0) + d));
      this.source.send(this._a('/gate/keysrc'), [{ i: v }]); this.gKeySrcLbl.textContent = srcLbl(v);
    };
    const srcRow = el('div', { class: 'step-row' }, [
      el('div', { class: 'lbl' }, 'SIDECHAIN'),
      el('div', { class: 'stepper' }, [
        el('button', { class: 'ico-btn', onclick: () => srcSet(-1) }, '‹'),
        this.gKeySrcLbl,
        el('button', { class: 'ico-btn', onclick: () => srcSet(1) }, '›'),
      ]),
    ]);
    const ctrlSec = el('div', { class: 'section' }, [
      el('div', { class: 'lbl-top' }, 'MODO'), this.gateMode,
      this.gThrs, this.gRng, this.gAtck, this.gHold, this.gDcy,
      el('div', { class: 'lbl-top', style: { marginTop: '12px' } }, 'SIDECHAIN / KEY FILTER'),
      el('div', { class: 'seg', style: { marginBottom: '6px' } }, [this.gKeyOn]),
      this.gKeyF, srcRow,
    ]);
    return [graphSec, ctrlSec];
  }
  // geometria do gráfico do gate: eixo entrada/saída -80..0 dB
  _gateGeo(W, H) {
    const DB0 = -80;
    const x = (db) => W * (db - DB0) / (0 - DB0);
    const y = (db) => H * (1 - (db - DB0) / (0 - DB0));
    const dbAtX = (px) => clamp(DB0 + (px / W) * (0 - DB0), DB0, 0);
    const dbAtY = (py) => clamp(DB0 + (1 - py / H) * (0 - DB0), DB0, 0);
    const thrDb = gateThrDb(this.state.get(this._a('/gate/thr'), 0.35));
    const rngDb = gateRangeDb(this.state.get(this._a('/gate/range'), 0.6));
    const floorDb = Math.max(DB0, thrDb - rngDb);
    return { DB0, x, y, dbAtX, dbAtY, thrDb, rngDb, floorDb };
  }
  _gateHandles(W, H) {
    const g = this._gateGeo(W, H);
    const cx = (v) => Math.max(11, Math.min(W - 11, v)), cy = (v) => Math.max(11, Math.min(H - 11, v));
    return [
      { id: 't', x: cx(g.x(g.thrDb)), y: cy(g.y(g.thrDb)) },
      { id: 'r', x: cx(g.x(g.thrDb)), y: cy(g.y(g.floorDb)) },
    ];
  }
  _gateDrag(id, x, y, W, H) {
    const g = this._gateGeo(W, H);
    if (id === 't') {
      this.source.send(this._a('/gate/thr'), [{ f: clamp(linSet(-80, 0, g.dbAtX(x))) }]);
    } else if (id === 'r') {
      const rng = Math.min(60, Math.max(3, g.thrDb - g.dbAtY(y)));
      this.source.send(this._a('/gate/range'), [{ f: clamp(linSet(3, 60, rng)) }]);
    }
    if (this.gThrs) this.gThrs.refresh(this.state.get(this._a('/gate/thr'), 0.35));
    if (this.gRng) this.gRng.refresh(this.state.get(this._a('/gate/range'), 0.6));
  }
  _drawGate() {
    const cv = this._gateCv; if (!cv) return;
    const r = cv.parentNode.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r.width, H = r.height; c.clearRect(0, 0, W, H);
    this._grid(c, W, H);
    const g = this._gateGeo(W, H);
    const on = !!this.state.get(this._a('/gate/on'), 0);
    // área que "passa" (acima do limiar)
    c.fillStyle = 'rgba(53,201,74,0.14)';
    c.beginPath();
    c.moveTo(g.x(g.thrDb), H); c.lineTo(g.x(g.thrDb), g.y(g.thrDb)); c.lineTo(g.x(0), g.y(0)); c.lineTo(g.x(0), H);
    c.closePath(); c.fill();
    // curva do gate: piso abaixo do limiar, degrau e 1:1 acima
    c.strokeStyle = on ? '#35c94a' : 'rgba(53,201,74,0.5)'; c.lineWidth = 2; c.beginPath();
    c.moveTo(g.x(g.DB0), g.y(g.floorDb));
    c.lineTo(g.x(g.thrDb), g.y(g.floorDb));
    c.lineTo(g.x(g.thrDb), g.y(g.thrDb));
    c.lineTo(g.x(0), g.y(0));
    c.stroke();
    const hs = this._gateHandles(W, H);
    this._handle(c, hs[0].x, hs[0].y, 'T', '#35c94a');
    this._handle(c, hs[1].x, hs[1].y, 'R', '#2aa33d');
  }

  // ---------------- COMP ----------------
  _buildComp() {
    this.compOnSw = sw('COMP', () => !!this.state.get(this._a('/dyn/on'), 0), (v) => this.source.send(this._a('/dyn/on'), [{ i: v ? 1 : 0 }]));
    this.autoSw = sw('AUTO', () => !!this.state.get(this._a('/dyn/auto'), 0), (v) => this.source.send(this._a('/dyn/auto'), [{ i: v ? 1 : 0 }]));
    const reset = el('button', { class: 'reset-btn', onclick: () => {} }, 'RESET');
    this._compCv = el('canvas', {});
    const graph = el('div', { class: 'graph' }, [this._compCv]);
    this._bindGraph(this._compCv, (W, H) => this._compHandles(W, H), (id, x, y, W, H) => this._compDrag(id, x, y, W, H), () => this._drawComp());
    const mk = (lbl, key, def, fmt) => slider(lbl, 'purple', () => this.state.get(this._a('/dyn/' + key), def), (v) => this.source.send(this._a('/dyn/' + key), [{ f: v }]), fmt);
    this.cThrs = mk('THRS', 'thr', 0.5, fmtCompThr);
    // RATIO é um índice inteiro (0..11) na mesa: fader 0..1 -> índice
    const N = RATIOS.length - 1;
    this.cRatio = slider('RATIO', 'purple', () => this.state.get(this._a('/dyn/ratio'), 3) / N, (v) => this.source.send(this._a('/dyn/ratio'), [{ i: Math.round(v * N) }]), (v) => fmtRatio(Math.round(v * N)));
    this.cAtck = mk('ATCK', 'attack', 0.2, fmtAtk); this.cRls = mk('RLS', 'release', 0.4, fmtRel);
    this.cGain = mk('GAIN', 'mgain', 0.0, fmtMgain); this.cMix = mk('MIX', 'mix', 1, fmtMix);
    // Joelho: HARD(0) / MEDIUM(2.5) / SOFT(5) mapeados em 0..1 (lin 0..5)
    this.knee = seg([{ v: '0', t: 'HARD' }, { v: '0.5', t: 'MEDIUM' }, { v: '1', t: 'SOFT' }], () => String(Math.round(this.state.get(this._a('/dyn/knee'), 0.4) * 2) / 2), (v) => this.source.send(this._a('/dyn/knee'), [{ f: parseFloat(v) }]), true);
    this.cDet = seg([{ v: 0, t: 'PEAK' }, { v: 1, t: 'RMS' }], () => this.state.get(this._a('/dyn/det'), 0), (v) => this.source.send(this._a('/dyn/det'), [{ i: v }]), true);
    this.cEnv = seg([{ v: 0, t: 'LIN' }, { v: 1, t: 'LOG' }], () => this.state.get(this._a('/dyn/env'), 0), (v) => this.source.send(this._a('/dyn/env'), [{ i: v }]), true);
    const graphSec = el('div', { class: 'section' }, [
      el('div', { class: 'section-head' }, [el('span', { class: 'st' }, 'COMPRESSOR'), this.autoSw, this.compOnSw, reset]),
      graph,
      el('div', { class: 'graph-hint' }, 'Arraste T (limiar) e R (quanto comprime) no gráfico.'),
    ]);
    const ctrlSec = el('div', { class: 'section' }, [
      this.cThrs, this.cRatio, this.cAtck, this.cRls, this.cGain, this.cMix,
      el('div', { class: 'lbl-top', style: { marginTop: '10px' } }, 'KNEE'), this.knee,
      el('div', { class: 'lbl-top', style: { marginTop: '10px' } }, 'DETECTOR'), this.cDet,
      el('div', { class: 'lbl-top', style: { marginTop: '10px' } }, 'ENVELOPE'), this.cEnv,
    ]);
    return [graphSec, ctrlSec];
  }
  // geometria do gráfico do compressor: eixo entrada/saída -60..0 dB
  _compGeo(W, H) {
    const DB0 = -60;
    const x = (db) => W * (db - DB0) / (0 - DB0);
    const y = (db) => H * (1 - (db - DB0) / (0 - DB0));
    const dbAtX = (px) => clamp(DB0 + (px / W) * (0 - DB0), DB0, 0);
    const dbAtY = (py) => clamp(DB0 + (1 - py / H) * (0 - DB0), DB0, 0);
    const thrDb = compThrDb(this.state.get(this._a('/dyn/thr'), 0.5)); // -60..0
    const N = RATIOS.length - 1;
    const ri = Math.max(0, Math.min(N, Math.round(this.state.get(this._a('/dyn/ratio'), 3))));
    const ratio = RATIOS[ri];
    const yTop = y(0), yThr = y(thrDb);
    // posição vertical do R = fração UNIFORME do índice do ratio entre o topo
    // (ratio mínimo) e a altura do limiar (ratio máximo). Assim o arraste dá
    // controle suave e previsível, sem "estourar" pra 100:1 perto do limiar.
    const yR = yTop + (ri / N) * (yThr - yTop);
    const outR = dbAtY(yR);
    const outAt = (db) => (db <= thrDb ? db : thrDb + (db - thrDb) * ((outR - thrDb) / (0 - thrDb || 1)));
    return { DB0, x, y, dbAtX, dbAtY, thrDb, ratio, ri, N, yTop, yThr, yR, outR, outAt };
  }
  _compHandles(W, H) {
    const g = this._compGeo(W, H);
    const cx = (v) => Math.max(11, Math.min(W - 11, v)), cy = (v) => Math.max(11, Math.min(H - 11, v));
    return [
      { id: 't', x: cx(g.x(g.thrDb)), y: cy(g.y(g.thrDb)) },
      { id: 'r', x: cx(g.x(0)), y: cy(g.yR) },
    ];
  }
  _compDrag(id, x, y, W, H) {
    const g = this._compGeo(W, H);
    if (id === 't') {
      this.source.send(this._a('/dyn/thr'), [{ f: clamp(linSet(-60, 0, g.dbAtX(x))) }]);
    } else if (id === 'r') {
      const f = clamp((y - g.yTop) / ((g.yThr - g.yTop) || 1)); // 0 (topo) .. 1 (limiar)
      this.source.send(this._a('/dyn/ratio'), [{ i: Math.round(f * g.N) }]);
    }
    if (this.cThrs) this.cThrs.refresh(this.state.get(this._a('/dyn/thr'), 0.5));
    if (this.cRatio) this.cRatio.refresh(this.state.get(this._a('/dyn/ratio'), 3) / (RATIOS.length - 1));
  }
  _drawComp() {
    const cv = this._compCv; if (!cv) return;
    const r = cv.parentNode.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r.width, H = r.height; c.clearRect(0, 0, W, H);
    this._grid(c, W, H);
    const g = this._compGeo(W, H);
    const on = !!this.state.get(this._a('/dyn/on'), 0);
    // reta 1:1 de referência
    c.strokeStyle = 'rgba(120,135,155,0.3)'; c.setLineDash([4, 3]); c.lineWidth = 1;
    c.beginPath(); c.moveTo(g.x(g.DB0), g.y(g.DB0)); c.lineTo(g.x(0), g.y(0)); c.stroke(); c.setLineDash([]);
    // preenchimento entre a curva e a reta 1:1 (ganho reduzido acima do limiar)
    c.fillStyle = 'rgba(155,124,224,0.16)';
    c.beginPath(); c.moveTo(g.x(g.thrDb), g.y(g.thrDb));
    for (let db = g.thrDb; db <= 0; db += 2) c.lineTo(g.x(db), g.y(g.outAt(db)));
    for (let db = 0; db >= g.thrDb; db -= 2) c.lineTo(g.x(db), g.y(db));
    c.closePath(); c.fill();
    // curva do compressor
    c.strokeStyle = on ? '#b79ef0' : 'rgba(183,158,240,0.45)'; c.lineWidth = 2; c.beginPath();
    for (let db = g.DB0; db <= 0; db += 1) { const px = g.x(db), py = g.y(g.outAt(db)); db === g.DB0 ? c.moveTo(px, py) : c.lineTo(px, py); }
    c.stroke();
    const hs = this._compHandles(W, H);
    this._handle(c, hs[0].x, hs[0].y, 'T', '#b79ef0');
    this._handle(c, hs[1].x, hs[1].y, 'R', '#8f6fd6');
  }

  // ---------------- SENDS ----------------
  _buildSends() {
    this.sendRows = [];
    const rows = [];
    const total = BUSES + FX;
    for (let n = 1; n <= total; n++) {
      const isFx = n > BUSES;
      const tapA = this._a(`/mix/${pad2(n)}/level`);
      const pill = el('button', { class: 'send-pill' });
      const setPill = (pre) => { pill.classList.toggle('pre', pre); pill.textContent = pre ? 'Pre' : 'Post'; };
      pill.addEventListener('click', () => {
        const pre = !pill.classList.contains('pre'); setPill(pre);
        this.source.send(this._a(`/mix/${pad2(n)}/tap`), [{ i: pre ? 0 : 4 }]);
      });
      setPill(this.state.get(this._a(`/mix/${pad2(n)}/tap`), 4) < 4);
      const f = new Fader({ vertical: false, onInput: (v) => { this.source.send(tapA, [{ f: v }]); val.textContent = fmtDb(v); } });
      if (isFx) f.el.classList.add('h-purple');
      const val = el('div', { class: 'val' });
      const name = isFx
        ? this.state.get(`/fxsend/${n - BUSES}/config/name`, `FX ${n - BUSES}`)
        : this.state.get(`/bus/${n}/config/name`, `Monitor ${n}`);
      rows.push(el('div', { class: 'send-row' }, [
        pill,
        el('div', { class: 'lbl' }, [el('span', {}, name), el('small', {}, isFx ? `FX ${n - BUSES}` : `AUX ${n}`)]),
        f.el, val,
      ]));
      this.sendRows.push({ n, pill, setPill, set: (v) => { f.set(v); val.textContent = fmtDb(v); } });
    }
    return el('div', { class: 'section span2' }, [
      el('div', { class: 'lbl-top' }, 'ENVIOS — MONITORES (AUX) E EFEITOS (FX)'),
      ...rows,
    ]);
  }

  // ---------------- refresh ----------------
  refresh() {
    if (this.kind === 'lr') {
      this.badge.textContent = 'MASTER';
      this.titleEl.textContent = this.state.get('/lr/config/name', 'Main L/R');
    } else if (this.kind === 'bus') {
      this.badge.textContent = `AUX ${this.ch}`;
      this.titleEl.textContent = this.state.get(this._a('/config/name'), `Monitor ${this.ch}`);
    } else if (this.kind === 'fx') {
      this.badge.textContent = `FX ${this.ch}`;
      this.titleEl.textContent = this.state.get(this._a('/config/name'), `FX ${this.ch}`);
      // o tipo mudou na mesa (ou por outro aparelho): refaz a lista de parâmetros
      if (this.tab === 'fx' && Math.round(this.state.get(`/fx/${this.ch}/type`, 0)) !== this.fxType) { this.setTab('fx'); return; }
    } else {
      this.badge.textContent = `CH ${this.ch}`;
      this.titleEl.textContent = this.state.get(this._a('/config/name'), `Canal ${this.ch}`);
    }
    const fader = this.state.get(this._a('/mix/fader'), 0.75);
    const on = this.state.get(this._a('/mix/on'), 1);
    this.footFader.set(fader); this.footDb.textContent = fmtDb(fader);
    for (const r of this.refs || []) r.refresh();
    if (this._revCv) this._drawRev();
    this.footMute.classList.toggle('on', !on);

    if (this.tab === 'geral' && this.ovSw) {
      for (const b of this.ovSw) b.refresh();
      this.gainRow.refresh(this.state.get(this._ha('/gain'), 0.3));
      this.gThrs.refresh(this.state.get(this._a('/gate/thr'), 0.35));
      this.gRng.refresh(this.state.get(this._a('/gate/range'), 0.6));
      this.cThrs.refresh(this.state.get(this._a('/dyn/thr'), 0.5));
      this.cRatio.refresh(this.state.get(this._a('/dyn/ratio'), 3) / (RATIOS.length - 1));
      for (const { n, set } of this.sendRows) set(this.state.get(this._a(`/mix/${pad2(n)}/level`), n <= BUSES ? 0.4 : 0.3));
      if (this._gateCv) this._drawGate();
      if (this._compCv) this._drawComp();
      this.eqView.draw();
    } else if (this.tab === 'main' && this.mMute) {
      this.mMute.refresh(); this.mMono.refresh();
    } else if (this.tab === 'input' && this.gainRow) {
      this.gainRow.refresh(this.state.get(this._ha('/gain'), 0.3));
      this.panRow.refresh(this.state.get(this._a('/mix/pan'), 0.5));
      this.hpfRow.refresh(this.state.get(this._a('/preamp/hpf'), 0));
      this.v48.refresh(); this.vphase.refresh(); this.lcOn.refresh(); this.toMain.refresh(); this.linkSw.refresh();
    } else if (this.tab === 'eq' && this.eqOnSw) {
      this.eqOnSw.refresh(); this._refreshEqBand(); this.eqView.draw();
    } else if (this.tab === 'gate' && this.gateOnSw) {
      this.gateOnSw.refresh(); this.gateMode.refresh();
      this.gThrs.refresh(this.state.get(this._a('/gate/thr'), 0.2));
      this.gRng.refresh(this.state.get(this._a('/gate/range'), 0.8));
      this.gAtck.refresh(this.state.get(this._a('/gate/attack'), 0.2));
      this.gHold.refresh(this.state.get(this._a('/gate/hold'), 0.5));
      this.gDcy.refresh(this.state.get(this._a('/gate/release'), 0.4));
      if (this.gKeyOn) {
        this.gKeyOn.refresh();
        this.gKeyF.refresh(this.state.get(this._a('/gate/filter/f'), 0.5));
        const ks = this.state.get(this._a('/gate/keysrc'), 0);
        this.gKeySrcLbl.textContent = ks === 0 ? 'SELF (próprio)' : `CH ${ks}`;
      }
      if (this._gateCv) this._drawGate();
    } else if (this.tab === 'comp' && this.compOnSw) {
      this.compOnSw.refresh(); this.autoSw.refresh(); this.knee.refresh();
      if (this.cDet) { this.cDet.refresh(); this.cEnv.refresh(); }
      this.cThrs.refresh(this.state.get(this._a('/dyn/thr'), 0.5));
      this.cRatio.refresh(this.state.get(this._a('/dyn/ratio'), 3) / (RATIOS.length - 1));
      this.cAtck.refresh(this.state.get(this._a('/dyn/attack'), 0.2));
      this.cRls.refresh(this.state.get(this._a('/dyn/release'), 0.4));
      this.cGain.refresh(this.state.get(this._a('/dyn/mgain'), 0.0));
      this.cMix.refresh(this.state.get(this._a('/dyn/mix'), 1));
      if (this._compCv) this._drawComp();
    } else if (this.tab === 'sends' && this.sendRows) {
      for (const { n, set, setPill } of this.sendRows) {
        set(this.state.get(this._a(`/mix/${pad2(n)}/level`), n <= BUSES ? 0.4 : 0.3));
        setPill(this.state.get(this._a(`/mix/${pad2(n)}/tap`), 4) < 4);
      }
    }
  }

  setRta(rta) { this.eqView.setRta(rta); }
  draw() {
    if (this.tab === 'eq' || this.tab === 'geral') this.eqView.draw();
    else if (this.tab === 'input' && this.inMeter) { this.inMeter.setLevel(this._inLvl || 0); this.inMeter.draw(); }
  }
}
