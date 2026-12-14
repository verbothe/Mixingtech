// ch-presets.js — presets do usuário para um canal, com escopo (o que salvar e
// o que carregar) e pastas, igual a um console. Guardados neste aparelho; podem
// ser exportados/importados como arquivo .json.

import { pad2 } from './model.js';
import { typedArg } from './scenes.js';

export const SCOPES = [
  { key: 'name', label: 'Nome' }, { key: 'config', label: 'Config' }, { key: 'headamp', label: 'Headamp' },
  { key: 'preamp', label: 'Low cut' }, { key: 'gate', label: 'Gate' }, { key: 'eq', label: 'EQ' },
  { key: 'dyn', label: 'Comp' }, { key: 'insert', label: 'Insert' }, { key: 'sends', label: 'Sends' },
  { key: 'main', label: 'Main' }, { key: 'groups', label: 'Grupos' },
];
export const DEFAULT_SCOPE = ['preamp', 'gate', 'eq', 'dyn'];

/** Escopo de um endereço relativo ao canal ('/eq/1/f', '@ha/gain'…). */
export function scopeOf(rel) {
  if (rel.startsWith('@ha/')) return 'headamp';
  if (rel === '/config/name' || rel === '/config/color' || rel === '/config/icon') return 'name';
  const m = /^\/(config|preamp|gate|eq|dyn|insert|grp)\//.exec(rel);
  if (m) return { grp: 'groups' }[m[1]] || m[1];
  if (/^\/mix\/\d\d\//.test(rel)) return 'sends';
  if (rel.startsWith('/mix/')) return 'main';
  return null;
}

const abs = (ch, rel) => (rel.startsWith('@ha/') ? `/headamp/${pad2(ch)}/${rel.slice(4)}` : `/ch/${pad2(ch)}${rel}`);

/** Copia do estado os valores do canal que caem no escopo. */
export function capture(state, ch, scopes) {
  const values = {};
  const pre = `/ch/${pad2(ch)}`, ha = `/headamp/${pad2(ch)}/`;
  for (const a of Object.keys(state.values)) {
    const rel = a.startsWith(pre + '/') ? a.slice(pre.length) : a.startsWith(ha) ? '@ha/' + a.slice(ha.length) : null;
    if (rel && scopes.includes(scopeOf(rel))) values[rel] = state.values[a];
  }
  return values;
}

/** Carrega no canal só o que está no escopo pedido (e foi salvo). */
export function applyTo(preset, ch, scopes, state, source) {
  let n = 0;
  for (const [rel, v] of Object.entries(preset.values || {})) {
    if (!scopes.includes(scopeOf(rel))) continue;
    const a = abs(ch, rel), arg = typedArg(a, v);
    source.send(a, [arg]); state.applyOsc({ address: a, args: [arg] }); n++;
  }
  return n;
}

const changed = () => { try { dispatchEvent(new Event('mt-data')); } catch (_) {} };
export const ChPresets = {
  _k: 'mt.chpresets',
  _all() { try { return JSON.parse(localStorage.getItem(this._k)) || { folders: [], items: [] }; } catch (_) { return { folders: [], items: [] }; } },
  _put(d) { try { localStorage.setItem(this._k, JSON.stringify(d)); } catch (_) {} changed(); },
  folders() { return this._all().folders; },
  items() { return this._all().items; },
  addFolder(name) { const d = this._all(); name = String(name).trim().slice(0, 30); if (name && !d.folders.includes(name)) { d.folders.push(name); this._put(d); } },
  removeFolder(name) { const d = this._all(); d.folders = d.folders.filter((f) => f !== name); d.items = d.items.filter((p) => p.folder !== name); this._put(d); },
  save(name, folder, scopes, values) {
    const d = this._all();
    d.items = d.items.filter((p) => !(p.name === name && p.folder === folder));
    d.items.unshift({ name: String(name).slice(0, 40), folder: folder || '', scopes, values, ts: Date.now() });
    this._put(d);
  },
  remove(ts) { const d = this._all(); d.items = d.items.filter((p) => p.ts !== ts); this._put(d); },
  /** Importa um arquivo exportado (soma ao que já existe). */
  import(json) {
    const inc = typeof json === 'string' ? JSON.parse(json) : json;
    if (!inc || !Array.isArray(inc.items)) throw new Error('Arquivo de presets inválido');
    const d = this._all();
    for (const f of inc.folders || []) if (typeof f === 'string' && !d.folders.includes(f)) d.folders.push(f);
    for (const p of inc.items) if (p && p.name && p.values && typeof p.values === 'object') d.items.push({ ...p, ts: Date.now() + Math.random() });
    this._put(d);
    return inc.items.length;
  },
  exportJson() { return JSON.stringify({ app: 'MixingTech', kind: 'channel-presets', ...this._all() }, null, 1); },
};
