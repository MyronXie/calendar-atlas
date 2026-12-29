// Build static read-only web app under mobile/.
//  npm run build:mobile             : data-full local build (default, no flag)
//  npm run build:mobile:data-less   : --data-less (public preview / Pages source)
//  npm run build:mobile:minify      : --data-less --minify (compressed public build)
//  default (data-full): copy atlas-data files — for local PWA.
//  --data-less         : DO NOT bundle private data; include in-app import (IndexedDB) — for public repo / PWA.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {atlasFiles,atlasDataDirectory} from '../server/atlas-data.mjs';
import {palettes} from '../lib/appearance.js';
import {stampAppVersion} from '../server/app-version.mjs';
import {cityBoundaryIndex} from '../lib/city-boundary-data.mjs';
import {runtimeLibFiles,vendorAssets,dataAssets,iconAssets,styleFiles} from './assets-manifest.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'mobile');
const fullBoundaries='data/city-boundaries.topo.json';
const DATA_LESS = process.argv.includes('--data-less');
const MINIFY = process.argv.includes('--minify');
const rd = (p) => fs.readFile(path.join(root, p), 'utf8');
const appIcons = [
  {src:'assets/icons/icon-192.png', sizes:'192x192', type:'image/png', purpose:'any'},
  {src:'assets/icons/icon-512.png', sizes:'512x512', type:'image/png', purpose:'any maskable'},
];
const staticFiles = [
  ...styleFiles, ...runtimeLibFiles, ...vendorAssets,
  ...dataAssets.filter(file => file !== fullBoundaries),
  ...iconAssets,
];
for (const file of (await fs.readdir(path.join(root, 'ui')).catch(() => [])).filter(name => name.endsWith('.js'))) staticFiles.push('ui/' + file);

await fs.rm(out, { recursive: true, force: true });
for (const dir of ['data', 'vendor', 'assets/icons', 'lib', 'ui', 'styles']) await fs.mkdir(path.join(out, dir), { recursive: true });
for (const file of staticFiles) await fs.copyFile(path.join(root, file), path.join(out, file));
await fs.cp(path.join(root,'vendor','qrcode-terminal'),path.join(out,'vendor','qrcode-terminal'),{recursive:true});
const cityIndex='data/city-index.json';
await fs.copyFile(path.join(root,fullBoundaries),path.join(out,fullBoundaries));
await fs.writeFile(path.join(out,cityIndex),JSON.stringify(cityBoundaryIndex(JSON.parse(await rd(fullBoundaries)))));
if (!DATA_LESS) {
  const data=atlasDataDirectory(root);
  for(const name of atlasFiles)await fs.copyFile(new URL(name,data),path.join(out,'data',name));
}
await fs.copyFile(path.join(root,'app.js'),path.join(out,'app.js'));
await fs.copyFile(path.join(root,'tools','mobile-data-provider.js'),path.join(out,'data-provider.js'));
await fs.copyFile(path.join(root, 'tools', 'mobile-readonly.js'), path.join(out, 'mobile-readonly.js'));

if (MINIFY) {
 const {transform} = await import('esbuild').catch(() => {
  throw Error('--minify 需要先安装 devDependencies：npm install --include=dev');
 });
 const jsTargets = ['app.js', 'data-provider.js', 'mobile-readonly.js',
  ...(await fs.readdir(path.join(out, 'ui'))).filter((name) => name.endsWith('.js')).map((name) => 'ui/' + name),
  ...(await fs.readdir(path.join(out, 'lib'))).filter((name) => name.endsWith('.js')).map((name) => 'lib/' + name)];
 for (const file of jsTargets) {
  const full = path.join(out, file);
  const result = await transform(await fs.readFile(full, 'utf8'), {loader: 'js', minify: true});
  await fs.writeFile(full, result.code);
 }
 for (const file of styleFiles) {
  const cssFull = path.join(out, file);
  const css = await transform(await fs.readFile(cssFull, 'utf8'), {loader: 'css', minify: true});
  await fs.writeFile(cssFull, css.code);
 }
}

// index.html: manifest + (data-less) data-provider + read-only shim
let html = await stampAppVersion(await rd('index.html'), root);
html = html.replace(/<meta name="viewport" content="[^"]*">/,
  '<meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no">');
