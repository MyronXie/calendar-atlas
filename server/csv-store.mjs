import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseCSV,stringifyCSV} from '../lib/data-formats.js';
import {compact as norm} from '../lib/place-name.js';
import {normalizePlaceUpdate} from '../lib/aliases.js';
import {backupText,atomicWrite} from './atomic-file.mjs';
export {parseCSV,stringifyCSV};
const version=s=>createHash('sha256').update(s).digest('hex');
export async function readPlaces(file){const s=await fs.readFile(file,'utf8');return {...parseCSV(s),version:version(s)};}
export async function updatePlaces(file,expected,updates){
 const raw=await fs.readFile(file,'utf8');
 if(version(raw)!==expected){const e=Error('CSV 已被其他窗口或程序修改，请重新载入后再保存');e.status=409;throw e;}
 if(!Array.isArray(updates)||!updates.length||updates.length>2000)throw Error('更新记录数量不正确');
 const data=parseCSV(raw);
 const fields=['address','lat','lon','valid','type','labels','business_area','aliases','country','province','city','datum'];
 for(const u of updates){
  if(!u||typeof u.location!=='string'||!u.location.trim()||u.location.length>1000)throw Error('地点名称无效');
  if(u.original_location!==undefined&&(typeof u.original_location!=='string'||!u.original_location.trim()||u.original_location.length>1000))throw Error('原地点名称无效');
  for(const k of fields)if(u[k]!==undefined&&(typeof u[k]!=='string'||u[k].length>4000))throw Error('字段格式无效');
  const requested=u.original_location??u.location;
  const existing=data.places.find(p=>norm(p.location)===norm(requested));
  const normalized=normalizePlaceUpdate(data.places,u);
  const prior=existing||{};
  const lat=normalized.lat??prior.lat??'',lon=normalized.lon??prior.lon??'';
  if((lat===''||lon==='')?lat!==lon:!Number.isFinite(+lat)||!Number.isFinite(+lon)||Math.abs(+lat)>90||Math.abs(+lon)>180)throw Error('经纬度无效');
  if(normalized.datum&&!['wgs84','gcj02','bd09'].includes(normalized.datum))throw Error('坐标系无效');
  let matching;
  if(existing){matching=data.places.filter(p=>norm(p.location)===norm(existing.location));}
  else{matching=[{location:normalized.location}];data.places.push(matching[0]);}
  for(const p of matching){
   p.location=normalized.location;
   for(const k of fields)if(normalized[k]!==undefined){
    if(k==='aliases'&&normalized[k]===''&&!data.headers.includes(k))continue;
    p[k]=normalized[k];
    if(!data.headers.includes(k))data.headers.push(k);
   }
  }
 }
 const output=stringifyCSV(data);
 if(output===raw)return {...data,version:version(raw)};
 await backupText(file,raw);
 if(version(await fs.readFile(file,'utf8'))!==expected){const e=Error('CSV 在保存期间被修改，请重新读取');e.status=409;throw e;}
 await atomicWrite(file,output);return {...data,version:version(output)};
}
