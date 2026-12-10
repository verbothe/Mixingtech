'use strict';
/**
 * Codec OSC mínimo (Open Sound Control 1.0), suficiente para o Behringer X-Air.
 *
 * Compartilhado pela ponte (bridge) e pelo simulador (sim).
 * Trabalha com Buffer do Node.
 *
 * Tipagem: o X-Air distingue float (ex.: fader 0..1) de int (ex.: mute 0/1).
 * Como em JS `1.0 === 1`, NÃO dá para inferir float só pelo valor. Por isso,
 * ao montar uma mensagem, um argumento pode ser:
 *   - number            -> inteiro vira 'i', com casas decimais vira 'f'
 *   - { f: x }          -> força float  ('f')
 *   - { i: x }          -> força int    ('i')
 *   - { s: 'texto' }    -> string       ('s')
 *   - string            -> string       ('s')
 * As funções de alto nível (xair_client) usam as formas explícitas para não
 * errar o tipo de um fader que calhe de estar em 0.0 ou 1.0.
 */

/** Alinha o comprimento de `buf` ao próximo múltiplo de 4 com bytes nulos. */
function pad4(buf) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

/** Codifica uma string OSC: ASCII + nulo terminador + padding a múltiplo de 4. */
function encodeString(str) {
  const raw = Buffer.from(String(str), 'latin1');
  // precisa de pelo menos 1 nulo; depois padroniza a múltiplo de 4
  const withNull = Buffer.concat([raw, Buffer.from([0])]);
  return pad4(withNull);
}

/**
 * Monta uma mensagem OSC.
 * @param {string} address  ex.: '/ch/01/mix/fader'
 * @param {Array}  args      argumentos (ver tipagem no topo)
 * @returns {Buffer}
 */
function encode(address, args = []) {
  let typetag = ',';
  const parts = [];
  for (const a of args) {
    if (typeof a === 'string') {
      typetag += 's';
      parts.push(encodeString(a));
    } else if (typeof a === 'number') {
      if (Number.isInteger(a)) {
        typetag += 'i';
        const b = Buffer.alloc(4);
        b.writeInt32BE(a | 0, 0);
        parts.push(b);
      } else {
        typetag += 'f';
        const b = Buffer.alloc(4);
        b.writeFloatBE(a, 0);
        parts.push(b);
      }
    } else if (a && typeof a === 'object') {
      if ('f' in a) {
        typetag += 'f';
        const b = Buffer.alloc(4);
        b.writeFloatBE(Number(a.f), 0);
        parts.push(b);
      } else if ('i' in a) {
        typetag += 'i';
        const b = Buffer.alloc(4);
        b.writeInt32BE(Number(a.i) | 0, 0);
        parts.push(b);
      } else if ('s' in a) {
        typetag += 's';
        parts.push(encodeString(a.s));
      } else if ('blob' in a) {
        typetag += 'b';
        const data = Buffer.isBuffer(a.blob) ? a.blob : Buffer.from(a.blob);
        const size = Buffer.alloc(4);
        size.writeInt32BE(data.length, 0);
        parts.push(size, pad4(data));
      } else {
        throw new TypeError('Argumento OSC objeto sem tipo (f/i/s/blob)');
      }
    } else {
      throw new TypeError('Tipo de argumento OSC não suportado: ' + typeof a);
    }
  }
  return Buffer.concat([encodeString(address), encodeString(typetag), ...parts]);
}

/** Lê uma string OSC a partir de `off`; devolve { value, next }. */
function readString(buf, off) {
  let end = off;
  while (end < buf.length && buf[end] !== 0) end++;
  const value = buf.toString('latin1', off, end);
  // consumido = comprimento (sem nulo) arredondado para cima a múltiplo de 4,
  // garantindo pelo menos 1 nulo
  const len = end - off;
  const consumed = (Math.floor(len / 4) + 1) * 4;
  return { value, next: off + consumed };
}

/**
 * Decodifica uma mensagem OSC simples.
 * @param {Buffer} buf
 * @returns {{address:string, args:Array}}  args: números, strings ou Buffers(blob)
 */
function decode(buf) {
  const a = readString(buf, 0);
  const address = a.value;
  let off = a.next;
  const args = [];
  if (off < buf.length && buf[off] === 0x2c /* ',' */) {
    const tagRes = readString(buf, off);
    const tags = tagRes.value; // começa com ','
    off = tagRes.next;
    for (let i = 1; i < tags.length; i++) {
      const t = tags[i];
      if (t === 'f') { args.push(buf.readFloatBE(off)); off += 4; }
      else if (t === 'i') { args.push(buf.readInt32BE(off)); off += 4; }
      else if (t === 's') { const r = readString(buf, off); args.push(r.value); off = r.next; }
      else if (t === 'b') {
        const size = buf.readInt32BE(off); off += 4;
        const blob = buf.slice(off, off + size);
        args.push(blob);
        off += Math.ceil(size / 4) * 4;
      } else {
        // tipo não suportado: interrompe com segurança
        break;
      }
    }
  }
  return { address, args };
}

module.exports = { encode, decode, encodeString, readString, pad4 };
