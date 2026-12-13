'use strict';
// Testa a SALA: o código funcionando de verdade entre aparelhos.
// 1) Unidade: RoomManager sozinho (sem rede).
// 2) Ponta a ponta: dois WebSockets (operador + músico) contra a Ponte real.
const test = require('node:test');
const assert = require('node:assert');
const { RoomManager, busesForModel } = require('../bridge/room');
const { Bridge } = require('../bridge/bridge');

// ---------- unidade ----------
test('RoomManager: código, entrada, fone e presença', () => {
  const room = new RoomManager({ file: null, buses: 6 });
  const code = room.settings.code;
  assert.match(code, /^IEM-[A-Z2-9]{4}$/, 'código no formato IEM-XXXX');

  // código errado é recusado
  assert.deepEqual(room.join('c1', { code: 'IEM-ZZZZ', name: 'Voz' }), { ok: false, reason: 'code' });

  // código certo entra e (autoOpen) cai no fone 1
  const r = room.join('c1', { code, name: 'Voz' });
  assert.equal(r.ok, true);
  assert.equal(r.member.fone, 1, 'autoOpen deve dar o primeiro fone livre');

  // segundo músico cai no fone 2
  const r2 = room.join('c2', { code, name: 'Guitarra' });
  assert.equal(r2.member.fone, 2);

  // não dá para roubar um fone ocupado
  assert.equal(room.take('c2', 1).ok, false);
  // mas dá para pegar um livre
  assert.equal(room.take('c2', 3).ok, true);

  const snap = room.snapshot();
  assert.equal(snap.buses, 6);
  assert.equal(snap.fones.length, 6);
  assert.equal(snap.members.length, 2);
  assert.equal(snap.fones[0].member.name, 'Voz');

  // sair solta o fone
  room.leave('c1');
  assert.equal(room.snapshot().fones[0].member, null, 'fone 1 fica livre ao sair');
});

test('RoomManager: aprovar, travar, pausar e permissão', () => {
  const room = new RoomManager({ file: null, buses: 6 });
  room.update({ approve: true });
  const code = room.settings.code;

  const r = room.join('c1', { code, name: 'Baixo' });
  assert.equal(r.member.approved, false, 'com approve ligado, entra pendente');
  assert.equal(room.canControl('c1', r.member.fone), false, 'pendente não controla');
  room.approve('c1');
  assert.equal(room.canControl('c1', r.member.fone), true, 'aprovado controla o próprio fone');
  assert.equal(room.canControl('c1', 99), false, 'não controla fone que não é dele');

  room.lockFone(r.member.fone, true);
  assert.equal(room.canControl('c1', r.member.fone), false, 'fone travado não controla');
  room.lockFone(r.member.fone, false);
  room.update({ paused: true });
  assert.equal(room.canControl('c1', r.member.fone), false, 'sala pausada não controla');
});

test('busesForModel: XR18=6, XR16/XR12=4', () => {
  assert.equal(busesForModel('XR18'), 6);
  assert.equal(busesForModel('XR16'), 4);
  assert.equal(busesForModel('XR12'), 4);
  assert.equal(busesForModel(null), 6);
});

// ---------- ponta a ponta ----------
const HTTP_PORT = 18097;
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
function open(url) {
  const ws = new WebSocket(url);
  return new Promise((r, j) => { ws.addEventListener('open', () => r(ws)); ws.addEventListener('error', j); });
}
/** Pede o estado atual e devolve a sala (evita corrida com broadcasts). */
async function getRoom(ws) {
  ws.send(JSON.stringify({ t: 'room.get' }));
  const m = await waitMsg(ws, (x) => x.t === 'room.state');
  return m.room;
}
/** Repete getRoom até a condição valer (para eventos assíncronos como desconexão). */
async function until(ws, pred, tries = 20) {
  for (let i = 0; i < tries; i++) {
    const room = await getRoom(ws);
    if (pred(room)) return room;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('condição não atingida');
}

test('Ponte: operador e músico compartilham a sala pelo código', async (t) => {
  if (typeof WebSocket === 'undefined') { t.skip('WebSocket nativo indisponível'); return; }
  const bridge = new Bridge({ port: HTTP_PORT, offline: true, roomFile: null });
  await bridge.start();
  t.after(() => bridge.stop());

  // operador pede o estado da sala e lê o código
  const op = await open(`ws://127.0.0.1:${HTTP_PORT}`);
  t.after(() => op.close());
  op.send(JSON.stringify({ t: 'room.hello', role: 'operator' }));
  const st = await waitMsg(op, (m) => m.t === 'room.state');
  const code = st.room.code;
  assert.match(code, /^IEM-/);
  assert.equal(st.room.members.length, 0);

  // músico entra com o código (em outro aparelho = outra conexão)
  const mus = await open(`ws://127.0.0.1:${HTTP_PORT}`);
  t.after(() => mus.close());
  mus.send(JSON.stringify({ t: 'room.join', code, name: 'Voz' }));
  const joined = await waitMsg(mus, (m) => m.t === 'room.joined');
  assert.ok(joined.member.fone >= 1, 'músico caiu num fone');

  // o operador vê o músico aparecer AO VIVO
  const r2 = await until(op, (room) => room.members.length === 1);
  assert.equal(r2.members[0].name, 'Voz');

  // código errado é negado
  const bad = await open(`ws://127.0.0.1:${HTTP_PORT}`);
  t.after(() => bad.close());
  bad.send(JSON.stringify({ t: 'room.join', code: 'IEM-XXXX', name: 'Intruso' }));
  const denied = await waitMsg(bad, (m) => m.t === 'room.denied');
  assert.equal(denied.reason, 'code');

  // operador trava tudo -> músico não deve conseguir mexer no fader do seu fone
  op.send(JSON.stringify({ t: 'room.update', patch: { lockedAll: true } }));
  const locked = await until(op, (room) => room.lockedAll === true);
  assert.equal(locked.lockedAll, true);
  assert.equal(locked.fones[joined.member.fone - 1].locked, true, 'fone aparece travado');
  // envia um fader do bus do músico; a ponte deve descartar sem quebrar nada
  mus.send(JSON.stringify({ t: 'osc', address: `/bus/0${joined.member.fone}/mix/fader`, args: [{ f: 0.9 }] }));
  assert.equal((await getRoom(op)).lockedAll, true, 'segue travado após tentativa do músico');

  // ao desconectar o músico, o fone fica livre
  mus.close();
  const gone = await until(op, (room) => room.members.length === 0);
  assert.equal(gone.members.length, 0, 'presença some ao cair a conexão');
});
