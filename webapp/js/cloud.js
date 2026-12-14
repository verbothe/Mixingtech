// cloud.js — cópia das cenas e das mixes na conta Google do operador (Supabase).
// O app continua 100% local: a nuvem só guarda uma cópia e devolve num aparelho novo.
// Uma linha por conta (tabela mt_backup); quem garante que cada um só vê a sua é o RLS
// do Supabase, que confere o token. A chave abaixo é pública por natureza (publishable).

import { OAUTH_BASE as BASE } from './auth.js';

export const CLOUD_KEY = 'sb_publishable_27EwMw1Lz5lTXXLcAyt04Q_wD5wdnZm';
const KC = 'mt.op.cloud';       // tokens da conta Google
const KR = 'mt.cloud.room';     // última cópia de músicos + mixes vinda da Ponte
const KL = 'mt.cloud.localAt';  // quando os dados deste aparelho mudaram por último
const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

export const Cloud = {
  on() { return !!(CLOUD_KEY && get(KC) && navigator.onLine !== false); },
  room() { return get(KR); },
  /** Conta administradora? (o Supabase decide; aqui só guardamos a resposta para o menu) */
  isAdmin() { return !!get('mt.cloud.admin'); },
  async checkAdmin() { if (this.on()) { try { set('mt.cloud.admin', (await this.rpc('mt_is_admin')) === true); } catch (_) {} } },
  /** O administrador bloqueou esta conta? (true também quando o Supabase recusa renovar por bloqueio) */
  async blocked() {
    if (get('mt.cloud.banned')) return true;
    if (!this.on()) return false;
    try { return (await this.rpc('mt_am_blocked')) === true; } catch (_) { return !!get('mt.cloud.banned'); }
  },
  async rpc(fn, args) {
    const t = await this._token(); if (!t) throw new Error('sem conta');
    const r = await fetch(`${BASE}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args || {}), headers: { apikey: CLOUD_KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' } });
    if (!r.ok) throw new Error('nuvem ' + r.status);
    return r.json();
  },
  /** Algo mudou aqui (cena, mix): marca a hora para ganhar da cópia da nuvem. */
  touched(room) { if (room !== undefined) set(KR, room); set(KL, Date.now()); },

  async _token() {
    const c = get(KC); if (!c) return null;
    if (c.exp * 1000 - Date.now() > 60e3) return c.at;
    const r = await fetch(`${BASE}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST', headers: { apikey: CLOUD_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: c.rt }),
    });
    if (!r.ok) {
      if (r.status === 400 || r.status === 401 || r.status === 403) {
        set(KC, null); // sessão do Google acabou: entra de novo
        if (/banned/i.test(await Promise.resolve().then(() => r.text()).catch(() => ''))) set('mt.cloud.banned', true);
      }
      return null;
    }
    const j = await r.json();
    set(KC, { at: j.access_token, rt: j.refresh_token, exp: j.expires_at || Date.now() / 1000 + j.expires_in, sub: c.sub });
    return j.access_token;
  },
  async _req(method, body) {
    const t = await this._token(); if (!t) return null;
    const r = await fetch(`${BASE}/rest/v1/mt_backup?` + (method === 'GET' ? 'select=data,updated_at' : 'on_conflict=user_id'), {
      method, body: body && JSON.stringify(body),
      headers: { apikey: CLOUD_KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    });
    if (!r.ok) throw new Error('nuvem ' + r.status);
    return method === 'GET' ? (await r.json())[0] || null : true;
  },

  /**
   * Sincroniza: quem mudou por último ganha. local() devolve {scenes, customView};
   * apply(data) grava o que veio da nuvem. Devolve 'pulled' | 'pushed' | null.
   */
  async sync(local, apply) {
    if (!this.on() || !(await this._token())) return null; // sem conta Google válida: fica só local
    const remote = await this._req('GET');
    const rAt = remote ? Date.parse(remote.updated_at) : 0, lAt = get(KL) || 0;
    if (remote && rAt > lAt) { apply(remote.data || {}); set(KR, (remote.data || {}).room || null); set(KL, rAt); return 'pulled'; }
    if (remote ? rAt >= lAt : !lAt) return null; // já igual (ou nada para guardar ainda)
    const at = Date.now();
    await this._req('POST', { user_id: get(KC).sub, data: Object.assign(local(), { room: get(KR) }), updated_at: new Date(at).toISOString() });
    set(KL, at);
    return 'pushed';
  },
};
