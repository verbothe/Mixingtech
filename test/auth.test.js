'use strict';
// Conta local do operador (webapp/js/auth.js é ESM; importamos como data-URL).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(
  fs.readFileSync(path.join(__dirname, '../webapp/js/auth.js'), 'utf8')));

test('sha256 bate com os vetores oficiais', async () => {
  const { sha256 } = await load();
  assert.strictEqual(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.strictEqual(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.strictEqual(sha256('a'.repeat(1000)), '41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
  const nodeSha = (s) => require('node:crypto').createHash('sha256').update(s, 'utf8').digest('hex');
  for (const s of ['ação', 'Louvor 🎶', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64)]) assert.strictEqual(sha256(s), nodeSha(s), s);
});

test('criar conta, entrar, sair, esquecer', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { Auth } = await load();
  assert.strictEqual(Auth.session(), null);
  Auth.create('Ana', ' Ana@Igreja.com ', 'segredo1');
  assert.deepStrictEqual(Auth.session(), { name: 'Ana', email: 'ana@igreja.com' });
  assert.ok(!JSON.stringify([...mem.values()]).includes('segredo1'), 'senha não pode ficar salva');
  Auth.logout();
  assert.strictEqual(Auth.session(), null);
  assert.strictEqual(Auth.login('ana@igreja.com', 'errada'), false);
  assert.strictEqual(Auth.login('ANA@igreja.com', 'segredo1'), true);
  assert.ok(Auth.session());
  Auth.forget();
  assert.strictEqual(Auth.account(), null);
});

test('volta do login Google/Apple abre a sessão', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { Auth } = await load();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const tok = `${b64({ alg: 'HS256' })}.${b64({ email: 'Zé@Igreja.com', user_metadata: { full_name: 'José Ação' }, app_metadata: { provider: 'google' } })}.sig`;
  assert.strictEqual(Auth.finishOAuth(''), null);
  assert.strictEqual(Auth.finishOAuth('#x=1'), null);
  assert.deepStrictEqual(Auth.finishOAuth('#error=access_denied&error_description=Cancelado'), { error: 'Cancelado' });
  assert.ok(Auth.finishOAuth(`#access_token=${tok}&token_type=bearer`).ok);
  assert.deepStrictEqual(Auth.session(), { name: 'José Ação', email: 'zé@igreja.com' });
  assert.ok(Auth.finishOAuth('#access_token=lixo').error);
});
