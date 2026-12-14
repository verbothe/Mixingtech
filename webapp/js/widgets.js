// widgets.js — utilidades de DOM e componentes reutilizáveis (fader, medidor).

/** Cria elemento: el('div', {class:'x', onclick:fn}, [filhos|texto]) */
export function el(tag, props = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (v !== null && v !== undefined) n.setAttribute(k, v);
  }
  const kids = Array.isArray(children) ? children : [children];
  for (const c of kids) {
    if (c === null || c === undefined) continue;
    n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return n;
}

export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/* Preferências do app (afetam medidores e RTA de verdade). Persistem no aparelho. */
export const SETTINGS = {
  peakHold: true,    // mostra a linha de pico
  peakMs: 2000,      // tempo de retenção do pico
  meterScale: 'dbnom', // 'dbnom' | 'dbfs' (rótulo apenas)
  rta: true,         // desenha o RTA atrás do EQ
  rtaStyle: 'area',  // 'area' | 'bars' | 'line'
  rtaColor: '#2f9bff',
  delayUnit: 'ms',   // 'ms' | 'm'
};
try {
  const saved = JSON.parse(localStorage.getItem('xair.settings') || '{}');
  Object.assign(SETTINGS, saved);
} catch (_) {}
export function saveSettings() {
  try { localStorage.setItem('xair.settings', JSON.stringify(SETTINGS)); } catch (_) {}
}

/** Cores do scribble strip da X-Air (/config/color 0..15: 0-7 cores, 8-15 invertidas). */
export const XAIR_COLORS = [
  { name: 'Preto', hex: '#2a3340' }, { name: 'Vermelho', hex: '#ef4444' }, { name: 'Verde', hex: '#22c55e' }, { name: 'Amarelo', hex: '#eab308' },
  { name: 'Azul', hex: '#3b82f6' }, { name: 'Magenta', hex: '#d946ef' }, { name: 'Ciano', hex: '#06b6d4' }, { name: 'Branco', hex: '#f1f5f9' },
];
export const colorFor = (i) => XAIR_COLORS[((i % 8) + 8) % 8].hex;
/** Estilo do rótulo: cor cheia, ou invertida (fundo escuro, letra e borda coloridas). */
export function colorStyle(i) {
  const k = ((i % 8) + 8) % 8, hex = XAIR_COLORS[k].hex;
  if (i >= 8) return { background: '#0b1017', color: k === 0 ? '#e5e7eb' : hex, borderColor: k === 0 ? '#e5e7eb' : hex };
  return { background: hex, color: [0, 1, 4, 5].includes(k) ? '#fff' : '#0b1017', borderColor: hex };
}

/**
 * Fader com arraste (mouse e toque). Vertical por padrão.
 * onInput(v in 0..1) é chamado durante o arraste.
 */
export class Fader {
  constructor({ value = 0.75, vertical = true, onInput } = {}) {
    this.value = value;
    this.vertical = vertical;
    this.onInput = onInput || (() => {});
    this.track = el('div', { class: 'fader-track' });
    this.fill = el('div', { class: 'fader-fill' });
    this.thumb = el('div', { class: 'fader-thumb' });
    this.track.append(this.fill, this.thumb);
    this.el = el('div', { class: 'fader' + (vertical ? ' vertical' : ' horizontal') }, [this.track]);
    this._bind();
    this.set(value);
  }

