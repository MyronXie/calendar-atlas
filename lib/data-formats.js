// 共享 CSV helper：BOM、引号转义、逗号/换行与 CRLF 规则集中在此，server/csv-store 与地点/导出工具复用。
import {normalizePartnerAliases} from './aliases.js';
export const CSV_BOM='\uFEFF';
// 按 CSV 规则扫描为原始行数组（保留每行列数与空行），供迁移工具做行宽校验；引号不完整直接抛错。
export function tokenizeCSV(text){
 let rows=[],row=[],value='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
  else if(c===','&&!quoted){row.push(value);value='';}
  else if(c==='\n'&&!quoted){row.push(value.replace(/\r$/,''));rows.push(row);row=[];value='';}
  else value+=c;
 }
 if(quoted)throw Error('CSV 引号不完整');
 if(value!==''||row.length){row.push(value.replace(/\r$/,''));rows.push(row);}
 return rows;
}
// 单个字段转义：含引号、逗号或换行时用双引号包裹，内部引号成对转义；其余原样输出。
export function escapeCSVField(value){
 const s=String(value??'');
 return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
}
export function parseCSV(s,required=['location','lat','lon']){
 const rows=tokenizeCSV(s.replace(/^\uFEFF/,''));
 const headers=rows.shift()?.map(x=>x.trim())||[];
 if(!required.every(k=>headers.includes(k)))throw Error('CSV 缺少必要列');
 return {headers,places:rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(headers.map((k,i)=>[k,r[i]||''])))};
}
// 输出格式固定为「UTF-8 BOM + 表头/行按 CRLF 连接 + 末尾 CRLF」，字段顺序与 headers 一致。
export function stringifyCSV({headers,places}){
 return CSV_BOM+[headers,...places.map(p=>headers.map(h=>p[h]??''))].map(r=>r.map(escapeCSVField).join(',')).join('\r\n')+'\r\n';
}

export function normalizeBlacklist(rows){
 if(!Array.isArray(rows)||rows.length>5000)throw Error('黑名单格式无效');
 return rows.map(row=>{
  if(!row||!['event','place'].includes(row.type)||!['contains','exact','uid'].includes(row.match_type)||
     row.type==='place'&&row.match_type==='uid')throw Error('黑名单规则类型无效');
  if(typeof row.value!=='string'||!row.value.trim()||row.value.length>2000||
     row.reason!==undefined&&(typeof row.reason!=='string'||row.reason.length>4000))throw Error('黑名单规则内容无效');
  return {
   type:row.type,enabled:['0','false','no'].includes(String(row.enabled).toLowerCase())?'0':'1',
   match_type:row.match_type,value:row.value.trim(),reason:row.reason||''
  };
 });
}

function normalizePhotoExclusions(rows){
 if(rows===undefined||rows===null)return [];
 if(!Array.isArray(rows)||rows.length>2000)throw Error('照片排除区域格式无效');
 return rows.map(row=>{
  const {name,latMin,latMax,lonMin,lonMax}=row??{};
  if(![latMin,latMax,lonMin,lonMax].every(Number.isFinite)||
     latMin<-90||latMin>=latMax||latMax>90||
     lonMin<-180||lonMin>=lonMax||lonMax>180)throw Error('照片排除区域经纬度无效');
  const out={latMin,latMax,lonMin,lonMax};
  if(name!==undefined)out.name=String(name);
  return out;
 });
}

// 支持两种结构：
//  v2（分组）：{ version:2, filters:{blacklist}, photos:{exclusions} }
//  v1（扁平）：{ blacklist, photoExclusions }。旧文件的图标映射会被忽略。
export function parseAtlasConfig(text){
 const raw=JSON.parse(text.replace(/^\uFEFF/,''));
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('配置格式无效');
 const grouped=raw.version!==undefined||raw.filters!==undefined||raw.photos!==undefined;
 const rows=grouped?raw.filters?.blacklist:raw.blacklist;
 const photoExclusions=grouped?raw.photos?.exclusions:raw.photoExclusions;
 const partnerRaw=grouped?raw.partners?.aliases??raw.partnerAliases:raw.partnerAliases;
 if(rows===undefined&&photoExclusions===undefined&&partnerRaw===undefined&&!Object.hasOwn(raw,'emojis'))throw Error('配置缺少黑名单或照片排除区域');
 const blacklist=normalizeBlacklist(rows??[]);
 return {blacklist,photoExclusions:normalizePhotoExclusions(photoExclusions),partnerAliases:normalizePartnerAliases(partnerRaw),eventRules:blacklist.filter(r=>r.type==='event'),placeRules:blacklist.filter(r=>r.type==='place')};
}
