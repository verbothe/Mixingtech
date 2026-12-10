// scripts/make-icons.js — rasteriza o ícone SVG em PNGs para o PWA.
// Usa o Chromium do Playwright (pré-instalado no ambiente de build).
// Execução: node scripts/make-icons.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ICONS = path.join(__dirname, '..', 'webapp', 'icons');
const svg = fs.readFileSync(path.join(ICONS, 'icon.svg'), 'utf8');
// variante maskable: fundo preenchendo todo o quadrado (sem cantos arredondados)
const maskable = svg.replace('rx="96" ', '');

async function render(svgText, size, out) {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--headless=new'] });
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const html = `<!doctype html><html><head><style>*{margin:0;padding:0}
    svg{width:${size}px;height:${size}px;display:block}</style></head><body>${svgText}</body></html>`;
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.screenshot({ path: out, omitBackground: true });
  await browser.close();
  console.log('gerado', path.basename(out));
}

(async () => {
  await render(svg, 192, path.join(ICONS, 'icon-192.png'));
  await render(svg, 512, path.join(ICONS, 'icon-512.png'));
  await render(maskable, 512, path.join(ICONS, 'icon-maskable-512.png'));
  console.log('OK');
})().catch((e) => { console.error(e); process.exit(1); });
