// presets.js — "presets de fábrica" por instrumento (EQ, low cut, gate e
// compressor). Aplicar um preset envia os valores por OSC e atualiza a tela
// na hora. Ponto de partida — o operador ajusta fino depois.

import { defaultState, pad2 } from './model.js';

const TYPE = (() => { const m = {}; const s = defaultState(); for (const a of Object.keys(s)) m[a] = s[a].type; return m; })();

// Conversões para o domínio 0..1 que o app usa
const gdb = (db) => Math.max(0, Math.min(1, 0.5 + db / 30));        // ganho EQ (dB) -> 0..1
const fhz = (hz) => Math.max(0, Math.min(1, Math.log(hz / 20) / Math.log(1000))); // 20..20k log
const qv = (Q) => Math.max(0, Math.min(1, Math.log(Q / 10) / Math.log(0.03)));    // Q -> 0..1

// Atalho para montar bandas: [Hz, dB, Q]; dB=0 => banda "neutra"
const B = (hz, db, Q = 1.4) => ({ f: fhz(hz), g: gdb(db), q: qv(Q) });

/* Cada preset: low cut (hp), 4 bandas de EQ, gate e comp (opcionais).
   gate:  { thr, range, atk, hold, rel, mode }  valores 0..1 (mode: 3=GATE)
   comp:  { thr, ratio(idx), atk, rel, det(0=PEAK,1=RMS), knee(0..1) } */
export const PRESETS = [
  { name: 'Bumbo', icon: '🥁', grp: 'Bateria',
    bands: [B(60, 3), B(400, -4), B(3000, 3), B(8000, 1)],
    gate: { thr: 0.42, range: 0.75, atk: 0.05, hold: 0.3, rel: 0.4, mode: 3 },
    comp: { thr: 0.45, ratio: 4, atk: 0.15, rel: 0.4, det: 0, knee: 0.2 } },
  { name: 'Caixa', icon: '🥁', grp: 'Bateria', hp: 80,
    bands: [B(200, 2), B(500, -2), B(3000, 2), B(6000, 3)],
    gate: { thr: 0.4, range: 0.7, atk: 0.05, hold: 0.25, rel: 0.4, mode: 3 },
    comp: { thr: 0.45, ratio: 5, atk: 0.2, rel: 0.35, det: 0, knee: 0.3 } },
  { name: 'Tom', icon: '🥁', grp: 'Bateria', hp: 80,
    bands: [B(120, 2), B(400, -3), B(3000, 2), B(7000, 1)],
    gate: { thr: 0.45, range: 0.8, atk: 0.05, hold: 0.3, rel: 0.45, mode: 3 } },
  { name: 'Overhead / Chimbal', icon: '🥁', grp: 'Bateria', hp: 300,
    bands: [B(200, 0), B(500, -2), B(3000, 1), B(10000, 3)],
    comp: { thr: 0.6, ratio: 3, atk: 0.3, rel: 0.4, det: 1, knee: 0.6 } },
  { name: 'Baixo', icon: '🎸', grp: 'Banda',
    bands: [B(80, 2), B(250, -2), B(800, 1), B(2500, 2)],
    comp: { thr: 0.4, ratio: 5, atk: 0.2, rel: 0.4, det: 1, knee: 0.4 } },
  { name: 'Guitarra', icon: '🎸', grp: 'Banda', hp: 90,
    bands: [B(120, -1), B(500, 1), B(2000, 2), B(5000, 1)],
    comp: { thr: 0.55, ratio: 3, atk: 0.25, rel: 0.4, det: 1, knee: 0.5 } },
  { name: 'Violão', icon: '🎸', grp: 'Banda', hp: 100,
    bands: [B(120, -2), B(300, -1), B(3000, 2), B(8000, 2)],
    comp: { thr: 0.55, ratio: 3, atk: 0.3, rel: 0.4, det: 1, knee: 0.6 } },
  { name: 'Teclado', icon: '🎹', grp: 'Banda', hp: 80,
    bands: [B(150, -1), B(400, 0), B(2500, 1), B(9000, 1)],
    comp: { thr: 0.6, ratio: 3, atk: 0.3, rel: 0.4, det: 1, knee: 0.6 } },
  { name: 'Voz Lead', icon: '🎤', grp: 'Vozes', hp: 110,
    bands: [B(200, -1), B(500, -1), B(3000, 2), B(10000, 3)],
    comp: { thr: 0.4, ratio: 4, atk: 0.25, rel: 0.4, det: 1, knee: 0.8 } },
  { name: 'Backing Vocal', icon: '🎤', grp: 'Vozes', hp: 120,
    bands: [B(250, -1), B(600, -2), B(3000, 1), B(9000, 1)],
    comp: { thr: 0.45, ratio: 4, atk: 0.25, rel: 0.4, det: 1, knee: 0.8 } },
  { name: 'Coro', icon: '🎤', grp: 'Vozes', hp: 120,
    bands: [B(250, -1), B(500, -1), B(3000, 1), B(10000, 2)],
    comp: { thr: 0.5, ratio: 3, atk: 0.3, rel: 0.4, det: 1, knee: 0.7 } },
  { name: 'Sax / Sopro', icon: '🎷', grp: 'Banda', hp: 120,
    bands: [B(200, -1), B(500, 0), B(2000, 1), B(8000, 2)],
    comp: { thr: 0.5, ratio: 3, atk: 0.3, rel: 0.4, det: 1, knee: 0.6 } },
  { name: 'Playback', icon: '🎵', grp: 'Fontes',
    bands: [B(80, 0), B(400, 0), B(3000, 0), B(10000, 1)],
    comp: { thr: 0.65, ratio: 3, atk: 0.3, rel: 0.4, det: 1, knee: 0.6 } },
  { name: 'Pregação (fala)', icon: '🗣️', grp: 'Vozes', hp: 120,
    bands: [B(200, -1), B(400, -2), B(3000, 3), B(8000, 2)],
    comp: { thr: 0.35, ratio: 6, atk: 0.2, rel: 0.45, det: 1, knee: 0.8 } },
];

