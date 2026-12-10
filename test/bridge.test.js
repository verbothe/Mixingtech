'use strict';
// Teste de integração da cadeia AO VIVO: navegador(WS) -> ponte -> mesa(sim).
// Usa o WebSocket nativo do Node 22 (sem dependências).
const test = require('node:test');
const assert = require('node:assert');
const { Bridge } = require('../bridge/bridge');

const HTTP_PORT = 18099;

function waitMsg(ws, predicate, timeout = 1500) {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { ws.removeEventListener('message', onMsg); reject(new Error('timeout')); }, timeout);
    function onMsg(ev) {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (predicate(m)) { clearTimeout(to); ws.removeEventListener('message', onMsg); resolve(m); }
    }
    ws.addEventListener('message', onMsg);
  });
}

test('ponte (offline): WebSocket -> ponte -> simulador', async (t) => {
  if (typeof WebSocket === 'undefined') { t.skip('WebSocket nativo indisponível nesta versão do Node'); return; }

  const bridge = new Bridge({ port: HTTP_PORT, offline: true });
  await bridge.start();
  t.after(() => bridge.stop());

  const ws = new WebSocket(`ws://127.0.0.1:${HTTP_PORT}`);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  t.after(() => ws.close());

  // hello -> status
  ws.send(JSON.stringify({ t: 'hello' }));
  const status = await waitMsg(ws, (m) => m.t === 'status');
  assert.ok(status.offline, 'deve reportar modo offline');

  // consulta de fader -> deve voltar o valor atual (0.75 padrão)
  ws.send(JSON.stringify({ t: 'query', address: '/ch/01/mix/fader' }));
  const q = await waitMsg(ws, (m) => m.t === 'osc' && m.address === '/ch/01/mix/fader');
  const v0 = (q.args[0] && typeof q.args[0] === 'object') ? q.args[0].f : q.args[0];
  assert.ok(Math.abs(v0 - 0.75) < 1e-6);

  // escrita de fader -> eco de volta com o novo valor
  ws.send(JSON.stringify({ t: 'osc', address: '/ch/01/mix/fader', args: [{ f: 0.3 }] }));
  const echo = await waitMsg(ws, (m) => {
    if (m.t !== 'osc' || m.address !== '/ch/01/mix/fader') return false;
    const v = (m.args[0] && typeof m.args[0] === 'object') ? m.args[0].f : m.args[0];
    return Math.abs(v - 0.3) < 1e-6;
  });
  assert.ok(echo, 'deve ecoar o novo valor 0.3');

  // recebe meters sintéticos
  const meters = await waitMsg(ws, (m) => m.t === 'meters' && Array.isArray(m.values) && m.values.length > 0, 2000);
  assert.ok(meters.values.length >= 1);
});
