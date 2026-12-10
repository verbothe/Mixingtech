# Design — Controlador X-Air (PWA + Ponte) — Operador + Monitor Pessoal

**Data:** 2026-12-10
**Autor:** Claude (a partir da conversa com o usuário)
**Status:** APROVADO para construir (v4 — PWA + Modo Offline + entrega GitHub)

---

## 1. Intenção e o porquê

Aplicativo **original** para controlar mesas **Behringer X-Air (XR18/XR16/XR12)**
via **OSC sobre UDP (porta 10024)**. Recursos equivalentes ao *AX Control*, mas
código/visual/nome próprios. É implementação do **protocolo público da mesa**,
não engenharia reversa do app de terceiros.

**Entrega como PWA (Progressive Web App):** tudo pelo navegador, com
"Adicionar à tela de início" para rodar como app. **Sem App Store, sem Play
Store, sem Mac, sem assinatura.**

**Dois públicos, um sistema:**
- **Operador (usuário):** controle total da mesa, no PC (Windows), pelo navegador.
- **Músicos (equipe):** cada um ajusta o próprio fone (in-ear) no próprio
  celular (iPhone/Android), pelo navegador/PWA.

Uso privado da equipe. **Não vai para lojas.**

---

## 2. A restrição central e como resolvemos

Navegador **não** envia UDP; o X-Air só fala UDP. Logo, há **uma peça nativa**:
a **Ponte**, um programa pequeno que roda **só no PC do operador**. Ela:
1. Fala UDP/OSC com a mesa.
2. Serve o PWA (arquivos estáticos) por HTTP a todos os dispositivos.
3. Faz relay WebSocket↔UDP entre navegadores e mesa.

```
Operador (PWA) ─┐
Músico iPhone  ─┤
Músico Android ─┼─ WebSocket ─► PONTE (.exe, PC do operador) ─ UDP ─► Mesa XR18
                ┘                 (também serve o PWA)
```

Requisito: o PC do operador ligado e no mesmo Wi-Fi (já acontece ao operar).

---

## 3. Metas, não-metas, anti-metas

### Metas (v1)
**Ponte (Node, roda no PC do operador; empacotável em .exe Windows):**
- UDP/OSC com a mesa; descoberta por broadcast `/xinfo`.
- Servidor HTTP servindo o PWA.
- WebSocket com fan-out: mesa→todos os navegadores; navegador→mesa.
- Keep-alive `/xremote` a cada ~8 s.
- Throttle/coalescência de envios.

**PWA — Modo Operador:**
- Conectar (a ponte acha a mesa; IP manual opcional).
- Mixer ao vivo: faders, mute, solo, pan de canais, buses e Main LR; valor exato.
- Sincronização bidirecional em tempo real.
- Medidores (meters) em tempo real.
- EQ 4 bandas (+ low-cut) com curva visual; gate; compressor.
- Sends p/ buses/FX. Cenas (snapshots): salvar/recuperar.

**PWA — Modo Músico "Meu Fone":**
- Escolher o próprio bus de monitor (1–6).
- Faders de "quanto ouço de cada instrumento" + volume geral do próprio fone.
- Travado ao próprio bus (não acessa FOH nem o fone alheio).
- Instalável via "Adicionar à tela de início" (iPhone/Android).

**Modo Offline / Demo (NOVO):**
- Simulador de mesa embutido no próprio navegador (JS puro) — abre e funciona
  SEM ponte e SEM hardware.
- Permite explorar toda a interface: mixer, EQ, **RTA (espectro)**, meters,
  "Meu Fone". Ideal para hospedar no **GitHub Pages** e demonstrar.
- RTA e EQ visíveis e interativos (espectro sintético reagindo ao EQ).

### Não-metas (v1)
- Apps de loja (App Store/Play Store), apps nativos iOS/Android.
- Custom View, DCA Spill, biblioteca de presets.
- X32 (porta 10023) e outras marcas.
- (RTA agora ESTÁ no escopo, pedido do usuário.)

### Anti-metas
- Latência/engasgo em fader. Músico mexer no mix errado. Cópia de ativos do AX Control.

---

## 4. Abordagens consideradas (atualizado)
- **Flutter nativo:** descartado — exige lojas/Mac para distribuir e o SDK está
  **bloqueado** neste ambiente (downloads Google/Android dão 403).
- **PWA web puro + Ponte Node:** **ESCOLHIDO** — atende "tudo no navegador +
  instalar na tela", sem lojas/Mac, leve, e construível/testável no ambiente.
- Spike Python (feito): prova de protocolo, descartável.

---

## 5. Arquitetura