/** Aplica um preset ao canal `ch`. Envia por OSC e aplica na tela (otimista). */
export function applyPreset(preset, ch, source, state) {
  const prefix = `/ch/${pad2(ch)}`;
  const out = []; // [suffix, value]
  // Low cut
  out.push(['/preamp/hpon', preset.hp ? 1 : 0]);
  if (preset.hp) out.push(['/preamp/hpf', fhz(preset.hp)]);
  // EQ
  out.push(['/eq/on', 1]);
  (preset.bands || []).forEach((b, i) => {
    out.push([`/eq/${i + 1}/f`, b.f], [`/eq/${i + 1}/g`, b.g], [`/eq/${i + 1}/q`, b.q]);
  });
  // Gate
  if (preset.gate) {
    const G = preset.gate;
    out.push(['/gate/on', 1]);
    if (G.mode != null) out.push(['/gate/mode', G.mode]);
    if (G.thr != null) out.push(['/gate/thr', G.thr]);
    if (G.range != null) out.push(['/gate/range', G.range]);
    if (G.atk != null) out.push(['/gate/attack', G.atk]);
    if (G.hold != null) out.push(['/gate/hold', G.hold]);
    if (G.rel != null) out.push(['/gate/release', G.rel]);
  } else {
    out.push(['/gate/on', 0]);
  }
  // Compressor
  if (preset.comp) {
    const C = preset.comp;
    out.push(['/dyn/on', 1]);
    if (C.thr != null) out.push(['/dyn/thr', C.thr]);
    if (C.ratio != null) out.push(['/dyn/ratio', C.ratio]);
    if (C.atk != null) out.push(['/dyn/attack', C.atk]);
    if (C.rel != null) out.push(['/dyn/release', C.rel]);
    if (C.det != null) out.push(['/dyn/det', C.det]);
    if (C.knee != null) out.push(['/dyn/knee', C.knee]);
  } else {
    out.push(['/dyn/on', 0]);
  }
  for (const [suf, v] of out) {
    const addr = prefix + suf;
    const t = TYPE[addr] || (Number.isInteger(v) ? 'i' : 'f');
    const arg = t === 'i' ? { i: Math.round(v) } : t === 's' ? { s: String(v) } : { f: Number(v) };
    source.send(addr, [arg]);
    state.applyOsc({ address: addr, args: [arg] });
  }
}
