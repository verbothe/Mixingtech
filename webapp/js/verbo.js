// verbo.js — cronograma do culto vindo do VerboService (só leitura).
// Usa a chave pública (anon) que o próprio VerboService publica; as tabelas
// cultos/itens/live_state têm leitura pública. Sem internet: usa a última cópia.

const BASE = 'https://lnbunuppttmcrqhxalpp.supabase.co/rest/v1/';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxuYnVudXBwdHRtY3JxaHhhbHBwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIyNjI4NDAsImV4cCI6MjEwNzgzODg0MH0.RXTVze45uxDJBn8j9KcuKrgDtPB72nbSGIxanb3bCi8';
const CACHE = 'mt.verbo';

const p2 = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const startMs = (c) => new Date(`${c.data}T${String(c.hora_inicio).slice(0, 5)}:00`).getTime();
export const hm = (ms) => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };

/** Mesmo critério do VerboService: o culto que começou há menos de 4 h, senão o próximo. */
export function pickCulto(cultos, now) {
  const l = cultos.map((c) => ({ c, t: startMs(c) })).sort((a, b) => a.t - b.t);
  const em = l.filter((x) => x.t <= now && now - x.t < 4 * 3600e3).pop();
  return (em || l.find((x) => x.t > now) || {}).c || null;
}

async function get(path) {
  const r = await fetch(BASE + path, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY }, cache: 'no-store' });
  if (!r.ok) throw new Error('VerboService ' + r.status);
  return r.json();
}

/** Busca o culto de hoje/próximo com a programação e o estado ao vivo. */
export async function fetchCronograma(now = new Date()) {
  try {
    const cultos = await get(`cultos?select=id,nome,data,hora_inicio&data=gte.${ymd(now)}&order=data,hora_inicio&limit=12`);
    const culto = pickCulto(cultos, now.getTime());
    let data = null;
    if (culto) {
      const id = encodeURIComponent(culto.id);
      const [itens, live] = await Promise.all([
        get(`itens?select=id,ordem,nome,minutos,tipo&culto_id=eq.${id}&order=ordem`),
        get(`live_state?select=idx,t0&culto_id=eq.${id}`),
      ]);
      data = { culto, itens: itens.filter((x) => x.tipo !== 'header'), live: live[0] || null };
    }
    try { localStorage.setItem(CACHE, JSON.stringify(data)); } catch (_) {}
    return data;
  } catch (_) {
    try { return JSON.parse(localStorage.getItem(CACHE)); } catch (e) { return null; }
  }
}
export function cachedCronograma() { try { return JSON.parse(localStorage.getItem(CACHE)); } catch (_) { return null; } }

/** O que mostrar agora: item atual (com tempo), o próximo e a lista com horários. */
export function cronView(data, now) {
  if (!data || !data.culto) return null;
  const { culto, itens, live } = data;
  if (now - startMs(culto) > 6 * 3600e3) return null; // cópia velha (sem internet): culto já passou
  const t0 = live && live.t0 ? new Date(live.t0).getTime() : null;
  const idx = live ? Math.max(0, Math.min(itens.length - 1, live.idx || 0)) : 0;
  const ao = !!t0 && now - startMs(culto) > -3600e3; // ao vivo: o operador do VerboService deu início
  // horário previsto de cada item: a partir do início do culto, ou do item atual se já está rodando
  let t = startMs(culto);
  const lista = itens.map((it, i) => {
    if (ao && i === idx) t = t0;
    const ini = t; t += Number(it.minutos || 0) * 60e3;
    return { nome: it.nome, minutos: Number(it.minutos || 0), ini, atual: ao && i === idx, feito: ao && i < idx };
  });
  if (ao && lista[idx]) { // o que vem depois do atual começa quando ele acabar (ou agora, se estourou)
    let s = Math.max(now, lista[idx].ini + lista[idx].minutos * 60e3);
    for (let i = idx + 1; i < lista.length; i++) { lista[i].ini = s; s += lista[i].minutos * 60e3; }
  }
  const at = ao ? lista[idx] : null;
  const dur = at ? at.minutos * 60 : 0, el = at ? (now - t0) / 1000 : 0;
  const prox = ao ? lista[idx + 1] : lista[0];
  const dia = culto.data === ymd(new Date(now)) ? 'Hoje' : culto.data.split('-').reverse().slice(0, 2).join('/');
  return {
    nome: culto.nome, quando: `${dia} · ${String(culto.hora_inicio).slice(0, 5)}`, aoVivo: ao,
    atual: at && { nome: at.nome, decorrido: el, restante: dur - el, frac: dur ? Math.min(1, el / dur) : 1 },
    proximo: prox ? { nome: prox.nome, hora: hm(prox.ini) } : null,
    lista,
  };
}

/** 125 → "02:05"; negativo → "-00:30" (estourou o tempo). */
export const mmss = (s) => { const a = Math.abs(Math.round(s)); return (s < 0 ? '-' : '') + `${p2(Math.floor(a / 60))}:${p2(a % 60)}`; };