  _bind() {
    const move = (clientX, clientY) => {
      const r = this.track.getBoundingClientRect();
      let v;
      if (this.vertical) v = 1 - (clientY - r.top) / r.height;
      else v = (clientX - r.left) / r.width;
      v = clamp(v);
      this.set(v);
      this.onInput(v);
    };
    const onDown = (e) => {
      e.preventDefault();
      this.el.classList.add('dragging');
      const pt = e.touches ? e.touches[0] : e;
      move(pt.clientX, pt.clientY);
      const onMove = (ev) => { const p = ev.touches ? ev.touches[0] : ev; move(p.clientX, p.clientY); };
      const onUp = () => {
        this.el.classList.remove('dragging');
        window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp);
        window.removeEventListener('touchmove', onMove); window.removeEventListener('touchend', onUp);
      };
      window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
      window.addEventListener('touchmove', onMove, { passive: false }); window.addEventListener('touchend', onUp);
    };
    this.track.addEventListener('mousedown', onDown);
    this.track.addEventListener('touchstart', onDown, { passive: false });
    // duplo clique = volta a 0 dB (0.75)
    this.track.addEventListener('dblclick', () => { this.set(0.75); this.onInput(0.75); });
  }

  /** Atualiza visual sem disparar onInput. */
  set(v) {
    this.value = clamp(v);
    const pct = (this.value * 100).toFixed(2) + '%';
    if (this.vertical) { this.fill.style.height = pct; this.thumb.style.bottom = pct; }
    else { this.fill.style.width = pct; this.thumb.style.left = pct; }
  }
}

/** Escala do fader (10 … -∞) na MESMA lei do fader: o "0" fica na altura do 0 dB. */
const FSCALE = [[1, '10'], [0.875, '5'], [0.75, '0'], [0.625, '-5'], [0.5, '-10'], [0.375, '-20'], [0.25, '-30'], [0.125, '-50'], [0, '-∞']];
export function faderScale() {
  return el('div', { class: 'fscale' }, FSCALE.map(([f, t]) => el('span', { class: f === 0.75 ? 'z' : '', style: { bottom: f * 100 + '%' } }, t)));
}

/** Medidor de nível em canvas, com retenção de pico. */
export class Meter {
  constructor({ width = 8, height = 160, vertical = true } = {}) {
    this.vertical = vertical;
    this.canvas = el('canvas', { class: 'meter' });
    this.dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    this.w = width; this.h = height;
    this.canvas.width = width * this.dpr; this.canvas.height = height * this.dpr;
    this.canvas.style.width = width + 'px'; this.canvas.style.height = height + 'px';
    this.ctx = this.canvas.getContext('2d');
    this.level = 0; this.peak = 0; this._peakT = 0;
    this.el = this.canvas;
  }

  setLevel(v) {
    this.level = clamp(v);
    if (this.level > this.peak) { this.peak = this.level; this._peakT = performance.now(); }
  }

  draw() {
    const { ctx, dpr } = this;
    // acompanha o tamanho real do canvas (medidores horizontais esticam via CSS)
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    if (cw && ch && (this.canvas.width !== Math.round(cw * dpr) || this.canvas.height !== Math.round(ch * dpr))) {
      this.canvas.width = Math.round(cw * dpr); this.canvas.height = Math.round(ch * dpr);
      this.w = cw; this.h = ch;
    }
    const W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, W, H);
    if (!SETTINGS.peakHold) this.peak = this.level;
    else if (performance.now() - this._peakT > (SETTINGS.peakMs || 2000)) this.peak = Math.max(this.level, this.peak - 0.01);
    // verde na maior parte, amarelo/laranja perto do fim, vermelho no clip (estilo AX)
    const stops = (g) => { g.addColorStop(0.0, '#2ea043'); g.addColorStop(0.72, '#3fd14d'); g.addColorStop(0.86, '#d7c23a'); g.addColorStop(0.95, '#e8902f'); g.addColorStop(1.0, '#e8433f'); return g; };
    if (this.vertical) {
      const grad = stops(ctx.createLinearGradient(0, H, 0, 0));
      const lh = this.level * H;
      ctx.fillStyle = grad; ctx.fillRect(0, H - lh, W, lh);
      const py = H - this.peak * H;
      ctx.fillStyle = this.peak > 0.96 ? '#e8433f' : '#eef2f6';
      ctx.fillRect(0, py - dpr, W, 1.5 * dpr);
    } else {
      const grad = stops(ctx.createLinearGradient(0, 0, W, 0));
      const lw = this.level * W;
      ctx.fillStyle = grad; ctx.fillRect(0, 0, lw, H);
      const px = this.peak * W;
      ctx.fillStyle = this.peak > 0.96 ? '#e8433f' : '#eef2f6';
      ctx.fillRect(px - dpr, 0, 1.5 * dpr, H);
    }
  }
}
