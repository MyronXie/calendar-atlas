import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const QRCode=require('../vendor/qrcode-terminal/vendor/QRCode');
const correction=require('../vendor/qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');
const url=process.argv[2];
if(!url)throw Error('A LAN preview URL is required.');
const code=new QRCode(-1,correction.M);
code.addData(url);
code.make();

const size=code.getModuleCount();
const quiet=4;
const dark=(x,y)=>x>=0&&x<size&&y>=0&&y<size&&code.isDark(y,x);
// White terminal background, black foreground. Two QR modules per character.
const blocks=[' ','\u2584','\u2580','\u2588'];
const rows=[];
for(let y=-quiet;y<size+quiet;y+=2){
 let line='';
 for(let x=-quiet;x<size+quiet;x++)line+=blocks[Number(dark(x,y))*2+Number(dark(x,y+1))];
 rows.push(line);
}
// Windows PowerShell 5.1 may decode native stdout with a legacy code page.
console.log(JSON.stringify(rows).replace(/[\u0080-\uffff]/g,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0')));
