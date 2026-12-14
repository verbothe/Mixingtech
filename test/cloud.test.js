'use strict';
// Cópia na conta: quem mudou por último ganha; token vencido é renovado.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = (f) => fs.readFileSync(path.join(__dirname, '../webapp/js', f), 'utf8');
const load = () => {
  const auth = 'data:text/javascript,' + encodeURIComponent(src('auth.js'));
  return import('data:text/javascript,' + encodeURIComponent(src('cloud.js')
    .replace("from './auth.js'", `from ${JSON.stringify(auth)}`).replace(/CLOUD_KEY = '[^']*'/, "CLOUD_KEY = 'pub'")));
};

test('sync: envia o local, puxa o mais novo, renova o token', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  let row = null; const calls = [];
  globalThis.fetch = async (url, o) => {
    calls.push(o.method + ' ' + url.split('.co')[1].split('?')[0] + ' ' + (o.headers.Authorization || ''));
    if (url.includes('/auth/v1/token')) return { ok: true, json: async () => ({ access_token: 'novo', refresh_token: 'r2', expires_in: 3600 }) };
    if (o.method === 'GET') return { ok: true, json: async () => (row ? [row] : []) };
    const b = JSON.parse(o.body); row = { data: b.data, updated_at: b.updated_at }; return { ok: true };
  };
  const { Cloud } = await load();
  assert.strictEqual(Cloud.on(), false, 'sem login Google, nada');
  localStorage.setItem('mt.op.cloud', JSON.stringify({ at: 'velho', rt: 'r1', exp: Date.now() / 1000 - 10, sub: 'u1' }));
  assert.strictEqual(await Cloud.sync(() => ({ scenes: [] }), () => {}), null, 'nada mudou e nuvem vazia');

  Cloud.touched({ musicians: { a: 1 } });
  assert.strictEqual(await Cloud.sync(() => ({ scenes: [{ name: 'Culto' }] }), () => {}), 'pushed');
  assert.deepStrictEqual(row.data, { scenes: [{ name: 'Culto' }], room: { musicians: { a: 1 } } });
  assert.ok(calls.some((c) => c.startsWith('POST /auth/v1/token')), 'renovou o token vencido');
  assert.ok(calls.some((c) => c === 'POST /rest/v1/mt_backup Bearer novo'), 'gravou com o token novo');

  // outro aparelho gravou depois: este puxa
  row = { data: { scenes: [{ name: 'Ensaio' }], room: { musicians: { b: 2 } } }, updated_at: new Date(Date.now() + 5000).toISOString() };
  let got = null;
  assert.strictEqual(await Cloud.sync(() => ({}), (d) => { got = d; }), 'pulled');
  assert.deepStrictEqual(got.scenes, [{ name: 'Ensaio' }]);
  assert.deepStrictEqual(Cloud.room(), { musicians: { b: 2 } });
  // logo em seguida: nada a fazer (não devolve à nuvem o que acabou de puxar)
  const n = calls.length;
  assert.strictEqual(await Cloud.sync(() => ({}), () => {}), null);
  assert.strictEqual(calls.length, n + 1, 'só leu');
  // sessão do Google acabou: para de sincronizar sem quebrar
  localStorage.setItem('mt.op.cloud', JSON.stringify({ at: 'x', rt: 'r', exp: 0, sub: 'u1' }));
  globalThis.fetch = async () => ({ ok: false, status: 400 });
  assert.strictEqual(await Cloud.sync(() => ({}), () => {}), null);
  assert.strictEqual(Cloud.on(), false);
});

test('conta bloqueada: o Supabase recusa renovar e o app fica sabendo', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { Cloud } = await load();
  localStorage.setItem('mt.op.cloud', JSON.stringify({ at: 'x', rt: 'r', exp: 0, sub: 'u1' }));
  globalThis.fetch = async () => ({ ok: false, status: 400, text: async () => '{"error_code":"user_banned","msg":"User is banned"}' });
  assert.strictEqual(await Cloud.blocked(), true);
  localStorage.setItem('mt.cloud.banned', 'false'); localStorage.setItem('mt.op.cloud', JSON.stringify({ at: 'ok', rt: 'r', exp: Date.now() / 1000 + 3600, sub: 'u1' }));
  globalThis.fetch = async (url) => ({ ok: true, json: async () => url.includes('mt_am_blocked') });
  assert.strictEqual(await Cloud.blocked(), true, 'pergunta ao Supabase com o token ainda válido');
  globalThis.fetch = async () => ({ ok: true, json: async () => false });
  assert.strictEqual(await Cloud.blocked(), false);
});
