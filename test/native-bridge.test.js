'use strict';
// Ponte do app Android (webapp/js/native-bridge.js) contra o simulador X-Air por UDP de verdade.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const dgram = require('node:dgram');
const osc = require('../shared/osc');
const { XAirSimulator } = require('../sim/sim');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '../webapp/js/native-bridge.js'), 'utf8')));

test('codec OSC igual ao da Ponte do PC', async () => {
  const { oscEncode, oscDecode } = await load();
  const args = [{ f: 0.75 }, { i: 3 }, { s: 'Bumbo' }, 2.5, 7];
  assert.deepStrictEqual(Buffer.from(oscEncode('/ch/01/mix/fader', args)), osc.encode('/ch/01/mix/fader', args));
  const d = oscDecode(new Uint8Array(osc.encode('/x', [{ f: 0.5 }, { i: -2 }, { s: 'abc' }])));
  assert.deepStrictEqual(d, { address: '/x', args: [0.5, -2, 'abc'] });
});

test('descobre a mesa, consulta e envia comandos', async () => {
  const { NativeBridge } = await load();
  const sim = new XAirSimulator({ port: 10024, host: '127.0.0.1' }); await sim.start();
  const sock = dgram.createSocket('udp4'); await new Promise((r) => sock.bind(0, '127.0.0.1', r));
  const br = new NativeBridge({
    send: (h, p, b) => sock.send(Buffer.from(b), p, h === '255.255.255.255' ? '127.0.0.1' : h),
    broadcastAddrs: async () => ['127.0.0.1'],
    onPacket: (cb) => sock.on('message', (m, r) => cb(r.address, new Uint8Array(m))),
  });
  try {
    const ws = br.socket(); const got = [];
    ws.onmessage = (e) => got.push(JSON.parse(e.data));
    const wait = async (fn) => { for (let i = 0; i < 100; i++) { const x = got.find(fn); if (x) return x; await new Promise((r) => setTimeout(r, 20)); } assert.fail('sem resposta'); };
    await new Promise((r) => { ws.onopen = r; });
    const st = await wait((m) => m.t === 'status' && m.connected);
    assert.equal(st.mixer, '127.0.0.1');
    ws.send(JSON.stringify({ t: 'osc', address: '/ch/02/mix/fader', args: [{ f: 0.25 }] }));
    await new Promise((r) => setTimeout(r, 60));
    ws.send(JSON.stringify({ t: 'query', address: '/ch/02/mix/fader' }));
    const v = await wait((m) => m.t === 'osc' && m.address === '/ch/02/mix/fader');
    assert.ok(Math.abs(v.args[0] - 0.25) < 1e-6);
    await wait((m) => m.t === 'meters' && m.values.length > 0);
  } finally { br.stop(); sock.close(); sim.stop(); }
});
