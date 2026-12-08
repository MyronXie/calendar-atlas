import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const qrcode=require('../vendor/qrcode-terminal/lib/main.js');
qrcode.generate(process.argv[2]||'',{small:true});
