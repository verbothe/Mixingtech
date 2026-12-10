// model.js — topologia e estado padrão da mesa (perfil XR18), para o navegador.
// Espelha shared/model.js (lado Node). Mantido simples e sem dependências.

export const CHANNELS = 16;
export const BUSES = 6;

export const pad2 = (n) => String(n).padStart(2, '0');

/** Mapa padrão { address: { type, value } }. */
export function defaultState() {
  const s = {};
  const set = (a, type, value) => { s[a] = { type, value }; };

  for (let c = 1; c <= CHANNELS; c++) {
    const ch = `/ch/${pad2(c)}`;
    set(`${ch}/mix/fader`, 'f', 0.75);
    set(`${ch}/mix/on`, 'i', 1);
    set(`${ch}/mix/pan`, 'f', 0.5);
    set(`${ch}/config/name`, 's', `Canal ${c}`);
    set(`${ch}/config/color`, 'i', (c % 15) + 1);
    set(`${ch}/preamp/hpon`, 'i', 0);
    set(`${ch}/preamp/hpf`, 'f', 0.0);
    set(`${ch}/eq/on`, 'i', 1);
    for (let b = 1; b <= 4; b++) {
      set(`${ch}/eq/${b}/type`, 'i', 3);
      set(`${ch}/eq/${b}/f`, 'f', [0.12, 0.38, 0.62, 0.88][b - 1]);
      set(`${ch}/eq/${b}/g`, 'f', 0.5);
      set(`${ch}/eq/${b}/q`, 'f', 0.5);
    }
    set(`${ch}/gate/on`, 'i', 0);
    set(`${ch}/gate/thr`, 'f', 0.3);
    set(`${ch}/gate/range`, 'f', 0.5);
    set(`${ch}/dyn/on`, 'i', 0);
    set(`${ch}/dyn/thr`, 'f', 0.6);
    set(`${ch}/dyn/ratio`, 'i', 3);
    for (let bus = 1; bus <= BUSES; bus++) {
      set(`${ch}/mix/${pad2(bus)}/level`, 'f', 0.4);
      set(`${ch}/mix/${pad2(bus)}/on`, 'i', 1);
    }
  }

  for (let bus = 1; bus <= BUSES; bus++) {
    const b = `/bus/${pad2(bus)}`;
    set(`${b}/mix/fader`, 'f', 0.75);
    set(`${b}/mix/on`, 'i', 1);
    set(`${b}/config/name`, 's', `Monitor ${bus}`);
    set(`${b}/config/color`, 'i', (bus % 15) + 1);
  }

  set('/lr/mix/fader', 'f', 0.75);
  set('/lr/mix/on', 'i', 1);
  set('/lr/config/name', 's', 'Main LR');
  return s;
}

/** Nomes "bonitos" de exemplo para a demo (modo offline). */
export const DEMO_NAMES = [
  'Bumbo', 'Caixa', 'Tom 1', 'Tom 2', 'Chimbal', 'Overhead', 'Baixo', 'Guitarra',
  'Violão', 'Teclado', 'Voz Lead', 'Voz 2', 'Coro', 'Sax', 'Playback', 'Click',
];
