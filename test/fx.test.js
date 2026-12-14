'use strict';
// Presets de efeito: tipo válido e parâmetros dentro de 0..1 (o que a mesa aceita).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '../webapp/js/fx-defs.js'), 'utf8')));

test('presets de efeito mandam valores válidos para a mesa', async () => {
  const { FX_PRESETS, FX_TYPES, hallDecayS } = await load();
  assert.equal(FX_TYPES.length, 61);
  for (const p of FX_PRESETS) {
    assert.ok(p.type >= 0 && p.type < FX_TYPES.length, p.name);
    for (const v of p.par) assert.ok(v >= 0 && v <= 1, `${p.name}: ${v}`);
  }
  // Hall de igreja: 2.4 s de decaimento ida e volta pela lei 0.2..5 s
  assert.ok(Math.abs(hallDecayS(FX_PRESETS[0].par[1]) - 2.4) < 0.01);
});
