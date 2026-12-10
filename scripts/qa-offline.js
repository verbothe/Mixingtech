// scripts/qa-offline.js — QA do PWA em modo offline (sem ponte, sem mesa).
// Sobe um servidor estático, abre no Chromium, tira screenshots e captura
// erros de console. Uso: node scripts/qa-offline.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const WEBAPP = path.join(__dirname, '..', 'webapp');
const OUT = path.join(__dirname, '..', 'qa');
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png' };

function serve(port){
  return new Promise((res)=>{
    const s=http.createServer((req,r)=>{
      let u=decodeURIComponent(req.url.split('?')[0]); if(u==='/')u='/index.html';
      const fp=path.join(WEBAPP,u);
      fs.readFile(fp,(e,d)=>{ if(e){r.writeHead(404);r.end('404');return;}
        r.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'application/octet-stream'}); r.end(d); });
    }).listen(port,()=>res(s));
  });
}

(async()=>{
  const port=8123; const server=await serve(port);
  const browser=await chromium.launch({args:['--no-sandbox','--headless=new']});
  const errors=[];
  const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:2});
  page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
  page.on('pageerror',e=>errors.push('PAGEERROR: '+e.message));

  await page.goto(`http://localhost:${port}/`,{waitUntil:'networkidle'});
  await page.click('text=Modo Offline');
  await page.waitForSelector('.operator',{timeout:5000});
  await page.waitForTimeout(1200); // deixa meters/rta animarem
  await page.screenshot({path:path.join(OUT,'01-operador.png')});
  console.log('screenshot operador OK');

  // abre uma banda de EQ e arrasta para provar interação
  const canvas=await page.$('.eq-canvas'); const box=await canvas.boundingBox();
  await page.mouse.move(box.x+box.width*0.38, box.y+box.height*0.5);
  await page.mouse.down(); await page.mouse.move(box.x+box.width*0.38, box.y+box.height*0.2,{steps:8}); await page.mouse.up();
  await page.waitForTimeout(400);
  await page.screenshot({path:path.join(OUT,'02-eq-rta.png')});
  console.log('screenshot eq/rta OK');

  // Meu Fone em viewport de celular
  await page.click('text=Meu Fone');
  await page.waitForTimeout(500);
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(600);
  await page.screenshot({path:path.join(OUT,'03-meufone-celular.png')});
  console.log('screenshot meu fone (celular) OK');

  await browser.close(); server.close();
  console.log('\nERROS DE CONSOLE:', errors.length? errors : 'nenhum');
  if(errors.length) process.exit(2);
})().catch(e=>{console.error(e);process.exit(1);});
