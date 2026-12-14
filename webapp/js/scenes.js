// scenes.js — Cenas (snapshots) e Custom View, guardados no próprio aparelho
// (localStorage). Funciona na demo e ao vivo: recuperar uma cena reenvia os
// valores por OSC e também atualiza a tela na hora (aplicação otimista).

import { defaultState } from './model.js';

// Mapa de tipos a partir do estado padrão (endereço -> 'f' | 'i' | 's').
const TYPE = (() => {
  const m = {}; const s = defaultState();
  for (const a of Object.keys(s)) m[a] = s[a].type;
  return m;
})();
const SKEYS = Object.keys(TYPE);

export const typedArg = (addr, v) => {
  const t = TYPE[addr] || (Number.isInteger(v) ? 'i' : 'f');
  return t === 'i' ? { i: Math.round(v) } : t === 's' ? { s: String(v) } : { f: Number(v) };
};

// avisa o app para guardar a cópia na conta (cloud.js)
const changed = () => { try { dispatchEvent(new Event('mt-data')); } catch (_) {} };

export const Scenes = {
  _k: 'xair.scenes',
  list() { try { return JSON.parse(localStorage.getItem(this._k)) || []; } catch (_) { return []; } },
  _save(a) { try { localStorage.setItem(this._k, JSON.stringify(a)); } catch (_) {} changed(); },

  /** Captura o estado atual numa cena nova (no topo da lista). */
  save(name, state) {
    const values = {};
    for (const a of SKEYS) if (a in state.values) values[a] = state.values[a];
    const arr = this.list();
    arr.unshift({ name: (name || `Cena ${arr.length + 1}`).slice(0, 40), ts: Date.now(), values });
    this._save(arr.slice(0, 50));
    return this.list();
  },

  /** Importa cenas de um arquivo; só aceita endereços que a mesa conhece. */
  import(text) {
    const inc = JSON.parse(text);
    if (!inc || !Array.isArray(inc.scenes)) throw new Error('arquivo inválido');
    const ok = inc.scenes.filter((sc) => sc && sc.name && sc.values && typeof sc.values === 'object').map((sc, i) => {
      const values = {};
      for (const a of Object.keys(sc.values)) if (a in TYPE) values[a] = sc.values[a];
      return { name: String(sc.name).slice(0, 40), ts: Date.now() + i, values };
    });
    this._save([...ok, ...this.list()].slice(0, 50));
    return ok.length;
  },
  exportJson() { return JSON.stringify({ app: 'MixingTech', kind: 'scenes', scenes: this.list() }); },

  remove(ts) { this._save(this.list().filter((s) => s.ts !== ts)); return this.list(); },

  /** Recupera: reenvia tudo por OSC e aplica na tela imediatamente. */
  recall(scene, state, source) {
    for (const a of Object.keys(scene.values)) {
      const arg = typedArg(a, scene.values[a]);
      source.send(a, [arg]);
      state.applyOsc({ address: a, args: [arg] });
    }
  },
};

export const CustomView = {
  _k: 'xair.customview',
  get() { try { return JSON.parse(localStorage.getItem(this._k)) || []; } catch (_) { return []; } },
  set(arr) { try { localStorage.setItem(this._k, JSON.stringify(arr)); } catch (_) {} changed(); },
};
