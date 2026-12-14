// scribble.js — nome, cor e ícone do canal (o "scribble strip" da mesa).
// Endereços X-Air: <prefixo>/config/name (até 12 letras), /config/color (0..15:
// 0-7 cores, 8-15 as mesmas invertidas) e /config/icon (1..74, a lista da mesa).
// Os desenhos dos ícones são nossos (emoji); só o número segue a mesa.

import { el, XAIR_COLORS, colorStyle } from './widgets.js';

export const ICONS = [
  ['Vazio', ''], ['Bumbo (trás)', '🥁'], ['Bumbo (frente)', '🥁'], ['Caixa (cima)', '🪘'], ['Caixa (baixo)', '🪘'],
  ['Tom alto', '🥁'], ['Tom médio', '🥁'], ['Surdo', '🥁'], ['Chimbal', '🔔'], ['Ride', '🔔'],
  ['Bateria', '🥁'], ['Cowbell', '🛎️'], ['Bongô', '🪘'], ['Conga', '🪘'], ['Pandeiro', '🪇'],
  ['Vibrafone', '🎼'], ['Baixo', '🎸'], ['Baixo acústico', '🎸'], ['Contrabaixo', '🎻'], ['Guitarra 1', '🎸'],
  ['Guitarra 2', '🎸'], ['Guitarra 3', '🎸'], ['Violão', '🎸'], ['Amp de baixo', '🔊'], ['Amp de guitarra', '🔊'],
  ['Caixa de amp', '🔊'], ['Piano', '🎹'], ['Órgão', '🎹'], ['Cravo', '🎹'], ['Teclado', '🎹'],
  ['Synth 1', '🎛️'], ['Synth 2', '🎛️'], ['Synth 3', '🎛️'], ['Keytar', '🎹'], ['Trompete', '🎺'],
  ['Trombone', '🎺'], ['Sax', '🎷'], ['Clarinete', '🎷'], ['Violino', '🎻'], ['Cello', '🎻'],
  ['Voz masculina', '🧑‍🎤'], ['Voz feminina', '👩‍🎤'], ['Coral', '👥'], ['Mão', '🤘'], ['Fala A', '🗣️'],
  ['Fala B', '🗣️'], ['Mic condensador', '🎙️'], ['Mic cond. L', '🎙️'], ['Mic cond. R', '🎙️'], ['Mic de mão', '🎤'],
  ['Mic sem fio', '🎤'], ['Mic de púlpito', '🎙️'], ['Headset', '🎧'], ['XLR', '🔌'], ['P10', '🔌'],
  ['P10 L', '🔌'], ['P10 R', '🔌'], ['RCA L', '🔌'], ['RCA R', '🔌'], ['Gravador', '📼'],
  ['FX', '✨'], ['Computador', '💻'], ['Retorno', '🔈'], ['Caixa L', '🔊'], ['Caixa R', '🔊'],
  ['Line array', '📢'], ['Caixa no pedestal', '🔊'], ['Rack', '🗄️'], ['Controles', '🎚️'], ['Fader', '🎚️'],
  ['Mix bus', '🎛️'], ['Matriz', '🔢'], ['Roteamento', '🔀'], ['Sorriso', '🙂'],
].map(([label, glyph], i) => ({ n: i + 1, label, glyph }));

export const iconGlyph = (n) => (ICONS[n - 1] || {}).glyph || '';

/** Janela de edição. what = { prefix, title, icon: bool, color: bool } */
export function openScribble({ state, source, prefix, title, icon = true, color = true, defName = '' }) {
  const set = (suf, arg) => { const a = prefix + suf; source.send(a, [arg]); state.applyOsc({ address: a, args: [arg] }); };
  const close = () => { ov.remove(); };
  const nameIn = el('input', { class: 'lay-in', maxlength: '12', value: state.get(prefix + '/config/name', defName), 'aria-label': 'Nome do canal' });
  const saveName = () => { const v = nameIn.value.trim().slice(0, 12); if (v !== state.get(prefix + '/config/name', defName)) set('/config/name', { s: v }); };
  nameIn.addEventListener('change', saveName);
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { saveName(); nameIn.blur(); } });

  const colors = el('div', { class: 'sc-colors' });
  const icons = el('div', { class: 'sc-icons' });
  const draw = () => {
    const c = state.get(prefix + '/config/color', 0), ic = state.get(prefix + '/config/icon', 1);
    colors.replaceChildren(...Array.from({ length: 16 }, (_, i) => {
      const b = el('button', { class: 'sc-col' + (i === c ? ' on' : ''), 'aria-label': XAIR_COLORS[i % 8].name + (i >= 8 ? ' invertido' : ''),
        onclick: () => { set('/config/color', { i }); draw(); } }, XAIR_COLORS[i % 8].name + (i >= 8 ? ' inv' : ''));
      Object.assign(b.style, colorStyle(i));
      return b;
    }));
    icons.replaceChildren(...ICONS.map((it) => el('button', { class: 'sc-ic' + (it.n === ic ? ' on' : ''), title: it.label, 'aria-label': it.label,
      onclick: () => { set('/config/icon', { i: it.n }); draw(); } }, [el('span', { class: 'g' }, it.glyph || '—'), el('small', {}, it.label)])));
  };
  draw();
  const sheet = el('div', { class: 'cv-sheet sc-sheet' }, [
    el('div', { class: 'cv-head' }, [el('b', {}, title), el('button', { class: 'cv-x', 'aria-label': 'Fechar', onclick: () => { saveName(); close(); } }, '✕')]),
    el('div', { class: 'cv-lbl' }, 'NOME (ATÉ 12 LETRAS)'), nameIn,
    color ? el('div', { class: 'cv-lbl' }, 'COR') : null, color ? colors : null,
    icon ? el('div', { class: 'cv-lbl' }, 'ÍCONE') : null, icon ? icons : null,
  ].filter(Boolean));
  const ov = el('div', { class: 'cv-overlay', onclick: (e) => { if (e.target === ov) { saveName(); close(); } } }, [sheet]);
  document.body.append(ov);
}

/** Liga "tocar e segurar" num elemento (sem disparar o clique normal depois). */
export function onLongPress(node, fn, ms = 550) {
  let t = null, x = 0, y = 0, fired = false;
  node.addEventListener('pointerdown', (e) => { fired = false; x = e.clientX; y = e.clientY; clearTimeout(t); t = setTimeout(() => { fired = true; fn(); }, ms); });
  node.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) clearTimeout(t); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(ev, () => clearTimeout(t));
  node.addEventListener('click', (e) => { if (fired) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; } }, true);
  node.addEventListener('contextmenu', (e) => e.preventDefault());
}
