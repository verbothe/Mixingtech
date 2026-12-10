# Mix·Monitor — Controlador PWA para Behringer X-Air

Aplicativo **original** para controlar mesas de som digitais **Behringer X-Air
(XR18 / XR16 / XR12)** pelo navegador, com **monitor pessoal de in-ear** para
cada músico. Funciona como **PWA** (instala na tela do celular, sem loja de apps)
e tem um **modo offline/demo** que roda sem a mesa — ideal para explorar e para
publicar no GitHub Pages.

> Projeto próprio e independente. Não é afiliado à Behringer/Music Tribe nem a
> nenhum outro app. Fala o protocolo público **OSC** da linha X-Air.

---

## ✨ O que faz

**Modo Operador** (no PC)
- Mixer ao vivo: faders, mute, pan, nomes e cores de todos os canais, buses e Main
- EQ paramétrico de 4 bandas com curva editável e **RTA (espectro)** ao fundo
- Gate e compressor por canal
- Envios (sends) de cada canal para os 6 monitores
- Medidores em tempo real

**Modo "Meu Fone"** (no celular de cada músico)
- Cada músico escolhe o próprio monitor (bus 1–6)
- Ajusta quanto ouve de cada instrumento + o próprio volume geral
- Travado ao próprio monitor (não mexe no som da casa nem no fone dos outros)

**Modo Offline / Demo**
- Simulador de mesa embutido no navegador: use e demonstre tudo (mixer, EQ, RTA,
  Meu Fone) **sem hardware e sem a ponte**.

---

## 🧠 Como funciona (arquitetura)

Navegadores não conseguem falar **UDP**, e o X-Air só entende UDP. Por isso existe
uma peça pequena — a **Ponte** — que roda no PC do operador:

```
 Operador (PWA no PC)  ─┐
 Músico iPhone (PWA)   ─┤
 Músico Android (PWA)  ─┼── WebSocket ──►  PONTE (Node, no PC) ── UDP/OSC ──►  Mesa X-Air
                        ┘                   (também serve o PWA)
```

- A **Ponte** (`bridge/`) conversa com a mesa, serve o PWA e repassa mensagens.
- O **PWA** (`webapp/`) é a interface, aberta no navegador de qualquer dispositivo.
- No **modo offline**, o PWA usa um **simulador interno** e dispensa a ponte.

Sem dependências externas de runtime: só precisa de **Node.js** para a ponte.

---

## 🚀 Começar rápido

### 1) Explorar sem mesa (offline/demo)
Precisa só de [Node.js](https://nodejs.org) instalado.
```bash
npm run offline
```
Abra **http://localhost:8080** e clique em **"Modo Offline (Demo)"**.
(No Windows, dá para dar duplo-clique em `start-offline.bat`.)

Ou, sem instalar nada, publique no **GitHub Pages** (veja abaixo) e acesse o modo
offline direto pelo link.

### 2) Usar com a mesa real
Com o PC e a mesa no **mesmo Wi-Fi**:
```bash
node bridge/bridge.js --mixer 192.168.0.10
```
(troque pelo IP da sua mesa — veja no app X AIR Edit ou no roteador).
No Windows, edite o IP dentro de `start-mesa.bat` e dê duplo-clique.

Depois:
- No PC: abra **http://localhost:8080** → "Conectar à mesa".
- No celular: abra **http://IP-DO-PC:8080** (o terminal mostra o endereço certo).

---

## 📱 Instalar no celular (PWA, sem loja)

- **Android (Chrome):** menu ⋮ → "Instalar app" / "Adicionar à tela de início".
- **iPhone (Safari):** botão Compartilhar → "Adicionar à Tela de Início".

Pronto: abre em tela cheia, com ícone, como um app. Sem App Store, sem Play Store.

---

## 🗂️ Estrutura do projeto

```
mix-monitor-xair/
├── webapp/            PWA (interface) — servido pela ponte e/ou GitHub Pages
│   ├── index.html  manifest.webmanifest  sw.js
│   ├── css/  icons/
│   └── js/            app, estado, UI (operador/meu fone), EQ+RTA, simulador
├── bridge/            Ponte Node: UDP↔WebSocket + HTTP (ws-server.js sem deps)
├── sim/               Simulador de mesa (UDP) para a ponte --offline
├── shared/            Codec OSC e modelo da mesa (lado Node)
├── test/              Testes (node --test): codec, simulador, ponte ao vivo
├── tools/xair_spike.py  Teste de conexão direto na mesa real (Python puro)
├── scripts/           Geração de ícones e QA com Playwright
├── docs/              design.md (decisões) e osc-map.md (comandos OSC)
└── .github/workflows/pages.yml  Deploy automático no GitHub Pages
```

---

## 🧪 Testes
```bash
npm test
```
Cobre o codec OSC, o simulador e a cadeia ao vivo completa (WebSocket → ponte →
mesa simulada).

---

## 🌐 Publicar no GitHub Pages (modo offline no navegador)

1. Suba o projeto no GitHub (veja abaixo).
2. Em **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. A cada push na `main`, o workflow publica a pasta `webapp/`. O link do Pages
   abre o app; use o **Modo Offline** para explorar sem mesa.

> Importante: o Pages serve só o modo offline/demo. Para controlar a mesa real é
> preciso rodar a **ponte** no PC (o navegador não faz UDP).

---

## 💻 Rodar a ponte no Windows sem instalar Node (opcional)

Para um `.exe` de clique duplo, empacote a ponte (numa máquina com Node):
```bash
npx pkg bridge/bridge.js --targets node18-win-x64 --output MixMonitor.exe
```
Inclua a pasta `webapp/` ao lado do `.exe`. (Alternativa: Node SEA.) Enquanto
isso, o caminho mais simples é instalar o Node e usar `start-mesa.bat`.

---

## ✅ Validação com a mesa real

Quando tiver a XR18 em mãos:
```bash
python3 tools/xair_spike.py 192.168.0.10   # prova conexão/leitura/escrita
```
Depois confira os endereços em `docs/osc-map.md` e ajuste, se preciso, o
decodificador de meters (`bridge/bridge.js`) e os mapeamentos (`webapp/js/maps.js`).
Detalhes em `docs/osc-map.md` (seção "Validação").

---

## ⚠️ Limitações conhecidas (v1)
- **iOS nativo:** não incluído (precisa de Mac). O PWA cobre o iPhone pelo Safari.
- **Formato dos meters/RTA da mesa real:** aproximado; confirmar no hardware.
- **Modo web depende do PC** com a ponte ligado na mesma rede.

---

## 📄 Licença
MIT (veja `LICENSE`) — ajuste o nome do autor. Uso privado da sua equipe.

Marcas citadas (Behringer, X-Air, XR18) pertencem aos respectivos donos e são
usadas apenas para indicar compatibilidade.