### 5.1 Codec OSC (`shared/osc.js`) — compartilhado ponte+simulador
- Encode/decode OSC (strings padronizadas a múltiplo de 4; tipos f/i/s/blob).
- Lógica já validada no spike Python; reimplementada em JS.

### 5.2 Ponte (`bridge/`) — Node
- `dgram` (UDP) ↔ mesa. `ws` (WebSocket) ↔ navegadores. HTTP estático p/ o PWA.
- Protocolo navegador↔ponte: JSON `{address, args}` (simples de depurar).
- Fan-out de atualizações; keep-alive `/xremote`; throttle de envio.
- Empacotável em `.exe` via `pkg`/SEA (alvo win-x64).

### 5.3 PWA (`webapp/`) — web puro (HTML/CSS/JS, sem build)
- `index.html`, `app.js` (módulos), `styles.css`.
- `manifest.webmanifest` + `sw.js` (service worker) → instalável/offline-shell.
- Cliente WebSocket; modelo de estado reativo simples; Canvas p/ meters e EQ.
- Telas: conexão; mixer (operador); "Meu Fone" (músico).
- Meters desacoplados (~30 fps) p/ não re-renderizar tudo.

### 5.4 Simulador de mesa (`sim/`) — Node, p/ desenvolver sem hardware
- UDP :10024 imitando o X-Air: `/xinfo`, estado de canais/buses/sends/main,
  resposta a consultas, eco a mudanças, `/xremote`, `/meters` sintéticos.
- Permite rodar o sistema inteiro no ambiente e testar com Playwright.

### 5.5 Fonte de dados do PWA (abstração) — chave p/ o modo offline
- Interface `Source` com `send({address,args})` e callback `onMessage`.
- `LiveSource`: WebSocket → ponte → mesa real.
- `OfflineSource`: simulador in-browser (`mixer-sim.js`) — RTA/meters/EQ sem
  hardware. Mesmo contrato {address,args}, então a UI não muda entre os modos.
- Tela de entrada deixa escolher: "Modo Offline (Demo)" ou "Conectar à mesa".

### 5.6 Alvos / entrega (GitHub-ready)
- Repositório Git completo (README, package.json, scripts, .gitignore, LICENSE,
  docs, workflow de Pages). Usuário dá `git push`.
- **PWA**: estático — servido pela ponte (uso real) OU por **GitHub Pages**
  (demo/offline, via workflow `.github/workflows/pages.yml`).
- **Windows**: ponte empacotada em `.exe` (clique duplo) — instruções no README.
- **iPhone/Android**: abrir no navegador e "Adicionar à tela de início".

---

## 6. A cargo do builder
- Porta HTTP/WS da ponte; detalhes de `pkg`/SEA para o `.exe`.
- Taxa de meters e formato exato do blob `/meters` (confirmar na mesa real).
- Acabamento visual (tema escuro, responsivo, palco).

---

## 7. Mapa: funcionalidade → OSC X-Air

| Função | OSC (ex.) |
|---|---|
| Fader / Mute / Pan | `/ch/01/mix/fader`, `/ch/01/mix/on`, `/ch/01/mix/pan` |
| Nome/cor | `/ch/01/config/name`, `/config/color` |
| EQ / low-cut | `/ch/01/eq/1..4/{g,f,q,type}`, `/ch/01/preamp/hpf` |
| Gate / Comp | `/ch/01/gate/*`, `/ch/01/dyn/*` |
| **Send p/ bus (Meu Fone)** | `/ch/01/mix/0N/level` (N = bus do músico) |
| Master do meu fone | `/bus/0N/mix/fader` |
| Buses / Main | `/bus/01/mix/fader`, `/lr/mix/fader` |
| Cenas | `/-snap/load`, `/-snap/save` |
| Meters / Identidade / Sync | `/meters`, `/xinfo`, `/xremote` |

> Endereços conforme documentação pública; confirmados na mesa real depois.

---

## 8. Validação
1. Rodar tudo no ambiente contra o **simulador** (Playwright). ← possível já
2. Rodar o **spike** contra a XR18 real (quando houver mesa). ✅ spike pronto
3. Confirmar endereços §7; medir latência/meters; ajustar throttle/keep-alive.
4. Testar operador + vários músicos conectados juntos.

---

## 9. Riscos
- **Sem hardware agora:** simulador cobre o desenvolvimento; divergência real
  residual (endereços/meters) resolvida na validação com o spike.
- **Ponte depende do PC ligado:** aceitável (operador sempre presente).
- **Performance de meters no navegador:** Canvas + 30 fps + canal isolado.