const defaultCanvas=palettes.green.canvas;
html = html.replace('</title>', '</title><link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="'+defaultCanvas+'">');
html = html.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-mobile-source="'+(DATA_LESS?'import':'files')+'">');
html = html.replace('<script type="module" src="app.js"></script>', '<script type="module" src="data-provider.js"></script><script type="module" src="app.js"></script>');
html = html.replace('</body>', '<script type="module" src="mobile-readonly.js"></script></body>');
await fs.writeFile(path.join(out, 'index.html'), html);

await fs.writeFile(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: '日历足迹', short_name: '日历足迹', start_url: './', display: 'standalone',
  background_color: defaultCanvas, theme_color: defaultCanvas, lang: 'zh-CN', icons: appIcons
}, null, 2));

// service worker
const optionalAssets=[fullBoundaries,cityIndex,...dataAssets.filter(file=>file!==fullBoundaries),'vendor/leaflet-heat.js','vendor/pinyin-pro.mjs','vendor/fuse.mjs'];
const files = ['index.html', 'app.js', 'data-provider.js', 'mobile-readonly.js', 'manifest.webmanifest',
  ...staticFiles.filter(file=>!optionalAssets.includes(file))];
if (!DATA_LESS) files.push(...atlasFiles.map(name=>'data/'+name));
const hash=createHash('sha256');
for(const file of [...files,...optionalAssets])hash.update(file+'\0').update(await fs.readFile(path.join(out,file))).update('\0');
const version=hash.digest('hex').slice(0,16);
const sw = `const VERSION=${JSON.stringify(version)};const FILES=${JSON.stringify(files)};const OPTIONAL=${JSON.stringify(optionalAssets)};
const scope=new URL(self.registration.scope);
const entry=new URL('index.html',scope);
const prefix='calendar-atlas:'+scope.href+':';
const CACHE=prefix+VERSION;
const isEntry=url=>url.origin===scope.origin&&(url.pathname===scope.pathname||url.pathname===entry.pathname);

self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    // Fresh releases cannot reuse an older HTTP-cached response for the same asset URL.
    await cache.addAll(FILES.map(file=>new Request(new URL(file,scope),{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    let legacyCache=false;
    for(const key of await caches.keys()){
      if(key.startsWith(prefix)&&key!==CACHE)await caches.delete(key);
      else if(/^atlas-[a-f0-9]{16}$/.test(key)&&await (await caches.open(key)).match(entry)){
        await caches.delete(key);
        legacyCache=true;
      }
    }
    await self.clients.claim();
    if(legacyCache){
      // The old pages have no controllerchange handler. Move them to the new shell once.
      for(const client of await self.clients.matchAll({type:'window'})){
        if(isEntry(new URL(client.url)))void client.navigate(client.url).catch(()=>{});
      }
    }
  })());
});
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const request=e.request;
    const cached=await cache.match(request.mode==='navigate'&&isEntry(url)?entry:request);
    if(cached)return cached;
    const response=await fetch(request);
    const relative=url.pathname.slice(scope.pathname.length);
    if(response.ok && (OPTIONAL.includes(relative))){
      await cache.put(request,response.clone()).catch(()=>{});
    }
    return response;
  })());
});`;
await fs.writeFile(path.join(out, 'sw.js'), sw);

await fs.writeFile(path.join(out, 'serve.mjs'), `import http from 'node:http';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';
import {safePath,sendFile} from '../tools/static-server.mjs';
const root=await fs.realpath(path.dirname(fileURLToPath(import.meta.url)));const port=Number(process.env.PORT)||8790;const require=createRequire(import.meta.url);const qrcode=require('./vendor/qrcode-terminal/lib/main.js');
http.createServer(async(req,res)=>{
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
 try{
  const pathname=new URL(req.url,'http://x').pathname;
  const file=await fs.realpath(safePath(root,pathname));
  res.setHeader('Cache-Control','no-store');
  await sendFile(res,file,{head:req.method==='HEAD'});
 }catch{res.writeHead(404).end('not found');}
}).listen(port,'0.0.0.0',()=>{
 const lan=Object.values(os.networkInterfaces()).flat().find(n=>n&&n.family==='IPv4'&&!n.internal);
 const local='http://localhost:'+port;
 console.log('mobile: '+local);
 if(lan){const url='http://'+lan.address+':'+port;console.log('局域网: '+url);qrcode.generate(url,{small:true});}
});`);

console.log(JSON.stringify({ out, mode: DATA_LESS ? 'data-less' : 'data-full' }));
