'use strict';
const test = require('node:test');
const assert = require('node:assert');
const dgram = require('dgram');
const osc = require('../shared/osc');
const { XAirSimulator } = require('../sim/sim');

const PORT = 19024; // porta de teste (não a 10024 padrão)

/** Cliente UDP de teste que envia uma mensagem e aguarda uma resposta. */
function rpc(client, address, args, matchAddress, timeout = 1000) {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { client.removeListener('message', onMsg); reject(new Error('timeout ' + address)); }, timeout);
    function onMsg(msg) {
      const p = osc.decode(msg);
      if (p.address === (matchAddress || address)) {
        clearTimeout(to); client.removeListener('message', onMsg); resolve(p);
      }
    }
    client.on('message', onMsg);
    client.send(osc.encode(address, args), PORT, '127.0.0.1');
  });
}

test('simulador: /xinfo, consulta, escrita e eco', async (t) => {
  const sim = new XAirSimulator({ port: PORT, host: '127.0.0.1' });
  await sim.start();
  const client = dgram.createSocket('udp4');
  await new Promise((r) => client.bind(0, '127.0.0.1', r));

  t.after(() => { client.close(); sim.stop(); });

  // 1) identidade
  const info = await rpc(client, '/xinfo', []);
  assert.strictEqual(info.args[2], 'XR18');

  // 2) consulta de fader (valor padrão 0.75)
  const q = await rpc(client, '/ch/01/mix/fader', []);
  assert.ok(Math.abs(q.args[0] - 0.75) < 1e-6);

  // 3) assina /xremote e escreve: deve ecoar de volta
  client.send(osc.encode('/xremote', []), PORT, '127.0.0.1');
  await new Promise((r) => setTimeout(r, 50));

  const echo = new Promise((resolve) => {
    function onMsg(msg) {
      const p = osc.decode(msg);
      if (p.address === '/ch/02/mix/fader') { client.removeListener('message', onMsg); resolve(p); }
    }
    client.on('message', onMsg);
  });
  client.send(osc.encode('/ch/02/mix/fader', [{ f: 0.2 }]), PORT, '127.0.0.1');
  const e = await echo;
  assert.ok(Math.abs(e.args[0] - 0.2) < 1e-6, 'eco deve trazer o novo valor');

  // 4) consulta confirma persistência
  const q2 = await rpc(client, '/ch/02/mix/fader', []);
  assert.ok(Math.abs(q2.args[0] - 0.2) < 1e-6);

  // 5) nome de canal (string)
  await rpc(client, '/ch/03/config/name', [{ s: 'Bateria' }], '/ch/03/config/name');
  const n = await rpc(client, '/ch/03/config/name', []);
  assert.strictEqual(n.args[0], 'Bateria');
});
