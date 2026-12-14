// layout.js — o "layout" da mesa que o operador monta: camadas (abas) visíveis
// e em que ordem, canais por camada, o que a tira de canal mostra, o que os
// faders controlam (Sends on Fader) e perfis salvos. Tudo neste aparelho.

export const LAYERS = [
  { key: 'ch', label: 'Canais' }, { key: 'aux', label: 'Aux' }, { key: 'fx', label: 'FX' },
  { key: 'dca', label: 'DCA' }, { key: 'master', label: 'Main' },
];
export const STRIP = [
  { key: 'mini', label: 'Gráficos EQ / Gate / Comp' }, { key: 'gain', label: 'Ganho (headamp)' },
  { key: 'pan', label: 'Pan' }, { key: 'ms', label: 'Mute / Solo' },
];
// destinos do fader (Sends on Fader): 1..6 = AUX, 7..10 = FX, 'gain' = ganho
export const SOF = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ key: `aux${n}`, label: `Aux ${n}`, send: n })),
  ...[1, 2, 3, 4].map((n) => ({ key: `fx${n}`, label: `FX ${n}`, send: 6 + n })),
  { key: 'gain', label: 'Ganho' },
];
export const PER_LAYER = [0, 8, 10, 12]; // 0 = todos os canais numa camada só

const list = (defs, off = []) => defs.map((d) => ({ key: d.key, on: !off.includes(d.key) }));
export const TEMPLATES = {
  Padrão: { perLayer: 0, layers: list(LAYERS), strip: list(STRIP, ['gain']), sof: list(SOF) },
  Compacto: { perLayer: 8, layers: list(LAYERS), strip: list(STRIP, ['mini', 'gain', 'pan']), sof: list(SOF) },
  Completo: { perLayer: 0, layers: list(LAYERS), strip: list(STRIP), sof: list(SOF) },
  Monitor: { perLayer: 0, layers: list(LAYERS, ['fx', 'dca']), strip: list(STRIP, ['mini', 'gain']), sof: list(SOF, ['gain']) },
};

/** Junta com o padrão: mantém a ordem salva, acrescenta o que faltar, tira o desconhecido. */
function merge(saved, defs, dflt) {
  const keys = new Set(defs.map((d) => d.key));
  const out = (Array.isArray(saved) ? saved : []).filter((x) => x && keys.has(x.key)).map((x) => ({ key: x.key, on: !!x.on }));
  for (const d of dflt) if (!out.some((x) => x.key === d.key)) out.push({ ...d });
  return out;
}
export function normalize(c = {}) {
  const T = TEMPLATES.Padrão;
  return {
    perLayer: PER_LAYER.includes(c.perLayer) ? c.perLayer : T.perLayer,
    layers: merge(c.layers, LAYERS, T.layers),
    strip: merge(c.strip, STRIP, T.strip),
    sof: merge(c.sof, SOF, T.sof),
    autosave: c.autosave !== false,
  };
}

/** Faixas de canais por camada: (10, 16) -> [[1,10],[11,16]]. */
export function chBanks(per, total) {
  if (!per || per >= total) return [[1, total]];
  const out = [];
  for (let a = 1; a <= total; a += per) out.push([a, Math.min(total, a + per - 1)]);
  return out;
}

const changed = () => { try { dispatchEvent(new Event('mt-data')); } catch (_) {} };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} changed(); };

export const Layout = {
  _k: 'mt.layout', _pk: 'mt.layout.profiles',
  _cur: null,
  get() { return this._cur || (this._cur = normalize(read(this._k, {}))); },
  /** Aplica um layout; com autosave ligado já fica guardado no aparelho. */
  set(c) {
    this._cur = normalize(c);
    if (this._cur.autosave) write(this._k, this._cur);
    else write(this._k, { ...read(this._k, {}), autosave: false }); // lembra só que o autosave está desligado
    try { dispatchEvent(new Event('mt-layout')); } catch (_) {}
  },
  profiles() { return read(this._pk, []); },
  saveProfile(name) {
    const arr = this.profiles().filter((p) => p.name !== name);
    arr.unshift({ name: String(name).slice(0, 40), ts: Date.now() + Math.random(), layout: this.get() });
    write(this._pk, arr.slice(0, 30));
  },
  removeProfile(ts) { write(this._pk, this.profiles().filter((p) => p.ts !== ts)); },
};
