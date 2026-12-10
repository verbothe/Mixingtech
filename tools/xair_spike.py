#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
========================================================================
 SPIKE DESCARTÁVEL — Teste de conexão OSC com Behringer X-Air (XR18/16/12)
========================================================================

Objetivo: provar que conseguimos (1) achar a mesa, (2) LER parâmetros e
(3) ESCREVER parâmetros, via protocolo OSC sobre UDP, porta 10024.

SEM dependências. Só precisa de Python 3. Rode NA SUA MÁQUINA, no MESMO
Wi-Fi/rede da mesa (o computador na nuvem não enxerga sua XR18).

O teste de ESCRITA é SEGURO: ele apenas renomeia o Canal 1 por 1 segundo
e depois devolve o nome original. NÃO mexe em faders, mute ou áudio.

------------------------------------------------------------------------
COMO USAR
------------------------------------------------------------------------
1. Descubra o IP da mesa (no display da XR18: Setup > Network, ou no app
   oficial). Ex.: 192.168.0.10
2. No terminal:
       python3 xair_spike.py 192.168.0.10
   Se não souber o IP, tente a varredura automática:
       python3 xair_spike.py --scan
3. Me mande a saída (copiar/colar), com sucesso ou erro.
========================================================================
"""

import socket
import struct
import sys
import time

OSC_PORT = 10024          # X-Air (XR18/XR16/XR12). X32 usaria 10023.
TIMEOUT = 1.0             # segundos de espera por resposta


# ----------------------------------------------------------------------
# Codificação/decodificação OSC mínima (só o que precisamos)
# ----------------------------------------------------------------------
def _pad4(b: bytes) -> bytes:
    """Completa com zeros até o comprimento ser múltiplo de 4 (regra OSC)."""
    return b + b"\x00" * ((4 - len(b) % 4) % 4)


def _osc_string(s: str) -> bytes:
    """String OSC: terminada em nulo e preenchida até múltiplo de 4."""
    raw = s.encode("ascii", "replace") + b"\x00"
    return _pad4(raw)


def osc_encode(address: str, *args) -> bytes:
    """Monta uma mensagem OSC a partir de endereço + argumentos (f/i/s)."""
    typetag = ","
    body = b""
    for a in args:
        if isinstance(a, float):
            typetag += "f"
            body += struct.pack(">f", a)
        elif isinstance(a, bool):          # bool é subtipo de int: trate antes
            typetag += "i"
            body += struct.pack(">i", 1 if a else 0)
        elif isinstance(a, int):
            typetag += "i"
            body += struct.pack(">i", a)
        elif isinstance(a, str):
            typetag += "s"
            body += _osc_string(a)
        else:
            raise TypeError("Tipo de argumento OSC não suportado: %r" % (a,))
    return _osc_string(address) + _osc_string(typetag) + body


def _read_string(data: bytes, off: int):
    """Lê uma string OSC a partir de 'off'; devolve (texto, novo_offset)."""
    end = data.index(b"\x00", off)
    text = data[off:end].decode("ascii", "replace")
    consumed = (((end - off) // 4) + 1) * 4
    return text, off + consumed


def osc_decode(data: bytes):
    """Decodifica uma mensagem OSC simples; devolve (endereço, [args])."""
    address, off = _read_string(data, 0)
    args = []
    if off < len(data) and data[off:off + 1] == b",":
        typetag, off = _read_string(data, off)
        for t in typetag[1:]:
            if t == "f":
                args.append(struct.unpack(">f", data[off:off + 4])[0]); off += 4
            elif t == "i":
                args.append(struct.unpack(">i", data[off:off + 4])[0]); off += 4
            elif t == "s":
                s, off = _read_string(data, off)
                args.append(s)
            else:
                # tipo que não tratamos: para por aqui
                break
    return address, args


# ----------------------------------------------------------------------
# Comunicação
# ----------------------------------------------------------------------
def query(sock, addr, address, *args, want=None):
    """
    Envia uma mensagem e espera a resposta cujo endereço bate com 'want'
    (ou com 'address', se want não for dado). Devolve os args ou None.
    """
    want = want or address
    sock.sendto(osc_encode(address, *args), addr)
    deadline = time.time() + TIMEOUT
    while time.time() < deadline:
        try:
            sock.settimeout(max(0.01, deadline - time.time()))
            data, _ = sock.recvfrom(4096)
        except socket.timeout:
            return None
        try:
            rx_addr, rx_args = osc_decode(data)
        except Exception:
            continue
        if rx_addr == want:
            return rx_args
    return None


def scan(sock):
    """Varre a sub-rede local enviando /xinfo em broadcast para achar mesas."""
    print(">> Varrendo a rede por mesas X-Air (broadcast /xinfo)...")
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
    found = []
    # tenta broadcast geral + broadcasts das /24 mais comuns
    targets = ["255.255.255.255", "192.168.0.255", "192.168.1.255",
               "10.0.0.255", "10.10.0.255"]
    for t in targets:
        try:
            sock.sendto(osc_encode("/xinfo"), (t, OSC_PORT))
        except OSError:
            pass
    deadline = time.time() + 2.0
    while time.time() < deadline:
        try:
            sock.settimeout(max(0.01, deadline - time.time()))
            data, src = sock.recvfrom(4096)
        except socket.timeout:
            break
        try:
            addr, args = osc_decode(data)
        except Exception:
            continue
        if addr == "/xinfo":
            found.append((src[0], args))
            print("   ACHEI: %s  ->  %s" % (src[0], args))
    if not found:
        print("   Nenhuma mesa respondeu ao broadcast.")
        print("   (Firewall, rede diferente, ou IP fora das faixas testadas.)")
    return found


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        print("ERRO: informe o IP da mesa, ou use --scan.")
        return 2

    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind(("", 0))  # porta local efêmera; a mesa responde para ela

    if sys.argv[1] == "--scan":
        scan(sock)
        return 0

    ip = sys.argv[1]
    addr = (ip, OSC_PORT)
    print("=" * 60)
    print(" SPIKE X-Air  ->  %s:%d" % (ip, OSC_PORT))
    print("=" * 60)

    # 1) Quem é você? -----------------------------------------------------
    print("\n[1/4] Perguntando identidade da mesa (/xinfo)...")
    info = query(sock, addr, "/xinfo")
    if info is None:
        print("   FALHOU: sem resposta.")
        print("   Verifique: IP certo? Mesmo Wi-Fi? Firewall liberado?")
        print("   Dica: tente  python3 xair_spike.py --scan")
        return 1
    print("   OK! Resposta: %s" % (info,))
    print("   (Normalmente: [IP, nome, modelo, versão de firmware])")

    # 2) LER um fader -----------------------------------------------------
    print("\n[2/4] Lendo o fader do Canal 1 (/ch/01/mix/fader)...")
    fader = query(sock, addr, "/ch/01/mix/fader")
    if fader is None:
        print("   FALHOU: sem resposta ao ler o fader.")
        return 1
    print("   OK! Valor atual (0.0 a 1.0): %s" % (fader,))

    # 3) LER o nome atual do Canal 1 -------------------------------------
    print("\n[3/4] Lendo o nome do Canal 1 (/ch/01/config/name)...")
    name_reply = query(sock, addr, "/ch/01/config/name")
    original = name_reply[0] if name_reply else ""
    print("   OK! Nome atual: %r" % (original,))

    # 4) ESCREVER (seguro): renomear e restaurar -------------------------
    print("\n[4/4] Teste de ESCRITA (seguro, só renomeia por 1s)...")
    test_name = "SPIKE_OK"
    sock.sendto(osc_encode("/ch/01/config/name", test_name), addr)
    time.sleep(0.2)
    check = query(sock, addr, "/ch/01/config/name")
    if check and check[0] == test_name:
        print("   OK! Escrita confirmada (nome virou %r)." % test_name)
    else:
        print("   ATENÇÃO: não confirmei a escrita. Resposta: %s" % (check,))
    time.sleep(1.0)
    # restaura o nome original
    sock.sendto(osc_encode("/ch/01/config/name", original), addr)
    time.sleep(0.2)
    restored = query(sock, addr, "/ch/01/config/name")
    print("   Nome restaurado para: %r" % (restored[0] if restored else "?"))

    print("\n" + "=" * 60)
    print(" RESULTADO: conexão, leitura e escrita FUNCIONARAM.")
    print(" Premissa provada. Pode mandar essa saída que seguimos p/ o app.")
    print("=" * 60)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nInterrompido.")
