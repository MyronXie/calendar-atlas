import assert from 'node:assert/strict';
import fs from 'node:fs';
import {runtimeStaticFiles,runtimeLibFiles,vendorAssets,dataAssets,iconAssets} from '../tools/assets-manifest.mjs';

const root=process.cwd();
const clientFiles=['app.js',
 ...fs.readdirSync('ui').filter(f=>f.endsWith('.js')).map(f=>'ui/'+f),
 ...fs.readdirSync('lib').filter(f=>f.endsWith('.js')||f.endsWith('.mjs')).map(f=>'lib/'+f)];

const libRefs=new Set(),vendorRefs=new Set(),dataRefs=new Set();
for(const file of clientFiles){
 const text=fs.readFileSync(file,'utf8');
 for(const m of text.matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)){
  const spec=m[1];
  if(spec.startsWith('../lib/')||spec.startsWith('./lib/'))libRefs.add('lib/'+spec.split('/').pop());
  if(spec.startsWith('../vendor/')||spec.startsWith('./vendor/'))vendorRefs.add('vendor/'+spec.split('/').pop());
 }
 for(const m of text.matchAll(/['"](data\/[a-z0-9./-]+)['"]/g))dataRefs.add(m[1]);
}

// Every client-referenced lib/vendor module must be declared in the manifest.
assert.deepEqual([...libRefs].filter(f=>!runtimeLibFiles.includes(f)),[],'lib files missing from runtimeLibFiles');
assert.deepEqual([...vendorRefs].filter(f=>!vendorAssets.includes(f)),[],'vendor files missing from vendorAssets');
const generated=/^data\/cities\/|^data\/city-index\.json$/;
assert.deepEqual([...dataRefs].filter(f=>!dataAssets.includes(f)&&!generated.test(f)),[],'data files missing from dataAssets');

// Every manifest entry must exist on disk.
for(const file of runtimeStaticFiles){
 assert.ok(fs.existsSync(file),'manifest entry missing on disk: '+file);
}
for(const file of [...dataAssets,...iconAssets])assert.ok(fs.existsSync(file),'asset missing on disk: '+file);

// Icons referenced by the page shell must be declared in iconAssets.
const html=fs.readFileSync('index.html','utf8');
for(const m of html.matchAll(/href="(assets\/[a-z0-9./-]+\.png)"/g)){
 assert.ok(iconAssets.includes(m[1]),'page icon missing from iconAssets: '+m[1]);
}

// The runtime static set must include every declared lib/vendor/data/icon asset.
for(const file of [...runtimeLibFiles,...vendorAssets,...dataAssets,...iconAssets]){
 assert.ok(runtimeStaticFiles.has(file),'runtimeStaticFiles missing: '+file);
}

console.log('assets manifest ok: '+runtimeStaticFiles.size+' runtime files');
