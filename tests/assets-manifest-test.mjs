import assert from 'node:assert/strict';
import fs from 'node:fs';
import {runtimeStaticFiles,runtimeLibFiles,vendorAssets,dataAssets,iconAssets,styleFiles} from '../tools/assets-manifest.mjs';

const root=process.cwd();
assert.ok(runtimeLibFiles.includes('lib/date-format.js'),'shared date helper declared in runtimeLibFiles');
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
// Stylesheets loaded by the page shell must match the declared cascade order.
const linkedStyles=[...html.matchAll(/<link rel="stylesheet" href="(styles\/[a-z0-9-]+\.css)">/g)].map(m=>m[1]);
assert.deepEqual(linkedStyles,styleFiles,'index.html stylesheet order matches styleFiles');
const fixtureStyles=[...fs.readFileSync('tests/fixtures/ui-controls.html','utf8').matchAll(/<link rel="stylesheet" href="\.\.\/\.\.\/(styles\/[a-z0-9-]+\.css)">/g)].map(m=>m[1]);
assert.deepEqual(fixtureStyles,styleFiles,'ui-controls fixture stylesheet order matches styleFiles');
for(const file of styleFiles)assert.ok(runtimeStaticFiles.has(file),'runtimeStaticFiles missing stylesheet: '+file);

// The runtime static set must include every declared lib/vendor/data/icon asset.
for(const file of [...runtimeLibFiles,...vendorAssets,...dataAssets,...iconAssets]){
 assert.ok(runtimeStaticFiles.has(file),'runtimeStaticFiles missing: '+file);
}

// Every ui module must use the static-server route shape and be referenced by
// another client module (imported, dynamically imported or loaded as a worker).
for(const file of fs.readdirSync('ui').filter(name=>name.endsWith('.js'))){
 const path='ui/'+file;
 assert.match(file,/^[a-z0-9-]+\.js$/,'ui module name must match the static route: '+path);
 const referenced=clientFiles.some(other=>other!==path&&fs.readFileSync(other,'utf8').includes(file));
 assert.ok(referenced,'ui module is not referenced by any client file: '+path);
}

console.log('assets manifest ok: '+runtimeStaticFiles.size+' runtime files');
