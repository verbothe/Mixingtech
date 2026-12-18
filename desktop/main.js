'use strict';
// App de PC (Electron): a janela é o MixingTech e a Ponte roda junto, no mesmo programa.
// Músicos na mesma rede abrem http://IP-DO-PC:8080 no navegador do celular.
const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('path');
const { Bridge } = require('../bridge/bridge');

const PORT = 8080;

if (!app.requestSingleInstanceLock()) app.quit(); // dois abertos brigariam pela porta 8080
else {
  let win = null;
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  app.whenReady().then(async () => {
    const bridge = new Bridge({
      port: PORT, mixer: null, mixerPort: 10024, offline: false,
      roomFile: path.join(app.getPath('userData'), 'room-state.json'), // dentro do app é só leitura
    });
    try { await bridge.start(); } catch (e) {
      dialog.showErrorBox('MixingTech', `Não consegui abrir a porta ${PORT}. Feche outro MixingTech ou Ponte aberta e tente de novo.\n\n${e.message}`);
      app.quit(); return;
    }
    const ips = bridge._localIps().filter((ip) => ip !== '127.0.0.1');
    const title = `MixingTech  ·  músicos: ${ips.map((ip) => `http://${ip}:${PORT}`).join('  ou  ') || 'sem rede'}`;

    win = new BrowserWindow({ width: 1280, height: 800, minWidth: 360, minHeight: 500, title, autoHideMenuBar: true, backgroundColor: '#0b0f14',
      icon: path.join(__dirname, '..', 'webapp', 'icons', 'icon-512.png') });
    win.on('page-title-updated', (e) => e.preventDefault()); // mantém o endereço dos músicos no título
    win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
    win.loadURL(`http://localhost:${PORT}/`);

    app.on('window-all-closed', () => { bridge.stop(); app.quit(); });
  });
}
