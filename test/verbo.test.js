'use strict';
// Cronograma do VerboService: escolha do culto e item atual/próximo com tempo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '../webapp/js/verbo.js'), 'utf8')));
const at = (s) => new Date(s).getTime();

test('escolhe o culto em andamento, senão o próximo', async () => {
  const { pickCulto } = await load();
  const cs = [{ id: 'a', data: '2026-12-14', hora_inicio: '09:00:00' }, { id: 'b', data: '2026-12-14', hora_inicio: '19:00:00' }];
  assert.equal(pickCulto(cs, at('2026-12-14T10:00:00')).id, 'a');
  assert.equal(pickCulto(cs, at('2026-12-14T15:00:00')).id, 'b');
  assert.equal(pickCulto(cs, at('2026-12-15T01:00:00')), null);
});

test('agora: tempo restante, a seguir e previsão de término', async () => {
  const { cronView, mmss } = await load();
  const data = {
    culto: { nome: 'Culto', data: '2026-12-14', hora_inicio: '19:00:00' },
    all: [{ nome: 'Abertura', tipo: 'header' }, { nome: 'Louvor', minutos: 20 }, { nome: 'Palavra', minutos: 40, notas: 'Slides' }],
    itens: [{ nome: 'Louvor', minutos: 20 }, { nome: 'Palavra', minutos: 40, notas: 'Slides' }],
    live: { idx: 0, t0: '2026-12-14T19:02:00' },
  };
  const v = cronView(data, at('2026-12-14T19:12:00'));
  assert.equal(v.atual, 'Louvor');
  assert.equal(mmss(v.restante), '10:00');
  assert.equal(v.seguir, 'Palavra');
  assert.equal(v.termino, '20:00');
  assert.equal(v.preve, '20:02'); // começou 2 min atrasado
  assert.equal(v.delta, 2);
  assert.equal(v.lista[0].hdr, true);
  assert.equal(v.lista[2].notas, 'Slides');
  // antes de começar: sem item atual, a seguir é o primeiro
  const antes = cronView({ ...data, live: null }, at('2026-12-14T15:00:00'));
  assert.equal(antes.atual, null);
  assert.equal(antes.seguir, 'Louvor');
  assert.equal(antes.preve, null);
  assert.equal(cronView(data, at('2026-12-15T09:00:00')), null);
  assert.equal(mmss(-30), '-00:30');
});
