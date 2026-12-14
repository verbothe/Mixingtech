'use strict';
// Curvas de EQ por tipo de banda (o que o gráfico desenha).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = (f) => fs.readFileSync(path.join(__dirname, '../webapp/js', f), 'utf8');
const load = () => import('data:text/javascript,' + encodeURIComponent(
  src('dsp.js').replace("from './maps.js'", `from ${JSON.stringify('data:text/javascript,' + encodeURIComponent(src('maps.js')))}`)));

test('cada tipo de banda tem a forma certa', async () => {
  const { bandDb, channelEqDb, hpfHz } = await load();
  const at1k = { f: Math.log(1000 / 20) / Math.log(1000), q: 0.5 };
  const up = { ...at1k, g: 0.5 + 6 / 30 }; // +6 dB
  const near = (a, b, tol = 0.6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);
  // PEQ: +6 no centro, ~0 longe
  near(bandDb({ ...up, type: 2 }, 1000), 6); near(bandDb({ ...up, type: 2 }, 20), 0);
  // shelves: ganho cheio de um lado só
  near(bandDb({ ...up, type: 1 }, 50), 6); near(bandDb({ ...up, type: 1 }, 18000), 0);
  near(bandDb({ ...up, type: 4 }, 18000), 6); near(bandDb({ ...up, type: 4 }, 50), 0);
  // cortes: ignoram o ganho, -3 dB no corte, ~-12 dB uma oitava além
  near(bandDb({ ...up, type: 0 }, 1000), -3); near(bandDb({ ...up, type: 0 }, 500), -12.3, 0.5); near(bandDb({ ...up, type: 0 }, 10000), 0, 0.05);
  near(bandDb({ ...up, type: 5 }, 2000), -12.3, 0.5); near(bandDb({ ...up, type: 5 }, 50), 0, 0.05);
  // VEQ: mesmo pico, mais estreita que a PEQ
  near(bandDb({ ...up, type: 3 }, 1000), 6);
  assert.ok(bandDb({ ...up, type: 3 }, 1600) < bandDb({ ...up, type: 2 }, 1600));
  // low cut do pré-amp vale mesmo com o EQ desligado
  assert.ok(channelEqDb({ eqOn: false, hpOn: true, hpf: 0.5, bands: [] }, 30) < -6);
  assert.strictEqual(channelEqDb({ eqOn: false, hpOn: false, hpf: 0.5, bands: [{ ...up, type: 2 }] }, 1000), 0);
  near(hpfHz(0), 20, 0.01); near(hpfHz(1), 400, 0.01);
});
