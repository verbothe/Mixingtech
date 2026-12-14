// auth.js — conta do OPERADOR guardada só neste aparelho (funciona sem internet).
// O músico nunca precisa de conta. A senha nunca é salva: só um hash com sal.
// SHA-256 em JS puro porque crypto.subtle não existe em http:// na rede local.

export function sha256(str) {
  const K = [], H = [];
  for (let c = 2, n = 0; n < 64; c++) {
    let prime = true;
    for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (n < 8) H[n] = (Math.pow(c, 1 / 2) * 2 ** 32) | 0;
    K[n++] = (Math.pow(c, 1 / 3) * 2 ** 32) | 0;
  }
  const bytes = new TextEncoder().encode(str);
  const l = bytes.length;
  const words = new Uint32Array(((l + 9 + 63) >> 6) << 4);
  for (let i = 0; i < l; i++) words[i >> 2] |= bytes[i] << ((3 - (i & 3)) * 8);
  words[l >> 2] |= 0x80 << ((3 - (l & 3)) * 8);
  words[words.length - 1] = l * 8;
  words[words.length - 2] = Math.floor((l * 8) / 2 ** 32);
  const r = (x, n) => (x >>> n) | (x << (32 - n));
  const w = new Uint32Array(64);
  const h = H.slice();
  for (let j = 0; j < words.length; j += 16) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = words[j + i];
      else {
        const a = w[i - 15], b = w[i - 2];
        w[i] = w[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + w[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10));
      }
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = k + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i];
      const t2 = (r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, k].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

// várias voltas deixam adivinhar senha por força bruta bem mais lento
export function hashPw(pw, salt) {
  let h = sha256(salt + ':' + pw);
  for (let i = 0; i < 2000; i++) h = sha256(h + salt);
  return h;
}

const KA = 'mt.op.account', KS = 'mt.op.session';
const CLOUD_KEYS = ['mt.op.cloud', 'mt.cloud.admin', 'mt.cloud.room', 'mt.cloud.localAt', 'mt.cloud.banned']; // ver cloud.js
// Login com Google passa pelo Supabase Auth (precisa de internet só nessa hora).
export const OAUTH_BASE = 'https://etbcvjcekcgcrabxmqkt.supabase.co';
const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
const norm = (e) => String(e || '').trim().toLowerCase();
function newSalt() {
  const a = new Uint8Array(16); crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const Auth = {
  /** Conta salva neste aparelho (sem o hash), ou null. */
  account() { const a = get(KA); return a ? { name: a.name, email: a.email } : null; },
  /** Conta com sessão aberta, ou null. */
  session() { return get(KS) ? this.account() : null; },
  create(name, email, pw) {
    const salt = newSalt();
    set(KA, { name: String(name).trim(), email: norm(email), salt, hash: hashPw(pw, salt) });
    set(KS, 1);
  },
  login(email, pw) {
    const a = get(KA);
    const ok = !!a && a.email === norm(email) && a.hash === hashPw(pw, a.salt);
    if (ok) set(KS, 1);
    return ok;
  },
  logout() { set(KS, null); CLOUD_KEYS.forEach((k) => set(k, null)); },
  /** Abre o login do Google; a volta cai em finishOAuth(location.hash). */
  startOAuth(provider) {
    const back = location.origin + location.pathname;
    location.assign(`${OAUTH_BASE}/auth/v1/authorize?provider=${provider}&redirect_to=${encodeURIComponent(back)}`);
  },
  /** Lê a volta do login do Google. null = não é volta de login; {error} = falhou; {ok} = entrou. */
  finishOAuth(hash) {
    const q = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    if (q.get('error')) {
      const why = q.get('error_description') || q.get('error');
      return { error: /banned/i.test(why) ? 'Seu acesso foi bloqueado pelo administrador.' : why };
    }
    const tok = q.get('access_token'); if (!tok) return null;
    try {
      // a assinatura não é conferida aqui: isto só libera o modo operador deste aparelho (como a conta local).
      // Os dados na nuvem ficam protegidos porque o Supabase confere o token em cada pedido (RLS).
      const b64 = tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0))));
      const md = p.user_metadata || {};
      const email = norm(p.email || md.email);
      if (!email) return { error: 'Não recebemos o seu e-mail.' };
      set(KA, { name: String(md.full_name || md.name || email.split('@')[0]).trim(), email, provider: (p.app_metadata || {}).provider || 'oauth' });
      set(KS, 1);
      // tokens para guardar a cópia das cenas/mixes na conta (cloud.js); o Supabase confere a assinatura
      set('mt.op.cloud', { at: tok, rt: q.get('refresh_token'), exp: Number(q.get('expires_at')) || Date.now() / 1000 + Number(q.get('expires_in') || 3600), sub: p.sub });
      return { ok: true };
    } catch (_) { return { error: 'Não deu para concluir o login.' }; }
  },
  /** "Esqueci a senha": sem internet não há e-mail; apaga a conta deste aparelho. */
  forget() { set(KS, null); set(KA, null); CLOUD_KEYS.forEach((k) => set(k, null)); },
};
