'use strict';
// Layout da mesa e presets de canal com escopo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// os módulos do webapp são ESM com imports relativos: copia para uma pasta "type: module"
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-'));
fs.cpSync(path.join(__dirname, '../webapp/js'), dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
const load = (f) => import(pathToFileURL(path.join(dir, f)).href);

test('camadas de canais e layout salvo incompleto', async () => {
  const { chBanks, normalize, LAYERS, STRIP } = await load('layout.js');
  assert.deepEqual(chBanks(10, 16), [[1, 10], [11, 16]]);
  assert.deepEqual(chBanks(0, 16), [[1, 16]]);
  const c = normalize({ perLayer: 7, layers: [{ key: 'dca', on: false }, { key: 'xx', on: true }] });
  assert.equal(c.perLayer, 0);
  assert.deepEqual(c.layers.map((l) => l.key), ['dca', ...LAYERS.map((l) => l.key).filter((k) => k !== 'dca')]);
  assert.equal(c.layers[0].on, false);
  assert.equal(c.strip.length, STRIP.length);
});

test('preset de canal salva e carrega só o escopo', async () => {
  const { capture, applyTo, scopeOf } = await load('ch-presets.js');
  assert.equal(scopeOf('/mix/03/level'), 'sends');
  assert.equal(scopeOf('/mix/fader'), 'main');
  assert.equal(scopeOf('@ha/gain'), 'headamp');
  assert.equal(scopeOf('/grp/dca'), 'groups');
  const values = { '/ch/01/eq/1/g': 0.8, '/ch/01/mix/fader': 0.2, '/headamp/01/gain': 0.6, '/ch/02/eq/1/g': 0.1 };
  const v = capture({ values }, 1, ['eq', 'headamp']);
  assert.deepEqual(v, { '/eq/1/g': 0.8, '@ha/gain': 0.6 });
  const sent = [], st = { applyOsc() {} };
  applyTo({ values: v }, 5, ['eq'], st, { send: (a, args) => sent.push([a, args]) });
  assert.deepEqual(sent, [['/ch/05/eq/1/g', [{ f: 0.8 }]]]);
});
