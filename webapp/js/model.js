// model.js — topologia e estado padrão da mesa (perfil XR18), para o navegador.
// Espelha shared/model.js (lado Node). Endereços e tipos conforme o protocolo
// OSC do Behringer X-Air (compatível com a biblioteca xair-api).

export const CHANNELS = 16;
export const BUSES = 6;
export const FX = 4;
export const DCAS = 4;

export const pad2 = (n) => String(n).padStart(2, '0');

/** Mapa padrão { address: { type, value } }. */
export function defaultState() {
  const s = {};
  const set = (a, type, value) => { s[a] = { type, value }; };

  for (let c = 1; c <= CHANNELS; c++) {
    const ch = `/ch/${pad2(c)}`;
    // mix
    set(`${ch}/mix/fader`, 'f', 0.75);
    set(`${ch}/mix/on`, 'i', 1);
    set(`${ch}/mix/pan`, 'f', 0.5);
    set(`${ch}/mix/lr`, 'i', 1);
    // config
    set(`${ch}/config/name`, 's', `Canal ${c}`);
    set(`${ch}/config/color`, 'i', (c % 15) + 1);
    set(`${ch}/config/icon`, 'i', 1); // 1..74 (lista de ícones da mesa)
    set(`${ch}/config/insrc`, 'i', c - 1);
    // head-amp (ganho/phantom ficam em /headamp no X-Air)
    set(`/headamp/${pad2(c)}/gain`, 'f', 0.3);
    set(`/headamp/${pad2(c)}/phantom`, 'i', 0);
    // pré-amp (low-cut / fase)
    set(`${ch}/preamp/invert`, 'i', 0);
    set(`${ch}/preamp/hpon`, 'i', 0);
    set(`${ch}/preamp/hpf`, 'f', 0.0);
    // EQ 4 bandas
    set(`${ch}/eq/on`, 'i', 1);
    set(`${ch}/eq/mode`, 'i', 0);
    for (let b = 1; b <= 4; b++) {
      set(`${ch}/eq/${b}/type`, 'i', 2);
      set(`${ch}/eq/${b}/f`, 'f', [0.12, 0.38, 0.62, 0.88][b - 1]);
      set(`${ch}/eq/${b}/g`, 'f', 0.5);
      set(`${ch}/eq/${b}/q`, 'f', 0.5);
    }
    // Gate
    set(`${ch}/gate/on`, 'i', 0);
    set(`${ch}/gate/mode`, 'i', 3);
    set(`${ch}/gate/thr`, 'f', 0.35);
    set(`${ch}/gate/range`, 'f', 0.6);
    set(`${ch}/gate/attack`, 'f', 0.1);
    set(`${ch}/gate/hold`, 'f', 0.5);
    set(`${ch}/gate/release`, 'f', 0.5);
    // Gate — sidechain / key filter
    set(`${ch}/gate/keysrc`, 'i', 0);        // 0 = próprio sinal (SELF)
    set(`${ch}/gate/filter/on`, 'i', 0);
    set(`${ch}/gate/filter/type`, 'i', 2);
    set(`${ch}/gate/filter/f`, 'f', 0.5);
    // Compressor / dinâmica
    set(`${ch}/dyn/on`, 'i', 0);
    set(`${ch}/dyn/mode`, 'i', 0);
    set(`${ch}/dyn/det`, 'i', 0);
    set(`${ch}/dyn/env`, 'i', 0);
    set(`${ch}/dyn/auto`, 'i', 0);
    set(`${ch}/dyn/thr`, 'f', 0.5);
    set(`${ch}/dyn/ratio`, 'i', 3);
    set(`${ch}/dyn/knee`, 'f', 0.4);
    set(`${ch}/dyn/mgain`, 'f', 0.0);
    set(`${ch}/dyn/attack`, 'f', 0.2);
    set(`${ch}/dyn/hold`, 'f', 0.5);
    set(`${ch}/dyn/release`, 'f', 0.4);
    set(`${ch}/dyn/mix`, 'f', 1.0);
    // Compressor — sidechain / key filter
    set(`${ch}/dyn/keysrc`, 'i', 0);
    set(`${ch}/dyn/filter/on`, 'i', 0);
    set(`${ch}/dyn/filter/type`, 'i', 2);
    set(`${ch}/dyn/filter/f`, 'f', 0.5);
    // Sends: 01..06 buses, 07..10 FX
    for (let n = 1; n <= BUSES + FX; n++) {
      set(`${ch}/mix/${pad2(n)}/level`, 'f', n <= BUSES ? 0.4 : 0.3);
      set(`${ch}/mix/${pad2(n)}/on`, 'i', 1);
      set(`${ch}/mix/${pad2(n)}/tap`, 'i', 4); // 4 = POST (padrão)
    }
    // Pertencimento a grupos (bitmask de 4 bits: bit0=1 .. bit3=4)
    set(`${ch}/grp/dca`, 'i', 0);   // em quais DCAs este canal está
    set(`${ch}/grp/mute`, 'i', 0);  // em quais Mute Groups este canal está
    set(`${ch}/insert/on`, 'i', 0);     // insert de efeito no canal
    set(`${ch}/insert/sel`, 'i', 0);    // 0 = nenhum, 1..4 = FX1..FX4
  }

  // Buses (monitores)
  for (let bus = 1; bus <= BUSES; bus++) {
    const b = `/bus/${bus}`; // X-Air: /bus/1 (sem zero à esquerda)
    set(`${b}/mix/fader`, 'f', 0.75);
    set(`${b}/mix/on`, 'i', 1);
    set(`${b}/config/name`, 's', `Monitor ${bus}`);
    set(`${b}/config/color`, 'i', (bus % 15) + 1);
    // processamento do auxiliar: EQ de 6 bandas, compressor e insert (como na X-Air)
    set(`${b}/eq/on`, 'i', 1);
    for (let k = 1; k <= 6; k++) {
      set(`${b}/eq/${k}/type`, 'i', 2);
      set(`${b}/eq/${k}/f`, 'f', [0.08, 0.26, 0.44, 0.62, 0.80, 0.95][k - 1]);
      set(`${b}/eq/${k}/g`, 'f', 0.5);
      set(`${b}/eq/${k}/q`, 'f', 0.5);
    }
    for (const [k, t, v] of [['on', 'i', 0], ['det', 'i', 0], ['env', 'i', 0], ['auto', 'i', 0], ['thr', 'f', 0.6], ['ratio', 'i', 3],
      ['knee', 'f', 0.4], ['mgain', 'f', 0], ['attack', 'f', 0.2], ['release', 'f', 0.4], ['mix', 'f', 1]]) set(`${b}/dyn/${k}`, t, v);
    set(`${b}/insert/on`, 'i', 0);
    set(`${b}/insert/sel`, 'i', 0);
  }

  // FX sends (masters dos efeitos)
  for (let f = 1; f <= FX; f++) {
    const fx = `/fxsend/${f}`; // X-Air: /fxsend/1
    set(`${fx}/mix/fader`, 'f', 0.6);
    set(`${fx}/mix/on`, 'i', 1);
    set(`${fx}/config/name`, 's', ['Hall', 'Room', 'Delay', 'Chorus'][f - 1] || `FX ${f}`);
    // efeito: tipo + parâmetros (/fx/N/par/01..) e o retorno (/rtn/N) com EQ de 4 bandas
    set(`/fx/${f}/type`, 'i', [0, 3, 10, 13][f - 1] || 0); // Hall, Room, Stereo Delay, Stereo Chorus
    for (let p = 1; p <= 12; p++) set(`/fx/${f}/par/${pad2(p)}`, 'f', 0.5);
    const r = `/rtn/${f}`;
    set(`${r}/mix/fader`, 'f', 0.75);
    set(`${r}/mix/on`, 'i', 1);
    set(`${r}/eq/on`, 'i', 1);
    for (let k = 1; k <= 4; k++) {
      set(`${r}/eq/${k}/type`, 'i', 2);
      set(`${r}/eq/${k}/f`, 'f', [0.2, 0.45, 0.65, 0.85][k - 1]);
      set(`${r}/eq/${k}/g`, 'f', 0.5);
      set(`${r}/eq/${k}/q`, 'f', 0.5);
    }
  }

  // DCA
  for (let d = 1; d <= DCAS; d++) {
    set(`/dca/${d}/on`, 'i', 1);
    set(`/dca/${d}/fader`, 'f', 0.75);
    set(`/dca/${d}/config/name`, 's', ['Bateria', 'Banda', 'Vozes', 'Efeitos'][d - 1] || `DCA ${d}`);
    set(`/dca/${d}/config/color`, 'i', (d % 15) + 1);
  }

  // Main LR
  set('/lr/mix/fader', 'f', 0.75);
  set('/lr/mix/on', 'i', 1);
  set('/lr/config/name', 's', 'Main LR');
  set('/lr/mix/mono', 'i', 0);
  // EQ do master: 6 bandas (igual ao main LR do X-Air)
  set('/lr/eq/on', 'i', 1);
  for (let b = 1; b <= 6; b++) {
    set(`/lr/eq/${b}/type`, 'i', 2);
    set(`/lr/eq/${b}/f`, 'f', [0.08, 0.26, 0.44, 0.62, 0.80, 0.95][b - 1]);
    set(`/lr/eq/${b}/g`, 'f', 0.5);
    set(`/lr/eq/${b}/q`, 'f', 0.5);
  }
  // Compressor do master
  set('/lr/dyn/on', 'i', 0);
  set('/lr/dyn/det', 'i', 0);
  set('/lr/dyn/env', 'i', 0);
  set('/lr/dyn/auto', 'i', 0);
  set('/lr/dyn/thr', 'f', 0.6);
  set('/lr/dyn/ratio', 'i', 3);
  set('/lr/dyn/knee', 'f', 0.4);
  set('/lr/dyn/mgain', 'f', 0.0);
  set('/lr/dyn/attack', 'f', 0.2);
  set('/lr/dyn/release', 'f', 0.4);
  set('/lr/dyn/mix', 'f', 1.0);

  // Mute Groups (4 masters): /config/mute/N — 1 = grupo ativo (silenciando)
  for (let g = 1; g <= 4; g++) set(`/config/mute/${g}`, 'i', 0);

  // Config / links
  for (let i = 1; i < CHANNELS; i += 2) set(`/config/chlink/${i}-${i + 1}`, 'i', 0);
  for (let i = 1; i < BUSES; i += 2) set(`/config/buslink/${i}-${i + 1}`, 'i', 0);
  set('/config/linkcfg/eq', 'i', 0);
  set('/config/linkcfg/dyn', 'i', 0);
  set('/config/linkcfg/fdrmute', 'i', 0);

  // Solo / monitor
  set('/config/solo/level', 'f', 0.75);
  set('/config/solo/source', 'i', 0);
  set('/config/solo/dim', 'i', 0);
  set('/config/solo/mono', 'i', 0);

  return s;
}

/** Nomes "bonitos" de exemplo para a demo (modo offline). */
export const DEMO_NAMES = [
  'Bumbo', 'Caixa', 'Tom 1', 'Tom 2', 'Chimbal', 'Overhead', 'Baixo', 'Guitarra',
  'Violão', 'Teclado', 'Voz Lead', 'Voz 2', 'Coro', 'Sax', 'Playback', 'Click',
];
