// ui-layout.js — editor do layout da mesa: CAMADAS (abas visíveis, ordem,
// canais por camada, o que os faders controlam), TIRA (o que aparece em cada
// tira e em que ordem) e SALVAR (autosave, modelos, perfis, arquivo).

import { el } from './widgets.js';
import { Layout, LAYERS, STRIP, SOF, PER_LAYER, TEMPLATES, normalize } from './layout.js';

const label = (defs, key) => (defs.find((d) => d.key === key) || {}).label || key;

/** Baixa um texto como arquivo (exportar). */
export function download(name, text) {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
/** Abre o seletor de arquivo e devolve o texto (importar). */
export function pickFile(onText) {
  const inp = el('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
  inp.addEventListener('change', () => { const f = inp.files[0]; if (f) f.text().then(onText); inp.remove(); });
  document.body.append(inp); inp.click();
}

/** Lista reordenável com "Visível" (▲ ▼ + chave), igual às listas de camadas. */
function orderList(items, defs, onChange) {
  const box = el('div', { class: 'lay-list' });
  const draw = () => {
    box.innerHTML = '';
    items.forEach((it, i) => {
      const mv = (d) => () => { const j = i + d; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; draw(); onChange(); };
      box.append(el('div', { class: 'lay-row' + (it.on ? '' : ' off') }, [
        el('span', { class: 'cv-mvs' }, [
          el('button', { class: 'cv-mv', title: 'Subir', 'aria-label': 'Subir', onclick: mv(-1) }, '▲'),
          el('button', { class: 'cv-mv', title: 'Descer', 'aria-label': 'Descer', onclick: mv(1) }, '▼'),
        ]),
        el('span', { class: 'lay-nm' }, label(defs, it.key)),
        el('button', { class: 'lay-vis' + (it.on ? ' on' : ''), onclick: () => { it.on = !it.on; draw(); onChange(); } }, it.on ? 'Visível' : 'Oculto'),
      ]));
    });
  };
  draw();
  return box;
}

export function openLayoutEditor(toast = () => {}) {
  let cfg = normalize(JSON.parse(JSON.stringify(Layout.get())));
  const apply = () => Layout.set(cfg);
  const body = el('div', { class: 'lay-body' });
  const tabs = {};
  const show = (t) => {
    for (const k of Object.keys(tabs)) tabs[k].classList.toggle('active', k === t);
    body.innerHTML = '';
    body.append(...(t === 'layers' ? layersTab() : t === 'strip' ? stripTab() : saveTab()));
  };

  const layersTab = () => [
    el('div', { class: 'cv-lbl' }, 'CANAIS POR CAMADA'),
    el('div', { class: 'seg lay-seg' }, PER_LAYER.map((n) => el('button', {
      class: cfg.perLayer === n ? 'on' : '', onclick: () => { cfg.perLayer = n; apply(); show('layers'); },
    }, n ? String(n) : 'Todos'))),
    el('div', { class: 'cv-lbl' }, 'CAMADAS (ABAS DA MESA)'),
    orderList(cfg.layers, LAYERS, apply),
    el('div', { class: 'cv-lbl' }, 'BARRA MIX (AUXILIARES NO TOPO DA MESA)'),
    el('div', { class: 'cv-sub' }, 'Estes aparecem na barra MIX no topo da mesa. Toque num AUX lá e os faders dos canais passam a ser o envio para ele; MIX volta ao volume principal.'),
    orderList(cfg.sof, SOF, apply),
  ];

  const stripTab = () => [
    el('div', { class: 'cv-sub' }, 'O que aparece em cada tira de canal, acima do fader, e em que ordem. O fader e o nome sempre aparecem.'),
    orderList(cfg.strip, STRIP, apply),
    el('div', { class: 'cv-sub' }, 'Toque no nome do canal para abrir os ajustes. No Pan e no Ganho, toque duplo volta ao centro / padrão.'),
  ];

  const saveTab = () => {
    const nameIn = el('input', { class: 'lay-in', placeholder: 'Nome do layout', maxlength: '40' });
    const list = el('div', { class: 'lay-list' });
    const drawList = () => {
      list.innerHTML = '';
      const ps = Layout.profiles();
      if (!ps.length) list.append(el('div', { class: 'cv-empty' }, 'Nenhum layout salvo ainda.'));
      for (const p of ps) list.append(el('div', { class: 'lay-row' }, [
        el('span', { class: 'lay-nm' }, [el('b', {}, p.name), el('small', {}, new Date(p.ts).toLocaleString())]),
        el('button', { class: 'lay-vis on', onclick: () => { cfg = normalize({ ...p.layout, autosave: cfg.autosave }); apply(); toast(`Layout "${p.name}" carregado`); } }, 'Carregar'),
        el('button', { class: 'cv-rm', title: 'Apagar', 'aria-label': 'Apagar', onclick: () => { Layout.removeProfile(p.ts); drawList(); } }, '✕'),
      ]));
    };
    drawList();
    return [
      el('div', { class: 'lay-line' }, [
        el('span', { class: 'lay-nm' }, [el('b', {}, 'Salvar sozinho (autosave)'), el('small', {}, 'Cada mudança já fica guardada neste aparelho.')]),
        el('button', { class: 'lay-vis' + (cfg.autosave ? ' on' : ''), onclick: (e) => { cfg.autosave = !cfg.autosave; apply(); e.target.classList.toggle('on', cfg.autosave); e.target.textContent = cfg.autosave ? 'Ligado' : 'Desligado'; } }, cfg.autosave ? 'Ligado' : 'Desligado'),
      ]),
      el('div', { class: 'cv-lbl' }, 'MODELOS'),
      el('div', { class: 'lay-tpls' }, Object.keys(TEMPLATES).map((n) => el('button', {
        class: 'lay-tpl', onclick: () => { cfg = normalize({ ...JSON.parse(JSON.stringify(TEMPLATES[n])), autosave: cfg.autosave }); apply(); toast(`Modelo "${n}" aplicado`); },
      }, n))),
      el('div', { class: 'cv-lbl' }, 'MEUS LAYOUTS'),
      el('div', { class: 'lay-line' }, [nameIn, el('button', { class: 'lay-vis on', onclick: () => {
        const n = nameIn.value.trim(); if (!n) { nameIn.focus(); return; }
        Layout.saveProfile(n); nameIn.value = ''; drawList(); toast('Layout salvo');
      } }, 'Salvar')]),
      list,
      el('div', { class: 'cv-foot' }, [
        el('button', { class: 'cv-btn ghost', onclick: () => download('mixingtech-layouts.json', JSON.stringify({ app: 'MixingTech', kind: 'layouts', current: Layout.get(), profiles: Layout.profiles() }, null, 1)) }, 'Exportar arquivo'),
        el('button', { class: 'cv-btn ghost', onclick: () => pickFile((t) => {
          try {
            const d = JSON.parse(t);
            if (!d || d.kind !== 'layouts') throw new Error();
            for (const p of d.profiles || []) if (p && p.name && p.layout) { cfg = normalize(p.layout); Layout.set(cfg); Layout.saveProfile(p.name); }
            if (d.current) { cfg = normalize(d.current); apply(); }
            drawList(); toast('Layouts importados');
          } catch (_) { toast('Arquivo de layout inválido'); }
        }) }, 'Importar arquivo'),
      ]),
    ];
  };

  const close = () => ov.remove();
  const sheet = el('div', { class: 'cv-sheet lay-sheet' }, [
    el('div', { class: 'cv-head' }, [el('b', {}, 'Layout da mesa'), el('button', { class: 'cv-x', 'aria-label': 'Fechar', onclick: close }, '✕')]),
    el('div', { class: 'lay-tabs' }, [['layers', 'CAMADAS'], ['strip', 'TIRA'], ['save', 'SALVAR']].map(([k, t]) => (tabs[k] = el('button', { class: 'dtab', onclick: () => show(k) }, t)))),
    body,
  ]);
  const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) close(); } }, [sheet]);
  document.body.append(ov);
  show('layers');
}
