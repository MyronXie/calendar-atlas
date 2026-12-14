import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { open } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const QRCode = require('../vendor/qrcode-terminal/vendor/QRCode');
const correction = require('../vendor/qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');

function qrImage(url) {
 const code = new QRCode(-1, correction.M);
 code.addData(url);
 code.make();
 const size = code.getModuleCount();
 const modules = [];
 for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
   if (code.isDark(y,x)) modules.push('M'+x+' '+y+'h1v1h-1z');
  }
 }
 return 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 '+(size+8)+' '+(size+8)+'" shape-rendering="crispEdges">'
  +'<rect x="-4" y="-4" width="'+(size+8)+'" height="'+(size+8)+'" fill="white"/>'
  +'<path d="'+modules.join('')+'"/></svg>',
 );
}

const compress = promisify(gzip);

export async function buildMobilePackage(paths) {
 const files = Object.create(null);
 const sourceModifiedAt = Object.create(null);
 for (const [name,file] of Object.entries(paths)) {
  try {
   const handle = await open(file, 'r');
   try {
    const before = await handle.stat();
    const contents = await handle.readFile('utf8');
    const after = await handle.stat();
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
     throw Error('文件在导出期间发生变化，请重新导出。');
    }
    files[name] = contents;
    sourceModifiedAt[name] = after.mtime.toISOString();
   } finally {
    await handle.close();
   }
  } catch (error) {
   if (error.code !== 'ENOENT') throw error;
  }
 }
 if (!files['calendar.ics']?.trim()) throw Error('请先导入桌面日历。');
 const generatedAt = new Date().toISOString();
 const bundle = Buffer.from(JSON.stringify({ format: 'calendar-atlas-transfer', version: 1, generatedAt, sourceModifiedAt, files }));
 if (bundle.length > 32 * 1024 * 1024) throw Error('数据包超过 32 MiB。');

 const filename = 'calendar-atlas-update-' + generatedAt.slice(0, 10) + '.json.gz';
 return { filename, bundle: await compress(bundle) };
}

export async function startMobileShare(paths, addresses = Object.values(networkInterfaces()).flat()
 .filter(item => item.family === 'IPv4' && !item.internal && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(item.address))
 .map(item => item.address)) {
 const hosts = [...new Set(addresses)];
 if (!hosts.length) throw Error('没有可用于分享的局域网 IPv4 地址。');
 const { filename, bundle } = await buildMobilePackage(paths);
 const entry = '/' + randomBytes(18).toString('base64url') + '/';
 const route = entry + filename;
 const landing = Buffer.from(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>日历足迹数据包</title><style>body{max-width:32rem;margin:12vh auto;padding:0 1.25rem;font:1rem/1.6 system-ui,sans-serif}a{display:inline-block;padding:.65em 1.2em;border:1px solid;border-radius:999px;color:inherit}</style><h1>日历足迹数据包</h1><p><a href="./${filename}">下载数据包</a></p><p>下载后，回到日历足迹的「设置 → 数据 → 导入数据包」。如果扫码预览无法下载，请在 Safari 打开此页面。</p></html>`);
 const lifetime = 5 * 60 * 1000;
 const expires = Date.now() + lifetime;
 const server = createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  if (!hosts.includes(request.socket.localAddress) || Date.now() >= expires || ![entry, route].includes(request.url) || !['GET', 'HEAD'].includes(request.method)) {
   response.writeHead(404).end();
   return;
  }
  if (request.url === entry) {
   response.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': landing.length,
   });
   response.end(request.method === 'HEAD' ? undefined : landing);
   return;
  }
  response.writeHead(200, {
   'Content-Type': 'application/gzip',
   'Content-Disposition': 'attachment; filename="' + filename + '"',
   'Content-Length': bundle.length,
  });
  response.end(request.method === 'HEAD' ? undefined : bundle);
 });
 await new Promise((resolve,reject) => {
  server.once('error',reject);
  server.listen(0, hosts.length === 1 ? hosts[0] : '0.0.0.0', resolve);
 });
 const timer = setTimeout(stop, lifetime);
 timer.unref();
 function stop() {
  clearTimeout(timer);
  server.close();
  server.closeAllConnections();
 }
 try {
  const links = hosts.map(host => {
   const url = 'http://' + host + ':' + server.address().port + entry;
   return {url, qr:qrImage(url)};
  });
  return {links, expires, stop};
 } catch (error) {
  stop();
  throw error;
 }
}
