'use strict';
const test = require('node:test');
const assert = require('node:assert');
const osc = require('../shared/osc');

test('round-trip: endereço sem argumentos', () => {
  const { address, args } = osc.decode(osc.encode('/xinfo', []));
  assert.strictEqual(address, '/xinfo');
  assert.deepStrictEqual(args, []);
});

test('round-trip: float explícito (fader em 1.0 continua float)', () => {
  const buf = osc.encode('/ch/01/mix/fader', [{ f: 1.0 }]);
  assert.strictEqual(buf.length % 4, 0, 'deve ser múltiplo de 4');
  const { address, args } = osc.decode(buf);
  assert.strictEqual(address, '/ch/01/mix/fader');
  assert.ok(Math.abs(args[0] - 1.0) < 1e-6);
});

test('round-trip: int (mute 0/1)', () => {
  const { args } = osc.decode(osc.encode('/ch/01/mix/on', [{ i: 1 }]));
  assert.strictEqual(args[0], 1);
});

test('round-trip: string (nome do canal)', () => {
  const { args } = osc.decode(osc.encode('/ch/01/config/name', [{ s: 'Vocal' }]));
  assert.strictEqual(args[0], 'Vocal');
});

test('round-trip: múltiplos argumentos mistos (/xinfo resposta)', () => {
  const { address, args } = osc.decode(
    osc.encode('/xinfo', [{ s: '192.168.0.10' }, { s: 'XR18' }, { s: 'XR18' }, { s: '1.00' }])
  );
  assert.strictEqual(address, '/xinfo');
  assert.deepStrictEqual(args, ['192.168.0.10', 'XR18', 'XR18', '1.00']);
});

test('round-trip: blob (meters)', () => {
  const data = Buffer.from([0, 1, 2, 3, 4]);
  const { args } = osc.decode(osc.encode('/meters/0', [{ blob: data }]));
  assert.ok(Buffer.isBuffer(args[0]));
  assert.deepStrictEqual(Buffer.from(args[0].slice(0, 5)), data);
});

test('inferência: inteiro vira i, decimal vira f', () => {
  // 3 é inteiro -> 'i'; decode devolve 3
  assert.strictEqual(osc.decode(osc.encode('/x', [3])).args[0], 3);
  // 0.25 -> 'f'
  assert.ok(Math.abs(osc.decode(osc.encode('/x', [0.25])).args[0] - 0.25) < 1e-6);
});

test('padding correto para strings de vários comprimentos', () => {
  for (const s of ['a', 'ab', 'abc', 'abcd', 'abcde', '/ch/01/mix/fader']) {
    const buf = osc.encode(s, []);
    assert.strictEqual(buf.length % 4, 0, `falhou em "${s}"`);
    assert.strictEqual(osc.decode(buf).address, s);
  }
});
