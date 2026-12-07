// Shared static-file helpers for the desktop server and the local mobile preview.
import fs from 'node:fs/promises';
import path from 'node:path';

export const MIME={
 '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
 '.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.csv':'text/csv; charset=utf-8',
 '.ics':'text/calendar; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json',
 '.svg':'image/svg+xml','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8',
};

export function safePath(root, pathname){
 const rel=decodeURIComponent(pathname).replace(/^\/+/,'')||'index.html';
 const file=path.join(root,rel);
 const relative=path.relative(root,file);
 if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('Not found');
 return file;
}

export async function sendFile(res,file,{head=false}={}){
 const body=await fs.readFile(file);
 res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});
 res.end(head?undefined:body);
}
